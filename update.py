# update.py
"""
Beyblade X Unified Update Pipeline

This script serves as the single entry point to regenerate all dependent data
in the Beyblade X ELO System. It orchestrates the execution of all processing
scripts in the correct dependency order.

Pipeline Stages:
1. Core Data Generation
   - ELO calculations (beyblade_elo.py)
   - Advanced statistics (advanced_stats.py)

2. Analysis Modules
   - RPG Stats & Archetypes (rpg_stats.py)
   - Upset Analysis (upset_analysis.py)
   - Meta Balance (meta_balance.py)
   - Bey Counters (counter_checker.py)
   - Milestones (milestones.py)
   - Recommended Matches (recommended_matches.py)
   - Tournament Brackets (tournament_brackets.py)
   - Matchup Matrix (matchup_matrix.py)
   - Archetype Analytics (archetype_analytics.py)
   - Stadium Statistics (stadium_stats.py)

3. Visualization (runs by default, use --skip-plots to skip)
   - Plot Generation (gen_plots.py)

4. Export (optional, requires explicit flags)
   - PDF Leaderboard (export_leaderboard_pdf.py)
   - Google Sheets Upload (sheets_upload.py)

Usage:
    python update.py                    # Run full pipeline including plots
    python update.py --skip-plots       # Skip plot generation (faster)
    python update.py --stats-only       # Only run stats calculations
    python update.py --plots-only       # Only run plot generation
    python update.py --upload           # Include Google Sheets upload
    python update.py --pdf              # Include PDF generation
"""
import subprocess
import sys
import os
import argparse
import time
from datetime import datetime

if sys.platform == "win32":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8")


from src.config.paths import (
    ELO_DIR,
    LEADERBOARD_DIR,
    LEADERBOARD_SNAPSHOTS_DIR,
    ANALYTICS_DIR,
    PLOTS_DIR,
    PLOTS_ELO_DIR,
    PLOTS_ELO_INTERACTIVE_DIR,
    PLOTS_ELO_INTERACTIVE_DARK_DIR,
    PLOTS_POSITIONS_DIR,
    PLOTS_POSITIONS_INTERACTIVE_DIR,
    PLOTS_POSITIONS_INTERACTIVE_DARK_DIR,
    PLOTS_SEASON_DIR,
    PLOTS_SEASON_ADVANCED_DIR,
    PLOTS_SEASON_COMPARISON_DIR,
    PLOTS_PRIVATE_DIR,
)

# Add repo root to sys.path so src.config.paths can be imported.
_REPO_ROOT = os.path.dirname(os.path.abspath(__file__))
if _REPO_ROOT not in sys.path:
    sys.path.insert(0, _REPO_ROOT)

# --- Script Paths ---
# Version generation
SCRIPT_GENERATE_VERSION = "./src/utils/generate_version.py"
SCRIPT_GENERATE_CHANGELOG = "./src/utils/generate_changelog.py"

# Core data generation
SCRIPT_VALIDATE_DATA = "./src/utils/validate_data.py"
SCRIPT_BLADE_ELO = "./src/elo/beyblade_elo.py"
SCRIPT_ADVANCED_STATS = "./src/analytics/advanced_stats.py"

