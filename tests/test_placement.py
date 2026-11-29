"""Tests for the placement of new beys (src/elo/placement.py and docs/placement.js)."""
import csv
import json
import random
import re
import subprocess
from pathlib import Path

import pytest

from src.elo import glicko_rating as gr
from src.elo import placement as pl

DOCS = Path(__file__).resolve().parent.parent / "docs"


def _row(name, rating, rd=64.0, status="Established", matches=30):
    return {"Bey": name, "Rating": str(rating), "RD": str(rd), "Status": status,
            "Tier": gr.TIERS[pl.tier_index(rating)][0], "Matches": str(matches)}


def _rows(count=30, seed=3):
    rng = random.Random(seed)
    rows = [_row(f"Bey{i:02d}", round(rng.uniform(1360, 1680), 1), round(rng.uniform(60, 80), 1)) for i in range(count)]
    rows.append(_row("Rookie", 1500.0, 90.0, "Unranked", 3))
    rows.append(_row("Mid", 1511.0, 80.0, "Provisional", 9))
    return rows


class TestModel:
    def test_win_probability_is_half_for_equals_and_monotone(self):
        assert pl.win_probability(1500, 1500, 64) == pytest.approx(0.5)
        assert pl.win_probability(1600, 1500, 64) > pl.win_probability(1550, 1500, 64) > 0.5

    def test_higher_opponent_rd_flattens_probability(self):
        assert pl.win_probability(1600, 1500, 150) < pl.win_probability(1600, 1500, 50)

    def test_pool_holds_only_established(self):
        pool = pl.build_pool(_rows())
        assert len(pool) == 30
        assert all(p["bey"].startswith("Bey") for p in pool)

    def test_posterior_is_normalized_and_prior_only_centered(self):
        w = pl.posterior([], 1500.0)
        assert sum(w) == pytest.approx(1.0)
        assert pl.summarize(w)["mean"] == pytest.approx(1500.0, abs=1.0)

    def test_wins_raise_and_losses_lower_the_estimate(self):
        up = pl.summarize(pl.posterior([(1500, 64, 1)] * 6, 1500.0))["mean"]
        down = pl.summarize(pl.posterior([(1500, 64, 0)] * 6, 1500.0))["mean"]
        assert up > 1500 > down

    def test_more_results_shrink_uncertainty(self):
        few = pl.summarize(pl.posterior([(1500, 64, 1), (1500, 64, 0)], 1500.0))["sd"]
        many = pl.summarize(pl.posterior([(1500, 64, 1), (1500, 64, 0)] * 5, 1500.0))["sd"]
        assert many < few

    def test_probabilities_sum_to_one(self):
        s = pl.summarize(pl.posterior([(1600, 64, 1), (1450, 70, 0)], 1500.0))
        assert sum(s["tiers"]) == pytest.approx(1.0) and sum(s["buckets"]) == pytest.approx(1.0)
        assert len(s["tiers"]) == len(gr.TIERS) and len(s["buckets"]) == len(pl.BUCKETS)

    def test_draw_counts_half(self):
        mean = pl.summarize(pl.posterior([(1500, 64, 0.5)] * 4, 1500.0))["mean"]
        assert mean == pytest.approx(1500.0, abs=1.0)


