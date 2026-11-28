/**
 * Glicko-2 ranking helpers for the website (pure logic, no DOM).
 *
 * Mirrors src/elo/glicko_rating.py: status thresholds, rank ranges, recent form and
 * trend. The page rebuilds past leaderboards ("time travel") from glicko_history.csv
 * with snapshotFromHistory(); tests/test_glicko_rating.py checks that this gives the
 * same table as the Python pipeline.
 */
(function (root) {
    "use strict";

    const PLACEMENT_MATCHES = 5;     // below this a bey is "Unranked"
    const PROVISIONAL_MATCHES = 15;  // below this a bey is "Provisional"
    const FORM_WINDOW = 5;           // recent results shown in the Form column
    const TIER_NAMES = ["The Grounds", "Prospect", "Challenger", "Rising Star", "Shooting Star", "Champion", "Grand X"];
    const TIER_BOUNDS = {
        "The Grounds": null, "Prospect": 1400, "Challenger": 1450, "Rising Star": 1500,
        "Shooting Star": 1550, "Champion": 1600, "Grand X": 1650,
    };

    function statusForMatches(matches) {
        if (matches < PLACEMENT_MATCHES) return "Unranked";
        if (matches < PROVISIONAL_MATCHES) return "Provisional";
        return "Established";
    }

    /**
     * Best/worst plausible rank from rating +/- 1 RD.
     * @param {Array<{bey:string, rating:number, rd:number}>} entries
     * @returns {Object} bey -> {best, worst}
     */
    function rankRanges(entries) {
        const out = {};
        for (const e of entries) {
            const hi = e.rating + e.rd, lo = e.rating - e.rd;
            let best = 1, worst = 0;
            for (const o of entries) {
                if (o.bey !== e.bey && o.rating - o.rd > hi) best += 1;
                if (o.bey === e.bey || o.rating + o.rd > lo) worst += 1;
            }
            out[e.bey] = { best, worst };
        }
        return out;
    }

    /**
     * Leaderboard after the first n matches of glicko_history.csv.
     *
     * @param {Array<Object>} rows - parsed glicko_history.csv rows in chronological order
     * @param {number} n - number of matches to include (0..rows.length)
     * @returns {Array<Object>} rows sorted by rating, same fields as glicko_leaderboard.csv
     *          (as numbers) plus `ratings`: the rating after each match (for sparklines)
     */
    function snapshotFromHistory(rows, n) {
        const beys = {};
        const touch = (name, pre) => {
            if (!beys[name]) {
                beys[name] = { matches: 0, tier: "The Grounds", rd: 0, results: [], ratings: [pre] };
            }
            return beys[name];
        };
        const last = Math.max(0, Math.min(n, rows.length));
        for (let i = 0; i < last; i++) {
            const r = rows[i];
            const sa = Number(r.ScoreA), sb = Number(r.ScoreB);
            const outcome = sa > sb ? ["W", "L"] : sa < sb ? ["L", "W"] : ["D", "D"];
            const sides = [
                [r.BeyA, Number(r.PreA), Number(r.PostA), Number(r.RdA), r.TierA, outcome[0]],
                [r.BeyB, Number(r.PreB), Number(r.PostB), Number(r.RdB), r.TierB, outcome[1]],
            ];
            for (const [name, pre, post, rd, tier, res] of sides) {
                const b = touch(name, pre);
                b.matches += 1;
                b.rd = rd;
                b.tier = tier;
                b.results.push(res);
                b.ratings.push(post);
            }
        }

        const entries = Object.keys(beys).map(bey => ({
            bey, rating: beys[bey].ratings[beys[bey].ratings.length - 1], rd: beys[bey].rd,
        }));
        const ranges = rankRanges(entries);
        const order = entries.slice().sort((a, b) => (b.rating - a.rating) || (a.bey < b.bey ? -1 : a.bey > b.bey ? 1 : 0));

        return order.map((e, i) => {
            const b = beys[e.bey];
            const status = statusForMatches(b.matches);
            const ratings = b.ratings;
            const baseline = ratings[Math.max(0, ratings.length - (FORM_WINDOW + 1))];
            return {
                Rank: i + 1,
                Bey: e.bey,
                Rating: e.rating,
                RD: e.rd,
                Tier: status === "Unranked" ? "Unranked" : b.tier,
                Status: status,
                Matches: b.matches,
                BestRank: ranges[e.bey].best,
                WorstRank: ranges[e.bey].worst,
                Form: b.results.slice(-FORM_WINDOW).join(""),
                Trend: ratings[ratings.length - 1] - baseline,
                ratings,
            };
        });
    }

    const api = {
        PLACEMENT_MATCHES, PROVISIONAL_MATCHES, FORM_WINDOW, TIER_NAMES, TIER_BOUNDS,
        statusForMatches, rankRanges, snapshotFromHistory,
    };
    if (typeof module !== "undefined" && module.exports !== undefined) {
        module.exports = api;
    } else {
        root.GlickoRanking = api;
    }
})(typeof window !== "undefined" ? window : globalThis);
