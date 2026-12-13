"""
Unit tests for season_manager.py module.
Tests season initialization, points calculation, league tables, and promotion/relegation logic.
"""
import sys
import os

# Add src directory to path for imports
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src', 'season'))

from season_manager import (
    calculate_season_points,
    initialize_season,
    initialize_season_from_results,
    get_league_table,
    get_promotion_relegation,
    generate_season_archive,
    schedule_round_robin,
    POINTS_WIN,
    POINTS_DOMINANT_WIN,
    POINTS_LOSS,
    AUTO_PROMOTIONS_PER_TIER,
    AUTO_RELEGATIONS_PER_TIER
)


class TestSeasonPointsCalculation:
    """Tests for season points calculation."""

    def test_regular_win(self):
        """Regular win should give 3 points to winner, 0 to loser."""
        sp_a, sp_b = calculate_season_points(4, 3)
        assert sp_a == POINTS_WIN
        assert sp_b == POINTS_LOSS

    def test_dominant_win_4_0(self):
        """4-0 win should be dominant (4 points)."""
        sp_a, sp_b = calculate_season_points(4, 0)
        assert sp_a == POINTS_DOMINANT_WIN
        assert sp_b == POINTS_LOSS

    def test_dominant_win_5_0(self):
        """5-0 win should be dominant (4 points)."""
        sp_a, sp_b = calculate_season_points(5, 0)
        assert sp_a == POINTS_DOMINANT_WIN
        assert sp_b == POINTS_LOSS

    def test_dominant_win_6_0(self):
        """6-0 win should be dominant (4 points)."""
        sp_a, sp_b = calculate_season_points(6, 0)
        assert sp_a == POINTS_DOMINANT_WIN
        assert sp_b == POINTS_LOSS

    def test_non_dominant_4_1(self):
        """4-1 win should not be dominant (3 points)."""
        sp_a, sp_b = calculate_season_points(4, 1)
        assert sp_a == POINTS_WIN
        assert sp_b == POINTS_LOSS

    def test_non_dominant_4_2(self):
        """4-2 win should not be dominant (3 points)."""
        sp_a, sp_b = calculate_season_points(4, 2)
        assert sp_a == POINTS_WIN
        assert sp_b == POINTS_LOSS

    def test_close_match(self):
        """Close match should give 3 points to winner."""
        sp_a, sp_b = calculate_season_points(4, 3)
        assert sp_a == POINTS_WIN
        assert sp_b == POINTS_LOSS

    def test_loser_perspective(self):
        """Loser always gets 0 points."""
        sp_a, sp_b = calculate_season_points(2, 5)
        assert sp_a == POINTS_LOSS
        assert sp_b == POINTS_WIN

    def test_draw(self):
        """Draw should give 0 points to both (edge case)."""
        sp_a, sp_b = calculate_season_points(3, 3)
        assert sp_a == 0
        assert sp_b == 0


class TestSeasonInitialization:
    """Tests for season initialization with tier assignments."""

    def test_initialize_season_basic(self):
        """Should create season with correct tier assignments."""
        beys = [(f"Bey{i}", 1500 - i * 10) for i in range(40)]
        season_data = initialize_season("S2", beys)

        assert season_data["season_id"] == "S2"
        assert season_data["status"] == "active"
        # 4-tier system: Top 32 in league, bottom 8 in qualification pool
        assert len(season_data["tier_assignments"]) == 32
        assert len(season_data.get("qualification_pool", [])) == 8

    def test_tier_assignment_by_elo(self):
        """Beys should be assigned to tiers based on ELO ranking."""
        beys = [(f"Bey{i}", 2000 - i * 10) for i in range(40)]
        season_data = initialize_season("S2", beys)

        # Top 8 should be in Tier 1
        for i in range(8):
            bey_name = f"Bey{i}"
            assert season_data["tier_assignments"][bey_name]["tier"] == 1

        # Next 8 should be in Tier 2
        for i in range(8, 16):
            bey_name = f"Bey{i}"
            assert season_data["tier_assignments"][bey_name]["tier"] == 2

        # Beys 16-23 should be in Tier 3
        for i in range(16, 24):
            bey_name = f"Bey{i}"
            assert season_data["tier_assignments"][bey_name]["tier"] == 3

        # Beys 24-31 should be in Tier 4
        for i in range(24, 32):
            bey_name = f"Bey{i}"
            assert season_data["tier_assignments"][bey_name]["tier"] == 4

        # Bottom 8 should be in qualification pool (not in tier assignments)
        qual_pool_beys = [entry["bey"] for entry in season_data.get("qualification_pool", [])]
        for i in range(32, 40):
            bey_name = f"Bey{i}"
            assert bey_name not in season_data["tier_assignments"]
            assert bey_name in qual_pool_beys

    def test_invalid_bey_count(self):
        """Exactly 32 beys should produce a full 4-tier league with no qualification pool."""
        beys = [(f"Bey{i}", 1500) for i in range(32)]
        season_data = initialize_season("S2", beys)
        assert len(season_data["tier_assignments"]) == 32
        assert len(season_data.get("qualification_pool", [])) == 0

    def test_initialize_season_legacy_s1(self):
        """S1 should use legacy 3×10 format: top 30 in league, rest in qualification pool."""
        beys = [(f"Bey{i}", 1500 - i * 10) for i in range(40)]
        season_data = initialize_season("S1", beys)

        assert season_data["season_id"] == "S1"
        # Legacy 3-tier system: Top 30 in league, bottom 10 in qualification pool
        assert len(season_data["tier_assignments"]) == 30
        assert len(season_data.get("qualification_pool", [])) == 10
        # Top 10 should be in Tier 1
        for i in range(10):
            assert season_data["tier_assignments"][f"Bey{i}"]["tier"] == 1


