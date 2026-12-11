#!/usr/bin/env python3
"""
Glicko-2 ranking that runs alongside the ELO system.

ELO stays the reference rating. This module adds a second, motivation-oriented
view: a rating with an uncertainty (RD), visible tiers with hysteresis,
placement/provisional status, a recent-form trend and a rank range.

Model notes (see docs/elo-review notes):
  * Every match is its own Glicko-2 rating period (one game per update).
  * The standard initial RD of 350 is far too high for this data set (single
    matches are very noisy), so the initial RD is 100. With that value the
    rating predicts as well as ELO v3.
  * No inactivity RD growth: it made predictions and rank stability worse.
  * Only matches that ELO rates in the Xtreme arena are used, taken from
    elo_history.csv, so both systems always see the same matches.

Usage:
    python src/elo/glicko_rating.py
"""

import csv
import math
import os
import sys
from collections import defaultdict, deque

_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if _root not in sys.path:
    sys.path.insert(0, _root)
del _root
from src.config.paths import (  # noqa: E402
    ELO_HISTORY_CSV,
    GLICKO_DIR,
    GLICKO_HISTORY_CSV,
    GLICKO_LEADERBOARD_CSV,
)

# --- Parameters -------------------------------------------------------------
BASE_RATING = 1500.0
INIT_RD = 100.0
INIT_VOL = 0.06
TAU = 0.5
GLICKO_SCALE = 173.7178  # converts the Glicko scale to the internal mu/phi scale

PLACEMENT_MATCHES = 5       # below this a bey is "Unranked"
PROVISIONAL_MATCHES = 15    # below this a bey is "Provisional"
FORM_WINDOW = 5             # number of recent matches in the form column

# Tier lower bounds (ascending) and the buffer a bey must fall below a bound
# before it is demoted, so tiers do not flicker around a threshold.
TIERS = (
    ("The Grounds", float("-inf")),
    ("Prospect", 1400.0),
    ("Challenger", 1450.0),
    ("Rising Star", 1500.0),
    ("Shooting Star", 1550.0),
    ("Champion", 1600.0),
    ("Grand X", 1650.0),
)
DEMOTION_BUFFER = 15.0
TIER_NAMES = tuple(name for name, _ in TIERS)


# --- Glicko-2 maths -----------------------------------------------------------
def _g(phi):
    return 1.0 / math.sqrt(1.0 + 3.0 * phi * phi / math.pi ** 2)


def _expected(mu, mu_j, phi_j):
    return 1.0 / (1.0 + math.exp(-_g(phi_j) * (mu - mu_j)))


def _new_volatility(sigma, phi, v, delta, tau):
    """Illinois algorithm from the Glicko-2 paper (step 5)."""
    a = math.log(sigma ** 2)

    def f(x):
        ex = math.exp(x)
        return (ex * (delta ** 2 - phi ** 2 - v - ex) / (2 * (phi ** 2 + v + ex) ** 2)
                - (x - a) / tau ** 2)

    big_a = a
    if delta ** 2 > phi ** 2 + v:
        big_b = math.log(delta ** 2 - phi ** 2 - v)
    else:
        k = 1
        while f(a - k * tau) < 0:
            k += 1
        big_b = a - k * tau
    f_a, f_b = f(big_a), f(big_b)
    while abs(big_b - big_a) > 1e-6:
        big_c = big_a + (big_a - big_b) * f_a / (f_b - f_a)
        f_c = f(big_c)
        if f_c * f_b <= 0:
            big_a, f_a = big_b, f_b
        else:
            f_a /= 2
        big_b, f_b = big_c, f_c
    return math.exp(big_a / 2)