class TestDraw:
    def _draw_all(self, seed, truth=1520.0):
        pool = pl.build_pool(_rows())
        rng = random.Random(seed)
        played, results, est = [], [], pl.prior_mean(pool)
        for step in range(pl.MATCHES_TARGET):
            opp = pl.choose_opponent(pool, played, est, step, rng.random)
            played.append(opp["bey"])
            won = rng.random() < pl.win_probability(truth, opp["rating"], opp["rd"])
            results.append((opp["rating"], opp["rd"], 1.0 if won else 0.0))
            est = pl.summarize(pl.posterior(results, pl.prior_mean(pool)))["mean"]
        return pool, played

    @pytest.mark.parametrize("seed", range(6))
    def test_no_repeats_and_tier_cap(self, seed):
        pool, played = self._draw_all(seed)
        assert len(set(played)) == len(played) == pl.MATCHES_TARGET
        tiers = [next(p["tier"] for p in pool if p["bey"] == n) for n in played]
        assert max(tiers.count(t) for t in set(tiers)) <= pl.MAX_PER_TIER

    @pytest.mark.parametrize("seed", range(6))
    def test_first_opponents_come_from_different_buckets(self, seed):
        pool, played = self._draw_all(seed)
        by = {p["bey"]: p for p in pool}
        buckets = [pl.bucket_index(by[n]["rating"]) for n in played[:pl.ANCHOR_MATCHES]]
        assert sorted(buckets) == [0, 1, 2]

    def test_earlier_matches_count_as_covered_buckets(self):
        pool = pl.build_pool(_rows())
        low = next(p for p in pool if pl.bucket_index(p["rating"]) == 0)
        opp = pl.choose_opponent(pool, [low["bey"]], 1500.0, 1, random.Random(1).random)
        assert pl.bucket_index(opp["rating"]) != 0

    def test_adaptive_draw_stays_near_estimate(self):
        pool = pl.build_pool(_rows())
        opp = pl.choose_opponent(pool, [], 1650.0, pl.ANCHOR_MATCHES, lambda: 0.99)
        nearest = sorted(pool, key=lambda p: (abs(p["rating"] - 1650.0), p["bey"]))[:pl.CLOSEST_K]
        assert opp["bey"] in [p["bey"] for p in nearest]

    def test_empty_pool_returns_none(self):
        pool = pl.build_pool(_rows(count=2))
        assert pl.choose_opponent(pool, [p["bey"] for p in pool], 1500.0, 5, random.Random(0).random) is None