class TestLeagueTable:
    """Tests for league table generation."""

    def test_empty_table(self):
        """Empty matches should return empty table."""
        matches = []
        table = get_league_table(matches, 1, "S1")
        assert len(table) == 0

    def test_basic_table(self):
        """Should correctly calculate standings."""
        matches = [
            {
                "match_type": "season",
                "season_id": "S1",
                "tier": 1,
                "bey_a": "BeyA",
                "bey_b": "BeyB",
                "score_a": 4,
                "score_b": 0,
                "elo_a": 1500,
                "elo_b": 1400
            },
            {
                "match_type": "season",
                "season_id": "S1",
                "tier": 1,
                "bey_a": "BeyA",
                "bey_b": "BeyC",
                "score_a": 4,
                "score_b": 2,
                "elo_a": 1500,
                "elo_b": 1450
            }
        ]

        table = get_league_table(matches, 1, "S1")
        assert len(table) == 3  # BeyA, BeyB, BeyC

        # BeyA should be first (2 wins, 4+4=8 season points)
        assert table[0]["bey"] == "BeyA"
        assert table[0]["wins"] == 2
        assert table[0]["losses"] == 0
        assert table[0]["position"] == 1

    def test_table_sorting_by_season_points(self):
        """Table should be sorted by season points first."""
        matches = [
            {
                "match_type": "season",
                "season_id": "S1",
                "tier": 1,
                "bey_a": "Winner",
                "bey_b": "Loser",
                "score_a": 4,
                "score_b": 0,
                "elo_a": 1400,
                "elo_b": 1500
            }
        ]

        table = get_league_table(matches, 1, "S1")
        assert table[0]["bey"] == "Winner"
        assert table[0]["season_points"] == POINTS_DOMINANT_WIN
        assert table[1]["bey"] == "Loser"
        assert table[1]["season_points"] == POINTS_LOSS

    def test_point_difference_calculation(self):
        """Point difference should be calculated correctly."""
        matches = [
            {
                "match_type": "season",
                "season_id": "S1",
                "tier": 1,
                "bey_a": "BeyA",
                "bey_b": "BeyB",
                "score_a": 5,
                "score_b": 2,
                "elo_a": 1500,
                "elo_b": 1400
            }
        ]

        table = get_league_table(matches, 1, "S1")
        assert table[0]["point_diff"] == 3  # 5 - 2
        assert table[1]["point_diff"] == -3  # 2 - 5

    def test_ppr_ppw_without_rounds_data(self):
        """PPR and PPW should be 0 when no rounds_data is provided (rw + rl = 0)."""
        matches = [
            {
                "match_type": "season",
                "season_id": "S1",
                "tier": 1,
                "match_id": "M001",
                "bey_a": "Winner",
                "bey_b": "Loser",
                "score_a": 4,
                "score_b": 2,
                "elo_a": 1500,
                "elo_b": 1400,
            }
        ]
        table = get_league_table(matches, 1, "S1")
        # Without rounds_data, rw = rl = 0 → total_rounds = 0 → ppr = ppw = 0.0
        for entry in table:
            assert entry["ppr"] == 0.0
            assert entry["ppw"] == 0.0

    def test_ppr_ppw_with_rounds_data(self):
        """PPR = individual round points / rounds played, PPW = round points / rounds won."""
        matches = [
            {
                "match_type": "season",
                "season_id": "S1",
                "tier": 1,
                "match_id": "M001",
                "bey_a": "Alpha",
                "bey_b": "Beta",
                "score_a": 4,
                "score_b": 2,
                "elo_a": 1500,
                "elo_b": 1400,
            }
        ]
        # Alpha wins 3 rounds (1+2+1=4 pts), Beta wins 2 rounds (1+1=2 pts)
        rounds_data = {
            "M001": [
                {"round_number": 1, "winner": "Alpha", "finish_type": "spin", "points_awarded": 1},
                {"round_number": 2, "winner": "Beta", "finish_type": "spin", "points_awarded": 1},
                {"round_number": 3, "winner": "Alpha", "finish_type": "burst", "points_awarded": 2},
                {"round_number": 4, "winner": "Alpha", "finish_type": "spin", "points_awarded": 1},
                {"round_number": 5, "winner": "Beta", "finish_type": "spin", "points_awarded": 1},
            ]
        }
        table = get_league_table(matches, 1, "S1", rounds_data=rounds_data)
        alpha = next(e for e in table if e["bey"] == "Alpha")
        beta = next(e for e in table if e["bey"] == "Beta")

        # Alpha: 4 round pts, 3 rw, 2 rl → PPR = 4/(3+2) = 0.8, PPW = 4/3 = 1.33
        assert alpha["ppr"] == round(4 / 5, 2)   # 0.8
        assert alpha["ppw"] == round(4 / 3, 2)   # 1.33
        # Beta: 2 round pts, 2 rw, 3 rl → PPR = 2/(2+3) = 0.4, PPW = 2/2 = 1.0
        assert beta["ppr"] == round(2 / 5, 2)    # 0.4
        assert beta["ppw"] == round(2 / 2, 2)    # 1.0

    def test_rw_rl_with_rounds_data(self):
        """RW and RL should be computed from rounds data when provided."""
        matches = [
            {
                "match_type": "season",
                "season_id": "S1",
                "tier": 1,
                "match_id": "M001",
                "bey_a": "Alpha",
                "bey_b": "Beta",
                "score_a": 4,
                "score_b": 2,
                "elo_a": 1500,
                "elo_b": 1400,
            }
        ]
        # Alpha wins 3 rounds, Beta wins 2 rounds
        rounds_data = {
            "M001": [
                {"round_number": 1, "winner": "Alpha", "finish_type": "spin", "points_awarded": 1},
                {"round_number": 2, "winner": "Beta", "finish_type": "spin", "points_awarded": 1},
                {"round_number": 3, "winner": "Alpha", "finish_type": "burst", "points_awarded": 2},
                {"round_number": 4, "winner": "Alpha", "finish_type": "spin", "points_awarded": 1},
                {"round_number": 5, "winner": "Beta", "finish_type": "spin", "points_awarded": 1},
            ]
        }
        table = get_league_table(matches, 1, "S1", rounds_data=rounds_data)
        alpha = next(e for e in table if e["bey"] == "Alpha")
        beta = next(e for e in table if e["bey"] == "Beta")

        assert alpha["rw"] == 3
        assert alpha["rl"] == 2
        assert beta["rw"] == 2
        assert beta["rl"] == 3

    def test_rw_rl_zero_without_rounds_data(self):
        """RW and RL should both be 0 when no rounds_data is provided."""
        matches = [
            {
                "match_type": "season",
                "season_id": "S1",
                "tier": 1,
                "match_id": "M001",
                "bey_a": "Alpha",
                "bey_b": "Beta",
                "score_a": 4,
                "score_b": 2,
                "elo_a": 1500,
                "elo_b": 1400,
            }
        ]
        table = get_league_table(matches, 1, "S1")
        for entry in table:
            assert entry["rw"] == 0
            assert entry["rl"] == 0

    def test_ppr_multiple_matches(self):
        """PPR should be round-points / rounds-played (requires rounds_data)."""
        matches = [
            {
                "match_type": "season",
                "season_id": "S1",
                "tier": 1,
                "match_id": "M001",
                "bey_a": "Alpha",
                "bey_b": "Beta",
                "score_a": 4,
                "score_b": 0,
                "elo_a": 1500,
                "elo_b": 1400,
            },
            {
                "match_type": "season",
                "season_id": "S1",
                "tier": 1,
                "match_id": "M002",
                "bey_a": "Alpha",
                "bey_b": "Gamma",
                "score_a": 0,
                "score_b": 4,
                "elo_a": 1500,
                "elo_b": 1450,
            },
        ]
        # Alpha: M001 wins 4 rounds (+4 pts), M002 loses 4 rounds (0 pts)
        # rw=4, rl=4, points_for=4 → PPR = 4/8 = 0.5, PPW = 4/4 = 1.0
        rounds_data = {
            "M001": [
                {"round_number": i, "winner": "Alpha", "finish_type": "spin", "points_awarded": 1}
                for i in range(1, 5)
            ],
            "M002": [
                {"round_number": i, "winner": "Gamma", "finish_type": "spin", "points_awarded": 1}
                for i in range(1, 5)
            ],
        }
        table = get_league_table(matches, 1, "S1", rounds_data=rounds_data)
        alpha = next(e for e in table if e["bey"] == "Alpha")
        assert alpha["ppr"] == round(4 / 8, 2)   # 0.5
        assert alpha["ppw"] == round(4 / 4, 2)   # 1.0


