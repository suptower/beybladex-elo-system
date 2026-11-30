#!/usr/bin/env python3
"""
ELO Parameter Tuning Script — Temporal Hold-Out Validation

Searches for the ELO hyper-parameter combination that minimises Log Loss (and
Brier Score) on an out-of-sample hold-out window.

Overfitting prevention strategy
────────────────────────────────
All Xtreme arena matches are sorted chronologically.  The first
TRAIN_FRACTION of those matches are used only to build up ELO ratings;
predictions on those matches are NOT evaluated.  Log Loss and Brier Score are
computed only on the remaining HOLDOUT_FRACTION matches — matches the model
has never "seen" during the parameter search.  Because ELO ratings already
encode a temporal causal structure (future matches are predicted from past
ratings), this is exactly the correct analogue of train/test split for a
sequential rating system.

Why not k-fold?
K-fold cross-validation would leak future information into the ratings used for
prediction.  The temporal hold-out is the standard approach for time-series
forecasting and rating-system evaluation.

Usage:
    cd <repo-root>
    python src/elo_tune.py [--holdout 0.30] [--csv docs/data/elo/elo_history.csv]

Output:
    - Prints the top-N parameter combinations ranked by log loss.
    - Prints the parameter combination that best improves over the current default.
    - Writes a CSV summary to docs/data/elo/elo_tune_results.csv.
"""

import argparse
import csv
import itertools
import math
import os

import sys
import os as _os
_root = _os.path.dirname(
    _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__))))
if _root not in sys.path:
    sys.path.insert(0, _root)
del _os, _root
from src.config.paths import ELO_HISTORY_CSV, ELO_TUNE_RESULTS_CSV  # noqa: E402
from src.elo import elo_core as core  # noqa: E402
from src.elo.beyblade_elo import (  # noqa: E402
    FORM_ALPHA, FORM_WINDOW, K_MAX, K_MIN, K_TAU, MARGIN_A, MARGIN_B, infer_target,
)
from src.elo.eval_stats import (  # noqa: E402
    bootstrap_mean_ci, constant_baseline, log_losses, paired_difference_ci,
    side_rate_baseline, verdict,
)

# ── File paths ──────────────────────────────────────────────────────────────
ELO_HISTORY_FILE = ELO_HISTORY_CSV
OUTPUT_CSV = ELO_TUNE_RESULTS_CSV

ARENA_FILTER = "Xtreme"
START_ELO = 1000
TARGET_POINTS = 4
EPSILON = 1e-15   # clip probabilities away from 0/1 for log-loss

# ── Terminal colours ────────────────────────────────────────────────────────
if os.name == "nt":
    os.system("")
RESET = "\033[0m"
BOLD = "\033[1m"
GREEN = "\033[32m"
YELLOW = "\033[33m"
CYAN = "\033[36m"
RED = "\033[31m"

# ── Default / current parameter values ─────────────────────────────────────
# Taken from the production module so the tuner can never start from stale values.
DEFAULTS = dict(
    k_max=K_MAX,
    k_min=K_MIN,
    k_tau=K_TAU,
    form_alpha=FORM_ALPHA,
    form_win=FORM_WINDOW,
    margin_a=MARGIN_A,
    margin_b=MARGIN_B,
)

# ── Search grid ─────────────────────────────────────────────────────────────
# Keep the grid manageable (~a few hundred combinations) to run in seconds.
SEARCH_GRID = dict(
    k_max=[28, 32, 36, 40],
    k_min=[12, 16, 20],
    k_tau=[10, 15, 20, 25],
    form_alpha=[1.5, 2.0, 2.5, 3.0],
    form_win=[6, 10, 14],
    margin_a=[0.15, 0.18, 0.22],
    margin_b=[1.8, 2.2, 2.6],
)


# ────────────────────────────────────────────────────────────────────────────
#  Core ELO functions: shared with production (src/elo/elo_core.py)
# ────────────────────────────────────────────────────────────────────────────

# ────────────────────────────────────────────────────────────────────────────
#  Replay ELO and collect (expected_prob, binary_outcome) for eval matches
# ────────────────────────────────────────────────────────────────────────────

