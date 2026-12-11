#!/usr/bin/env python3
"""
Placement for new beys: 10 matches against drawn, established opponents.

Reference implementation of docs/placement.js (the website runs the JS version;
tests/test_placement.py checks that both give the same numbers). It also contains
a simulation that measures how well 10 matches can place a bey.

Method:
  * The pool holds all "Established" beys of the Glicko-2 leaderboard (>= 15 matches).
  * The first opponents come from different coarse buckets (Unten, Mitte, Oben),
    the rest are drawn at random among the pool members closest to the current
    estimate, because matches between near-equal beys carry the most information.
    No opponent twice, at most MAX_PER_TIER from one tier.
  * The estimate is a Bayesian grid posterior: normal prior around the pool mean
    times the Glicko-2 win probability of every result (opponent RD included).
  * Output: expected rating, uncertainty and a probability per tier and bucket,
    not one hard tier, because 10 matches only narrow the rating down roughly.

Usage:
    python src/elo/placement.py [glicko_leaderboard.csv] [--sims N] [--seed S]
"""

import csv
import math
import os
import random
import sys

_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if _root not in sys.path:
    sys.path.insert(0, _root)
del _root
from src.config.paths import GLICKO_LEADERBOARD_CSV  # noqa: E402
from src.elo.glicko_rating import GLICKO_SCALE, TIERS  # noqa: E402

# --- Parameters (keep in sync with docs/placement.js) -------------------------
MATCHES_TARGET = 10     # placement matches including those already played
PRIOR_SD = 100.0        # width of the prior around the pool mean (rating points)
GRID_MIN = 1100.0
GRID_MAX = 1900.0
GRID_STEP = 5.0
ANCHOR_MATCHES = 3      # first draws come from different buckets
CLOSEST_K = 5           # adaptive draws pick one of the K closest opponents
MAX_PER_TIER = 3        # at most this many opponents from one tier
MIN_POOL = 12           # smaller pools cannot give 10 varied opponents
POOL_STATUS = "Established"

# Coarse buckets as lower bounds (same edges as the tiers)
BUCKETS = (("Unten", float("-inf")), ("Mitte", 1500.0), ("Oben", 1600.0))


def grid():
    n = int(round((GRID_MAX - GRID_MIN) / GRID_STEP)) + 1
    return [GRID_MIN + i * GRID_STEP for i in range(n)]


def _index(rating, bounds):
    idx = 0
    for i, (_, lower) in enumerate(bounds):
        if rating >= lower:
            idx = i
    return idx


def tier_index(rating):
    """Index into TIERS for a plain rating (no hysteresis)."""
    return _index(rating, TIERS)


def bucket_index(rating):
    return _index(rating, BUCKETS)


def _g(rd):
    return 1.0 / math.sqrt(1.0 + 3.0 * (rd / GLICKO_SCALE) ** 2 / math.pi ** 2)


def win_probability(rating, opp_rating, opp_rd):
    """Glicko-2 expected score of `rating` against an opponent (RD of the opponent only)."""
    return 1.0 / (1.0 + math.exp(-_g(opp_rd) * (rating - opp_rating) / GLICKO_SCALE))


def build_pool(rows):
    """Established beys of a glicko_leaderboard.csv: list of dicts {bey, rating, rd, tier}."""
    pool = []
    for r in rows:
        if r.get("Status") == POOL_STATUS:
            pool.append({"bey": r["Bey"], "rating": float(r["Rating"]), "rd": float(r["RD"]), "tier": r["Tier"]})
    pool.sort(key=lambda p: p["bey"])
    return pool


def prior_mean(pool):
    return sum(p["rating"] for p in pool) / len(pool)


def posterior(results, mean, sd=PRIOR_SD):
    """Normalized posterior weights over grid().

    results: list of (opponent_rating, opponent_rd, score) with score 1, 0.5 or 0.
    """
    xs = grid()
    logw = [-0.5 * ((x - mean) / sd) ** 2 for x in xs]
    for opp_rating, opp_rd, score in results:
        for i, x in enumerate(xs):
            p = min(max(win_probability(x, opp_rating, opp_rd), 1e-9), 1 - 1e-9)
            logw[i] += score * math.log(p) + (1 - score) * math.log(1 - p)
    top = max(logw)
    w = [math.exp(v - top) for v in logw]
    total = sum(w)
    return [v / total for v in w]


def summarize(weights):
    """Expected rating, standard deviation, probability per tier and per bucket."""
    xs = grid()
    mean = sum(w * x for w, x in zip(weights, xs))
    sd = math.sqrt(sum(w * (x - mean) ** 2 for w, x in zip(weights, xs)))
    tiers = [0.0] * len(TIERS)
    buckets = [0.0] * len(BUCKETS)
    for w, x in zip(weights, xs):
        tiers[tier_index(x)] += w
        buckets[bucket_index(x)] += w
    return {"mean": mean, "sd": sd, "tiers": tiers, "buckets": buckets}


def history_results(history_rows, leaderboard, bey):
    """Results of `bey` in glicko_history rows against opponents found in `leaderboard` (bey -> row)."""
    out = []
    for r in history_rows:
        sa, sb = float(r["ScoreA"]), float(r["ScoreB"])
        if r["BeyA"] == bey:
            opp, score = r["BeyB"], 1.0 if sa > sb else 0.0 if sa < sb else 0.5
        elif r["BeyB"] == bey:
            opp, score = r["BeyA"], 1.0 if sb > sa else 0.0 if sb < sa else 0.5
        else:
            continue
        if opp in leaderboard:
            out.append({"opp": opp, "rating": float(leaderboard[opp]["Rating"]),
                        "rd": float(leaderboard[opp]["RD"]), "score": score})
    return out