class TestPromotionRelegation:
    """Tests for promotion and relegation logic."""

    def test_automatic_promotion(self):
        """Tier II rank 1 should be promoted automatically; Tier III ranks 1-2 promoted."""
        league_tables = {
            2: [
                {"bey": f"T2-Bey{i}", "position": i, "elo": 1400}
                for i in range(1, 9)
            ],
            3: [
                {"bey": f"T3-Bey{i}", "position": i, "elo": 1300}
                for i in range(1, 9)
            ]
        }

        season_data = {}
        pr = get_promotion_relegation(season_data, league_tables)

        # Should have 1 auto-promotion from Tier 2 (rank 1 only)
        tier2_promotions = [p for p in pr["automatic_promotion"] if p["from_tier"] == 2]
        assert len(tier2_promotions) == AUTO_PROMOTIONS_PER_TIER[2]
        assert tier2_promotions[0]["bey"] == "T2-Bey1"

        # Should have 2 auto-promotions from Tier 3 (ranks 1-2)
        tier3_promotions = [p for p in pr["automatic_promotion"] if p["from_tier"] == 3]
        assert len(tier3_promotions) == AUTO_PROMOTIONS_PER_TIER[3]
        assert tier3_promotions[0]["bey"] == "T3-Bey1"
        assert tier3_promotions[1]["bey"] == "T3-Bey2"

    def test_automatic_relegation(self):
        """Tier I rank 8 should be relegated; Tier II ranks 7-8 relegated."""
        league_tables = {
            1: [
                {"bey": f"T1-Bey{i}", "position": i, "elo": 1500}
                for i in range(1, 9)
            ],
            2: [
                {"bey": f"T2-Bey{i}", "position": i, "elo": 1400}
                for i in range(1, 9)
            ]
        }

        season_data = {}
        pr = get_promotion_relegation(season_data, league_tables)

        # Should have 1 auto-relegation from Tier 1 (rank 8 only)
        tier1_relegations = [r for r in pr["automatic_relegation"] if r["from_tier"] == 1]
        assert len(tier1_relegations) == AUTO_RELEGATIONS_PER_TIER[1]
        assert tier1_relegations[0]["bey"] == "T1-Bey8"

        # Should have 2 auto-relegations from Tier 2 (ranks 7-8)
        tier2_relegations = [r for r in pr["automatic_relegation"] if r["from_tier"] == 2]
        assert len(tier2_relegations) == AUTO_RELEGATIONS_PER_TIER[2]
        assert tier2_relegations[0]["bey"] == "T2-Bey8"
        assert tier2_relegations[1]["bey"] == "T2-Bey7"

    def test_relegation_matches(self):
        """Playoff matches should be scheduled at correct positions."""
        league_tables = {
            1: [{"bey": f"T1-Bey{i}", "position": i, "elo": 1500} for i in range(1, 9)],
            2: [{"bey": f"T2-Bey{i}", "position": i, "elo": 1400} for i in range(1, 9)]
        }

        season_data = {}
        pr = get_promotion_relegation(season_data, league_tables)

        # Should have playoff match between Tier 1 rank 7 and Tier 2 rank 2
        t1_t2_match = [m for m in pr["relegation_matches"]
                       if m["higher_tier"] == 1 and m["lower_tier"] == 2]
        assert len(t1_t2_match) == 1
        assert t1_t2_match[0]["higher_bey"] == "T1-Bey7"
        assert t1_t2_match[0]["lower_bey"] == "T2-Bey2"

    def test_tier4_qualification_candidates(self):
        """Tier IV ranks 5-8 should enter qualification pool."""
        league_tables = {
            4: [{"bey": f"T4-Bey{i}", "position": i, "elo": 1200} for i in range(1, 9)]
        }

        season_data = {}
        pr = get_promotion_relegation(season_data, league_tables)

        # Positions 5-8 should be qualification candidates
        assert len(pr["qualification_candidates"]) == 4
        candidate_positions = [c["position"] for c in pr["qualification_candidates"]]
        assert 5 in candidate_positions
        assert 8 in candidate_positions