class TestSimulation:
    def test_placement_beats_guessing(self):
        pool = pl.build_pool(_rows(count=40, seed=11))
        rng = random.Random(5)
        truths = [rng.choice(pool)["rating"] + rng.gauss(0, 25) for _ in range(80)]
        res = pl.simulate(pool, truths, random.Random(6))
        baseline = sum(pl.bucket_index(t) == 1 for t in truths) / len(truths)
        assert res["bucket"] > baseline
        assert res["cover90"] > 0.75

    def test_main_runs_on_leaderboard_csv(self, tmp_path, capsys):
        path = tmp_path / "glicko_leaderboard.csv"
        with open(path, "w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=["Bey", "Rating", "RD", "Status", "Tier", "Matches"])
            w.writeheader()
            w.writerows(_rows(count=20))
        assert pl.main([str(path), "--sims", "10"]) == 0
        assert "simulated placements" in capsys.readouterr().out

    def test_main_without_input_returns_error(self, tmp_path):
        assert pl.main([str(tmp_path / "missing.csv")]) == 1

    def test_main_rejects_too_small_pool(self, tmp_path):
        path = tmp_path / "small.csv"
        with open(path, "w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=["Bey", "Rating", "RD", "Status", "Tier", "Matches"])
            w.writeheader()
            w.writerows(_rows(count=3))
        assert pl.main([str(path)]) == 1


def _run_js(expression):
    code = f"const P = require({json.dumps(str(DOCS / 'placement.js'))}); console.log(JSON.stringify({expression}));"
    try:
        res = subprocess.run(["node", "-e", code], capture_output=True, text=True, timeout=30, encoding="utf-8")
    except FileNotFoundError:
        pytest.skip("Node.js not available")
    assert res.returncode == 0, res.stderr
    return json.loads(res.stdout)


class TestWebsiteParity:
    """docs/placement.js must give the same numbers and draws as src/elo/placement.py."""

    RESULTS = [[1612.0, 65.2, 0], [1495.0, 68.0, 1], [1559.0, 73.4, 1], [1441.0, 69.0, 0.5], [1527.0, 63.0, 1]]

    @pytest.mark.parametrize("n", [0, 1, 3, 5])
    def test_posterior_and_summary(self, n):
        results = self.RESULTS[:n]
        py = pl.summarize(pl.posterior([tuple(r) for r in results], 1519.1))
        js = _run_js(f"P.summarize(P.posterior({json.dumps(results)}, 1519.1))")
        assert js["mean"] == pytest.approx(py["mean"], abs=1e-6)
        assert js["sd"] == pytest.approx(py["sd"], abs=1e-6)
        assert js["tiers"] == pytest.approx(py["tiers"], abs=1e-9)
        assert js["buckets"] == pytest.approx(py["buckets"], abs=1e-9)

    def test_build_pool_and_prior_mean(self):
        rows = _rows()
        py = pl.build_pool(rows)
        js = _run_js(f"P.buildPool({json.dumps(rows)})")
        assert [p["bey"] for p in js] == [p["bey"] for p in py]
        assert js[0]["rating"] == pytest.approx(py[0]["rating"])
        assert _run_js(f"P.priorMean(P.buildPool({json.dumps(rows)}))") == pytest.approx(pl.prior_mean(py))

    @pytest.mark.parametrize("step,played,estimate,rand_value", [
        (0, [], 1519.0, 0.0), (0, [], 1519.0, 0.7), (1, ["Bey03"], 1500.0, 0.4),
        (3, ["Bey01", "Bey02", "Bey05"], 1600.0, 0.9), (5, ["Bey01", "Bey02", "Bey05", "Bey07"], 1420.0, 0.0),
    ])
    def test_choose_opponent(self, step, played, estimate, rand_value):
        rows = _rows()
        pool = pl.build_pool(rows)
        py = pl.choose_opponent(pool, played, estimate, step, lambda: rand_value)
        js = _run_js(
            f"P.chooseOpponent(P.buildPool({json.dumps(rows)}), {json.dumps(played)}, "
            f"{estimate}, {step}, () => {rand_value})"
        )
        assert js["bey"] == py["bey"]

    def test_constants_match_python(self):
        source = (DOCS / "placement.js").read_text(encoding="utf-8")

        def const(name):
            return float(re.search(rf"const {name} = ([\d.]+);", source).group(1))

        assert const("MATCHES_TARGET") == pl.MATCHES_TARGET
        assert const("PRIOR_SD") == pl.PRIOR_SD
        assert const("GRID_MIN") == pl.GRID_MIN and const("GRID_MAX") == pl.GRID_MAX
        assert const("GRID_STEP") == pl.GRID_STEP
        assert const("ANCHOR_MATCHES") == pl.ANCHOR_MATCHES
        assert const("CLOSEST_K") == pl.CLOSEST_K
        assert const("MAX_PER_TIER") == pl.MAX_PER_TIER
        assert const("MIN_POOL") == pl.MIN_POOL
        assert const("GLICKO_SCALE") == pytest.approx(gr.GLICKO_SCALE)

    def test_tier_and_bucket_edges_match_python(self):
        assert _run_js("P.TIER_NAMES") == [n for n, _ in gr.TIERS]
        assert _run_js("P.BUCKET_NAMES") == [n for n, _ in pl.BUCKETS]
        for rating in (1300, 1399.9, 1400, 1499.9, 1500, 1549, 1550, 1599.9, 1600, 1649.9, 1650, 1800):
            assert _run_js(f"P.tierIndex({rating})") == pl.tier_index(rating), rating
            assert _run_js(f"P.bucketIndex({rating})") == pl.bucket_index(rating), rating


class TestHistoryHelpers:
    HISTORY = [
        {"BeyA": "Rookie", "BeyB": "Bey01", "ScoreA": "4", "ScoreB": "2"},
        {"BeyA": "Bey02", "BeyB": "Rookie", "ScoreA": "4", "ScoreB": "1"},
        {"BeyA": "Rookie", "BeyB": "Bey03", "ScoreA": "3", "ScoreB": "3"},
        {"BeyA": "Bey04", "BeyB": "Bey05", "ScoreA": "4", "ScoreB": "0"},
        {"BeyA": "Rookie", "BeyB": "Ghost", "ScoreA": "4", "ScoreB": "0"},   # not in leaderboard: skipped
    ]

    def _board(self):
        return {r["Bey"]: r for r in _rows()}

    def test_history_results_scores_and_skips_unknown(self):
        res = pl.history_results(self.HISTORY, self._board(), "Rookie")
        assert [(r["opp"], r["score"]) for r in res] == [("Bey01", 1.0), ("Bey02", 0.0), ("Bey03", 0.5)]

    def test_candidates_include_registry_only_beys(self):
        cands = pl.placement_candidates(self._board(), ["NeverPlayed", "Bey01"])
        names = [c["bey"] for c in cands]
        assert names == ["Mid", "NeverPlayed", "Rookie"]
        assert [c["matches"] for c in cands] == [9, 0, 3]

    def test_js_matches_python(self):
        board = self._board()
        js = _run_js(f"P.resultsFromHistory({json.dumps(self.HISTORY)}, {json.dumps(board)}, 'Rookie')")
        py = pl.history_results(self.HISTORY, board, "Rookie")
        assert [(r["opp"], r["score"]) for r in js] == [(r["opp"], r["score"]) for r in py]
        assert js[0]["rating"] == pytest.approx(py[0]["rating"])
        js_c = _run_js(f"P.placementCandidates({json.dumps(board)}, ['NeverPlayed', 'Bey01'])")
        assert js_c == pl.placement_candidates(board, ["NeverPlayed", "Bey01"])


class TestQuickEntryIntegration:
    """Placement inside Quick Entry: panel markup, scripts and hooks must fit together."""

    def _read(self, name):
        return (DOCS / name).read_text(encoding="utf-8")

    def test_scripts_loaded_in_order(self):
        html = self._read("quick-entry.html")
        order = [html.index(f'src="{n}"') for n in ("placement.js", "quick-entry.js", "quick-entry-placement.js")]
        assert order == sorted(order)
        assert 'href="placement.css"' in html

    def test_ids_used_by_script_exist_in_quick_entry(self):
        html = self._read("quick-entry.html")
        script = self._read("quick-entry-placement.js")
        ids = set(re.findall(r'\$\("([A-Za-z]+)"\)', script))
        assert {"placementBeySelect", "placementStartBtn", "placementAddBtn", "placementRun"} <= ids
        for ident in ids:
            assert f'id="{ident}"' in html, ident

    def test_quick_entry_calls_panel_update(self):
        source = self._read("quick-entry.js")
        assert source.count("updatePlacementPanel") >= 2
        assert "window.updatePlacementPanel" in self._read("quick-entry-placement.js")

    def test_module_is_xtreme_only_and_safe(self):
        script = self._read("quick-entry-placement.js")
        assert '"Xtreme"' in script
        assert not re.search(r"\.(?:inner|outer)HTML\s*\+?=", script)
        assert "insertAdjacentHTML" not in script

    def test_standalone_page_points_to_quick_entry(self):
        assert "quick-entry.html" in self._read("placement.html")


class TestWebsiteAssets:
    def test_page_references_existing_files(self):
        html = (DOCS / "placement.html").read_text(encoding="utf-8")
        local = {"version.js", "x.svg"}  # generated or shared files that may be missing in a fresh checkout
        for ref in re.findall(r'(?:src|href)="([^"#:]+\.(?:js|css|svg))"', html):
            if ref not in local:
                assert (DOCS / ref).exists(), ref

    def test_page_ids_used_by_script_exist(self):
        html = (DOCS / "placement.html").read_text(encoding="utf-8")
        script = (DOCS / "placement-page.js").read_text(encoding="utf-8")
        for ident in set(re.findall(r'\$\("([A-Za-z]+)"\)', script)):
            assert f'id="{ident}"' in html, ident

    def test_navigation_links_to_page(self):
        assert "placement.html" in (DOCS / "navigation-menu.html").read_text(encoding="utf-8")

    def test_page_does_not_use_inner_html(self):
        for name in ("placement-page.js", "placement.js"):
            source = (DOCS / name).read_text(encoding="utf-8")
            assert not re.search(r"\.(?:inner|outer)HTML\s*\+?=", source), name
            assert "insertAdjacentHTML" not in source, name

    def test_bey_choice_is_a_dropdown_fed_by_the_registry(self):
        html = (DOCS / "placement.html").read_text(encoding="utf-8")
        script = (DOCS / "placement-page.js").read_text(encoding="utf-8")
        assert re.search(r'<select[^>]*id="beySelect"', html)
        assert 'type="text"' not in html
        assert "BEYS_CSV" in script
        assert "BEYS_CSV" in (DOCS / "data-paths.js").read_text(encoding="utf-8")

    def test_page_reads_glicko_data_paths(self):
        script = (DOCS / "placement-page.js").read_text(encoding="utf-8")
        assert "GLICKO_LEADERBOARD_CSV" in script and "GLICKO_HISTORY_CSV" in script
