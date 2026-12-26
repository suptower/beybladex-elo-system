"""
Season Processing Module

This module processes season data and generates season-specific outputs including:
- Season league tables for all tiers
- Promotion/relegation summaries
- Season archives with complete historical data
- Season Cup brackets and results
- Integration with existing ELO and statistics

This module is designed to be called from update.py pipeline.

Usage:
    python season_processing.py
    python season_processing.py --season S1
    python season_processing.py --all
"""

import csv
import json
import os
import argparse
import sys
import warnings
from typing import Dict, List, Optional, Union

# Add parent directory to path for imports
sys.path.insert(0, os.path.dirname(__file__))

from season_cup import (   # noqa: E402
    get_challenge_league_winner,
    get_qualified_beys,
    load_season_cup_data,
    export_bracket_for_display
)
from season_manager import (   # noqa: E402
    get_league_table,
    get_promotion_relegation,
    generate_season_archive,
    load_season_data,
    save_season_data,
    get_season_format,
)
from challenge_league import (   # noqa: E402
    process_challenge_league,
)
from table_snapshots import (   # noqa: E402
    generate_all_table_snapshots
)

import os as _os   # noqa: E402
_root = _os.path.dirname(
    _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__))))
if _root not in sys.path:
    sys.path.insert(0, _root)
del _os, _root
from src.config.paths import MATCHES_CSV, ROUNDS_CSV, SEASON_DATA_JSON, SEASON_DIR, LEADERBOARD_CSV, FIXTURES_CSV   # noqa: E402 E501
from src.season.challonge_fixtures import make_fixture_id  # noqa: E402
from src.season.tier_utils import parse_tier  # noqa: E402

# Default paths
DEFAULT_DATA_DIR = SEASON_DIR
DEFAULT_MATCHES_FILE = MATCHES_CSV
DEFAULT_ROUNDS_FILE = ROUNDS_CSV
DEFAULT_FIXTURES_FILE = FIXTURES_CSV
DEFAULT_LEADERBOARD_FILE = LEADERBOARD_CSV
DEFAULT_OUTPUT_FILE = SEASON_DATA_JSON

# Colors for output
RESET = "\033[0m"
BOLD = "\033[1m"
GREEN = "\033[32m"
YELLOW = "\033[33m"
CYAN = "\033[36m"


