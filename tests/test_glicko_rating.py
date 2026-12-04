"""Tests for the Glicko-2 ranking (src/elo/glicko_rating.py)."""
import csv
import json
import math
import random
import re
import subprocess
from pathlib import Path

import pytest

from src.elo import glicko_rating as gr


def _match(i, a, b, sa, sb, date="2026-01-01"):
    return {"MatchID": f"M{i:04d}", "Date": date, "BeyA": a, "BeyB": b, "ScoreA": sa, "ScoreB": sb}


class TestGlickoPaperExample:
    """Worked example from Glickman's Glicko-2 paper (one rating period, three games)."""

    def test_reference_values(self):
        # Player: 1500, RD 200, vol 0.06 vs 1400/30 (win), 1550/100 (loss), 1700/300 (loss), tau 0.5
        scale = gr.GLICKO_SCALE
        mu = 0.0
        phi = 200 / scale
        opponents = [((1400 - 1500) / scale, 30 / scale, 1.0),
                     ((1550 - 1500) / scale, 100 / scale, 0.0),
                     ((1700 - 1500) / scale, 300 / scale, 0.0)]
        v = 1.0 / sum(gr._g(pj) ** 2 * gr._expected(mu, mj, pj) * (1 - gr._expected(mu, mj, pj))
                      for mj, pj, _ in opponents)
        delta = v * sum(gr._g(pj) * (s - gr._expected(mu, mj, pj)) for mj, pj, s in opponents)
        sigma = gr._new_volatility(0.06, phi, v, delta, 0.5)
        phi_star = math.sqrt(phi ** 2 + sigma ** 2)
        phi_new = 1.0 / math.sqrt(1.0 / phi_star ** 2 + 1.0 / v)
        mu_new = mu + phi_new ** 2 * sum(gr._g(pj) * (s - gr._expected(mu, mj, pj)) for mj, pj, s in opponents)
        assert sigma == pytest.approx(0.05999, abs=1e-4)
        assert 1500 + scale * mu_new == pytest.approx(1464.06, abs=0.1)
        assert scale * phi_new == pytest.approx(151.52, abs=0.1)


class TestGlicko2Model:
    def test_equal_players_expect_half(self):
        assert gr.Glicko2().expected("A", "B") == pytest.approx(0.5)

    def test_winner_gains_loser_drops_and_rd_shrinks(self):
        g = gr.Glicko2()
        g.update("A", "B", 1.0)
        assert g.rating("A") > gr.BASE_RATING > g.rating("B")
        assert g.rd("A") < gr.INIT_RD
        assert g.matches["A"] == g.matches["B"] == 1

    def test_symmetric_update(self):
        g = gr.Glicko2()
        g.update("A", "B", 1.0)
        assert g.rating("A") - gr.BASE_RATING == pytest.approx(gr.BASE_RATING - g.rating("B"))

    def test_draw_between_equals_changes_nothing(self):
        g = gr.Glicko2()
        g.update("A", "B", 0.5)
        assert g.rating("A") == pytest.approx(gr.BASE_RATING)
        assert g.rating("B") == pytest.approx(gr.BASE_RATING)

    def test_expected_is_complementary(self):
        g = gr.Glicko2()
        for _ in range(5):
            g.update("A", "B", 1.0)
        assert g.expected("A", "B") + g.expected("B", "A") == pytest.approx(1.0)
        assert g.expected("A", "B") > 0.5


class TestTiers:
    @pytest.mark.parametrize("rating,expected", [
        (1300, "The Grounds"), (1399.9, "The Grounds"), (1400, "Prospect"), (1449, "Prospect"),
        (1450, "Challenger"), (1500, "Rising Star"), (1550, "Shooting Star"),
        (1600, "Champion"), (1650, "Grand X"), (1900, "Grand X"),
    ])
    def test_plain_thresholds(self, rating, expected):
        assert gr.tier_for_rating(rating) == expected

    def test_seven_tiers_in_ascending_order(self):
        bounds = [lower for _, lower in gr.TIERS]
        assert len(gr.TIERS) == 7
        assert bounds == sorted(bounds)
        assert gr.TIERS[0][0] == "The Grounds" and gr.TIERS[-1][0] == "Grand X"

    def test_promotion_is_immediate(self):
        assert gr.tier_for_rating(1452, current_tier="Prospect") == "Challenger"

    def test_demotion_needs_buffer(self):
        assert gr.tier_for_rating(1440, current_tier="Challenger") == "Challenger"
        assert gr.tier_for_rating(1450 - gr.DEMOTION_BUFFER - 0.1, current_tier="Challenger") == "Prospect"

    def test_no_flicker_around_threshold(self):
        tier = "Prospect"
        seen = []
        for r in (1449, 1451, 1448, 1452, 1440, 1453):
            tier = gr.tier_for_rating(r, tier)
            seen.append(tier)
        assert seen == ["Prospect", "Challenger", "Challenger", "Challenger", "Challenger", "Challenger"]


