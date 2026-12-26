"""Full Season 4 simulation run through the real processing pipeline."""

import csv
import os
import shutil
from collections import Counter

import pytest

from src.config.paths import SEASON_DIR
from src.season.season4_simulation import simulate_season4, write_csv
from src.season.season_processing import load_matches_with_elo, process_season
from src.season.tier_utils import parse_tier


@pytest.fixture(scope="module")
def sandbox(tmp_path_factory):
    """Copy of seasons.json (process_season writes into its data dir)."""
    d = tmp_path_factory.mktemp("s4sim")
    shutil.copy(os.path.join(SEASON_DIR, "seasons.json"), d / "seasons.json")
    return str(d)


@pytest.fixture(scope="module")
def csv_path(sandbox, tmp_path_factory):
    path = str(tmp_path_factory.mktemp("out") / "matches.csv")
    write_csv(simulate_season4(sandbox), path)
    return path


def test_parse_tier():
    assert parse_tier("2") == 2
    assert parse_tier(" A ") == "A"
    assert parse_tier("final") == "final"
    assert parse_tier("") is None
    assert parse_tier(None) is None


def test_simulation_match_counts(csv_path):
    with open(csv_path, encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    counts = Counter((r["MatchType"], r["Tier"]) for r in rows)
    for tier in "123":
        assert counts[("season", tier)] == 40
    for group in "ABCD":
        assert counts[("challenge_group", group)] == 9
    assert counts[("challenge_final", "final")] == 12
    assert counts[("relegation", "")] == 2
    assert len(rows) == 177
    dates = [r["Date"] for r in rows]
    assert dates == sorted(dates)


def test_simulation_is_deterministic(sandbox):
    assert simulate_season4(sandbox, seed=7) == simulate_season4(sandbox, seed=7)


def test_loader_accepts_challenge_league_tiers(csv_path):
    matches = load_matches_with_elo(csv_path, "/nonexistent/leaderboard.csv")
    tiers = {m["tier"] for m in matches}
    assert {"A", "B", "C", "D", "final"} <= tiers


def test_full_season_through_pipeline(csv_path, sandbox):
    matches = load_matches_with_elo(csv_path, "/nonexistent/leaderboard.csv")
    archive = process_season("S4", matches, [], sandbox)

    for tier in (1, 2, 3):
        assert len(archive["league_tables"][str(tier)]) == 8
        assert all(e["matches"] == 10 for e in archive["league_tables"][str(tier)])

    cl = archive["challenge_league"]
    assert len(cl["group_qualifiers"]) == 8
    assert len(cl["final_swiss"]) == 8
    assert len(cl["promoted_to_tier3"]) == 5
    assert len(cl["returned_to_pool"]) == 19

    pr = archive["promotion_relegation"]
    assert len(pr["relegation_matches"]) == 2
    assert all(m.get("score_higher") is not None for m in pr["relegation_matches"])
    cl_promoted = [p["bey"] for p in pr["automatic_promotion"] if p["from_tier"] == "CL"]
    assert cl_promoted == cl["promoted_to_tier3"]

    cup = archive["season_cup_qualifiers"]
    assert len(cup["qualified"]) == 8
    assert cup["qualified"][-1]["bey"] == cl["promoted_to_tier3"][0]
    assert cup["qualified"][-1]["source"] == "challenge_league"