def replay_elo(matches: list, holdout_start_idx: int, params: dict) -> list:
    """
    Replay the ELO sequence with the given params (same formulas as production, via elo_core).
    Return a list of (exp_a, outcome) tuples for matches whose index >= holdout_start_idx.
    """
    p = core.EloParams(**params)

    elos: dict = {}
    match_cnt: dict = {}
    form_emas: dict = {}
    results = []

    for idx, row in enumerate(matches):
        bey_a = row["BeyA"]
        bey_b = row["BeyB"]
        sa = int(row["ScoreA"])
        sb = int(row["ScoreB"])

        s_a, s_b = core.score_with_margin(sa, sb, infer_target(sa, sb), p)
        step = core.rating_step(
            elos.get(bey_a, START_ELO), elos.get(bey_b, START_ELO),
            match_cnt.get(bey_a, 0), match_cnt.get(bey_b, 0),
            form_emas.get(bey_a), form_emas.get(bey_b), s_a, s_b, p)

        # Record prediction for eval window
        if idx >= holdout_start_idx:
            results.append((step["e_a"], 1 if sa > sb else 0))

        elos[bey_a], elos[bey_b] = step["new_a"], step["new_b"]
        match_cnt[bey_a] = match_cnt.get(bey_a, 0) + 1
        match_cnt[bey_b] = match_cnt.get(bey_b, 0) + 1
        form_emas[bey_a], form_emas[bey_b] = step["form_a"], step["form_b"]

    return results


# ────────────────────────────────────────────────────────────────────────────
#  Metric computation
# ────────────────────────────────────────────────────────────────────────────

def compute_log_loss(preds: list) -> float:
    total = 0.0
    for exp_a, outcome in preds:
        p = max(min(exp_a, 1 - EPSILON), EPSILON)
        total += -(outcome * math.log(p) + (1 - outcome) * math.log(1 - p))
    return total / len(preds)


def compute_brier(preds: list) -> float:
    return sum((p - o) ** 2 for p, o in preds) / len(preds)


def reference_models(matches: list, holdout_start: int) -> dict:
    """Simple reference models, each as a list of P(A wins) on the hold-out window.

    Used to judge whether the full model (and any tuned variant) is better than
    something much simpler: a coin flip, the side-A rate, a plain fixed-K Elo, and
    the current model without form adjustment and margin.
    """
    outcomes = [1 if int(m["ScoreA"]) > int(m["ScoreB"]) else 0 for m in matches]
    side = side_rate_baseline(outcomes)[holdout_start:]
    out = {
        "always 50 %": constant_baseline(len(matches) - holdout_start),
        "side-A win rate": side,
    }
    for k in (16, 24):
        params = dict(DEFAULTS, k_max=k, k_min=k, form_alpha=0.0, margin_a=0.0)
        out[f"plain Elo, fixed K={k}"] = [p for p, _ in replay_elo(matches, holdout_start, params)]
    params = dict(DEFAULTS, form_alpha=0.0, margin_a=0.0)
    out["v3 without form + margin"] = [p for p, _ in replay_elo(matches, holdout_start, params)]
    return out


def compare_to_references(preds: list, matches: list, holdout_start: int) -> list:
    """Hold-out log loss of preds against each reference model, with paired 95 % CIs.

    Returns rows (name, log_loss, diff, lo, hi, verdict); diff is preds minus the
    reference, so a negative value means preds is better. Match days are resampled.
    """
    outcomes = [o for _, o in preds]
    probs = [p for p, _ in preds]
    dates = [m["Date"] for m in matches[holdout_start:]]
    clusters = dates if all(dates) else None
    own = log_losses(probs, outcomes)
    rows = []
    for name, ref_probs in reference_models(matches, holdout_start).items():
        ref = log_losses(ref_probs, outcomes)
        diff, lo, hi = paired_difference_ci(own, ref, clusters=clusters)
        rows.append((name, sum(ref) / len(ref), diff, lo, hi, verdict(lo, hi)))
    return rows