# Analysis modules
SCRIPT_RPG_STATS = "./src/analytics/rpg_stats.py"
SCRIPT_UPSET_ANALYSIS = "./src/analytics/upset_analysis.py"
SCRIPT_META_BALANCE = "./src/analytics/meta_balance.py"
SCRIPT_COUNTER_CHECKER = "./src/analytics/counter_checker.py"
SCRIPT_MILESTONES = "./src/analytics/milestones.py"
SCRIPT_RECOMMENDED_MATCHES = "./src/analytics/recommended_matches.py"
SCRIPT_TOURNAMENT_BRACKETS = "./src/analytics/tournament_brackets.py"
SCRIPT_MATCHUP_MATRIX = "./src/analytics/matchup_matrix.py"
SCRIPT_ARCHETYPE_ANALYTICS = "./src/analytics/archetype_analytics.py"
SCRIPT_BEY_TYPE_ANALYTICS = "./src/analytics/bey_type_analytics.py"
SCRIPT_SEASON_PROCESSING = "./src/season/season_processing.py"
SCRIPT_SEASON_FIXTURES = "./src/season/challonge_fixtures.py"
SCRIPT_STADIUM_STATS = "./src/analytics/stadium_stats.py"
SCRIPT_SEASON_STATISTICS = "./src/season/season_statistics.py"
SCRIPT_SEASON_COMPARISON = "./src/season/season_comparison.py"
SCRIPT_SEASON_META_ANALYTICS = "./src/season/season_meta_analytics.py"
SCRIPT_ELO_METRICS = "./src/elo/elo_metrics.py"
SCRIPT_VERSION_METRICS = "./src/elo/compute_version_metrics.py"
SCRIPT_VERSION_LEADERBOARDS = "./src/elo/generate_version_leaderboards.py"
SCRIPT_GLICKO_RATING = "./src/elo/glicko_rating.py"
SCRIPT_XP_SYSTEM = "./src/analytics/xp_system.py"

# Visualization
SCRIPT_GEN_PLOTS = "./src/plots/gen_plots.py"
# Individual position visualizations (required by TestScriptPaths in test_update.py)
SCRIPT_PLOT_POSITIONS = "./src/plots/individual_interactive_position.py"

# Export
SCRIPT_SHEETS_UPLOAD = "./src/export/sheets_upload.py"
SCRIPT_EXPORT_PDF = "./src/export/export_leaderboard_pdf.py"

# Enable ANSI colors in Windows terminals (no-op on other systems)
os.system("")

# --- Colors ---
RESET = "\033[0m"
BOLD = "\033[1m"
GREEN = "\033[32m"
YELLOW = "\033[33m"
CYAN = "\033[36m"
RED = "\033[31m"
DIM = "\033[2m"

env = os.environ.copy()
env["PYTHONUTF8"] = "1"  # Ensure UTF-8 encoding for subprocesses
# Ensure the repo root is on PYTHONPATH so that `from src.config.paths import ...`
# resolves correctly in every subprocess, regardless of the script's own directory.
_REPO_ROOT = os.path.dirname(os.path.abspath(__file__))
env["PYTHONPATH"] = os.pathsep.join(
    filter(None, [_REPO_ROOT, os.environ.get("PYTHONPATH", "")])
)


def ensure_output_dirs():
    """
    Create all pipeline output directories if they do not already exist.

    Generated artifact directories are listed in .gitignore and are therefore
    absent in a fresh CI checkout.  Every script that writes to one of these
    locations will raise ``FileNotFoundError`` unless the directory is created
    first.
    """
    dirs = [
        ELO_DIR,
        LEADERBOARD_DIR,
        LEADERBOARD_SNAPSHOTS_DIR,
        ANALYTICS_DIR,
        PLOTS_DIR,
        PLOTS_ELO_DIR,
        PLOTS_ELO_INTERACTIVE_DIR,
        PLOTS_ELO_INTERACTIVE_DARK_DIR,
        PLOTS_POSITIONS_DIR,
        PLOTS_POSITIONS_INTERACTIVE_DIR,
        PLOTS_POSITIONS_INTERACTIVE_DARK_DIR,
        PLOTS_SEASON_DIR,
        PLOTS_SEASON_ADVANCED_DIR,
        PLOTS_SEASON_COMPARISON_DIR,
        PLOTS_PRIVATE_DIR,
    ]
    for d in dirs:
        os.makedirs(d, exist_ok=True)