class TestRoundRobinScheduling:
    """Tests for round-robin match scheduling."""

    def test_schedule_8_beys(self):
        """8 beys should generate 28 matches (8 * 7 / 2)."""
        beys = [f"Bey{i}" for i in range(1, 9)]
        matches = schedule_round_robin(beys)
        assert len(matches) == 28

    def test_each_pair_once(self):
        """Each pair should meet exactly once."""
        beys = ["A", "B", "C", "D"]
        matches = schedule_round_robin(beys)

        # Convert to set of frozensets for comparison
        pairs = {frozenset([a, b]) for a, b in matches}

        # Should have 6 unique pairs
        assert len(pairs) == 6
        assert frozenset(["A", "B"]) in pairs
        assert frozenset(["A", "C"]) in pairs
        assert frozenset(["A", "D"]) in pairs
        assert frozenset(["B", "C"]) in pairs
        assert frozenset(["B", "D"]) in pairs
        assert frozenset(["C", "D"]) in pairs

    def test_empty_list(self):
        """Empty list should return no matches."""
        matches = schedule_round_robin([])
        assert len(matches) == 0

    def test_single_bey(self):
        """Single bey should return no matches."""
        matches = schedule_round_robin(["Bey1"])
        assert len(matches) == 0


class TestInitializeSeasonFromResults:
    """Tests for initialize_season_from_results()."""

    # ---------------------------------------------------------------------------
    # Helpers
    # ---------------------------------------------------------------------------

    @staticmethod
    def _make_tier_assignments(tiers_beys: dict) -> dict:
        """Build a tier_assignments dict from {tier: [bey, ...]}."""
        ta = {}
        for tier, beys in tiers_beys.items():
            for bey in beys:
                ta[bey] = {"tier": tier, "start_elo": 1000.0}
        return ta

    @staticmethod
    def _make_elo_lookup(tier_assignments: dict) -> dict:
        """Build an elo_lookup from tier_assignments (uniform ELO for simplicity)."""
        return {bey: data["start_elo"] for bey, data in tier_assignments.items()}

    # ---------------------------------------------------------------------------
    # Basic promotion / relegation
    # ---------------------------------------------------------------------------

    def test_auto_promotion_moves_bey_up(self):
        """A bey in automatic_promotion should move from its current tier to tier-1."""
        ta = self._make_tier_assignments({
            1: ["T1A", "T1B"],
            2: ["T2A", "T2B"],
        })
        promo_relg = {
            "automatic_promotion": [
                {"bey": "T2A", "from_tier": 2, "to_tier": 1}
            ],
            "automatic_relegation": [],
            "relegation_matches": [],
            "qualification_candidates": [],
        }
        elo_lookup = self._make_elo_lookup(ta)
        season_data, warnings = initialize_season_from_results(
            "S2", ta, [], promo_relg, elo_lookup
        )
        assignments = season_data["tier_assignments"]
        assert assignments["T2A"]["tier"] == 1, "T2A should be promoted to tier 1"

    def test_auto_relegation_moves_bey_down(self):
        """A bey in automatic_relegation should move from its current tier to tier+1."""
        ta = self._make_tier_assignments({
            1: ["T1A", "T1B"],
            2: ["T2A", "T2B"],
        })
        promo_relg = {
            "automatic_promotion": [],
            "automatic_relegation": [
                {"bey": "T1B", "from_tier": 1, "to_tier": 2}
            ],
            "relegation_matches": [],
            "qualification_candidates": [],
        }
        elo_lookup = self._make_elo_lookup(ta)
        season_data, warnings = initialize_season_from_results(
            "S2", ta, [], promo_relg, elo_lookup
        )
        assignments = season_data["tier_assignments"]
        assert assignments["T1B"]["tier"] == 2, "T1B should be relegated to tier 2"

    def test_remaining_beys_keep_tier(self):
        """Beys not involved in any movement should stay in their original tier."""
        ta = self._make_tier_assignments({
            1: ["T1A", "T1B"],
            2: ["T2A", "T2B"],
        })
        promo_relg = {
            "automatic_promotion": [{"bey": "T2A", "from_tier": 2, "to_tier": 1}],
            "automatic_relegation": [{"bey": "T1B", "from_tier": 1, "to_tier": 2}],
            "relegation_matches": [],
            "qualification_candidates": [],
        }
        elo_lookup = self._make_elo_lookup(ta)
        season_data, warnings = initialize_season_from_results(
            "S2", ta, [], promo_relg, elo_lookup
        )
        assignments = season_data["tier_assignments"]
        assert assignments["T1A"]["tier"] == 1
        assert assignments["T2B"]["tier"] == 2

    # ---------------------------------------------------------------------------
    # Qualification candidates and pool filling
    # ---------------------------------------------------------------------------

    def test_qualification_candidates_removed_and_replaced(self):
        """Qualification candidates should leave their tier and be replaced from the pool."""
        # Use full 8-bey tiers (S2 format) so only the expected tier has a vacancy.
        t1 = [f"T1_{i}" for i in range(8)]
        t2 = [f"T2_{i}" for i in range(8)]
        t3 = [f"T3_{i}" for i in range(8)]
        t4 = [f"T4_{i}" for i in range(7)] + ["QualOut"]
        ta = self._make_tier_assignments({1: t1, 2: t2, 3: t3, 4: t4})
        promo_relg = {
            "automatic_promotion": [],
            "automatic_relegation": [],
            "relegation_matches": [],
            "qualification_candidates": [
                {"bey": "QualOut", "tier": 4, "position": 8}
            ],
        }
        prev_qual_pool = [{"bey": "PoolBey", "elo": 950.0}]
        elo_lookup = {**self._make_elo_lookup(ta), "PoolBey": 950.0}
        season_data, warnings = initialize_season_from_results(
            "S2", ta, prev_qual_pool, promo_relg, elo_lookup
        )
        assignments = season_data["tier_assignments"]
        # QualOut should no longer be in any tier
        assert "QualOut" not in assignments
        # PoolBey should have been placed in tier 4 to fill the vacancy
        assert "PoolBey" in assignments
        assert assignments["PoolBey"]["tier"] == 4

    def test_qual_candidates_drop_to_qual_pool_if_no_fill_available(self):
        """If no fill-in bey is available, the tier stays short and a warning is issued."""
        # Full tiers except for a single qual candidate with no pool bey to replace it.
        t1 = [f"T1_{i}" for i in range(8)]
        t2 = [f"T2_{i}" for i in range(8)]
        t3 = [f"T3_{i}" for i in range(8)]
        t4 = [f"T4_{i}" for i in range(7)] + ["QualOut"]
        ta = self._make_tier_assignments({1: t1, 2: t2, 3: t3, 4: t4})
        promo_relg = {
            "automatic_promotion": [],
            "automatic_relegation": [],
            "relegation_matches": [],
            "qualification_candidates": [
                {"bey": "QualOut", "tier": 4, "position": 8}
            ],
        }
        elo_lookup = self._make_elo_lookup(ta)
        season_data, warnings = initialize_season_from_results(
            "S2", ta, [], promo_relg, elo_lookup
        )
        assignments = season_data["tier_assignments"]
        assert "QualOut" not in assignments
        # A warning about the shortage should exist
        shortage_warnings = [w for w in warnings if "short" in w.lower()]
        assert len(shortage_warnings) > 0

    # ---------------------------------------------------------------------------
    # Relegation playoff warning
    # ---------------------------------------------------------------------------

    def test_relegation_playoff_beys_stay_and_warning_issued(self):
        """Playoff beys should stay in their current tier and produce a warning."""
        ta = self._make_tier_assignments({
            1: ["T1A", "PlayoffHigh"],
            2: ["T2A", "PlayoffLow"],
        })
        promo_relg = {
            "automatic_promotion": [],
            "automatic_relegation": [],
            "relegation_matches": [
                {
                    "higher_bey": "PlayoffHigh",
                    "higher_tier": 1,
                    "higher_position": 7,
                    "lower_bey": "PlayoffLow",
                    "lower_tier": 2,
                    "lower_position": 2,
                }
            ],
            "qualification_candidates": [],
        }
        elo_lookup = self._make_elo_lookup(ta)
        season_data, warnings = initialize_season_from_results(
            "S2", ta, [], promo_relg, elo_lookup
        )
        assignments = season_data["tier_assignments"]
        assert assignments["PlayoffHigh"]["tier"] == 1
        assert assignments["PlayoffLow"]["tier"] == 2
        playoff_warnings = [w for w in warnings if "playoff" in w.lower()]
        assert len(playoff_warnings) > 0

    # ---------------------------------------------------------------------------
    # Output structure
    # ---------------------------------------------------------------------------

    def test_output_structure(self):
        """The returned season_data should have the required keys."""
        ta = self._make_tier_assignments({1: ["BeyA"], 2: ["BeyB"]})
        promo_relg = {
            "automatic_promotion": [],
            "automatic_relegation": [],
            "relegation_matches": [],
            "qualification_candidates": [],
        }
        elo_lookup = self._make_elo_lookup(ta)
        season_data, _ = initialize_season_from_results(
            "S3", ta, [], promo_relg, elo_lookup
        )
        required_keys = {
            "season_id", "start_date", "status", "tier_assignments",
            "qualification_pool", "league_champion", "cup_winner", "tiers"
        }
        assert required_keys.issubset(set(season_data.keys()))
        assert season_data["season_id"] == "S3"
        assert season_data["status"] == "active"

    def test_tiers_block_matches_tier_assignments(self):
        """tiers.<N>.beys must list exactly the beys assigned to that tier."""
        ta = self._make_tier_assignments({1: ["T1A", "T1B"], 2: ["T2A", "T2B"]})
        promo_relg = {
            "automatic_promotion": [{"bey": "T2A", "from_tier": 2, "to_tier": 1}],
            "automatic_relegation": [{"bey": "T1B", "from_tier": 1, "to_tier": 2}],
            "relegation_matches": [],
            "qualification_candidates": [],
        }
        elo_lookup = self._make_elo_lookup(ta)
        season_data, _ = initialize_season_from_results(
            "S2", ta, [], promo_relg, elo_lookup
        )
        assignments = season_data["tier_assignments"]
        tiers_block = season_data["tiers"]
        for tier_str, info in tiers_block.items():
            tier_num = int(tier_str)
            beys_in_tier = {bey for bey, d in assignments.items() if d["tier"] == tier_num}
            assert set(info["beys"]) == beys_in_tier, (
                f"tiers.{tier_str}.beys does not match tier_assignments for tier {tier_num}"
            )

    def test_start_elo_set_from_lookup(self):
        """start_elo should be pulled from elo_lookup for each bey."""
        ta = self._make_tier_assignments({1: ["Alpha"], 2: ["Beta"]})
        promo_relg = {
            "automatic_promotion": [],
            "automatic_relegation": [],
            "relegation_matches": [],
            "qualification_candidates": [],
        }
        elo_lookup = {"Alpha": 1234.5, "Beta": 987.0}
        season_data, _ = initialize_season_from_results(
            "S2", ta, [], promo_relg, elo_lookup
        )
        assert season_data["tier_assignments"]["Alpha"]["start_elo"] == 1234.5
        assert season_data["tier_assignments"]["Beta"]["start_elo"] == 987.0

    def test_returns_are_tuple(self):
        """Function must return a (dict, list) tuple."""
        ta = self._make_tier_assignments({1: ["A"]})
        promo_relg = {
            "automatic_promotion": [],
            "automatic_relegation": [],
            "relegation_matches": [],
            "qualification_candidates": [],
        }
        result = initialize_season_from_results("S2", ta, [], promo_relg, {})
        assert isinstance(result, tuple) and len(result) == 2
        assert isinstance(result[0], dict)
        assert isinstance(result[1], list)