# ────────────────────────────────────────────────────────────────────────────
#  Main
# ────────────────────────────────────────────────────────────────────────────

def load_xtreme_matches(filepath: str) -> list:
    rows = []
    with open(filepath, newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            if row.get("arena") == ARENA_FILTER:
                try:
                    int(row["ScoreA"])
                    int(row["ScoreB"])
                except (ValueError, KeyError):
                    continue
                rows.append(row)
    return rows


def main():
    parser = argparse.ArgumentParser(
        description="ELO hyper-parameter search with temporal hold-out validation.")
    parser.add_argument("--holdout", type=float, default=0.30,
                        help="Fraction of matches to use for evaluation (default: 0.30)")
    parser.add_argument("--csv", default=ELO_HISTORY_FILE,
                        help="Path to elo_history.csv")
    parser.add_argument("--top", type=int, default=20,
                        help="Number of top results to display (default: 20)")
    args = parser.parse_args()

    print(f"\n{CYAN}{'─' * 60}{RESET}")
    print(f"{CYAN}  ELO Parameter Tuning — Temporal Hold-Out Validation{RESET}")
    print(f"{CYAN}{'─' * 60}{RESET}\n")

    print(f"{YELLOW}Loading Xtreme arena matches from {args.csv} …{RESET}")
    matches = load_xtreme_matches(args.csv)
    n_total = len(matches)
    holdout_start = int(n_total * (1 - args.holdout))
    n_holdout = n_total - holdout_start

    print(f"  Total Xtreme matches : {n_total}")
    print(f"  Train window         : first {holdout_start} matches")
    print(f"  Eval hold-out        : last  {n_holdout} matches  ({args.holdout:.0%})")
    print()

    # ── Baseline: current default parameters ────────────────────────────────
    print(f"{YELLOW}Computing baseline (current default parameters) …{RESET}")
    baseline_preds = replay_elo(matches, holdout_start, DEFAULTS)
    baseline_ll = compute_log_loss(baseline_preds)
    baseline_bs = compute_brier(baseline_preds)
    print(f"  Default Log Loss  : {baseline_ll:.4f}")
    print(f"  Default Brier     : {baseline_bs:.4f}")
    dates = [m["Date"] for m in matches[holdout_start:]]
    own = log_losses([p for p, _ in baseline_preds], [o for _, o in baseline_preds])
    _, ll_lo, ll_hi = bootstrap_mean_ci(own, dates if all(dates) else None)
    print(f"  Default Log Loss 95% CI : [{ll_lo:.4f}, {ll_hi:.4f}]  (coin flip = 0.6931)\n")

    print(f"{YELLOW}Reference models on the hold-out (current default vs. simpler models):{RESET}")
    for name, ref_ll, diff, lo, hi, v in compare_to_references(baseline_preds, matches, holdout_start):
        print(f"  {name:<26} log loss {ref_ll:.4f}   default minus it: {diff:+.4f} "
              f"[{lo:+.4f}, {hi:+.4f}]  {v}")
    print()

    # ── Grid search ─────────────────────────────────────────────────────────
    keys = list(SEARCH_GRID.keys())
    values = list(SEARCH_GRID.values())
    combos = list(itertools.product(*values))
    print(f"{YELLOW}Searching {len(combos)} parameter combinations …{RESET}")

    results = []
    for i, combo in enumerate(combos):
        params = dict(zip(keys, combo))
        preds = replay_elo(matches, holdout_start, params)
        ll = compute_log_loss(preds)
        bs = compute_brier(preds)
        results.append({**params, "log_loss": ll, "brier": bs})
        if (i + 1) % 200 == 0 or (i + 1) == len(combos):
            print(f"  … {i + 1}/{len(combos)} done", end="\r")

    print(f"  {len(combos)} combinations evaluated.{' ' * 20}")
    print()

    results.sort(key=lambda r: r["log_loss"])

    # ── Display top results ──────────────────────────────────────────────────
    col_w = 10
    headers = list(DEFAULTS.keys()) + ["log_loss", "brier"]
    header_line = "  " + "".join(h.rjust(col_w) for h in headers)
    print(f"{BOLD}Top {args.top} parameter combinations (ranked by log loss):{RESET}")
    print(header_line)
    print("  " + "─" * (col_w * len(headers)))

    for rank, r in enumerate(results[:args.top]):
        ll_delta = r["log_loss"] - baseline_ll
        if ll_delta < -0.001:
            marker = f" {GREEN}✓ {ll_delta:+.4f}{RESET}"
        elif ll_delta > 0.001:
            marker = f" {RED}✗ {ll_delta:+.4f}{RESET}"
        else:
            marker = "  (≈ baseline)"
        row_str = "  " + "".join(
            str(round(r[h], 4) if isinstance(r[h], float) else r[h]).rjust(col_w)
            for h in headers
        )
        print(row_str + marker)

    best = results[0]
    print()
    print(f"{BOLD}Best configuration:{RESET}")
    for k in DEFAULTS:
        change = ""
        if best[k] != DEFAULTS[k]:
            change = f"  {YELLOW}← default: {DEFAULTS[k]}{RESET}"
        print(f"  {k:<14} = {best[k]}{change}")
    print(f"\n  {'Log Loss':<14} : {best['log_loss']:.4f}  (default: {baseline_ll:.4f}  "
          f"Δ {best['log_loss'] - baseline_ll:+.4f})")
    print(f"  {'Brier Score':<14} : {best['brier']:.4f}  (default: {baseline_bs:.4f}  "
          f"Δ {best['brier'] - baseline_bs:+.4f})")

    best_preds = replay_elo(matches, holdout_start, {k: best[k] for k in DEFAULTS})
    best_losses = log_losses([p for p, _ in best_preds], [o for _, o in best_preds])
    d, d_lo, d_hi = paired_difference_ci(best_losses, own, clusters=dates if all(dates) else None)
    print(f"  Best minus default log loss: {d:+.4f}  95% CI [{d_lo:+.4f}, {d_hi:+.4f}]  → {verdict(d_lo, d_hi)}")
    print(f"  {YELLOW}(the best of {len(results)} combinations is selected on this same window, so even a \"better\" "
          f"verdict is optimistic){RESET}")

    if best["log_loss"] >= baseline_ll:
        print(f"\n  {YELLOW}⚠  No combination beats the default on this hold-out window.{RESET}")
        print(f"  {YELLOW}   Consider a wider grid or more match data.{RESET}")
    else:
        improvement = (baseline_ll - best["log_loss"]) / baseline_ll
        print(f"\n  {GREEN}✔  Best log loss is {improvement:.1%} better than the default.{RESET}")

    # ── Write CSV ────────────────────────────────────────────────────────────
    os.makedirs(os.path.dirname(OUTPUT_CSV), exist_ok=True)
    with open(OUTPUT_CSV, "w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=headers)
        writer.writeheader()
        writer.writerows(results)
    print(f"\n{GREEN}✔  Full results written to {OUTPUT_CSV}{RESET}\n")

    # ── Overfitting note ─────────────────────────────────────────────────────
    print(f"{CYAN}{'─' * 60}{RESET}")
    print(f"{CYAN}  Overfitting prevention note{RESET}")
    print(f"{CYAN}{'─' * 60}{RESET}")
    print("""
  The evaluation uses a TEMPORAL HOLD-OUT: predictions are only scored
  on the last {pct:.0%} of Xtreme matches.  ELO ratings entering those
  matches are built entirely from earlier data — the parameter search
  never sees future match outcomes before making predictions.

  This is the correct approach for a sequential rating system.  Standard
  k-fold cross-validation would leak future information and give falsely
  optimistic metrics.

  With only ~{n_eval} hold-out matches, some variance is unavoidable.
  Prefer parameter values that improve metrics by a meaningful margin
  (>1%) and are close to the default — small improvements on a small
  sample may be noise.  Re-evaluate after adding more match data.
""".format(pct=args.holdout, n_eval=n_holdout))


if __name__ == "__main__":
    main()