def parse_args():
    """Parse command line arguments."""
    parser = argparse.ArgumentParser(
        description="Beyblade X Unified Update Pipeline",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python update.py                    Run full pipeline (stats + analysis + plots)
  python update.py --skip-plots       Run without plot generation (faster)
  python update.py --stats-only       Only ELO and advanced stats
  python update.py --plots-only       Only generate plots
  python update.py --upload --pdf     Include upload and PDF export
        """
    )
    parser.add_argument(
        "--all", "-a",
        action="store_true",
        help="Run complete pipeline (same as default, included for clarity)"
    )
    parser.add_argument(
        "--stats-only",
        action="store_true",
        help="Only run core statistics (ELO + Advanced Stats)"
    )
    parser.add_argument(
        "--plots-only",
        action="store_true",
        help="Only run visualization/plot generation"
    )
    parser.add_argument(
        "--skip-plots", "-s",
        action="store_true",
        help="Skip plot generation (faster updates)"
    )
    parser.add_argument(
        "--upload", "-u",
        action="store_true",
        help="Upload data to Google Sheets after processing"
    )
    parser.add_argument(
        "--pdf", "-p",
        action="store_true",
        help="Generate PDF leaderboard after processing"
    )
    parser.add_argument(
        "--verbose", "-v",
        action="store_true",
        help="Show detailed output from each script"
    )
    return parser.parse_args()


def log_step(message, level="info"):
    """
    Log a pipeline step with formatting and timestamp.

    Args:
        message (str): The message to log
        level (str): Log level, one of:
            - "info": Standard progress message (yellow arrow)
            - "success": Successful completion (green checkmark)
            - "error": Error message (red X)
            - "header": Pipeline header (cyan decorated box)
            - "section": Section divider (yellow arrow prefix)
    """
    timestamp = datetime.now().strftime("%H:%M:%S")
    if level == "info":
        print(f"{DIM}[{timestamp}]{RESET} {YELLOW}→{RESET} {message}")
    elif level == "success":
        print(f"{DIM}[{timestamp}]{RESET} {GREEN}✓{RESET} {message}")
    elif level == "error":
        print(f"{DIM}[{timestamp}]{RESET} {RED}✗{RESET} {message}")
    elif level == "header":
        print(f"\n{BOLD}{CYAN}{'=' * 60}{RESET}")
        print(f"{BOLD}{CYAN}  {message}{RESET}")
        print(f"{BOLD}{CYAN}{'=' * 60}{RESET}\n")
    elif level == "section":
        print(f"\n{BOLD}{YELLOW}▶ {message}{RESET}")


def run_script(script_path, description, verbose=False, stream_output=False, extra_args=None):
    """
    Run a Python script and handle its output.

    Args:
        script_path (str): Path to the Python script to execute
        description (str): Human-readable description of the script for logging
        verbose (bool): If True, prints detailed output from the script.
            Default is False.
        stream_output (bool): If True, streams output line-by-line in real-time.
            Use for long-running scripts like plot generation. Default is False.
        extra_args (list[str] | None): Optional list of CLI args to pass to the
            script.

    Returns:
        tuple: A tuple containing:
            - success (bool): True if script exited with code 0
            - duration (float): Execution time in seconds
    """
    log_step(f"{description}...")
    start_time = time.time()

    try:
        args = [sys.executable, script_path]
        if extra_args:
            args.extend(extra_args)

        if stream_output:
            stream_args = [sys.executable, "-u", script_path]
            if extra_args:
                stream_args.extend(extra_args)
            # Stream output in real-time for long-running scripts
            process = subprocess.Popen(
                stream_args,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                env=env,
                encoding="utf-8"
            )
            captured_lines = []
            for line in process.stdout:
                captured_lines.append(line)
                if verbose:
                    print(f"    {line}", end="")
            process.wait()
            returncode = process.returncode
            stdout = "".join(captured_lines)
            stderr = ""
        else:
            # Capture output for shorter scripts
            result = subprocess.run(
                args,
                capture_output=True,
                text=True,
                env=env,
                encoding="utf-8"
            )
            returncode = result.returncode
            stdout = result.stdout
            stderr = result.stderr

        duration = time.time() - start_time

        if returncode == 0:
            log_step(f"{description} ({duration:.1f}s)", "success")
            if verbose and stdout:
                for line in stdout.strip().split("\n"):
                    print(f"    {line}")
            return True, duration
        else:
            log_step(f"{description} failed (exit code {returncode})", "error")
            err_output = stderr or stdout
            if err_output:
                for line in err_output.strip().split("\n"):
                    print(f"    {RED}{line}{RESET}")
            return False, duration

    except FileNotFoundError:
        duration = time.time() - start_time
        log_step(f"{description} - script not found: {script_path}", "error")
        return False, duration
    except Exception as e:
        duration = time.time() - start_time
        log_step(f"{description} - error: {e}", "error")
        return False, duration


def run_version_generation(verbose=False):
    """Generate version information from Git."""
    log_step("Version Generation", "section")
    results = []

    success, duration = run_script(
        SCRIPT_GENERATE_VERSION,
        "Generate Version Info",
        verbose=verbose
    )
    results.append(("Version Generation", success, duration))

    return results


def run_changelog_generation(verbose=False):
    """Generate changelog from Git history."""
    log_step("Changelog Generation", "section")
    results = []

    success, duration = run_script(
        SCRIPT_GENERATE_CHANGELOG,
        "Generate Changelog",
        verbose=verbose
    )
    results.append(("Changelog Generation", success, duration))

    return results


def run_core_stats(verbose=False):
    """Run core statistics generation (ELO + Advanced Stats)."""
    log_step("Core Statistics", "section")
    results = []

    # Step 0: Sanity checks on the raw match data (errors fail the step)
    success, duration = run_script(
        SCRIPT_VALIDATE_DATA,
        "Data Validation",
        verbose=verbose
    )
    results.append(("Data Validation", success, duration))

    # Step 1: ELO Calculations
    success, duration = run_script(
        SCRIPT_BLADE_ELO,
        "ELO Calculations",
        verbose=verbose
    )
    results.append(("ELO Calculations", success, duration))

    # Step 2: Historical Version Leaderboards (V1/V2, depends on matches.csv)
    success, duration = run_script(
        SCRIPT_VERSION_LEADERBOARDS,
        "Historical ELO Version Leaderboards",
        verbose=verbose
    )
    results.append(("Historical ELO Version Leaderboards", success, duration))

    # Step 3: Glicko-2 ranking (runs alongside ELO, depends on elo_history.csv)
    success, duration = run_script(
        SCRIPT_GLICKO_RATING,
        "Glicko-2 Ranking",
        verbose=verbose
    )
    results.append(("Glicko-2 Ranking", success, duration))

    # Step 4: Advanced Statistics (depends on ELO)
    success, duration = run_script(
        SCRIPT_ADVANCED_STATS,
        "Advanced Statistics",
        verbose=verbose
    )
    results.append(("Advanced Statistics", success, duration))

    return results


def run_analysis_modules(verbose=False):
    """Run all analysis modules."""
    log_step("Analysis Modules", "section")
    results = []

    # RPG Stats & Archetypes (depends on advanced_leaderboard)
    success, duration = run_script(
        SCRIPT_RPG_STATS,
        "RPG Stats & Archetypes",
        verbose=verbose
    )
    results.append(("RPG Stats", success, duration))

    # Upset Analysis (depends on elo_history)
    success, duration = run_script(
        SCRIPT_UPSET_ANALYSIS,
        "Upset Analysis",
        verbose=verbose
    )
    results.append(("Upset Analysis", success, duration))

    # Meta Balance (depends on elo_history, beys_data, advanced_leaderboard)
    success, duration = run_script(
        SCRIPT_META_BALANCE,
        "Meta Balance Analysis",
        verbose=verbose
    )
    results.append(("Meta Balance", success, duration))

    # Bey Counters
    success, duration = run_script(
        SCRIPT_COUNTER_CHECKER,
        "Bey Counters",
        verbose=verbose
    )
    results.append(("Bey Counters", success, duration))

    # Milestones (depends on matches, rounds, elo_history, elo_timeseries)
    success, duration = run_script(
        SCRIPT_MILESTONES,
        "Milestones Calculation",
        verbose=verbose
    )
    results.append(("Milestones", success, duration))

    # Recommended Matches (depends on leaderboard, advanced_leaderboard, matches)
    success, duration = run_script(
        SCRIPT_RECOMMENDED_MATCHES,
        "Recommended Matches",
        verbose=verbose
    )
    results.append(("Recommended Matches", success, duration))

    # Tournament Brackets (depends on leaderboard, matches)
    success, duration = run_script(
        SCRIPT_TOURNAMENT_BRACKETS,
        "Tournament Brackets for Low-Data Beys",
        verbose=verbose
    )
    results.append(("Tournament Brackets", success, duration))

    # Matchup Matrix (depends on matches, leaderboard, rpg_stats)
    success, duration = run_script(
        SCRIPT_MATCHUP_MATRIX,
        "Matchup Matrix",
        verbose=verbose
    )
    results.append(("Matchup Matrix", success, duration))

    # Archetype Analytics (depends on rpg_stats, advanced_leaderboard, matches, elo_history)
    success, duration = run_script(
        SCRIPT_ARCHETYPE_ANALYTICS,
        "Archetype Analytics",
        verbose=verbose
    )
    results.append(("Archetype Analytics", success, duration))

    # Bey Type Analytics (depends on beys_data, advanced_leaderboard, matches, elo_history)
    success, duration = run_script(
        SCRIPT_BEY_TYPE_ANALYTICS,
        "Bey Type Analytics",
        verbose=verbose
    )
    results.append(("Bey Type Analytics", success, duration))

    # Season Processing (depends on matches, leaderboard)
    success, duration = run_script(
        SCRIPT_SEASON_PROCESSING,
        "Season Processing",
        verbose=verbose
    )
    results.append(("Season Processing", success, duration))

    # Challonge fixtures sync (depends on matches.csv + api_jsons)
    success, duration = run_script(
        SCRIPT_SEASON_FIXTURES,
        "Challonge Fixtures Sync",
        verbose=verbose,
        extra_args=["--update-fixtures", "--generate-remaining", "--format", "both"]
    )
    results.append(("Challonge Fixtures Sync", success, duration))

    # Stadium Statistics (depends on matches, elo_history, rounds, rpg_stats)
    success, duration = run_script(
        SCRIPT_STADIUM_STATS,
        "Stadium Statistics",
        verbose=verbose
    )
    results.append(("Stadium Statistics", success, duration))

    # Season Statistics (depends on matches, rounds)
    success, duration = run_script(
        SCRIPT_SEASON_STATISTICS,
        "Season Statistics & Analytics",
        verbose=verbose
    )
    results.append(("Season Statistics", success, duration))

    # Season Comparison Analytics (depends on matches, elo_history, leaderboard)
    success, duration = run_script(
        SCRIPT_SEASON_COMPARISON,
        "Season vs Global Comparison Analytics",
        verbose=verbose
    )
    results.append(("Season Comparison", success, duration))

    # Season Meta Analytics (depends on matches, elo_history, rpg_stats, leaderboard)
    success, duration = run_script(
        SCRIPT_SEASON_META_ANALYTICS,
        "Advanced Season Meta Analytics",
        verbose=verbose
    )
    results.append(("Season Meta Analytics", success, duration))

    # ELO Metrics (depends on elo_history)
    success, duration = run_script(
        SCRIPT_ELO_METRICS,
        "ELO System Metrics",
        verbose=verbose
    )
    results.append(("ELO Metrics", success, duration))

    # Historical Version Metrics (V1/V2, depends on matches.csv)
    success, duration = run_script(
        SCRIPT_VERSION_METRICS,
        "Historical ELO Version Metrics",
        verbose=verbose
    )
    results.append(("Historical ELO Version Metrics", success, duration))

    # XP / Level System (depends on matches.csv + elo_history.csv)
    success, duration = run_script(
        SCRIPT_XP_SYSTEM,
        "XP & Level System",
        verbose=verbose
    )
    results.append(("XP & Level System", success, duration))

    return results


def run_visualizations(verbose=False):
    """Run visualization generation."""
    log_step("Visualizations", "section")
    results = []

    # Main plot generation (streams output due to longer runtime)
    success, duration = run_script(
        SCRIPT_GEN_PLOTS,
        "Plot Generation",
        verbose=verbose,
        stream_output=True
    )
    results.append(("Plot Generation", success, duration))

    return results


def run_exports(args, verbose=False):
    """Run optional export steps."""
    results = []

    if args.pdf:
        log_step("Exports", "section")
        success, duration = run_script(
            SCRIPT_EXPORT_PDF,
            "PDF Leaderboard",
            verbose=verbose
        )
        results.append(("PDF Export", success, duration))

    if args.upload:
        if not args.pdf:
            log_step("Exports", "section")
        success, duration = run_script(
            SCRIPT_SHEETS_UPLOAD,
            "Google Sheets Upload",
            verbose=verbose,
            stream_output=True
        )
        results.append(("Sheets Upload", success, duration))

    return results


def print_summary(all_results, total_time):
    """Print a summary of the pipeline execution."""
    print(f"\n{BOLD}{CYAN}{'=' * 60}{RESET}")
    print(f"{BOLD}{CYAN}  Pipeline Summary{RESET}")
    print(f"{BOLD}{CYAN}{'=' * 60}{RESET}\n")

    successes = sum(1 for _, success, _ in all_results if success)
    failures = sum(1 for _, success, _ in all_results if not success)

    for name, success, duration in all_results:
        status = f"{GREEN}✓{RESET}" if success else f"{RED}✗{RESET}"
        print(f"  {status} {name}: {duration:.1f}s")

    print(f"\n  {BOLD}Total:{RESET} {len(all_results)} steps")
    print(f"  {GREEN}Passed:{RESET} {successes}")
    if failures > 0:
        print(f"  {RED}Failed:{RESET} {failures}")
    print(f"  {BOLD}Duration:{RESET} {total_time:.1f}s")

    if failures == 0:
        print(f"\n{GREEN}{BOLD}✓ Pipeline completed successfully!{RESET}")
    else:
        print(f"\n{RED}{BOLD}✗ Pipeline completed with {failures} failure(s){RESET}")


def determine_pipeline_stages(args):
    """
    Determine which pipeline stages to run based on command line arguments.

    Args:
        args: Parsed command line arguments

    Returns:
        dict: Dictionary with boolean flags for each stage:
            - run_stats: Whether to run core statistics
            - run_analysis: Whether to run analysis modules
            - run_plots: Whether to run visualizations
    """
    # --plots-only: skip stats and analysis, only run plots
    # --stats-only: only run core stats, skip analysis and plots
    # --skip-plots: run stats and analysis, skip plots
    # --all and default: run stats, analysis and plots

    run_stats = not args.plots_only
    run_analysis = not args.plots_only and not args.stats_only
    run_plots = args.all or args.plots_only or (not args.skip_plots and not args.stats_only)

    return {
        "run_stats": run_stats,
        "run_analysis": run_analysis,
        "run_plots": run_plots
    }


def main():
    """Main entry point for the update pipeline."""
    args = parse_args()
    start_time = time.time()
    all_results = []

    log_step("Beyblade X Update Pipeline", "header")

    # Ensure all output directories exist before any script tries to write to
    # them.  These directories are gitignored and therefore absent in a fresh
    # CI checkout.
    ensure_output_dirs()

    # Always generate version information first
    results = run_version_generation(verbose=args.verbose)
    all_results.extend(results)

    # Also generate changelog
    results = run_changelog_generation(verbose=args.verbose)
    all_results.extend(results)

    # Determine what to run based on arguments
    stages = determine_pipeline_stages(args)

    # Execute pipeline stages
    if stages["run_stats"]:
        results = run_core_stats(verbose=args.verbose)
        all_results.extend(results)

    if stages["run_analysis"]:
        results = run_analysis_modules(verbose=args.verbose)
        all_results.extend(results)

    if stages["run_plots"]:
        results = run_visualizations(verbose=args.verbose)
        all_results.extend(results)

    # Optional exports
    results = run_exports(args, verbose=args.verbose)
    all_results.extend(results)

    # Print summary
    total_time = time.time() - start_time
    print_summary(all_results, total_time)

    # Exit with a non-zero code when any step failed so that CI workflows can
    # detect pipeline failures reliably.
    failures = sum(1 for _, success, _ in all_results if not success)
    if failures > 0:
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
