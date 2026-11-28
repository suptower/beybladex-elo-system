"""Tests for the bootstrap/baseline helpers and their use in elo_metrics and elo_tune."""
import math
import random

import pytest

from src.elo import eval_stats as es
from src.elo import elo_metrics, elo_tune


class TestLosses:
    def test_log_loss_of_coin_flip(self):
        assert es.log_losses([0.5, 0.5], [1, 0]) == pytest.approx([math.log(2)] * 2)

    def test_log_loss_is_clipped(self):
        assert math.isfinite(es.log_losses([1.0], [0])[0])

    def test_brier(self):
        assert es.brier_losses([0.8, 0.2], [1, 1]) == pytest.approx([0.04, 0.64])


class TestBootstrap:
    def test_constant_values_have_zero_width(self):
        mean, lo, hi = es.bootstrap_mean_ci([0.3] * 20)
        assert mean == lo == hi == pytest.approx(0.3)

    def test_interval_contains_mean_and_is_ordered(self):
        rng = random.Random(1)
        values = [rng.random() for _ in range(200)]
        mean, lo, hi = es.bootstrap_mean_ci(values)
        assert lo <= mean <= hi

    def test_deterministic(self):
        values = [0.1, 0.9, 0.4, 0.6, 0.2, 0.8]
        assert es.bootstrap_mean_ci(values) == es.bootstrap_mean_ci(values)

    def test_more_data_gives_narrower_interval(self):
        rng = random.Random(2)
        small = [rng.random() for _ in range(30)]
        large = [rng.random() for _ in range(600)]
        _, lo_s, hi_s = es.bootstrap_mean_ci(small)
        _, lo_l, hi_l = es.bootstrap_mean_ci(large)
        assert (hi_l - lo_l) < (hi_s - lo_s)

    def test_cluster_bootstrap_is_wider_for_correlated_days(self):
        # Each day is internally constant, so days carry far less information than matches.
        values = [1.0] * 10 + [0.0] * 10 + [1.0] * 10 + [0.0] * 10
        days = ["a"] * 10 + ["b"] * 10 + ["c"] * 10 + ["d"] * 10
        _, lo_i, hi_i = es.bootstrap_mean_ci(values)
        _, lo_c, hi_c = es.bootstrap_mean_ci(values, clusters=days)
        assert (hi_c - lo_c) > (hi_i - lo_i)

    def test_empty_input(self):
        assert all(math.isnan(x) for x in es.bootstrap_mean_ci([]))


class TestPairedDifference:
    def test_identical_models_have_zero_difference(self):
        losses = [0.5, 0.7, 0.6]
        diff, lo, hi = es.paired_difference_ci(losses, losses)
        assert diff == lo == hi == 0.0

    def test_clearly_better_model(self):
        better = [0.2] * 50
        worse = [0.7] * 50
        diff, lo, hi = es.paired_difference_ci(better, worse)
        assert hi < 0
        assert es.verdict(lo, hi) == "better"

    @pytest.mark.parametrize("lo,hi,expected", [
        (-0.02, -0.01, "better"), (0.01, 0.02, "worse"), (-0.01, 0.01, "indistinguishable"),
    ])
    def test_verdict(self, lo, hi, expected):
        assert es.verdict(lo, hi) == expected


class TestBaselines:
    def test_constant(self):
        assert es.constant_baseline(3) == [0.5, 0.5, 0.5]

    def test_side_rate_uses_only_earlier_matches(self):
        probs = es.side_rate_baseline([1, 1, 0])
        assert probs[0] == pytest.approx(0.5)          # no data yet
        assert probs[1] == pytest.approx(2 / 3)        # one win seen
        assert probs[2] == pytest.approx(3 / 4)        # two wins seen
        # changing the last outcome must not change any earlier prediction
        assert es.side_rate_baseline([1, 1, 1])[:3] == probs