def load_matches_with_elo(matches_file: str = DEFAULT_MATCHES_FILE,
                          leaderboard_file: str = DEFAULT_LEADERBOARD_FILE) -> List[Dict]:
    """
    Load matches from CSV and enrich with current ELO data.

    Args:
        matches_file: Path to matches.csv
        leaderboard_file: Path to leaderboard.csv with current ELO

    Returns:
        List of match dictionaries with ELO data
    """
    # Load current ELO ratings
    elo_ratings = {}
    if os.path.exists(leaderboard_file):
        with open(leaderboard_file, "r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                bey = row.get("Bey")
                elo = float(row.get("Elo", 1000))
                elo_ratings[bey] = elo

    # Load matches
    matches = []
    with open(matches_file, "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            match = {
                "match_id": row.get("MatchID", ""),
                "date": row.get("Date", ""),
                "bey_a": row.get("BeyA", ""),
                "bey_b": row.get("BeyB", ""),
                "score_a": int(row.get("ScoreA", 0)),
                "score_b": int(row.get("ScoreB", 0)),
                "match_type": row.get("MatchType", "exhibition"),
                "season_id": row.get("SeasonID", ""),
                "tier": parse_tier(row.get("Tier")),
                "matchday": int(row.get("Matchday", 0)) if row.get("Matchday") else None,
                "elo_a": elo_ratings.get(row.get("BeyA", ""), 1000),
                "elo_b": elo_ratings.get(row.get("BeyB", ""), 1000)
            }
            matches.append(match)

    return matches


def load_rounds_data(rounds_file: str = DEFAULT_ROUNDS_FILE) -> Dict[str, List[Dict]]:
    """
    Load rounds data from CSV and return a mapping of match_id to rounds.

    Args:
        rounds_file: Path to rounds.csv

    Returns:
        Dict mapping match_id -> list of round dicts with keys
        ``round_number``, ``winner``, ``finish_type``, ``points_awarded``.
    """
    rounds: Dict[str, List[Dict]] = {}
    if not os.path.exists(rounds_file):
        return rounds
    with open(rounds_file, "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            match_id = row.get("match_id", "")
            if not match_id:
                continue
            rounds.setdefault(match_id, []).append({
                "round_number": int(row.get("round_number", 0)),
                "winner": row.get("winner", ""),
                "finish_type": row.get("finish_type", ""),
                "points_awarded": int(row.get("points_awarded", 0)),
            })
    return rounds


def load_fixtures(fixtures_file: str = DEFAULT_FIXTURES_FILE) -> List[Dict]:
    """
    Load upcoming fixtures from fixtures.csv.

    Args:
        fixtures_file: Path to fixtures CSV file

    Returns:
        List of fixture dictionaries
    """
    if not os.path.exists(fixtures_file):
        return []

    fixtures = []
    with open(fixtures_file, "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            fixture = {
                "fixture_id": row.get("FixtureID", ""),
                "date": row.get("Date", ""),
                "bey_a": row.get("BeyA", ""),
                "bey_b": row.get("BeyB", ""),
                "match_type": row.get("MatchType", "season").lower(),
                "season_id": row.get("SeasonID", ""),
                "tier": (int(row["Tier"]) if str(row.get("Tier", "")).strip().isdigit()
                         else (row.get("Tier") or None)),
                "matchday": int(row["Matchday"]) if row.get("Matchday") else None,
                "status": "scheduled"  # Mark as scheduled
            }
            fixtures.append(fixture)

    return fixtures


def filter_unplayed_fixtures(fixtures: List[Dict], matches: List[Dict],
                             season_id: str) -> List[Dict]:
    """
    Filter fixtures to only those that have not yet been played.

    Args:
        fixtures: List of fixture dictionaries for a season.
        matches: List of completed match dictionaries for the same season.
        season_id: Season identifier for fixture ID generation.

    Returns:
        Filtered list of fixtures with played matches removed. Matches with
        combined scores of zero are treated as unplayed and remain scheduled.
    """
    if not fixtures or not matches:
        return fixtures

    def parse_score(value: Optional[Union[int, str]]) -> int:
        if value in (None, ""):
            return 0
        try:
            return int(value)
        except (TypeError, ValueError):
            warnings.warn(
                f"Invalid score '{value}' in season fixtures; treating as 0",
                RuntimeWarning,
            )
            return 0

    played_fixture_ids = set()
    meetings: Dict[tuple, int] = {}
    for match in matches:
        score_a = parse_score(match.get("score_a"))
        score_b = parse_score(match.get("score_b"))
        if score_a + score_b == 0:
            # Skip matches with zero scores - treated as unplayed/scheduled.
            continue

        bey_a = match.get("bey_a", "").strip()
        bey_b = match.get("bey_b", "").strip()
        tier = match.get("tier")
        if not bey_a or not bey_b or not tier:
            continue

        # Swiss rematches: the n-th played meeting of a pair consumes the n-th fixture ID
        key = (str(tier), tuple(sorted([bey_a, bey_b])))
        meetings[key] = meetings.get(key, 0) + 1
        played_fixture_ids.add(
            make_fixture_id(bey_a, bey_b, season_id, int(tier), occurrence=meetings[key])
        )

    if not played_fixture_ids:
        return fixtures

    return [
        fixture for fixture in fixtures
        if fixture.get("fixture_id") not in played_fixture_ids
    ]


def get_active_seasons(matches: List[Dict]) -> List[str]:
    """
    Get list of all season IDs from matches.

    Args:
        matches: List of match dictionaries

    Returns:
        List of unique season IDs
    """
    season_ids = set()
    for match in matches:
        season_id = match.get("season_id")
        if season_id and match.get("match_type") in ["season", "relegation", "season_cup"]:
            season_ids.add(season_id)

    return sorted(list(season_ids))


def get_initial_tier_assignments(season_id: str, data_dir: str) -> Dict:
    """
    Load initial tier assignments from seasons.json.

    Args:
        season_id: Season identifier
        data_dir: Data directory

    Returns:
        Dictionary mapping tier number to list of bey dictionaries
    """
    seasons_file = os.path.join(data_dir, "seasons.json")
    if not os.path.exists(seasons_file):
        return {}

    with open(seasons_file, "r", encoding="utf-8") as f:
        seasons_data = json.load(f)

    season_data = seasons_data.get(season_id)
    if not season_data:
        return {}

    tier_assignments = season_data.get("tier_assignments", {})
    if not tier_assignments:
        return {}

    # Organize by tier
    tiers = {1: [], 2: [], 3: [], 4: []}
    for bey, data in tier_assignments.items():
        tier = data.get("tier")
        if tier in tiers:
            tiers[tier].append({
                "bey": bey,
                "elo": data.get("start_elo") or 1000
            })

    # Sort each tier by ELO descending (fall back to 0 if ELO is None)
    for tier in tiers:
        tiers[tier].sort(key=lambda x: -(x["elo"] or 0))

    return tiers


def create_initial_league_table(tier_beys: List[Dict]) -> List[Dict]:
    """
    Create an initial league table with all zeros for stats.

    Args:
        tier_beys: List of bey dictionaries with bey name and elo

    Returns:
        Initial league table with all stats at zero
    """
    table = []
    for i, bey_data in enumerate(tier_beys, 1):
        table.append({
            "position": i,
            "bey": bey_data["bey"],
            "matches": 0,
            "wins": 0,
            "losses": 0,
            "season_points": 0,
            "points_for": 0,
            "points_against": 0,
            "point_diff": 0,
            "elo": bey_data["elo"],
            "rw": 0,
            "rl": 0,
            "ppr": 0.0,
            "ppw": 0.0,
        })
    return table


def organize_fixtures_by_matchday(fixtures: List[Dict]) -> Dict:
    """
    Organize fixtures by matchday.

    Args:
        fixtures: List of fixture dictionaries

    Returns:
        Dictionary mapping matchday to list of fixtures
    """
    by_matchday = {}
    for fixture in fixtures:
        matchday = fixture.get("matchday")
        if matchday:
            if matchday not in by_matchday:
                by_matchday[matchday] = []
            by_matchday[matchday].append(fixture)

    return by_matchday


def organize_fixtures_by_tier(fixtures: List[Dict]) -> Dict:
    """
    Organize fixtures by tier.

    Args:
        fixtures: List of fixture dictionaries

    Returns:
        Dictionary mapping tier to list of fixtures
    """
    by_tier = {}
    for fixture in fixtures:
        tier = fixture.get("tier")
        if tier:
            if tier not in by_tier:
                by_tier[tier] = []
            by_tier[tier].append(fixture)

    return by_tier


def refresh_qualification_pool(
        season_id: str,
        data_dir: str = DEFAULT_DATA_DIR) -> List[Dict]:
    """
    Refresh the qualification pool stored in seasons.json.

    For the given season this will:
    - Update the ELO of every existing pool member to their current value
      from leaderboard.csv.
    - Add any beys that appear in the leaderboard but are not yet assigned to
      a tier and are not already in the qualification pool.
    - Sort the pool by ELO descending.
    - Write the updated entry back to seasons.json.

    Args:
        season_id: Season identifier (e.g. "S1")
        data_dir: Data directory containing leaderboard.csv and seasons.json

    Returns:
        The refreshed qualification pool list, or an empty list if the season
        or leaderboard cannot be found.
    """
    cand_lead = os.path.join(data_dir, "leaderboard.csv")
    if os.path.exists(cand_lead):
        leaderboard_file = cand_lead
    elif data_dir == DEFAULT_DATA_DIR and os.path.exists(LEADERBOARD_CSV):
        leaderboard_file = LEADERBOARD_CSV
    else:
        leaderboard_file = cand_lead

    # Load current ELOs from leaderboard.
    # Canonical column names are "Name" (bey name) and "ELO" (rating).
    # "Bey" / "Elo" are accepted as legacy fallbacks.
    current_elos: Dict[str, float] = {}
    if os.path.exists(leaderboard_file):
        with open(leaderboard_file, "r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                bey = row.get("Name") or row.get("Bey") or ""
                if not bey:
                    continue
                raw_elo = row.get("ELO") or row.get("Elo")
                if raw_elo is None or raw_elo == "":
                    print(f"{YELLOW}  Warning: missing ELO for '{bey}' in leaderboard; defaulting to 1000{RESET}")
                    current_elos[bey] = 1000.0
                else:
                    try:
                        current_elos[bey] = float(raw_elo)
                    except (ValueError, TypeError):
                        print(f"{YELLOW}  Warning: invalid ELO '{raw_elo}' for '{bey}'; defaulting to 1000{RESET}")
                        current_elos[bey] = 1000.0

    if not current_elos:
        return []

    season_data = load_season_data(season_id, data_dir)
    if not season_data:
        return []

    tier_assignments: Dict = season_data.get("tier_assignments", {})
    pool: List[Dict] = season_data.get("qualification_pool", [])

    # Build the set of beys already tracked in tiers or current pool
    tracked_beys = set(tier_assignments.keys()) | {entry["bey"] for entry in pool}

    # Update ELOs for existing pool members
    for entry in pool:
        if entry["bey"] in current_elos:
            entry["elo"] = current_elos[entry["bey"]]

    # Add new beys that are not yet tracked anywhere in the season
    for bey, elo in current_elos.items():
        if bey not in tracked_beys:
            pool.append({"bey": bey, "elo": elo})

    # Sort descending by ELO
    pool.sort(key=lambda x: -x["elo"])

    # Persist updated pool back to seasons.json
    season_data["qualification_pool"] = pool
    save_season_data(season_data, data_dir)

    return pool


def process_season(season_id: str, matches: List[Dict], fixtures: List[Dict],
                   data_dir: str = DEFAULT_DATA_DIR,
                   rounds_data: Optional[Dict[str, List[Dict]]] = None) -> Dict:
    """
    Process all data for a specific season including fixtures.

    Args:
        season_id: Season identifier
        matches: List of all completed matches
        fixtures: List of all scheduled fixtures
        data_dir: Data directory
        rounds_data: Optional mapping of match_id to list of round dicts used
            to compute per-entry rw/rl statistics.

    Returns:
        Complete season data dictionary
    """
    print(f"{CYAN}Processing Season {season_id}...{RESET}")

    # Filter matches for this season
    season_matches = [
        m for m in matches
        if m.get("season_id") == season_id and m.get("match_type") == "season"
    ]

    # Filter fixtures for this season
    season_fixtures = [
        f for f in fixtures
        if f.get("season_id") == season_id and f.get("match_type") == "season"
    ]

    # Exclude fixtures that have already been played
    season_fixtures = filter_unplayed_fixtures(
        season_fixtures, season_matches, season_id
    )

    # Get initial tier assignments
    initial_tiers = get_initial_tier_assignments(season_id, data_dir)

    if not season_matches and not initial_tiers and not season_fixtures:
        print(f"{YELLOW}  No season data found for {season_id}{RESET}")
        return None

    # Get format config for this season
    season_format = get_season_format(season_id)
    tiers_count = season_format.get("tiers", 4)

    # Generate league tables for all tiers
    league_tables = {}
    for tier in range(1, tiers_count + 1):
        if season_matches:
            # Use actual match data
            table = get_league_table(matches, tier, season_id, rounds_data=rounds_data)
        elif tier in initial_tiers and initial_tiers[tier]:
            # Use initial assignments with zero stats
            table = create_initial_league_table(initial_tiers[tier])
        else:
            table = None

        if table:
            league_tables[tier] = table
            print(f"{GREEN}  Tier {tier}: {len(table)} teams{RESET}")

    if not league_tables:
        print(f"{YELLOW}  No league tables generated for {season_id}{RESET}")
        return None

    # Generate table snapshots for matchday-by-matchday view
    if season_matches:
        try:
            generate_all_table_snapshots(matches, season_id, data_dir, rounds_data=rounds_data)
            print(f"{GREEN}  Table snapshots generated{RESET}")
        except Exception as e:
            print(f"{YELLOW}  Warning: Could not generate table snapshots: {e}{RESET}")

    # Refresh qualification pool: update ELOs and add any new beys
    refreshed_pool = refresh_qualification_pool(season_id, data_dir)
    if refreshed_pool:
        print(f"{GREEN}  Qualification Pool refreshed: {len(refreshed_pool)} Beys{RESET}")

    # Load season data for additional info
    season_data = load_season_data(season_id, data_dir) or {}

    # Process Challenge League for Season 4+
    challenge_league_result = None
    if "challenge_league" in season_format or "challenge_league" in season_data:
        cl_cfg = season_data.get("challenge_league", {})
        cl_groups = cl_cfg.get("groups") if isinstance(cl_cfg, dict) else None
        pool_elos = {entry["bey"]: entry["elo"] for entry in refreshed_pool} if refreshed_pool else {}

        # Update ELOs in cl_groups with latest pool ELOs if available
        if cl_groups and isinstance(cl_groups, dict) and pool_elos:
            for g_name, g_beys in cl_groups.items():
                for b_entry in g_beys:
                    if isinstance(b_entry, dict) and b_entry.get("bey") in pool_elos:
                        b_entry["elo"] = pool_elos[b_entry["bey"]]
            season_data["challenge_league"]["groups"] = cl_groups
            save_season_data(season_data, data_dir)

        challenge_league_result = process_challenge_league(
            matches, season_id, groups=cl_groups, rounds_data=rounds_data, elo_lookup=pool_elos
        )
        if challenge_league_result and challenge_league_result.get("promoted_to_tier3"):
            prom_count = len(challenge_league_result.get("promoted_to_tier3", []))
            print(f"  Challenge League: {prom_count} promoted to Tier III")

    # Determine promotion/relegation (only if matches played)
    promotion_relegation = None
    final_swiss_matches_played = bool(
        challenge_league_result
        and any(entry.get("matches", 0) > 0 for entry in (challenge_league_result.get("final_swiss") or []))
    )
    if season_matches or final_swiss_matches_played:
        promotion_relegation = get_promotion_relegation(
            season_data,
            league_tables,
            challenge_league_data=challenge_league_result if final_swiss_matches_played else None
        )
        print(f"  Promotions: {len(promotion_relegation['automatic_promotion'])}")
        print(f"  Relegations: {len(promotion_relegation['automatic_relegation'])}")
        print(f"  Relegation matches: {len(promotion_relegation['relegation_matches'])}")

    # Check for Season Cup data
    cup_bracket = load_season_cup_data(season_id, data_dir)
    cup_display = None
    if cup_bracket:
        cup_display = export_bracket_for_display(cup_bracket)
        print("  Season Cup: Found bracket data")

    # Generate season archive
    archive = generate_season_archive(
        season_id, matches, league_tables, promotion_relegation, data_dir
    )

    # Add Challenge League data if available
    if challenge_league_result:
        cl_data = dict(season_data.get("challenge_league", {}))
        cl_data.update(challenge_league_result)
        if cl_groups:
            cl_data["groups"] = cl_groups
        archive["challenge_league"] = cl_data

    # Add Season Cup data if available
    if cup_display:
        archive["season_cup"] = cup_display

    # Season Cup qualification (formats that define the cup slots, Season 4+)
    cup_qualifiers = build_cup_qualifiers(season_id, league_tables, challenge_league_result)
    if cup_qualifiers:
        archive["season_cup_qualifiers"] = cup_qualifiers
        print(f"  Season Cup qualifiers: {len(cup_qualifiers['qualified'])}/{cup_qualifiers['participants']}")

    # Add fixtures data
    if season_fixtures:
        archive["fixtures"] = {
            "upcoming_matches": season_fixtures,
            "total_fixtures": len(season_fixtures),
            "fixtures_by_matchday": organize_fixtures_by_matchday(season_fixtures),
            "fixtures_by_tier": organize_fixtures_by_tier(season_fixtures)
        }
        print(f"  Upcoming fixtures: {len(season_fixtures)}")

    # Add qualification pool if available
    if "qualification_pool" in season_data:
        archive["qualification_pool"] = season_data["qualification_pool"]
        print(f"  Qualification Pool: {len(season_data['qualification_pool'])} Beys")

    return archive


def build_cup_qualifiers(
    season_id: str,
    league_tables: Dict[int, List[Dict]],
    challenge_league_result: Optional[Dict],
) -> Optional[Dict]:
    """
    Season Cup qualifiers from the current standings (Season 4+ formats only).

    The list follows the seeding order. provisional is True until all slots are
    filled, i.e. while the Challenge League winner is not known yet. Standings can
    still change before the end of the season, so the data always reflects the
    current tables.

    Returns:
        None for seasons whose format does not define Season Cup slots.
    """
    cup_format = get_season_format(season_id).get("season_cup")
    if not cup_format:
        return None

    winner = get_challenge_league_winner(challenge_league_result)
    qualified = get_qualified_beys(league_tables, season_id, winner)
    participants = cup_format["participants"]
    # Slot counts are the same for every season of this format, so a table that has
    # not been played yet still lists its (zero-point) leaders. Treat those as provisional.
    played = any(
        entry.get("matches", 0) > 0
        for table in league_tables.values() for entry in table
    )
    return {
        "participants": participants,
        "slots": {
            **{str(tier): slots for tier, slots in cup_format["tier_slots"].items()},
            "challenge_league": cup_format.get("challenge_league_slots", 0),
        },
        "qualified": qualified,
        "provisional": not (winner and len(qualified) == participants) or not played,
    }


def get_all_seasons(matches: List[Dict], data_dir: str) -> List[str]:
    """
    Get list of all season IDs from both matches and seasons.json.

    Args:
        matches: List of match dictionaries
        data_dir: Data directory

    Returns:
        List of unique season IDs
    """
    season_ids = set()

    # Get seasons from matches
    for match in matches:
        season_id = match.get("season_id")
        if season_id and match.get("match_type") in ["season", "relegation", "season_cup"]:
            season_ids.add(season_id)

    # Get seasons from seasons.json
    seasons_file = os.path.join(data_dir, "seasons.json")
    if os.path.exists(seasons_file):
        with open(seasons_file, "r", encoding="utf-8") as f:
            seasons_data = json.load(f)
            season_ids.update(seasons_data.keys())

    return sorted(list(season_ids))


def process_all_seasons(matches: List[Dict], fixtures: List[Dict],
                        data_dir: str = DEFAULT_DATA_DIR,
                        rounds_data: Optional[Dict[str, List[Dict]]] = None) -> Dict:
    """
    Process all seasons and generate comprehensive season data.

    Args:
        matches: List of all completed matches
        fixtures: List of all scheduled fixtures
        data_dir: Data directory
        rounds_data: Optional mapping of match_id to rounds for rw/rl stats.

    Returns:
        Dictionary with all season data
    """
    all_seasons = get_all_seasons(matches, data_dir)

    if not all_seasons:
        print(f"{YELLOW}No seasons found{RESET}")
        return {"seasons": {}}

    print(f"{BOLD}{CYAN}Found {len(all_seasons)} season(s): {', '.join(all_seasons)}{RESET}")

    all_season_data = {"seasons": {}}

    for season_id in all_seasons:
        season_data = process_season(season_id, matches, fixtures, data_dir, rounds_data=rounds_data)
        if season_data:
            all_season_data["seasons"][season_id] = season_data

    return all_season_data


def save_season_output(data: Dict, output_file: str = DEFAULT_OUTPUT_FILE) -> None:
    """
    Save processed season data to JSON file.

    Args:
        data: Season data dictionary
        output_file: Output file path
    """
    os.makedirs(os.path.dirname(output_file), exist_ok=True)

    with open(output_file, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

    print(f"{GREEN}Saved season data to {output_file}{RESET}")


def generate_season_summary(data: Dict) -> None:
    """
    Print a summary of processed season data.

    Args:
        data: Season data dictionary
    """
    seasons = data.get("seasons", {})

    if not seasons:
        print(f"{YELLOW}No seasons to summarize{RESET}")
        return

    print(f"\n{BOLD}{CYAN}Season Summary{RESET}")
    print(f"{CYAN}{'=' * 60}{RESET}\n")

    for season_id, season_data in seasons.items():
        print(f"{BOLD}{season_id}{RESET}")
        print(f"  League Champion: {season_data.get('league_champion', 'TBD')}")
        print(f"  Cup Winner: {season_data.get('cup_winner', 'TBD')}")
        print(f"  Total Matches: {season_data.get('statistics', {}).get('total_matches', 0)}")

        # Show tier champions
        league_tables = season_data.get("league_tables", {})
        for tier_str, table in league_tables.items():
            if table and len(table) > 0:
                champion = table[0]["bey"]
                print(f"  Tier {tier_str} Champion: {champion}")

        print()


def main():
    """Main entry point for season processing."""
    parser = argparse.ArgumentParser(
        description="Process season data for tiered league system"
    )
    parser.add_argument(
        "--season",
        type=str,
        help="Process specific season (e.g., S1)"
    )
    parser.add_argument(
        "--all",
        action="store_true",
        help="Process all seasons (default)"
    )
    parser.add_argument(
        "--data-dir",
        type=str,
        default=DEFAULT_DATA_DIR,
        help="Data directory path"
    )
    parser.add_argument(
        "--output",
        type=str,
        default=DEFAULT_OUTPUT_FILE,
        help="Output file path"
    )

    args = parser.parse_args()

    print(f"{BOLD}{CYAN}Season Processing Module{RESET}")
    print(f"{CYAN}{'=' * 60}{RESET}\n")

    # Load matches with ELO data
    print(f"{YELLOW}Loading matches...{RESET}")
    matches_file = DEFAULT_MATCHES_FILE
    fixtures_file = DEFAULT_FIXTURES_FILE
    leaderboard_file = DEFAULT_LEADERBOARD_FILE

    try:
        matches = load_matches_with_elo(matches_file, leaderboard_file)
        print(f"{GREEN}Loaded {len(matches)} matches{RESET}")
    except FileNotFoundError as e:
        print(f"{YELLOW}Warning: {e}{RESET}")
        print(f"{YELLOW}No completed matches found{RESET}")
        matches = []

    # Load rounds data for IRW/IRL stats
    print(f"{YELLOW}Loading rounds data...{RESET}")
    rounds_data = load_rounds_data(DEFAULT_ROUNDS_FILE)
    print(f"{GREEN}Loaded rounds data for {len(rounds_data)} matches{RESET}")

    # Load fixtures
    print(f"{YELLOW}Loading fixtures...{RESET}")
    fixtures = load_fixtures(fixtures_file)
    print(f"{GREEN}Loaded {len(fixtures)} fixtures{RESET}\n")

    if not matches and not fixtures:
        print(f"{YELLOW}No season data to process{RESET}")
        return

    # Process seasons
    if args.season:
        # Process specific season
        season_data = process_season(args.season, matches, fixtures, args.data_dir, rounds_data=rounds_data)
        if season_data:
            all_data = {"seasons": {args.season: season_data}}
        else:
            all_data = {"seasons": {}}
    else:
        # Process all seasons
        all_data = process_all_seasons(matches, fixtures, args.data_dir, rounds_data=rounds_data)

    # Save output
    save_season_output(all_data, args.output)

    # Print summary
    generate_season_summary(all_data)

    print(f"\n{GREEN}{BOLD} Season processing complete!{RESET}")


if __name__ == "__main__":
    main()