class TestSeasonArchiveStatistics:
    """Tests for season archive totals."""

    def test_total_matches_excludes_non_season_match_types(self, tmp_path):
        """Only league matches should be counted in season totals."""
        seasons_path = tmp_path / "seasons.json"
        seasons_path.write_text(
            '{"S2": {"season_id": "S2", "start_date": "2024-01-01", "status": "active"}}',
            encoding="utf-8"
        )

        matches = [
            {
                "season_id": "S2",
                "match_type": "season",
                "match_id": "M1",
                "matchday": 1,
                "bey_a": "A",
                "bey_b": "B",
                "score_a": 4,
                "score_b": 1,
            },
            {
                "season_id": "S2",
                "match_type": "season",
                "match_id": "M2",
                "matchday": 2,
                "bey_a": "C",
                "bey_b": "D",
                "score_a": 5,
                "score_b": 0,
            },
            {
                "season_id": "S2",
                "match_type": "season_cup",
                "match_id": "C1",
                "matchday": 1,
                "bey_a": "E",
                "bey_b": "F",
                "score_a": 3,
                "score_b": 2,
            },
            {
                "season_id": "S2",
                "match_type": "relegation",
                "match_id": "R1",
                "matchday": 1,
                "bey_a": "G",
                "bey_b": "H",
                "score_a": 4,
                "score_b": 3,
            },
            {
                "season_id": "S1",
                "match_type": "season",
                "match_id": "S1-M1",
                "matchday": 1,
                "bey_a": "I",
                "bey_b": "J",
                "score_a": 4,
                "score_b": 2,
            },
        ]

        league_tables = {1: [{"bey": "A"}]}
        archive = generate_season_archive(
            "S2",
            matches,
            league_tables,
            promotion_relegation=None,
            data_dir=str(tmp_path),
        )

        assert archive["statistics"]["total_matches"] == 2
        assert archive["statistics"]["total_goals"] == 10

    def test_relegation_match_scores_are_attached(self, tmp_path):
        """Relegation playoff scores should be included in season archives."""
        seasons_path = tmp_path / "seasons.json"
        seasons_path.write_text(
            '{"S2": {"season_id": "S2", "start_date": "2024-01-01", "status": "active"}}',
            encoding="utf-8"
        )

        matches = [
            {
                "season_id": "S2",
                "match_type": "relegation",
                "match_id": "R1",
                "date": "2024-02-02",
                "bey_a": "UpperSeed",
                "bey_b": "LowerSeed",
                "score_a": 6,
                "score_b": 4,
            }
        ]

        promotion_relegation = {
            "automatic_promotion": [],
            "automatic_relegation": [],
            "qualification_candidates": [],
            "relegation_matches": [
                {
                    "higher_bey": "UpperSeed",
                    "higher_tier": 1,
                    "higher_position": 7,
                    "lower_bey": "LowerSeed",
                    "lower_tier": 2,
                    "lower_position": 2,
                }
            ],
        }

        archive = generate_season_archive(
            "S2",
            matches,
            league_tables={},
            promotion_relegation=promotion_relegation,
            data_dir=str(tmp_path),
        )

        playoff = archive["promotion_relegation"]["relegation_matches"][0]
        assert playoff["score_higher"] == 6
        assert playoff["score_lower"] == 4
        assert playoff["match_id"] == "R1"