class Glicko2:
    """Sequential Glicko-2 with one game per rating period."""

    def __init__(self, init_rd=INIT_RD, init_vol=INIT_VOL, tau=TAU):
        self.init_rd = init_rd
        self.init_vol = init_vol
        self.tau = tau
        self.mu = {}
        self.phi = {}
        self.sigma = {}
        self.matches = defaultdict(int)

    def _ensure(self, bey):
        if bey not in self.mu:
            self.mu[bey] = 0.0
            self.phi[bey] = self.init_rd / GLICKO_SCALE
            self.sigma[bey] = self.init_vol

    def rating(self, bey):
        self._ensure(bey)
        return BASE_RATING + GLICKO_SCALE * self.mu[bey]

    def rd(self, bey):
        self._ensure(bey)
        return GLICKO_SCALE * self.phi[bey]

    def expected(self, bey_a, bey_b):
        """Probability that bey_a wins a match against bey_b."""
        self._ensure(bey_a)
        self._ensure(bey_b)
        phi = math.sqrt(self.phi[bey_a] ** 2 + self.phi[bey_b] ** 2)
        return 1.0 / (1.0 + math.exp(-_g(phi) * (self.mu[bey_a] - self.mu[bey_b])))

    def _step(self, bey, opp, score):
        mu, phi, sigma = self.mu[bey], self.phi[bey], self.sigma[bey]
        mu_j, phi_j = self.mu[opp], self.phi[opp]
        e = _expected(mu, mu_j, phi_j)
        v = 1.0 / (_g(phi_j) ** 2 * e * (1.0 - e))
        delta = v * _g(phi_j) * (score - e)
        sigma_new = _new_volatility(sigma, phi, v, delta, self.tau)
        phi_star = math.sqrt(phi ** 2 + sigma_new ** 2)
        phi_new = 1.0 / math.sqrt(1.0 / phi_star ** 2 + 1.0 / v)
        mu_new = mu + phi_new ** 2 * _g(phi_j) * (score - e)
        return mu_new, phi_new, sigma_new

    def update(self, bey_a, bey_b, score_a):
        """Apply one match. score_a is 1.0 (A wins), 0.0 (B wins) or 0.5 (draw)."""
        self._ensure(bey_a)
        self._ensure(bey_b)
        new_a = self._step(bey_a, bey_b, score_a)
        new_b = self._step(bey_b, bey_a, 1.0 - score_a)
        for bey, (mu, phi, sigma) in ((bey_a, new_a), (bey_b, new_b)):
            self.mu[bey], self.phi[bey], self.sigma[bey] = mu, phi, sigma
            self.matches[bey] += 1


# --- Tiers, status, rank range --------------------------------------------------
def tier_for_rating(rating, current_tier=None):
    """Tier of a rating. With current_tier the demotion buffer applies (hysteresis)."""
    raw = 0
    for i, (_, lower) in enumerate(TIERS):
        if rating >= lower:
            raw = i
    if current_tier is None:
        return TIER_NAMES[raw]
    cur = TIER_NAMES.index(current_tier)
    if raw >= cur:
        return TIER_NAMES[raw]
    # Demote only when the rating is clearly below the lower bound of the current tier.
    if rating < TIERS[cur][1] - DEMOTION_BUFFER:
        return TIER_NAMES[raw]
    return current_tier


def status_for_matches(matches):
    if matches < PLACEMENT_MATCHES:
        return "Unranked"
    if matches < PROVISIONAL_MATCHES:
        return "Provisional"
    return "Established"


def rank_ranges(entries):
    """Best/worst plausible rank from rating +/- 1 RD (about 68 % interval).

    entries: dict bey -> (rating, rd). Best rank = 1 + number of beys that are
    certainly better (their lower bound is above my upper bound); worst rank =
    number of beys that are not certainly worse (their upper bound is above my
    lower bound).
    """
    out = {}
    for bey, (rating, rd) in entries.items():
        hi, lo = rating + rd, rating - rd
        best = 1 + sum(1 for o, (r, d) in entries.items() if o != bey and r - d > hi)
        worst = sum(1 for o, (r, d) in entries.items() if o == bey or r + d > lo)
        out[bey] = (best, worst)
    return out


def format_form(results):
    """Last results as a string, newest on the right, e.g. 'WWLWL'."""
    return "".join(results)


