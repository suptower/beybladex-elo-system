"""Tests for src/utils/validate_data.py."""
import pandas as pd
import pytest

from src.utils import validate_data as vd

BEYS = ["Alpha", "Beta", "Gamma"]


def matches(rows):
    cols = ["MatchID", "Date", "BeyA", "BeyB", "ScoreA", "ScoreB",
            "MatchType", "SeasonID", "arena"]
    return pd.DataFrame(rows, columns=cols)


def good():
    return [
        ["M0001", "2026-01-01", "Alpha", "Beta", 4, 2, "tournament", None, "Xtreme"],
        ["M0002", "2026-01-02", "Beta", "Gamma", 1, 4, "season", "S1", "DropAttack"],
    ]


def codes(issues, level=None):
    return {i.code for i in issues if level is None or i.level == level}


class TestMatches:
    def test_clean_data_has_no_errors(self):
        issues = vd.validate_matches(matches(good()), BEYS)
        assert codes(issues, vd.ERROR) == set()

    @pytest.mark.parametrize("mutate,code", [
        (lambda r: r[1].__setitem__(0, "M0001"), "duplicate_id"),
        (lambda r: r[1].__setitem__(0, "X2"), "bad_id_format"),
        (lambda r: r[1].__setitem__(1, "not-a-date"), "bad_date"),
        (lambda r: r[1].__setitem__(2, "Nobody"), "unknown_bey"),
        (lambda r: r[1].__setitem__(3, "Beta"), "self_match"),
        (lambda r: r[1].__setitem__(5, 1), "tie"),
        (lambda r: r[1].__setitem__(4, -1), "negative_score"),
        (lambda r: r[1].__setitem__(4, "x"), "bad_score"),
        (lambda r: r[1].__setitem__(7, None), "season_without_id"),
    ])
    def test_errors_detected(self, mutate, code):
        rows = good()
        if code == "self_match":
            rows[1][2] = "Beta"
        mutate(rows)
        assert code in codes(vd.validate_matches(matches(rows), BEYS), vd.ERROR)

    def test_warnings(self):
        rows = good() + [
            ["M0003", "2026-01-02", "Gamma", "Beta", 4, 1, "season", "S1", "Mars"],
            ["M0004", "2026-01-02", "Beta", "Gamma", 1, 4, "season", "S1", "Xtreme"],
            ["M0005", "2026-01-01", "Alpha", "Gamma", 3, 1, "exhibition", None, "Xtreme"],
        ]
        found = codes(vd.validate_matches(matches(rows), BEYS + ["Unused"]), vd.WARNING)
        assert {"unknown_arena", "repeated_match", "unsorted_dates",
                "low_winning_score", "unused_bey"} <= found

    def test_arena_aliases_accepted(self):
        rows = good()
        rows[0][8] = "Drop Attack"
        assert "unknown_arena" not in codes(vd.validate_matches(matches(rows), BEYS))

    def test_missing_columns(self):
        issues = vd.validate_matches(pd.DataFrame({"MatchID": ["M0001"]}), BEYS)
        assert codes(issues) == {"missing_columns"}


class TestRounds:
    def rounds(self, rows):
        return pd.DataFrame(rows, columns=[
            "match_id", "round_number", "winner", "finish_type",
            "points_awarded", "notes"])

    def ok_rounds(self):
        return [["M0001", 1, "Alpha", "spin", 2, None],
                ["M0001", 2, "Alpha", "spin", 2, None],
                ["M0001", 3, "Beta", "spin", 1, None],
                ["M0001", 4, "Beta", "spin", 1, None],
                ["M0002", 1, "Gamma", "extreme", 3, None],
                ["M0002", 2, "Gamma", "spin", 1, None],
                ["M0002", 3, "Beta", "spin", 1, None]]

    def test_clean(self):
        m = matches(good())
        assert vd.validate_rounds(m, self.rounds(self.ok_rounds())) == []

    def test_duplicate_round_number(self):
        rows = self.ok_rounds()
        rows[3][1] = 3
        issues = vd.validate_rounds(matches(good()), self.rounds(rows))
        assert "duplicate_round" in codes(issues, vd.ERROR)

    def test_points_mismatch(self):
        rows = self.ok_rounds()
        rows[0][4] = 1
        issues = vd.validate_rounds(matches(good()), self.rounds(rows))
        assert "points_mismatch" in codes(issues, vd.ERROR)

    def test_orphan_and_missing(self):
        rows = self.ok_rounds()[:4] + [["M9999", 1, "Alpha", "spin", 1, None]]
        issues = vd.validate_rounds(matches(good()), self.rounds(rows))
        assert "orphan_rounds" in codes(issues, vd.ERROR)
        assert "match_without_rounds" in codes(issues, vd.WARNING)

    def test_winner_must_participate(self):
        rows = self.ok_rounds()
        rows[0][2] = "Gamma"
        issues = vd.validate_rounds(matches(good()), self.rounds(rows))
        assert "round_winner_not_in_match" in codes(issues, vd.ERROR)


class TestRealData:
    def test_repository_data_has_no_errors(self):
        errors = [i for i in vd.validate() if i.level == vd.ERROR]
        assert errors == [], errors

    def test_main_exit_codes(self, capsys):
        assert vd.main([]) == 0
        assert "error(s)" in capsys.readouterr().out
