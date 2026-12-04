"""Tests for the shared Elo core (src/elo/elo_core.py) and its use by production and the tuner."""
import math
import random
import re
from pathlib import Path
from collections import defaultdict

import pytest

from src.elo import beyblade_elo as prod
from src.elo import elo_core as core
from src.elo import elo_tune

P = core.EloParams(k_max=40, k_min=12, k_tau=15, form_alpha=3.0, form_win=14, margin_a=0.18, margin_b=2.6)


class _ListWriter:
    def __init__(self):
        self.rows = []

    def writerow(self, row):
        self.rows.append(row)


def _matches(count=120, seed=4):
    rng = random.Random(seed)
    beys = [f"Bey{i:02d}" for i in range(14)]
    out = []
    for i in range(count):
        a, b = rng.sample(beys, 2)
        # mix of Race-to-4 and Race-to-7 style results, draws included
        sa, sb = rng.choice([(4, 0), (4, 1), (4, 2), (4, 3), (0, 4), (1, 4), (2, 4), (3, 4), (7, 3), (2, 7), (3, 3)])
        out.append({"BeyA": a, "BeyB": b, "ScoreA": str(sa), "ScoreB": str(sb), "MatchID": i + 1})
    return out


class TestCoreFormulas:
    def test_module_defaults_match_production_constants(self):
        assert prod._params() == P
        assert elo_tune.DEFAULTS == P._asdict()

    @pytest.mark.parametrize("n", [0, 1, 7, 40, 500])
    def test_dynamic_k_matches_production(self, n):
        assert core.dynamic_k(n, P) == prod.dynamic_k(n)

    @pytest.mark.parametrize("form", [None, 0.0, 0.2, -0.35])
    def test_k_effective_matches_production(self, form):
        assert core.k_effective(25.0, form, P) == prod.k_effective(25.0, form)

    @pytest.mark.parametrize("sa,sb,target", [(4, 0, 4), (4, 3, 4), (1, 4, 4), (3, 3, 4), (7, 2, 7), (0, 6, 4)])
    def test_score_with_margin_matches_production(self, sa, sb, target):
        assert core.score_with_margin(sa, sb, target, P) == prod.calculate_score_with_margin(sa, sb, target=target)

    def test_expected_score_basics(self):
        assert core.expected_score(1000, 1000) == pytest.approx(0.5)
        assert core.expected_score(1400, 1000) == pytest.approx(1 / (1 + 10 ** (-1)))
        assert core.expected_score(1000, 1200) + core.expected_score(1200, 1000) == pytest.approx(1.0)

    def test_ema_update(self):
        alpha = core.ema_alpha(14)
        assert alpha == pytest.approx(2 / 15)
        assert core.ema_update(None, 0.3, alpha) == pytest.approx(0.3 * alpha)
        assert core.ema_update(0.1, 0.3, alpha) == pytest.approx(alpha * 0.3 + (1 - alpha) * 0.1)

    def test_rating_step_is_zero_sum_for_equal_k_without_form(self):
        step = core.rating_step(1000, 1000, 200, 200, None, None, 1.0, 0.0, P)
        assert (step["new_a"] - 1000) == pytest.approx(-(step["new_b"] - 1000))

    def test_margin_scores_sum_to_one(self):
        for sa, sb in [(4, 0), (4, 3), (0, 4), (7, 1)]:
            s_a, s_b = core.score_with_margin(sa, sb, 7 if max(sa, sb) >= 7 else 4, P)
            assert s_a + s_b == pytest.approx(1.0)
            assert not math.isnan(s_a)


class TestTunerMatchesProduction:
    """The parameter search must replay exactly what the pipeline calculates."""

    def _production_predictions(self, matches):
        elos = defaultdict(lambda: prod.START_ELO)
        stats = defaultdict(lambda: {"wins": 0, "losses": 0, "for": 0, "against": 0, "matches": 0, "winrate": 0.0})
        writer = _ListWriter()
        for m in matches:
            prod.update_elo(m["BeyA"], m["BeyB"], int(m["ScoreA"]), int(m["ScoreB"]), "2026-01-01",
                            elos, stats, writer=writer, match_id=m["MatchID"], arena="Xtreme")
        return writer.rows, elos

    def test_replay_equals_pipeline_expectations(self):
        matches = _matches()
        rows, _ = self._production_predictions(matches)
        # draws (3-3) are replayed by the tuner as well, history rows exist for every match with points
        replay = elo_tune.replay_elo(matches, 0, dict(elo_tune.DEFAULTS))
        assert len(replay) == len(rows) == len(matches)
        for (exp_a, outcome), row, m in zip(replay, rows, matches):
            assert round(exp_a, 4) == pytest.approx(row[20], abs=1e-4)   # ExpA column of elo_history.csv
            assert outcome == (1 if int(m["ScoreA"]) > int(m["ScoreB"]) else 0)

    def test_holdout_window_only_returns_late_matches(self):
        matches = _matches(count=40)
        assert len(elo_tune.replay_elo(matches, 25, dict(elo_tune.DEFAULTS))) == 15

    def test_changing_a_parameter_changes_predictions(self):
        matches = _matches()
        base = elo_tune.replay_elo(matches, 0, dict(elo_tune.DEFAULTS))
        other = elo_tune.replay_elo(matches, 0, dict(elo_tune.DEFAULTS, k_max=20))
        assert [round(p, 6) for p, _ in base] != [round(p, 6) for p, _ in other]

    def test_tuner_follows_production_constants(self, monkeypatch):
        monkeypatch.setattr(prod, "K_MAX", 50)
        assert prod._params().k_max == 50
        assert prod.dynamic_k(0) == pytest.approx(50)


class TestBrowserCalculatorConstants:
    """docs/elo-calculator.js cannot import the Python values, so a test keeps them identical."""

    SOURCE = (Path(__file__).resolve().parent.parent / "docs" / "elo-calculator.js").read_text(encoding="utf-8")

    # name in the JS file -> name in beyblade_elo.py
    NAMES = {"K_MIN": "K_MIN", "K_MAX": "K_MAX", "K_TAU": "K_TAU", "FORM_WINDOW": "FORM_WINDOW",
             "FORM_ALPHA": "FORM_ALPHA", "MARGIN_A": "MARGIN_A", "MARGIN_B": "MARGIN_B", "ELO_START": "START_ELO"}

    @pytest.mark.parametrize("js_name", sorted(NAMES))
    def test_constant_matches_python(self, js_name):
        match = re.search(rf"^const {js_name} = ([0-9.]+);", self.SOURCE, re.MULTILINE)
        assert match, f"{js_name} not found in elo-calculator.js"
        assert float(match.group(1)) == pytest.approx(getattr(prod, self.NAMES[js_name]))