# --- Replay -------------------------------------------------------------------
def replay(matches):
    """Replay matches in order.

    matches: iterable of dicts with MatchID, Date, BeyA, BeyB, ScoreA, ScoreB.
    Returns (model, history_rows, state) where state maps bey -> dict with tier,
    recent results and the rating from FORM_WINDOW matches ago.
    """
    model = Glicko2()
    tiers = {}
    recent = defaultdict(lambda: deque(maxlen=FORM_WINDOW))
    past = defaultdict(lambda: deque(maxlen=FORM_WINDOW + 1))
    history = []
    for m in matches:
        a, b = m["BeyA"], m["BeyB"]
        sa, sb = int(m["ScoreA"]), int(m["ScoreB"])
        score_a = 1.0 if sa > sb else 0.0 if sa < sb else 0.5
        exp_a = model.expected(a, b)
        pre_a, pre_b = model.rating(a), model.rating(b)
        for bey, pre in ((a, pre_a), (b, pre_b)):
            if not past[bey]:
                past[bey].append(pre)
        model.update(a, b, score_a)
        post_a, post_b = model.rating(a), model.rating(b)
        for bey, post, s in ((a, post_a, score_a), (b, post_b, 1.0 - score_a)):
            tiers[bey] = tier_for_rating(post, tiers.get(bey))
            recent[bey].append("W" if s == 1.0 else "L" if s == 0.0 else "D")
            past[bey].append(post)
        history.append({
            "MatchID": m["MatchID"], "Date": m["Date"], "BeyA": a, "BeyB": b,
            "ScoreA": sa, "ScoreB": sb,
            "PreA": round(pre_a, 2), "PreB": round(pre_b, 2),
            "PostA": round(post_a, 2), "PostB": round(post_b, 2),
            "RdA": round(model.rd(a), 2), "RdB": round(model.rd(b), 2),
            "ExpA": round(exp_a, 4), "TierA": tiers[a], "TierB": tiers[b],
        })
    state = {
        bey: {
            "tier": tiers[bey],
            "form": format_form(recent[bey]),
            "trend": round(past[bey][-1] - past[bey][0], 2),
        }
        for bey in tiers
    }
    return model, history, state


def build_leaderboard(model, state):
    """Leaderboard rows sorted by rating (ties by name for determinism)."""
    entries = {bey: (model.rating(bey), model.rd(bey)) for bey in state}
    ranges = rank_ranges(entries)
    order = sorted(entries, key=lambda b: (-entries[b][0], b))
    rows = []
    for pos, bey in enumerate(order, start=1):
        rating, rd = entries[bey]
        best, worst = ranges[bey]
        n = model.matches[bey]
        status = status_for_matches(n)
        rows.append({
            "Rank": pos, "Bey": bey, "Rating": round(rating, 1), "RD": round(rd, 1),
            # Placement matches are still running: no tier is shown yet.
            "Tier": "Unranked" if status == "Unranked" else state[bey]["tier"],
            "Status": status, "Matches": n,
            "BestRank": best, "WorstRank": worst,
            "Form": state[bey]["form"], "Trend": state[bey]["trend"],
        })
    return rows


def load_xtreme_matches(history_csv):
    """Matches that ELO rated in the Xtreme arena, in file (= chronological) order."""
    with open(history_csv, newline="", encoding="utf-8") as f:
        return [r for r in csv.DictReader(f) if r.get("elo_arena_updated") == "Xtreme"]


def write_csv(path, rows, fieldnames):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def main(history_csv=ELO_HISTORY_CSV, leaderboard_csv=GLICKO_LEADERBOARD_CSV, history_out=GLICKO_HISTORY_CSV):
    if not os.path.exists(history_csv):
        print(f"elo_history.csv not found at {history_csv}; run the ELO pipeline first.")
        return 1
    matches = load_xtreme_matches(history_csv)
    model, history, state = replay(matches)
    rows = build_leaderboard(model, state)
    if rows:
        write_csv(leaderboard_csv, rows, list(rows[0].keys()))
        write_csv(history_out, history, list(history[0].keys()))
    print(f"Glicko-2: {len(matches)} matches, {len(rows)} beys -> {os.path.relpath(leaderboard_csv)}")
    return 0


if __name__ == "__main__":
    os.makedirs(GLICKO_DIR, exist_ok=True)
    sys.exit(main())
