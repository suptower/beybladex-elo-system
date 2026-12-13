/**
 * Placement logic for new beys (pure logic, no DOM).
 *
 * Mirrors src/elo/placement.py: draw opponents from the established beys, update a
 * grid posterior over the rating after every result and report probabilities per
 * tier and bucket. tests/test_placement.py checks that both give the same numbers.
 */
(function (root) {
    "use strict";

    const MATCHES_TARGET = 10;    // placement matches including those already played
    const PRIOR_SD = 100;         // width of the prior around the pool mean
    const GRID_MIN = 1100;
    const GRID_MAX = 1900;
    const GRID_STEP = 5;
    const ANCHOR_MATCHES = 3;     // first draws come from different buckets
    const CLOSEST_K = 5;          // adaptive draws pick one of the K closest opponents
    const MAX_PER_TIER = 3;       // at most this many opponents from one tier
    const MIN_POOL = 12;          // smaller pools cannot give varied opponents
    const GLICKO_SCALE = 173.7178;
    const POOL_STATUS = "Established";

    const TIER_NAMES = ["The Grounds", "Prospect", "Challenger", "Rising Star", "Shooting Star", "Champion", "Grand X"];
    const TIER_LOWER = [-Infinity, 1400, 1450, 1500, 1550, 1600, 1650];
    const BUCKET_NAMES = ["Unten", "Mitte", "Oben"];
    const BUCKET_LOWER = [-Infinity, 1500, 1600];

    function indexFor(rating, lowers) {
        let idx = 0;
        for (let i = 0; i < lowers.length; i++) if (rating >= lowers[i]) idx = i;
        return idx;
    }
    const tierIndex = rating => indexFor(rating, TIER_LOWER);
    const bucketIndex = rating => indexFor(rating, BUCKET_LOWER);

    function grid() {
        const n = Math.round((GRID_MAX - GRID_MIN) / GRID_STEP) + 1;
        const xs = [];
        for (let i = 0; i < n; i++) xs.push(GRID_MIN + i * GRID_STEP);
        return xs;
    }
    const GRID = grid();

    function gFactor(rd) {
        return 1 / Math.sqrt(1 + 3 * Math.pow(rd / GLICKO_SCALE, 2) / (Math.PI * Math.PI));
    }

    function winProbability(rating, oppRating, oppRd) {
        return 1 / (1 + Math.exp(-gFactor(oppRd) * (rating - oppRating) / GLICKO_SCALE));
    }

    /**
     * Established beys of glicko_leaderboard.csv rows (string or number fields).
     * @returns {Array<{bey:string, rating:number, rd:number, tier:string}>} sorted by name
     */
    function buildPool(rows) {
        const pool = [];
        for (const r of rows) {
            if (r.Status === POOL_STATUS) {
                pool.push({ bey: r.Bey, rating: Number(r.Rating), rd: Number(r.RD), tier: r.Tier });
            }
        }
        pool.sort((a, b) => (a.bey < b.bey ? -1 : a.bey > b.bey ? 1 : 0));
        return pool;
    }

    function priorMean(pool) {
        let sum = 0;
        for (const p of pool) sum += p.rating;
        return sum / pool.length;
    }

    /**
     * Normalized posterior weights over GRID.
     * @param {Array<[number, number, number]>} results - [opponentRating, opponentRd, score] with score 1, 0.5 or 0
     */
    function posterior(results, mean, sd) {
        const width = sd === undefined ? PRIOR_SD : sd;
        const logw = GRID.map(x => -0.5 * Math.pow((x - mean) / width, 2));
        for (const [oppRating, oppRd, score] of results) {
            for (let i = 0; i < GRID.length; i++) {
                const p = Math.min(Math.max(winProbability(GRID[i], oppRating, oppRd), 1e-9), 1 - 1e-9);
                logw[i] += score * Math.log(p) + (1 - score) * Math.log(1 - p);
            }
        }
        const top = Math.max.apply(null, logw);
        const w = logw.map(v => Math.exp(v - top));
        const total = w.reduce((a, b) => a + b, 0);
        return w.map(v => v / total);
    }

    /** Expected rating, standard deviation and probabilities per tier and bucket. */
    function summarize(weights) {
        let mean = 0;
        for (let i = 0; i < GRID.length; i++) mean += weights[i] * GRID[i];
        let variance = 0;
        const tiers = TIER_NAMES.map(() => 0);
        const buckets = BUCKET_NAMES.map(() => 0);
        for (let i = 0; i < GRID.length; i++) {
            variance += weights[i] * Math.pow(GRID[i] - mean, 2);
            tiers[tierIndex(GRID[i])] += weights[i];
            buckets[bucketIndex(GRID[i])] += weights[i];
        }
        return { mean: mean, sd: Math.sqrt(variance), tiers: tiers, buckets: buckets };
    }

    function pickIndex(rand, length) {
        return Math.min(Math.floor(rand() * length), length - 1);
    }

    /**
     * Draw the next opponent.
     * @param {Array} pool - from buildPool
     * @param {Array<string>} played - names of opponents already faced
     * @param {number} estimate - current expected rating of the new bey
     * @param {number} step - matches played so far
     * @param {function(): number} rand - returns a float in [0, 1)
     * @returns {Object|null} pool entry
     */
    function chooseOpponent(pool, played, estimate, step, rand) {
        const playedSet = new Set(played);
        const avail = pool.filter(p => !playedSet.has(p.bey));
        if (!avail.length) return null;
        const faced = pool.filter(p => playedSet.has(p.bey));

        if (step < ANCHOR_MATCHES) {
            const covered = new Set(faced.map(p => bucketIndex(p.rating)));
            const open = [];
            for (let i = 0; i < BUCKET_NAMES.length; i++) {
                if (!covered.has(i) && avail.some(p => bucketIndex(p.rating) === i)) open.push(i);
            }
            if (open.length) {
                const b = open[pickIndex(rand, open.length)];
                const cands = avail.filter(p => bucketIndex(p.rating) === b);
                return cands[pickIndex(rand, cands.length)];
            }
        }

        const counts = {};
        for (const p of faced) counts[p.tier] = (counts[p.tier] || 0) + 1;
        let allowed = avail.filter(p => (counts[p.tier] || 0) < MAX_PER_TIER);
        if (!allowed.length) allowed = avail;
        allowed = allowed.slice().sort((a, b) => {
            const da = Math.abs(a.rating - estimate), db = Math.abs(b.rating - estimate);
            if (da !== db) return da - db;
            return a.bey < b.bey ? -1 : a.bey > b.bey ? 1 : 0;
        });
        const top = allowed.slice(0, CLOSEST_K);
        return top[pickIndex(rand, top.length)];
    }

    /**
     * Matches a bey already has in glicko_history.csv, as results against opponents of the leaderboard.
     * @param {Array<Object>} historyRows - rows with BeyA, BeyB, ScoreA, ScoreB
     * @param {Object} leaderboard - bey -> leaderboard row (Rating, RD)
     * @returns {Array<{opp:string, rating:number, rd:number, score:number}>}
     */
    function resultsFromHistory(historyRows, leaderboard, bey) {
        const out = [];
        for (const r of historyRows) {
            let opp = null, score = null;
            const sa = Number(r.ScoreA), sb = Number(r.ScoreB);
            if (r.BeyA === bey) { opp = r.BeyB; score = sa > sb ? 1 : sa < sb ? 0 : 0.5; }
            else if (r.BeyB === bey) { opp = r.BeyA; score = sb > sa ? 1 : sb < sa ? 0 : 0.5; }
            if (opp === null || !leaderboard[opp]) continue;
            out.push({ opp: opp, rating: Number(leaderboard[opp].Rating), rd: Number(leaderboard[opp].RD), score: score });
        }
        return out;
    }

    /**
     * Beys that can be placed: fewer than MATCHES_TARGET matches in the leaderboard
     * (beys missing there, e.g. from the registry, count as 0). Sorted by name.
     * @returns {Array<{bey:string, matches:number}>}
     */
    function placementCandidates(leaderboard, registryNames) {
        const names = Object.keys(leaderboard);
        for (const n of registryNames || []) if (!leaderboard[n] && names.indexOf(n) < 0) names.push(n);
        const out = [];
        for (const name of names) {
            const matches = leaderboard[name] ? Number(leaderboard[name].Matches) : 0;
            if (matches < MATCHES_TARGET) out.push({ bey: name, matches: matches });
        }
        out.sort((a, b) => (a.bey < b.bey ? -1 : a.bey > b.bey ? 1 : 0));
        return out;
    }

    const api = {
        MATCHES_TARGET, PRIOR_SD, GRID_MIN, GRID_MAX, GRID_STEP, ANCHOR_MATCHES, CLOSEST_K, MAX_PER_TIER, MIN_POOL,
        TIER_NAMES, BUCKET_NAMES, TIER_LOWER, BUCKET_LOWER, GRID,
        tierIndex, bucketIndex, winProbability, buildPool, priorMean, posterior, summarize, chooseOpponent,
        resultsFromHistory, placementCandidates,
    };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    root.Placement = api;
})(typeof window !== "undefined" ? window : globalThis);