def placement_candidates(leaderboard, registry_names=()):
    """Beys with fewer than MATCHES_TARGET matches (beys only in the registry count as 0), sorted by name."""
    names = list(leaderboard) + [n for n in registry_names if n not in leaderboard]
    out = []
    for name in names:
        matches = int(leaderboard[name]["Matches"]) if name in leaderboard else 0
        if matches < MATCHES_TARGET:
            out.append({"bey": name, "matches": matches})
    return sorted(out, key=lambda c: c["bey"])


def choose_opponent(pool, played, estimate, step, rand):
    """Draw the next opponent.

    played: names of opponents already faced; step: matches played so far;
    rand: callable returning a float in [0, 1). Returns a pool entry or None.
    """
    avail = [p for p in pool if p["bey"] not in played]
    if not avail:
        return None
    by_name = {p["bey"]: p for p in pool}
    faced = [by_name[n] for n in played if n in by_name]

    if step < ANCHOR_MATCHES:
        covered = {bucket_index(p["rating"]) for p in faced}
        open_buckets = [i for i in range(len(BUCKETS)) if i not in covered
                        and any(bucket_index(p["rating"]) == i for p in avail)]
        if open_buckets:
            b = open_buckets[min(int(rand() * len(open_buckets)), len(open_buckets) - 1)]
            cands = [p for p in avail if bucket_index(p["rating"]) == b]
            return cands[min(int(rand() * len(cands)), len(cands) - 1)]

    counts = {}
    for p in faced:
        counts[p["tier"]] = counts.get(p["tier"], 0) + 1
    allowed = [p for p in avail if counts.get(p["tier"], 0) < MAX_PER_TIER] or avail
    allowed.sort(key=lambda p: (abs(p["rating"] - estimate), p["bey"]))
    top = allowed[:CLOSEST_K]
    return top[min(int(rand() * len(top)), len(top) - 1)]


# --- Simulation ----------------------------------------------------------------
def simulate(pool, truths, rng, matches=MATCHES_TARGET, slope=1.0, prior_sd=PRIOR_SD):
    """Place simulated beys with known true ratings and report how often the placement is right.

    slope < 1 makes the simulated outcomes noisier than the model assumes.
    """
    mean0 = prior_mean(pool)
    hits = {"tier": 0, "tier_pm1": 0, "bucket": 0, "cover90": 0}
    sq_err = 0.0
    for true in truths:
        played, results = [], []
        est = mean0
        for step in range(matches):
            opp = choose_opponent(pool, played, est, step, rng.random)
            played.append(opp["bey"])
            p = win_probability(true, opp["rating"], opp["rd"])
            p = 1.0 / (1.0 + math.exp(-slope * math.log(p / (1 - p))))
            results.append((opp["rating"], opp["rd"], 1.0 if rng.random() < p else 0.0))
            est = summarize(posterior(results, mean0, prior_sd))["mean"]
        s = summarize(posterior(results, mean0, prior_sd))
        tier_hat = max(range(len(TIERS)), key=lambda i: s["tiers"][i])
        bucket_hat = max(range(len(BUCKETS)), key=lambda i: s["buckets"][i])
        hits["tier"] += tier_hat == tier_index(true)
        hits["tier_pm1"] += abs(tier_hat - tier_index(true)) <= 1
        hits["bucket"] += bucket_hat == bucket_index(true)
        hits["cover90"] += abs(s["mean"] - true) <= 1.645 * s["sd"]
        sq_err += (s["mean"] - true) ** 2
    n = len(truths)
    out = {k: v / n for k, v in hits.items()}
    out["rmse"] = math.sqrt(sq_err / n)
    return out


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    sims, seed, path = 400, 1, GLICKO_LEADERBOARD_CSV
    while argv:
        arg = argv.pop(0)
        if arg == "--sims":
            sims = int(argv.pop(0))
        elif arg == "--seed":
            seed = int(argv.pop(0))
        else:
            path = arg
    if not os.path.exists(path):
        print(f"Leaderboard not found: {path} (run update.py first)")
        return 1
    with open(path, newline="", encoding="utf-8") as fh:
        pool = build_pool(list(csv.DictReader(fh)))
    if len(pool) < MIN_POOL:
        print(f"Only {len(pool)} established beys, need {MIN_POOL}.")
        return 1
    rng = random.Random(seed)
    truths = [rng.choice(pool)["rating"] + rng.gauss(0, 25) for _ in range(sims)]
    print(f"Pool: {len(pool)} established beys, {sims} simulated placements of {MATCHES_TARGET} matches")
    for label, slope in (("Outcomes as modeled", 1.0), ("Outcomes noisier (slope 0.6)", 0.6)):
        r = simulate(pool, truths, rng, slope=slope)
        print(f"{label}: tier exact {r['tier']:.0%}, within one tier {r['tier_pm1']:.0%}, "
              f"bucket {r['bucket']:.0%}, rmse {r['rmse']:.0f} pts, 90% interval holds {r['cover90']:.0%}")
    base = sum(bucket_index(t) == 1 for t in truths) / len(truths)
    print(f"Without any match (always 'Mitte'): bucket {base:.0%}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
