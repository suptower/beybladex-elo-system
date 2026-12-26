"""
Simulate a complete Season 4 and write it as a matches CSV.

The simulation uses the real Season 4 setup from ``seasons.json`` (tier
assignments and Challenge League draw) and plays the whole season with
random results weighted by the start ELO:

- Tiers I-III: 7 round-robin matchdays (28 matches) + 3 Swiss matchdays (12)
- Challenge League: 4 groups of 6 (3 Swiss rounds, 9 matches per group) and a
  Final Swiss of the 8 group qualifiers (3 rounds, 12 matches)
- Relegation playoffs as defined by ``get_promotion_relegation``
- Season Cup with the qualifiers from ``build_cup_qualifiers`` (8 beys)

It never touches the real data: the output path is mandatory.

Usage:
    python3 -m src.season.season4_simulation --out /tmp/s4_sim/matches.csv
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import os
import random
from datetime import date, timedelta
from typing import Dict, List, Optional, Tuple

from src.season.challenge_league import process_challenge_league
from src.season.season_manager import get_league_table, get_promotion_relegation
from src.season.season_processing import build_cup_qualifiers

FIELDS = ["MatchID", "Date", "BeyA", "BeyB", "ScoreA", "ScoreB",
          "MatchType", "SeasonID", "Tier", "Matchday", "arena"]
SEASON_ID = "S4"
WIN_SCORE = 4


class _Sim:
    def __init__(self, seed: int, start: date, first_id: int):
        self.rng = random.Random(seed)
        self.day = start
        self.next_id = first_id
        self.rows: List[Dict] = []

    def play(self, a: str, b: str, ratings: Dict[str, float], match_type: str,
             tier: str = "", matchday: str = "") -> Tuple[str, str]:
        p_a = 1.0 / (1.0 + math.pow(10.0, (ratings.get(b, 1000) - ratings.get(a, 1000)) / 400.0))
        a_wins = self.rng.random() < p_a
        loser_score = self.rng.choice([0, 1, 2, 3])
        score_a, score_b = (WIN_SCORE, loser_score) if a_wins else (loser_score, WIN_SCORE)
        self.rows.append({
            "MatchID": f"M{self.next_id:04d}",
            "Date": self.day.isoformat(),
            "BeyA": a, "BeyB": b,
            "ScoreA": score_a, "ScoreB": score_b,
            "MatchType": match_type, "SeasonID": SEASON_ID,
            "Tier": tier, "Matchday": matchday, "arena": "Xtreme",
        })
        self.next_id += 1
        return (a, b) if a_wins else (b, a)

    def advance(self, days: int = 7) -> None:
        self.day += timedelta(days=days)


def _round_robin_rounds(beys: List[str]) -> List[List[Tuple[str, str]]]:
    """Circle method: n-1 rounds with n/2 matches each."""
    teams = list(beys)
    n = len(teams)
    rounds = []
    for _ in range(n - 1):
        rounds.append([(teams[i], teams[n - 1 - i]) for i in range(n // 2)])
        teams = [teams[0]] + [teams[-1]] + teams[1:-1]
    return rounds


def _swiss_pairs(order: List[str], first_round: bool,
                 wins: Dict[str, int], diff: Dict[str, int]) -> List[Tuple[str, str]]:
    """Round 1: 1v2, 3v4 ... Later rounds: pair neighbours by wins, then diff."""
    if not first_round:
        order = sorted(order, key=lambda b: (-wins[b], -diff[b], order.index(b)))
    return [(order[i], order[i + 1]) for i in range(0, len(order) - 1, 2)]


def _play_swiss(sim: _Sim, order: List[str], rounds: int, ratings: Dict[str, float],
                match_type: str, tier: str, first_matchday: int, matchday_offset: int = 0,
                allow_rematch: bool = True) -> None:
    wins = {b: 0 for b in order}
    diff = {b: 0 for b in order}
    for r in range(rounds):
        pairs = _swiss_pairs(order, r == 0, wins, diff)
        for a, b in pairs:
            w, l = sim.play(a, b, ratings, match_type, tier, str(first_matchday + r - matchday_offset))     # noqa: E741
            wins[w] += 1
            row = sim.rows[-1]
            margin = abs(int(row["ScoreA"]) - int(row["ScoreB"]))
            diff[w] += margin
            diff[l] -= margin
        sim.advance()


def _play_group_swiss(sim: _Sim, beys: List[str], rounds: int, ratings: Dict[str, float],
                      tier: str) -> None:
    """Swiss inside a CL group of 6: avoid rematches where possible."""
    wins = {b: 0 for b in beys}
    diff = {b: 0 for b in beys}
    met = set()
    for r in range(rounds):
        order = list(beys) if r == 0 else sorted(
            beys, key=lambda b: (-wins[b], -diff[b], beys.index(b)))
        pairs, free = [], list(order)
        while free:
            a = free.pop(0)
            partner = next((x for x in free if frozenset((a, x)) not in met), free[0])
            free.remove(partner)
            pairs.append((a, partner))
        for a, b in pairs:
            met.add(frozenset((a, b)))
            w, l = sim.play(a, b, ratings, "challenge_group", tier, str(r + 1))     # noqa: E741
            margin = abs(int(sim.rows[-1]["ScoreA"]) - int(sim.rows[-1]["ScoreB"]))
            wins[w] += 1
            diff[w] += margin
            diff[l] -= margin
        sim.advance()


def simulate_season4(data_dir: str, seed: int = 4, start: date = date(2027, 1, 10),
                     first_match_id: int = 1000) -> List[Dict]:
    with open(os.path.join(data_dir, "seasons.json"), encoding="utf-8") as f:
        s4 = json.load(f)[SEASON_ID]

    ratings: Dict[str, float] = {}
    tiers: Dict[int, List[str]] = {1: [], 2: [], 3: []}
    for bey, info in s4["tier_assignments"].items():
        tiers[int(info["tier"])].append(bey)
        ratings[bey] = float(info.get("start_elo", 1000))
    groups = s4["challenge_league"]["groups"]
    for g in groups.values():
        for entry in g:
            ratings.setdefault(entry["bey"], float(entry.get("elo", 1000)))

    sim = _Sim(seed, start, first_match_id)

    # --- Tiers: round robin (matchdays 1-7) then Swiss (8-10) ---------------
    for t in (1, 2, 3):
        sim.day = start
        beys = tiers[t]
        wins = {b: 0 for b in beys}
        diff = {b: 0 for b in beys}
        for md, pairs in enumerate(_round_robin_rounds(beys), start=1):
            for a, b in pairs:
                w, l = sim.play(a, b, ratings, "season", str(t), str(md))       # noqa: E741
                m = abs(int(sim.rows[-1]["ScoreA"]) - int(sim.rows[-1]["ScoreB"]))
                wins[w] += 1
                diff[w] += m
                diff[l] -= m
            sim.advance()
        order = sorted(beys, key=lambda b: (-wins[b], -diff[b], beys.index(b)))
        for r in range(3):
            pairs = _swiss_pairs(order, r == 0, wins, diff)
            for a, b in pairs:
                w, l = sim.play(a, b, ratings, "season", str(t), str(8 + r))        # noqa: E741
                m = abs(int(sim.rows[-1]["ScoreA"]) - int(sim.rows[-1]["ScoreB"]))
                wins[w] += 1
                diff[w] += m
                diff[l] -= m
            sim.advance()
            order = sorted(beys, key=lambda b: (-wins[b], -diff[b], order.index(b)))

    # --- Challenge League ----------------------------------------------------
    sim.day = start
    for g_name in ("A", "B", "C", "D"):
        sim.day = start
        _play_group_swiss(sim, [e["bey"] for e in groups[g_name]], 3, ratings, g_name)
    sim.day = start + timedelta(days=21)

    matches = _as_matches(sim.rows)
    cl = process_challenge_league(matches, SEASON_ID, groups=groups)
    qualifiers = list(cl["group_qualifiers"])
    sim.advance(7)
    _play_swiss(sim, qualifiers, 3, ratings, "challenge_final", "final", 1)

    # --- Relegation playoffs ---------------------------------------------------
    matches = _as_matches(sim.rows)
    tables = {t: get_league_table(matches, t, SEASON_ID) for t in (1, 2, 3)}
    cl = process_challenge_league(matches, SEASON_ID, groups=groups)
    pr = get_promotion_relegation(s4, tables, challenge_league_data=cl)
    sim.advance(7)
    for playoff in pr.get("relegation_matches", []):
        sim.play(playoff["higher_bey"], playoff["lower_bey"], ratings, "relegation")

    # --- Season Cup ----------------------------------------------------------------
    matches = _as_matches(sim.rows)
    tables = {t: get_league_table(matches, t, SEASON_ID) for t in (1, 2, 3)}
    cl = process_challenge_league(matches, SEASON_ID, groups=groups)
    cup = build_cup_qualifiers(SEASON_ID, tables, cl)
    seeds = [q["bey"] for q in sorted(cup["qualified"], key=lambda q: q["seed"])]
    sim.advance(14)
    pairs = [(seeds[0], seeds[7]), (seeds[3], seeds[4]), (seeds[1], seeds[6]), (seeds[2], seeds[5])]
    winners = [sim.play(a, b, ratings, "season_cup_quarter")[0] for a, b in pairs]
    sim.advance(1)
    finalists = [sim.play(winners[0], winners[1], ratings, "season_cup_semi")[0],
                 sim.play(winners[2], winners[3], ratings, "season_cup_semi")[0]]
    sim.advance(1)
    sim.play(finalists[0], finalists[1], ratings, "season_cup_final")
    return _chronological(sim.rows, first_match_id)


def _chronological(rows: List[Dict], first_id: int) -> List[Dict]:
    """Sort by date (stable) and renumber, as the data validation expects."""
    ordered = sorted(rows, key=lambda r: r["Date"])
    for i, row in enumerate(ordered):
        row["MatchID"] = f"M{first_id + i:04d}"
    return ordered


def _as_matches(rows: List[Dict]) -> List[Dict]:
    """Rows -> the dict shape used by load_matches_with_elo."""
    out = []
    for r in rows:
        tier = r["Tier"]
        out.append({
            "match_id": r["MatchID"], "date": r["Date"],
            "bey_a": r["BeyA"], "bey_b": r["BeyB"],
            "score_a": int(r["ScoreA"]), "score_b": int(r["ScoreB"]),
            "match_type": r["MatchType"], "season_id": r["SeasonID"],
            "tier": int(tier) if tier.isdigit() else (tier or None),
            "matchday": int(r["Matchday"]) if r["Matchday"] else None,
            "elo_a": 1000, "elo_b": 1000,
        })
    return out


def write_csv(rows: List[Dict], path: str) -> None:
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)


def main(argv: Optional[List[str]] = None) -> None:
    parser = argparse.ArgumentParser(description="Simulate a full Season 4 into a matches CSV")
    parser.add_argument("--out", required=True, help="Output CSV (never the real matches.csv)")
    parser.add_argument("--data-dir", required=True, help="Directory with seasons.json")
    parser.add_argument("--seed", type=int, default=4)
    args = parser.parse_args(argv)
    rows = simulate_season4(args.data_dir, seed=args.seed)
    write_csv(rows, args.out)
    print(f"{len(rows)} matches written to {args.out}")


if __name__ == "__main__":
    main()