class TestSeason4Rules:
    """Tests specifically for Season 4 (3 tiers of 8 + Challenge League format)."""

    def test_season4_format_configuration(self):
        """Format S4 should have 3 tiers, 8 beys/tier, 24 total, and rules_version 4."""
        from season_manager import get_season_format
        fmt = get_season_format("S4")
        assert fmt["tiers"] == 3
        assert fmt["beys_per_tier"] == 8
        assert fmt["total_beys_in_league"] == 24
        assert fmt["rules_version"] == 4
        assert fmt["total_matches_per_tier"] == 40
        assert "challenge_league" in fmt

    def test_season4_initialization(self):
        """Initializing S4 creates 3 tiers of 8 with 40 matches each."""
        beys = [(f"Bey{i}", 1200 - i * 5) for i in range(40)]
        data = initialize_season("S4", beys)

        assert data["season_id"] == "S4"
        assert len(data["tier_assignments"]) == 24
        assert len(data["qualification_pool"]) == 16
        assert set(data["tiers"].keys()) == {"1", "2", "3"}
        for t in ["1", "2", "3"]:
            assert len(data["tiers"][t]["beys"]) == 8
            assert data["tiers"][t]["matches_total"] == 40

    def test_season4_promotion_relegation(self):
        """S4 promotion/relegation:
        - T1: Rank 8 auto-relegates; Rank 7 playoff vs T2#2
        - T2: Rank 1 auto-promotes; Rank 2 playoff vs T1#7; Ranks 7-8 auto-relegate; Rank 6 playoff vs T3#3
        - T3: Ranks 1-2 auto-promote; Rank 3 playoff vs T2#6; Ranks 4-8 enter qualification pool
        """
        league_tables = {
            1: [{"bey": f"T1-Bey{i}", "position": i, "elo": 1500} for i in range(1, 9)],
            2: [{"bey": f"T2-Bey{i}", "position": i, "elo": 1400} for i in range(1, 9)],
            3: [{"bey": f"T3-Bey{i}", "position": i, "elo": 1300} for i in range(1, 9)],
        }
        season_data = {"season_id": "S4"}
        pr = get_promotion_relegation(season_data, league_tables)

        # Auto promotions
        t2_promotions = [p for p in pr["automatic_promotion"] if p.get("from_tier") == 2]
        assert len(t2_promotions) == 1
        assert t2_promotions[0]["bey"] == "T2-Bey1"
        assert t2_promotions[0]["to_tier"] == 1

        t3_promotions = [p for p in pr["automatic_promotion"] if p.get("from_tier") == 3]
        assert len(t3_promotions) == 2
        assert t3_promotions[0]["bey"] == "T3-Bey1"
        assert t3_promotions[1]["bey"] == "T3-Bey2"

        # Auto relegations
        t1_relegations = [r for r in pr["automatic_relegation"] if r.get("from_tier") == 1]
        assert len(t1_relegations) == 1
        assert t1_relegations[0]["bey"] == "T1-Bey8"
        assert t1_relegations[0]["to_tier"] == 2

        t2_relegations = [r for r in pr["automatic_relegation"] if r.get("from_tier") == 2]
        assert len(t2_relegations) == 2
        assert {r["bey"] for r in t2_relegations} == {"T2-Bey7", "T2-Bey8"}

        # Relegation playoffs: T1#7 vs T2#2, and T2#6 vs T3#3
        playoffs = pr["relegation_matches"]
        assert len(playoffs) == 2
        p1 = next(m for m in playoffs if m["higher_tier"] == 1 and m["lower_tier"] == 2)
        assert p1["higher_bey"] == "T1-Bey7"
        assert p1["lower_bey"] == "T2-Bey2"

        p2 = next(m for m in playoffs if m["higher_tier"] == 2 and m["lower_tier"] == 3)
        assert p2["higher_bey"] == "T2-Bey6"
        assert p2["lower_bey"] == "T3-Bey3"

        # Tier III positions 4-8 enter Qualification Pool
        qual_candidates = pr["qualification_candidates"]
        assert len(qual_candidates) == 5
        assert {c["bey"] for c in qual_candidates} == {"T3-Bey4", "T3-Bey5", "T3-Bey6", "T3-Bey7", "T3-Bey8"}
        assert all(c["reason"] == "tier3_bottom" for c in qual_candidates)

    def test_season4_with_challenge_league_promotions(self):
        """Challenge League promotions to Tier III are included in automatic_promotion."""
        league_tables = {
            1: [{"bey": f"T1-Bey{i}", "position": i, "elo": 1500} for i in range(1, 9)],
            2: [{"bey": f"T2-Bey{i}", "position": i, "elo": 1400} for i in range(1, 9)],
            3: [{"bey": f"T3-Bey{i}", "position": i, "elo": 1300} for i in range(1, 9)],
        }
        season_data = {
            "season_id": "S4",
            "challenge_league": {
                "promoted_to_tier3": ["CL-Bey1", "CL-Bey2", "CL-Bey3", "CL-Bey4", "CL-Bey5"]
            }
        }
        pr = get_promotion_relegation(season_data, league_tables)

        cl_promotions = [p for p in pr["automatic_promotion"] if p.get("from_tier") == "CL"]
        assert len(cl_promotions) == 5
        assert [p["bey"] for p in cl_promotions] == ["CL-Bey1", "CL-Bey2", "CL-Bey3", "CL-Bey4", "CL-Bey5"]
        assert all(p["to_tier"] == 3 for p in cl_promotions)