class TestStatus:
    @pytest.mark.parametrize("n,expected", [
        (0, "Unranked"), (gr.PLACEMENT_MATCHES - 1, "Unranked"),
        (gr.PLACEMENT_MATCHES, "Provisional"), (gr.PROVISIONAL_MATCHES - 1, "Provisional"),
        (gr.PROVISIONAL_MATCHES, "Established"),
    ])
    def test_status(self, n, expected):
        assert gr.status_for_matches(n) == expected


class TestRankRanges:
    def test_clear_leader_has_tight_range(self):
        entries = {"A": (1700, 50), "B": (1500, 50), "C": (1300, 50)}
        ranges = gr.rank_ranges(entries)
        assert ranges["A"] == (1, 1)
        assert ranges["B"] == (2, 2)
        assert ranges["C"] == (3, 3)

    def test_overlapping_beys_share_range(self):
        entries = {"A": (1510, 50), "B": (1500, 50), "C": (1490, 50)}
        ranges = gr.rank_ranges(entries)
        assert all(r == (1, 3) for r in ranges.values())


class TestReplay:
    def _matches(self):
        out = [_match(i, "A", "B", 4, 1) for i in range(1, 8)]
        out += [_match(8 + i, "B", "C", 4, 2) for i in range(6)]
        return out

    def test_replay_counts_and_order(self):
        model, history, state = gr.replay(self._matches())
        assert len(history) == 13
        assert model.matches["A"] == 7 and model.matches["B"] == 13 and model.matches["C"] == 6
        rows = gr.build_leaderboard(model, state)
        assert [r["Rank"] for r in rows] == [1, 2, 3]
        assert rows[0]["Rating"] >= rows[1]["Rating"] >= rows[2]["Rating"]

    def test_form_string_and_trend(self):
        _, _, state = gr.replay(self._matches())
        assert state["A"]["form"] == "WWWWW"
        assert state["A"]["trend"] > 0
        assert len(state["B"]["form"]) == gr.FORM_WINDOW

    def test_unranked_has_no_tier(self):
        model, _, state = gr.replay([_match(1, "A", "B", 4, 0)])
        rows = {r["Bey"]: r for r in gr.build_leaderboard(model, state)}
        assert rows["A"]["Tier"] == "Unranked" and rows["A"]["Status"] == "Unranked"

    def test_history_pre_post_consistent(self):
        _, history, _ = gr.replay(self._matches())
        assert history[0]["PreA"] == pytest.approx(gr.BASE_RATING)
        assert history[0]["PostA"] > history[0]["PreA"]
        assert history[1]["PreA"] == pytest.approx(history[0]["PostA"], abs=0.01)

    def test_draw_gives_half_point(self):
        model, _, _ = gr.replay([_match(1, "A", "B", 3, 3)])
        assert model.rating("A") == pytest.approx(gr.BASE_RATING)

    def test_deterministic(self):
        first = gr.build_leaderboard(*[gr.replay(self._matches())[i] for i in (0, 2)])
        second = gr.build_leaderboard(*[gr.replay(self._matches())[i] for i in (0, 2)])
        assert first == second


def _random_matches(count=120, seed=5):
    rng = random.Random(seed)
    beys = [f"B{i}" for i in range(9)]
    out = []
    for i in range(count):
        a, b = rng.sample(beys, 2)
        sa, sb = (4, rng.randint(0, 3)) if rng.random() < 0.55 else (rng.randint(0, 3), 4)
        if i % 17 == 0:
            sa = sb = 3  # a few draws
        out.append(_match(i, a, b, sa, sb, date=f"2026-03-{1 + i // 10:02d}"))
    return out


def _run_js_snapshot(history, n):
    docs = Path(__file__).resolve().parent.parent / "docs"
    code = (
        f"const g = require({json.dumps(str(docs / 'glicko-ranking.js'))});"
        f"console.log(JSON.stringify(g.snapshotFromHistory({json.dumps(history)}, {n})));"
    )
    try:
        # code goes through stdin: on Windows the history JSON exceeds the ~32k command-line limit,
        # which Python reports as FileNotFoundError and would look like "Node.js not available"
        res = subprocess.run(["node", "-"], input=code, capture_output=True, text=True, timeout=20, encoding="utf-8")
    except FileNotFoundError:
        pytest.skip("Node.js not available")
    assert res.returncode == 0, res.stderr
    return json.loads(res.stdout)