def _rows(pairs, with_dates=True):
    rows = []
    for i, (exp_a, sa, sb) in enumerate(pairs):
        row = {"arena": "Xtreme", "ExpA": str(exp_a), "ScoreA": str(sa), "ScoreB": str(sb)}
        if with_dates:
            row["Date"] = f"2026-01-{1 + i // 4:02d}"
        rows.append(row)
    return rows


class TestMetricsUncertainty:
    PAIRS = [(0.6, 4, 2), (0.4, 1, 4), (0.7, 4, 0), (0.3, 4, 3)] * 6

    def test_keys_present(self):
        result = elo_metrics.compute_metrics(_rows(self.PAIRS))
        assert result["ci_level"] == 0.95
        assert set(result["ci"]) == {"log_loss", "brier_score", "accuracy"}
        assert set(result["baselines"]) == {"constant_0_5", "side_a_rate"}

    def test_existing_values_unchanged(self):
        result = elo_metrics.compute_metrics(_rows(self.PAIRS))
        assert result["log_loss"] == result["ci"]["log_loss"]["value"]
        assert result["brier_score"] == result["ci"]["brier_score"]["value"]

    def test_ci_brackets_point_estimate(self):
        ci = elo_metrics.compute_metrics(_rows(self.PAIRS))["ci"]["log_loss"]
        assert ci["ci_low"] <= ci["value"] <= ci["ci_high"]

    def test_resampling_unit(self):
        assert elo_metrics.compute_metrics(_rows(self.PAIRS))["ci_resampling"] == "match_days"
        assert elo_metrics.compute_metrics(_rows(self.PAIRS, with_dates=False))["ci_resampling"] == "matches"

    def test_constant_baseline_log_loss_is_ln2(self):
        base = elo_metrics.compute_metrics(_rows(self.PAIRS))["baselines"]["constant_0_5"]
        assert base["log_loss"] == pytest.approx(math.log(2), abs=1e-4)
        assert base["brier_score"] == 0.25

    def test_noisy_model_is_not_called_better_than_coin_flip(self):
        # Predictions that carry no information must not be reported as better.
        rng = random.Random(7)
        pairs = [(0.6 if rng.random() < 0.5 else 0.4, 4, 2) if rng.random() < 0.5 else (0.6, 1, 4)
                 for _ in range(60)]
        base = elo_metrics.compute_metrics(_rows(pairs))["baselines"]["constant_0_5"]
        assert base["verdict"] != "better"


class TestTuneReferences:
    def _matches(self):
        rng = random.Random(3)
        beys = ["A", "B", "C", "D", "E"]
        out = []
        for i in range(60):
            a, b = rng.sample(beys, 2)
            sa, sb = (4, rng.randint(0, 3)) if rng.random() < 0.55 else (rng.randint(0, 3), 4)
            out.append({"BeyA": a, "BeyB": b, "ScoreA": str(sa), "ScoreB": str(sb),
                        "Date": f"2026-02-{1 + i // 6:02d}"})
        return out

    def test_reference_models_cover_holdout_window(self):
        matches = self._matches()
        refs = elo_tune.reference_models(matches, 40)
        assert len(refs) == 5
        assert all(len(p) == 20 for p in refs.values())
        assert all(0.0 < x < 1.0 for p in refs.values() for x in p)

    def test_compare_to_references(self):
        matches = self._matches()
        preds = elo_tune.replay_elo(matches, 40, elo_tune.DEFAULTS)
        rows = elo_tune.compare_to_references(preds, matches, 40)
        assert [r[0] for r in rows][0] == "always 50 %"
        for _, ref_ll, diff, lo, hi, v in rows:
            assert lo <= diff <= hi
            assert v in {"better", "worse", "indistinguishable"}
            assert ref_ll > 0

    def test_default_vs_itself_is_zero(self):
        matches = self._matches()
        preds = elo_tune.replay_elo(matches, 40, elo_tune.DEFAULTS)
        own = es.log_losses([p for p, _ in preds], [o for _, o in preds])
        diff, lo, hi = es.paired_difference_ci(own, own)
        assert diff == lo == hi == 0.0
