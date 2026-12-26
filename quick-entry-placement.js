/**
 * Placement of new beys inside Quick Entry.
 *
 * Draws an established opponent (logic in placement.js), adds the match to the Quick
 * Entry table on request and reads the results back from that table, so there is no
 * switching between modes: the match table stays the single place where results are
 * entered. updatePlacementPanel() is called from quick-entry.js whenever the table
 * changes. Opponent pool and earlier matches come from data/glicko/*.csv.
 *
 * All content is set with textContent, never innerHTML.
 */
(function () {
    "use strict";

    const P = window.Placement;
    const STORAGE_KEY = "quickEntry_placementBey";

    const place = {
        ready: false,
        leaderboard: {},
        history: [],
        pool: [],
        mean0: 1500,
        bey: "",
        pending: null,
        busy: false,
    };

    const $ = id => document.getElementById(id);

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function parseCSV(text) {
        const lines = text.trim().split(/\r?\n/);
        const headers = lines[0].split(",").map(h => h.trim());
        return lines.slice(1).filter(l => l.trim()).map(line => {
            const values = line.split(",").map(v => v.trim());
            const obj = {};
            headers.forEach((h, i) => { obj[h] = values[i]; });
            return obj;
        });
    }

    async function fetchText(path) {
        const res = await fetch(path);
        if (!res.ok) throw new Error(path + " " + res.status);
        return res.text();
    }

    const pct = x => Math.round(x * 100) + " %";
    const iconPath = tier => "icons/ranks/" + tier.toLowerCase().replace(/ /g, "-") + ".svg";

    // ------------------------------------------------------------------ results from the table
    /** Matches of the placed bey in the Quick Entry table: finished ones and the open one. */
    function tableMatches() {
        const done = [], open = [];
        for (const m of state.matches) {
            if (!m.beyA || !m.beyB || (m.arena && m.arena !== "Xtreme")) continue;
            const mine = m.beyA === place.bey ? "A" : m.beyB === place.bey ? "B" : null;
            if (!mine) continue;
            const opp = mine === "A" ? m.beyB : m.beyA;
            if (m.winner) {
                const score = m.winner === "draw" ? 0.5 : (m.winner === mine ? 1 : 0);
                const row = place.leaderboard[opp];
                if (row) done.push({ opp: opp, rating: Number(row.Rating), rd: Number(row.RD), score: score });
            } else {
                open.push(opp);
            }
        }
        return { done: done, open: open };
    }

    function collect() {
        const earlier = P.resultsFromHistory(place.history, place.leaderboard, place.bey);
        const t = tableMatches();
        const results = earlier.concat(t.done);
        const played = results.map(r => r.opp).concat(t.open);
        return { results: results, open: t.open, played: played, earlier: earlier.length };
    }

    // ------------------------------------------------------------------ actions
    function start() {
        const bey = $("placementBeySelect").value;
        const msg = $("placementMessage");
        if (!bey) { msg.textContent = "Bitte einen Bey aus der Liste wählen."; return; }
        msg.textContent = "";
        place.bey = bey;
        place.pending = null;
        try { localStorage.setItem(STORAGE_KEY, bey); } catch (err) { /* optional */ }
        updatePlacementPanel();
    }

    function stop() {
        place.bey = "";
        place.pending = null;
        try { localStorage.removeItem(STORAGE_KEY); } catch (err) { /* optional */ }
        $("placementBeySelect").value = "";
        updatePlacementPanel();
    }

    function addPendingMatch() {
        if (!place.pending) return;
        const match = createEmptyMatch(state.matches.length);
        match.beyA = place.bey;
        match.beyB = place.pending.bey;
        match.arena = "Xtreme";
        state.matches.push(match);
        place.pending = null;
        saveToStorage();
        renderMatches();
        updateStatusBar();
        showToast("Platzierungs-Match gegen " + match.beyB + " hinzugefügt", "success");
    }

    function reroll() {
        place.pending = null;
        updatePlacementPanel();
    }

    function ensurePending(c) {
        const remaining = P.MATCHES_TARGET - c.results.length - c.open.length;
        if (remaining <= 0 || c.open.length) { place.pending = null; return; }
        if (place.pending && c.played.indexOf(place.pending.bey) < 0) return;
        const est = P.summarize(P.posterior(c.results.map(r => [r.rating, r.rd, r.score]), place.mean0)).mean;
        place.pending = P.chooseOpponent(place.pool, c.played, est, c.results.length, Math.random);
    }

    // ------------------------------------------------------------------ render
    function updatePlacementPanel() {
        if (!place.ready || place.busy || !$("placementRun")) return;
        place.busy = true;
        try {
            render();
        } finally {
            place.busy = false;
        }
    }
    window.updatePlacementPanel = updatePlacementPanel;

    function render() {
        const run = $("placementRun");
        run.hidden = !place.bey;
        if (!place.bey) return;

        const c = collect();
        ensurePending(c);
        const n = c.results.length;
        const done = n >= P.MATCHES_TARGET;
        $("placementHeading").textContent = place.bey;
        $("placementProgressText").textContent = n + " / " + P.MATCHES_TARGET
            + (c.earlier ? " (davon " + c.earlier + " schon gespielt)" : "");
        $("placementProgressBar").style.width = Math.min(100, n / P.MATCHES_TARGET * 100) + "%";

        const box = $("placementOpponentBox");
        const label = $("placementOpponentLabel");
        const actions = $("placementOpponentActions");
        let shown = null;
        if (c.open.length) {
            shown = place.pool.find(p => p.bey === c.open[0]) || null;
            label.textContent = "Match läuft: Ergebnis in der Tabelle oben eintragen";
            actions.hidden = true;
        } else if (place.pending) {
            shown = place.pending;
            label.textContent = "Nächster Gegner";
            actions.hidden = false;
        }
        box.hidden = !shown || done;
        if (shown) {
            $("placementOpponentName").textContent = shown.bey;
            $("placementOpponentMeta").textContent = shown.tier + " · Rating " + Math.round(shown.rating) + " ±" + Math.round(shown.rd);
            const icon = $("placementOpponentIcon");
            icon.src = iconPath(shown.tier);
            icon.alt = shown.tier;
        }
        renderEstimate(c, done);
    }

    function renderEstimate(c, done) {
        const s = P.summarize(P.posterior(c.results.map(r => [r.rating, r.rd, r.score]), place.mean0));
        const topTier = s.tiers.indexOf(Math.max.apply(null, s.tiers));
        const topBucket = s.buckets.indexOf(Math.max.apply(null, s.buckets));
        const none = c.results.length === 0;
        $("placementSummary").textContent = none
            ? "Noch keine Ergebnisse."
            : (done ? "Platzierung abgeschlossen. " : "") + "Erwartetes Rating etwa " + Math.round(s.mean) + " (± " + Math.round(s.sd)
              + "). Am wahrscheinlichsten: " + P.TIER_NAMES[topTier] + " (" + pct(s.tiers[topTier]) + "), Bereich "
              + P.BUCKET_NAMES[topBucket] + " (" + pct(s.buckets[topBucket]) + ").";

        const buckets = $("placementBuckets");
        buckets.textContent = "";
        s.buckets.forEach((p, i) => {
            const item = el("div", "bucket-item" + (i === topBucket && !none ? " top" : ""));
            item.appendChild(el("span", "bucket-name", P.BUCKET_NAMES[i]));
            item.appendChild(el("span", "bucket-pct", pct(p)));
            buckets.appendChild(item);
        });

        const bars = $("placementTierBars");
        bars.textContent = "";
        for (let i = P.TIER_NAMES.length - 1; i >= 0; i--) {
            const row = el("div", "tier-bar-row" + (i === topTier && !none ? " top" : ""));
            const icon = el("img");
            icon.src = iconPath(P.TIER_NAMES[i]);
            icon.alt = "";
            row.appendChild(icon);
            row.appendChild(el("span", "tier-bar-name", P.TIER_NAMES[i]));
            const track = el("div", "tier-bar-track");
            const fill = el("div", "tier-bar-fill");
            fill.style.width = (s.tiers[i] * 100).toFixed(1) + "%";
            track.appendChild(fill);
            row.appendChild(track);
            row.appendChild(el("span", "tier-bar-pct", pct(s.tiers[i])));
            bars.appendChild(row);
        }
    }

    // ------------------------------------------------------------------ init
    async function init() {
        if (!$("placementSection")) return;
        const msg = $("placementMessage");
        try {
            const rows = parseCSV(await fetchText(DATA_PATHS.GLICKO_LEADERBOARD_CSV));
            rows.forEach(r => { place.leaderboard[r.Bey] = r; });
            place.pool = P.buildPool(rows);
        } catch (err) {
            msg.textContent = "Ranking-Daten nicht verfügbar (Pipeline update.py laufen lassen), Platzierung deaktiviert.";
            $("placementStartBtn").disabled = true;
            return;
        }
        try { place.history = parseCSV(await fetchText(DATA_PATHS.GLICKO_HISTORY_CSV)); } catch (err) { place.history = []; }
        if (place.pool.length < P.MIN_POOL) {
            msg.textContent = "Es gibt erst " + place.pool.length + " etablierte Beys, für die Platzierung braucht es mindestens " + P.MIN_POOL + ".";
            $("placementStartBtn").disabled = true;
            return;
        }
        place.mean0 = P.priorMean(place.pool);

        let registry = [];
        try { registry = (await fetchText(DATA_PATHS.BEYS_CSV)).split(/\r?\n/).map(l => l.trim()).filter(Boolean); } catch (err) { /* optional */ }
        const select = $("placementBeySelect");
        P.placementCandidates(place.leaderboard, registry).forEach(cand => {
            const opt = document.createElement("option");
            opt.value = cand.bey;
            opt.textContent = cand.bey + " (" + cand.matches + (cand.matches === 1 ? " Match)" : " Matches)");
            select.appendChild(opt);
        });

        $("placementStartBtn").addEventListener("click", start);
        $("placementAddBtn").addEventListener("click", addPendingMatch);
        $("placementRerollBtn").addEventListener("click", reroll);
        $("placementStopBtn").addEventListener("click", stop);

        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved && Array.prototype.some.call(select.options, o => o.value === saved)) {
                place.bey = saved;
                select.value = saved;
            }
        } catch (err) { /* optional */ }
        place.ready = true;
        updatePlacementPanel();
    }

    document.addEventListener("DOMContentLoaded", init);
})();
