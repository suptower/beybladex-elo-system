#!/usr/bin/env python3
"""Plausibility checks for the raw match data.

Checks matches.csv against beys.csv and rounds.csv and reports problems
before they silently distort the ratings.

    python src/utils/validate_data.py            # exit code 1 on errors
    python src/utils/validate_data.py --strict   # warnings count as errors

Errors   : data that is certainly wrong (duplicate IDs, unknown beys, ...).
Warnings : suspicious but possible (same pairing twice on one day, ...).
"""
import argparse
import os
import re
import sys
from collections import namedtuple

import pandas as pd

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from src.config.paths import BEYS_CSV, MATCHES_CSV, ROUNDS_CSV  # noqa: E402

Issue = namedtuple("Issue", "level code message")

ERROR = "error"
WARNING = "warning"

MATCH_ID_RE = re.compile(r"^M\d{4,}$")
MIN_WINNING_SCORE = 4
KNOWN_ARENAS = {"Xtreme", "DoubleXtreme", "DropAttack", "Drop Attack"}
REQUIRED_COLUMNS = ("MatchID", "Date", "BeyA", "BeyB", "ScoreA", "ScoreB")
MAX_LISTED = 5


def _ids(values):
    """Short, readable list of offending IDs."""
    values = [str(v) for v in values]
    text = ", ".join(values[:MAX_LISTED])
    if len(values) > MAX_LISTED:
        text += f", ... (+{len(values) - MAX_LISTED})"
    return text


def validate_matches(matches, beys=None):
    """Return issues found in the matches table."""
    issues = []
    missing = [c for c in REQUIRED_COLUMNS if c not in matches.columns]
    if missing:
        return [Issue(ERROR, "missing_columns",
                      f"matches.csv lacks columns: {', '.join(missing)}")]

    def add(level, code, message):
        issues.append(Issue(level, code, message))

    dup = matches[matches["MatchID"].duplicated(keep=False)]
    if len(dup):
        add(ERROR, "duplicate_id",
            f"duplicate MatchIDs: {_ids(dup['MatchID'].unique())}")

    bad_fmt = matches[~matches["MatchID"].astype(str).str.match(MATCH_ID_RE)]
    if len(bad_fmt):
        add(ERROR, "bad_id_format",
            f"MatchIDs not like M0001: {_ids(bad_fmt['MatchID'])}")

    dates = pd.to_datetime(matches["Date"], errors="coerce")
    if dates.isna().any():
        add(ERROR, "bad_date",
            f"unparseable dates in: {_ids(matches.loc[dates.isna(), 'MatchID'])}")

    for col in ("BeyA", "BeyB"):
        empty = matches[matches[col].isna() | (matches[col].astype(str).str.strip() == "")]
        if len(empty):
            add(ERROR, "empty_bey", f"empty {col} in: {_ids(empty['MatchID'])}")

    if beys is not None:
        known = set(beys)
        used = set(matches["BeyA"].dropna()) | set(matches["BeyB"].dropna())
        unknown = sorted(used - known)
        if unknown:
            add(ERROR, "unknown_bey",
                f"beys not listed in beys.csv: {_ids(unknown)}")
        unused = sorted(known - used)
        if unused:
            add(WARNING, "unused_bey",
                f"beys in beys.csv without any match: {_ids(unused)}")

    same = matches[matches["BeyA"] == matches["BeyB"]]
    if len(same):
        add(ERROR, "self_match", f"bey plays itself: {_ids(same['MatchID'])}")

    sa = pd.to_numeric(matches["ScoreA"], errors="coerce")
    sb = pd.to_numeric(matches["ScoreB"], errors="coerce")
    nan = sa.isna() | sb.isna()
    if nan.any():
        add(ERROR, "bad_score", f"non-numeric score in: {_ids(matches.loc[nan, 'MatchID'])}")
    valid = ~nan
    neg = valid & ((sa < 0) | (sb < 0))
    if neg.any():
        add(ERROR, "negative_score", f"negative score in: {_ids(matches.loc[neg, 'MatchID'])}")
    tie = valid & (sa == sb)
    if tie.any():
        add(ERROR, "tie", f"tied score: {_ids(matches.loc[tie, 'MatchID'])}")
    low = valid & ~tie & (sa.where(valid).combine(sb, max) < MIN_WINNING_SCORE)
    if low.any():
        add(WARNING, "low_winning_score",
            f"winner below {MIN_WINNING_SCORE} points: {_ids(matches.loc[low, 'MatchID'])}")

    if "arena" in matches.columns:
        arena = matches["arena"].dropna()
        bad = arena[~arena.isin(KNOWN_ARENAS)]
        if len(bad):
            add(WARNING, "unknown_arena",
                f"unknown arena names: {_ids(sorted(bad.unique()))}")

    pair = matches.assign(
        _a=matches[["BeyA", "BeyB"]].min(axis=1),
        _b=matches[["BeyA", "BeyB"]].max(axis=1),
    )
    key = ["Date", "_a", "_b", "ScoreA", "ScoreB"]
    twin = pair[pair.duplicated(key, keep=False)]
    if len(twin):
        add(WARNING, "repeated_match",
            f"identical pairing, day and score: {_ids(twin['MatchID'])}")

    if dates.notna().all() and (dates.diff().dropna() < pd.Timedelta(0)).any():
        add(WARNING, "unsorted_dates", "matches.csv is not sorted by date")

    if "SeasonID" in matches.columns and "MatchType" in matches.columns:
        season = matches["MatchType"].astype(str).str.startswith("season")
        nosid = matches[season & matches["SeasonID"].isna()]
        if len(nosid):
            add(ERROR, "season_without_id",
                f"season matches without SeasonID: {_ids(nosid['MatchID'])}")

    return issues