class TestWebsiteParity:
    """docs/glicko-ranking.js (used for time travel) must rebuild the Python leaderboard."""

    @pytest.mark.parametrize("n", [1, 7, 40, 120])
    def test_snapshot_matches_python(self, n):
        matches = _random_matches()
        # history as the page reads it: all values are strings from the CSV
        _, history, _ = gr.replay(matches)
        history = [{k: str(v) for k, v in row.items()} for row in history]
        model, _, state = gr.replay(matches[:n])
        expected = gr.build_leaderboard(model, state)
        got = _run_js_snapshot(history, n)

        assert [r["Bey"] for r in got] == [r["Bey"] for r in expected]
        for js, py in zip(got, expected):
            assert js["Rank"] == py["Rank"]
            assert js["Rating"] == pytest.approx(py["Rating"], abs=0.06)
            assert js["RD"] == pytest.approx(py["RD"], abs=0.06)
            assert js["Tier"] == py["Tier"]
            assert js["Status"] == py["Status"]
            assert js["Matches"] == py["Matches"]
            assert js["BestRank"] == py["BestRank"]
            assert js["WorstRank"] == py["WorstRank"]
            assert js["Form"] == py["Form"]
            assert js["Trend"] == pytest.approx(py["Trend"], abs=0.1)

    def test_constants_match_python(self):
        source = (Path(__file__).resolve().parent.parent / "docs" / "glicko-ranking.js").read_text(encoding="utf-8")

        def const(name):
            return int(re.search(rf"const {name} = (\d+);", source).group(1))

        assert const("PLACEMENT_MATCHES") == gr.PLACEMENT_MATCHES
        assert const("PROVISIONAL_MATCHES") == gr.PROVISIONAL_MATCHES
        assert const("FORM_WINDOW") == gr.FORM_WINDOW
        block = re.search(r"TIER_BOUNDS = \{(.*?)\};", source, re.S).group(1)
        bounds = dict(re.findall(r'"([^"]+)":\s*(\d+|null)', block))
        names_js = re.findall(r'"([^"]+)"', re.search(r"TIER_NAMES = \[(.*?)\];", source, re.S).group(1))
        assert names_js == [n for n, _ in gr.TIERS]
        for name, lower in gr.TIERS:
            if lower == float("-inf"):
                assert bounds[name] == "null", name
            else:
                assert int(bounds[name]) == int(lower), name


class TestWebsiteAssets:
    """The Glicko page needs its scripts, styles and one icon per tier."""

    DOCS = Path(__file__).resolve().parent.parent / "docs"

    @pytest.mark.parametrize("tier", [n for n, _ in gr.TIERS] + ["Unranked"])
    def test_tier_icon_exists_and_is_valid_svg(self, tier):
        icon = self.DOCS / "icons" / "ranks" / f"{tier.lower().replace(' ', '-')}.svg"
        assert icon.exists(), icon
        text = icon.read_text(encoding="utf-8")
        assert text.lstrip().startswith("<svg") and "viewBox" in text
        assert f'aria-label="{tier}' in text

    def test_page_references_existing_files(self):
        html = (self.DOCS / "glicko-leaderboard.html").read_text(encoding="utf-8")
        local = {"version.js", "x.svg"}  # generated or shared files that may be missing in a fresh checkout
        for ref in re.findall(r'(?:src|href)="([^"#:]+\.(?:js|css|svg))"', html):
            if ref not in local:
                assert (self.DOCS / ref).exists(), ref

    def test_navigation_links_to_page(self):
        assert "glicko-leaderboard.html" in (self.DOCS / "navigation-menu.html").read_text(encoding="utf-8")

    def test_data_paths_cover_glicko_files(self):
        paths = (self.DOCS / "data-paths.js").read_text(encoding="utf-8")
        assert "data/glicko/glicko_leaderboard.csv" in paths and "data/glicko/glicko_history.csv" in paths

    def test_page_does_not_use_inner_html(self):
        source = (self.DOCS / "glicko-leaderboard.js").read_text(encoding="utf-8")
        assert not re.search(r"\.(?:inner|outer)HTML\s*\+?=", source)
        assert "insertAdjacentHTML" not in source


class TestMain:
    def test_main_writes_outputs(self, tmp_path):
        history = tmp_path / "elo_history.csv"
        with open(history, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["MatchID", "Date", "BeyA", "BeyB", "ScoreA", "ScoreB", "elo_arena_updated"])
            for i in range(6):
                w.writerow([f"M{i}", "2026-01-01", "A", "B", 4, 1, "Xtreme"])
            w.writerow(["M99", "2026-01-02", "A", "B", 4, 1, "Drop Attack"])
        lb, hist = tmp_path / "out" / "lb.csv", tmp_path / "out" / "hist.csv"
        assert gr.main(str(history), str(lb), str(hist)) == 0
        rows = list(csv.DictReader(open(lb, encoding="utf-8")))
        assert [r["Bey"] for r in rows] == ["A", "B"]
        assert rows[0]["Matches"] == "6"  # the Drop Attack match is ignored
        assert len(list(csv.DictReader(open(hist, encoding="utf-8")))) == 6

    def test_main_without_input_returns_error(self, tmp_path):
        assert gr.main(str(tmp_path / "missing.csv"), str(tmp_path / "a.csv"), str(tmp_path / "b.csv")) == 1