class TestHeadToHeadTiebreak:
    """Season 4: season points -> head-to-head -> point diff -> points scored -> ELO."""

    @staticmethod
    def _m(a, b, sa, sb, season="S4", elo_a=1500, elo_b=1500):
        return {
            "match_type": "season", "season_id": season, "tier": 1,
            "bey_a": a, "bey_b": b, "score_a": sa, "score_b": sb,
            "elo_a": elo_a, "elo_b": elo_b,
        }

    @classmethod
    def _two_way_tie(cls, season):
        # A and B both finish on 6 points; B has the better point difference,
        # A won the direct match.
        return [
            cls._m("A", "B", 4, 3, season),
            cls._m("A", "C", 4, 3, season),
            cls._m("D", "A", 4, 0, season),
            cls._m("B", "C", 4, 1, season),
            cls._m("B", "D", 4, 1, season),
            cls._m("C", "D", 4, 3, season),
        ]

    def test_direct_result_beats_point_diff_for_two_beys(self):
        table = {e["bey"]: e for e in get_league_table(self._two_way_tie("S4"), 1, "S4")}
        assert table["A"]["season_points"] == table["B"]["season_points"] == 6
        assert table["B"]["point_diff"] > table["A"]["point_diff"]
        assert table["A"]["position"] < table["B"]["position"]

    def test_legacy_seasons_keep_point_diff_first(self):
        table = {e["bey"]: e for e in get_league_table(self._two_way_tie("S3"), 1, "S3")}
        assert table["B"]["position"] < table["A"]["position"]
        assert "h2h" not in table["A"]

    def test_three_way_cycle_falls_back_to_point_diff(self):
        # A beats B, B beats C, C beats A: the mini table is level, point diff decides.
        matches = [
            self._m("A", "B", 4, 3),
            self._m("B", "C", 4, 2),
            self._m("C", "A", 4, 1),
        ]
        table = get_league_table(matches, 1, "S4")
        assert [e["bey"] for e in table] == ["B", "C", "A"]

    def test_three_way_tie_uses_mini_table(self):
        # A, B, C all on 6 points. Mini table: A 6, B 3, C 0. Overall point diff
        # is the other way round (C best, A worst) and must not decide.
        matches = [
            self._m("A", "B", 4, 3), self._m("A", "C", 4, 3), self._m("B", "C", 4, 3),
            self._m("D", "A", 4, 0), self._m("E", "A", 4, 0),
            self._m("B", "D", 4, 3), self._m("E", "B", 4, 0),
            self._m("C", "D", 4, 3), self._m("C", "E", 4, 3),
        ]
        table = {e["bey"]: e for e in get_league_table(matches, 1, "S4")}
        assert table["A"]["season_points"] == table["B"]["season_points"] == table["C"]["season_points"] == 6
        assert table["C"]["point_diff"] > table["B"]["point_diff"] > table["A"]["point_diff"]
        assert table["A"]["position"] < table["B"]["position"] < table["C"]["position"]

    def test_elo_is_last_resort(self):
        matches = [
            self._m("A", "B", 4, 3, elo_a=1400, elo_b=1600),
            self._m("B", "A", 4, 3, elo_a=1600, elo_b=1400),
        ]
        table = get_league_table(matches, 1, "S4")
        assert [e["bey"] for e in table] == ["B", "A"]
