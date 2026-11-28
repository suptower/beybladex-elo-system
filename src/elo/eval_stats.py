"""
Statistics helpers for judging prediction quality honestly.

Beyblade matches are noisy and the data set is small (a few hundred matches), so a
single log-loss or accuracy number says little on its own. These helpers add:

  * bootstrap confidence intervals (optionally resampling whole match days, because
    matches from one day are not independent),
  * paired differences between two models on the same matches,
  * simple baselines (always 50 %, running side-A win rate).

Everything is deterministic (fixed seed) and uses only the standard library.
"""

import math
import random
from collections import defaultdict

EPSILON = 1e-15
DEFAULT_BOOT = 2000
DEFAULT_SEED = 12345


def log_losses(probs, outcomes):
    """Per-match log loss of predicted P(A wins) against the 0/1 outcome."""
    out = []
    for p, y in zip(probs, outcomes):
        p = max(min(p, 1 - EPSILON), EPSILON)
        out.append(-(y * math.log(p) + (1 - y) * math.log(1 - p)))
    return out


def brier_losses(probs, outcomes):
    """Per-match squared error of predicted P(A wins) against the 0/1 outcome."""
    return [(p - y) ** 2 for p, y in zip(probs, outcomes)]


def bootstrap_mean_ci(values, clusters=None, n_boot=DEFAULT_BOOT, seed=DEFAULT_SEED, alpha=0.05):
    """Mean of values with a percentile bootstrap interval.

    clusters: optional sequence (same length as values), e.g. the match date. When
    given, whole clusters are resampled so that matches from the same day stay
    together. Returns (mean, lower, upper); (nan, nan, nan) for empty input.
    """
    n = len(values)
    if n == 0:
        return float("nan"), float("nan"), float("nan")
    mean = sum(values) / n
    rng = random.Random(seed)
    if clusters is None:
        means = []
        for _ in range(n_boot):
            means.append(sum(values[rng.randrange(n)] for _ in range(n)) / n)
    else:
        groups = defaultdict(list)
        for v, c in zip(values, clusters):
            groups[c].append(v)
        keys = sorted(groups)
        sums = [sum(groups[k]) for k in keys]
        sizes = [len(groups[k]) for k in keys]
        g = len(keys)
        means = []
        for _ in range(n_boot):
            picks = [rng.randrange(g) for _ in range(g)]
            means.append(sum(sums[i] for i in picks) / sum(sizes[i] for i in picks))
    means.sort()
    lo = means[int((alpha / 2) * (n_boot - 1))]
    hi = means[int((1 - alpha / 2) * (n_boot - 1))]
    return mean, lo, hi


def paired_difference_ci(losses_a, losses_b, **kwargs):
    """Mean of (losses_a - losses_b) with CI. Negative means model A is better."""
    diffs = [a - b for a, b in zip(losses_a, losses_b)]
    return bootstrap_mean_ci(diffs, **kwargs)


def verdict(lo, hi):
    """Plain-language reading of a paired-difference interval (negative = A better)."""
    if hi < 0:
        return "better"
    if lo > 0:
        return "worse"
    return "indistinguishable"


def constant_baseline(n, p=0.5):
    return [p] * n


def side_rate_baseline(outcomes):
    """Running (Laplace-smoothed) win rate of side A, using only earlier matches."""
    probs = []
    wins = 0
    for i, y in enumerate(outcomes):
        probs.append((wins + 1) / (i + 2))
        wins += y
    return probs


def ci_dict(mean, lo, hi, digits=4):
    return {"value": round(mean, digits), "ci_low": round(lo, digits), "ci_high": round(hi, digits)}