def validate_rounds(matches, rounds):
    """Return issues in the rounds table relative to the matches table."""
    issues = []
    needed = {"match_id", "round_number", "winner", "points_awarded"}
    if not needed.issubset(rounds.columns):
        return [Issue(ERROR, "missing_columns",
                      "rounds.csv lacks columns: "
                      + ", ".join(sorted(needed - set(rounds.columns))))]

    ids = set(matches["MatchID"])
    orphan = sorted(set(rounds["match_id"]) - ids)
    if orphan:
        issues.append(Issue(ERROR, "orphan_rounds",
                            f"rounds for unknown matches: {_ids(orphan)}"))
    norounds = sorted(ids - set(rounds["match_id"]))
    if norounds:
        issues.append(Issue(WARNING, "match_without_rounds",
                            f"matches without rounds: {_ids(norounds)}"))

    dup = rounds[rounds.duplicated(["match_id", "round_number"], keep=False)]
    if len(dup):
        issues.append(Issue(ERROR, "duplicate_round",
                            f"duplicate rounds in: {_ids(dup['match_id'].unique())}"))

    m = matches.set_index("MatchID")
    mismatch = []
    sums = rounds.groupby("match_id")["points_awarded"].sum()
    for mid, pts in sums.items():
        if mid in m.index and pts != m.at[mid, "ScoreA"] + m.at[mid, "ScoreB"]:
            mismatch.append(mid)
    if mismatch:
        issues.append(Issue(ERROR, "points_mismatch",
                            f"round points differ from final score: {_ids(mismatch)}"))

    wrong = []
    for mid, grp in rounds[rounds["match_id"].isin(ids)].groupby("match_id"):
        names = {m.at[mid, "BeyA"], m.at[mid, "BeyB"]}
        if not set(grp["winner"].dropna()) <= names:
            wrong.append(mid)
    if wrong:
        issues.append(Issue(ERROR, "round_winner_not_in_match",
                            f"round winner is not a participant: {_ids(wrong)}"))
    return issues


def load_beys(path=BEYS_CSV):
    """beys.csv has no header: one bey name per line."""
    with open(path, encoding="utf-8") as fh:
        return [line.strip() for line in fh if line.strip()]


def validate(matches_path=MATCHES_CSV, rounds_path=ROUNDS_CSV, beys_path=BEYS_CSV):
    matches = pd.read_csv(matches_path)
    issues = validate_matches(matches, load_beys(beys_path))
    if os.path.exists(rounds_path) and not any(i.code == "missing_columns" for i in issues):
        issues += validate_rounds(matches, pd.read_csv(rounds_path))
    return issues


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--strict", action="store_true",
                        help="treat warnings as errors")
    args = parser.parse_args(argv)

    issues = validate()
    for issue in issues:
        print(f"[{issue.level.upper():7}] {issue.code}: {issue.message}")
    errors = [i for i in issues if i.level == ERROR]
    warnings = [i for i in issues if i.level == WARNING]
    print(f"{len(errors)} error(s), {len(warnings)} warning(s)")
    return 1 if errors or (args.strict and warnings) else 0


if __name__ == "__main__":
    sys.exit(main())
