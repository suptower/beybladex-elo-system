/**
 * Glicko-2 leaderboard (second ranking next to the ELO leaderboard).
 *
 * Data: data/glicko/glicko_history.csv, written by src/elo/glicko_rating.py. Every
 * table, including the current one, is rebuilt from the history with
 * GlickoRanking.snapshotFromHistory(), so time travel and the live view share one
 * code path. If the history cannot be loaded, glicko_leaderboard.csv is shown
 * without time travel and sparklines.
 *
 * All cell content is set with textContent, never innerHTML.
 */
(function () {
    "use strict";

    const G = window.GlickoRanking;
    const TIER_ORDER = ["Unranked"].concat(G.TIER_NAMES);   // for sorting: low to high
    const SPARK_POINTS = 24;

    const COLUMNS = [
        { key: "Rank", label: "Rang", firstDir: "asc" },
        { key: "Bey", label: "Bey", firstDir: "asc" },
        { key: "Tier", label: "Stufe", firstDir: "desc", value: r => TIER_ORDER.indexOf(r.Tier) },
        { key: "Rating", label: "Rating", firstDir: "desc" },
        { key: "RD", label: "±RD", firstDir: "asc", title: "Unsicherheit des Ratings" },
        { key: "BestRank", label: "Rangspanne", firstDir: "asc", title: "Plausibler Rang (Rating ± 1 RD)" },
        { key: "Matches", label: "Matches", firstDir: "desc" },
        { key: "Status", label: "Status", firstDir: "desc", value: r => G.PROVISIONAL_MATCHES <= r.Matches ? 2 : G.PLACEMENT_MATCHES <= r.Matches ? 1 : 0 },
        { key: "Form", label: "Form", nosort: true, title: "Letzte 5 Ergebnisse, neuestes rechts" },
        { key: "Trend", label: "Trend", firstDir: "desc", title: "Ratingänderung über die letzten 5 Matches" },
        { key: "Verlauf", label: "Verlauf", nosort: true, title: "Rating über die letzten Matches" },
    ];

    const state = {
        history: [],          // parsed glicko_history.csv rows
        fallback: [],         // rows of glicko_leaderboard.csv (no history available)
        matchIndex: 0,        // matches included in the current view
        sort: { key: "Rank", dir: "asc" },
        rows: [],             // snapshot for matchIndex
    };

    // ------------------------------------------------------------------ helpers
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

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function tierIcon(tier, className) {
        const img = el("img", className || "tier-icon");
        img.src = "icons/ranks/" + tier.toLowerCase().replace(/ /g, "-") + ".svg";
        img.alt = tier;
        img.loading = "lazy";
        return img;
    }

    function trendClass(value) {
        if (value >= 30) return "trend-very-positive";
        if (value > 0.5) return "trend-positive";
        if (value > -0.5) return "trend-neutral";
        if (value > -30) return "trend-negative";
        return "trend-very-negative";
    }

    function ratingClass(rating) {
        if (rating >= 1600) return "trend-very-positive";
        if (rating >= 1520) return "trend-positive";
        if (rating >= 1480) return "trend-neutral";
        if (rating >= 1400) return "trend-negative";
        return "trend-very-negative";
    }

    function rankClass(rank) {
        return rank === 1 ? "rank-gold" : rank === 2 ? "rank-silver" : rank === 3 ? "rank-bronze" : "";
    }

    function formatTrend(value) {
        const rounded = Math.round(value);
        return rounded > 0 ? "▲ +" + rounded : rounded < 0 ? "▼ " + rounded : "–";
    }

    function formatRange(row) {
        return row.BestRank === row.WorstRank ? String(row.BestRank) : row.BestRank + "–" + row.WorstRank;
    }

    function beyLink(name) {
        const a = el("a", "bey-link", name);
        a.href = "bey.html?name=" + encodeURIComponent(name);
        return a;
    }

    function formNode(form) {
        const wrap = el("span", "form-cell");
        for (const ch of form || "") {
            wrap.appendChild(el("span", ch === "W" ? "form-win" : ch === "L" ? "form-loss" : "form-draw", ch));
        }
        return wrap;
    }

    function sparkline(ratings) {
        if (!ratings || ratings.length < 2) return el("span", "rd-cell", "–");
        const pts = ratings.slice(-SPARK_POINTS);
        const w = 90, h = 26, pad = 2;
        const min = Math.min.apply(null, pts), max = Math.max.apply(null, pts);
        const span = max - min || 1;
        const x = i => pad + (i * (w - 2 * pad)) / (pts.length - 1);
        const y = v => h - pad - ((v - min) / span) * (h - 2 * pad);
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        const delta = pts[pts.length - 1] - pts[0];
        svg.setAttribute("class", "sparkline " + (delta > 0.5 ? "up" : delta < -0.5 ? "down" : "flat"));
        svg.setAttribute("viewBox", "0 0 " + w + " " + h);
        svg.setAttribute("width", w);
        svg.setAttribute("height", h);
        svg.setAttribute("role", "img");
        svg.setAttribute("aria-label", "Ratingverlauf der letzten " + pts.length + " Werte");
        const line = document.createElementNS(ns, "polyline");
        line.setAttribute("points", pts.map((v, i) => x(i).toFixed(1) + "," + y(v).toFixed(1)).join(" "));
        svg.appendChild(line);
        return svg;
    }

    // ------------------------------------------------------------------ data
    function rowsFromFallback(csvRows) {
        const ratingsNum = csvRows.map(r => ({
            Rank: Number(r.Rank), Bey: r.Bey, Rating: Number(r.Rating), RD: Number(r.RD), Tier: r.Tier,
            Status: r.Status, Matches: Number(r.Matches), BestRank: Number(r.BestRank),
            WorstRank: Number(r.WorstRank), Form: r.Form, Trend: Number(r.Trend), ratings: null,
        }));
        return ratingsNum;
    }

    function computeRows() {
        if (state.history.length) {
            state.rows = G.snapshotFromHistory(state.history, state.matchIndex);
        } else {
            state.rows = rowsFromFallback(state.fallback);
        }
    }

    function sortValue(row, col) {
        return col.value ? col.value(row) : row[col.key];
    }

    function visibleRows() {
        const query = document.getElementById("searchInput").value.trim().toLowerCase();
        const tier = document.getElementById("tierFilter").value;
        const status = document.getElementById("statusFilter").value;
        const col = COLUMNS.find(c => c.key === state.sort.key) || COLUMNS[0];
        const dir = state.sort.dir === "asc" ? 1 : -1;

        return state.rows
            .filter(r => (!query || r.Bey.toLowerCase().includes(query))
                && (!tier || r.Tier === tier)
                && (!status || r.Status === status))
            .sort((a, b) => {
                const va = sortValue(a, col), vb = sortValue(b, col);
                const cmp = typeof va === "string" ? va.localeCompare(vb) : va - vb;
                return (cmp * dir) || (a.Rank - b.Rank);
            });
    }

    // ------------------------------------------------------------------ rendering
    function renderLadder() {
        const ladder = document.getElementById("tierLadder");
        ladder.textContent = "";
        const active = document.getElementById("tierFilter").value;
        const counts = {};
        state.rows.forEach(r => { counts[r.Tier] = (counts[r.Tier] || 0) + 1; });
        const bounds = G.TIER_BOUNDS;
        const names = G.TIER_NAMES.slice().reverse().concat(["Unranked"]);
        names.forEach(name => {
            const btn = el("button", "tier-step" + (active === name ? " active" : ""));
            btn.type = "button";
            btn.title = "Nach " + name + " filtern";
            btn.appendChild(tierIcon(name, ""));
            btn.appendChild(el("span", "tier-step-name", name));
            let range = "unter 5 Matches";
            if (name !== "Unranked") {
                const idx = G.TIER_NAMES.indexOf(name);
                const lower = bounds[name], next = G.TIER_NAMES[idx + 1];
                range = lower === null ? "bis " + bounds[next] : next ? lower + " – " + bounds[next] : "ab " + lower;
            }
            btn.appendChild(el("span", "tier-step-range", range));
            btn.appendChild(el("span", "tier-step-count", (counts[name] || 0) + " Beys"));
            btn.addEventListener("click", () => {
                const select = document.getElementById("tierFilter");
                select.value = select.value === name ? "" : name;
                render();
            });
            ladder.appendChild(btn);
        });
    }

    function renderHead() {
        const head = document.getElementById("glickoHeadRow");
        head.textContent = "";
        COLUMNS.forEach(col => {
            const th = el("th", col.nosort ? "" : "sortable", col.label);
            if (col.title) th.title = col.title;
            if (!col.nosort) {
                if (state.sort.key === col.key) th.classList.add(state.sort.dir === "asc" ? "sorted-asc" : "sorted-desc");
                th.addEventListener("click", () => {
                    state.sort = {
                        key: col.key,
                        dir: state.sort.key === col.key ? (state.sort.dir === "asc" ? "desc" : "asc") : col.firstDir,
                    };
                    render();
                });
            }
            head.appendChild(th);
        });
    }

    function renderTable(rows) {
        const body = document.getElementById("glickoBody");
        body.textContent = "";
        rows.forEach(r => {
            const tr = document.createElement("tr");

            const rankTd = el("td", "cell-rank");
            rankTd.appendChild(el("span", "rank-pill " + rankClass(r.Rank), String(r.Rank)));
            tr.appendChild(rankTd);

            const nameTd = el("td");
            nameTd.appendChild(beyLink(r.Bey));
            tr.appendChild(nameTd);

            const tierTd = el("td");
            const tierWrap = el("span", "tier-cell");
            tierWrap.appendChild(tierIcon(r.Tier));
            tierWrap.appendChild(el("span", "", r.Tier));
            tierTd.appendChild(tierWrap);
            tr.appendChild(tierTd);

            tr.appendChild(el("td", ratingClass(r.Rating), r.Rating.toFixed(0)));
            tr.appendChild(el("td", "rd-cell", "±" + r.RD.toFixed(0)));
            tr.appendChild(el("td", "range-cell", formatRange(r)));
            tr.appendChild(el("td", "", String(r.Matches)));
            tr.appendChild(el("td", "status-" + r.Status, r.Status));

            const formTd = el("td");
            formTd.appendChild(formNode(r.Form));
            tr.appendChild(formTd);

            tr.appendChild(el("td", trendClass(r.Trend), formatTrend(r.Trend)));

            const sparkTd = el("td");
            sparkTd.appendChild(sparkline(r.ratings));
            tr.appendChild(sparkTd);

            body.appendChild(tr);
        });
    }

    function renderCards(rows) {
        const container = document.getElementById("glickoCards");
        container.textContent = "";
        rows.forEach(r => {
            const card = el("div", "lb-card glicko-card");

            const header = el("div", "lb-card-header");
            header.appendChild(el("div", "lb-card-rank " + rankClass(r.Rank), String(r.Rank)));
            const name = beyLink(r.Bey);
            name.classList.add("lb-card-name");
            header.appendChild(name);
            const rating = el("div", "lb-card-elo " + ratingClass(r.Rating), r.Rating.toFixed(0));
            rating.appendChild(el("div", "lb-card-elo-label", "Rating"));
            header.appendChild(rating);
            card.appendChild(header);

            const tier = el("div", "glicko-card-tier");
            tier.appendChild(tierIcon(r.Tier, ""));
            tier.appendChild(el("span", "", r.Tier + " · "));
            tier.appendChild(el("span", "status-" + r.Status, r.Status));
            card.appendChild(tier);

            const stats = el("div", "lb-card-stats");
            const stat = (label, value, cls) => {
                const s = el("div", "lb-stat");
                s.appendChild(el("div", "lb-stat-label", label));
                const v = el("div", "lb-stat-value" + (cls ? " " + cls : ""));
                if (value instanceof Node) v.appendChild(value); else v.textContent = value;
                s.appendChild(v);
                stats.appendChild(s);
            };
            stat("±RD", r.RD.toFixed(0));
            stat("Matches", String(r.Matches));
            stat("Rangspanne", formatRange(r));
            stat("Form", formNode(r.Form));
            stat("Trend", formatTrend(r.Trend), trendClass(r.Trend));
            stat("Verlauf", sparkline(r.ratings));
            card.appendChild(stats);
            container.appendChild(card);
        });
    }

    function renderMatchDetails() {
        const box = document.getElementById("matchDetails");
        const n = state.matchIndex;
        if (!state.history.length || n < 1) { box.style.display = "none"; return; }
        const m = state.history[n - 1];
        box.style.display = "block";
        document.getElementById("matchId").textContent = m.MatchID;
        document.getElementById("matchTeamA").textContent = m.BeyA;
        document.getElementById("matchTeamB").textContent = m.BeyB;
        document.getElementById("matchScore").textContent = m.ScoreA + " : " + m.ScoreB;
    }

    function renderTimeControls() {
        const n = state.matchIndex, total = state.history.length;
        document.getElementById("matchIndexValue").textContent = n;
        document.getElementById("totalMatches").textContent = total;
        document.getElementById("matchIndexSlider").value = n;
        document.getElementById("matchIndexInput").value = n;
        renderMatchDetails();
    }

    function render() {
        computeRows();
        const rows = visibleRows();
        renderLadder();
        renderHead();
        renderTable(rows);
        renderCards(rows);
        renderTimeControls();
        const message = document.getElementById("glickoMessage");
        if (!state.rows.length) message.textContent = "Noch keine Matches in diesem Stand.";
        else if (!rows.length) message.textContent = "Keine Beys für diese Auswahl.";
        else message.textContent = "";
    }

    // ------------------------------------------------------------------ setup
    function setMatchIndex(value) {
        const total = state.history.length;
        state.matchIndex = Math.max(0, Math.min(total, Math.round(Number(value) || 0)));
        render();
    }

    function setupFilters() {
        const tierSelect = document.getElementById("tierFilter");
        G.TIER_NAMES.slice().reverse().concat(["Unranked"]).forEach(name => {
            const opt = el("option", "", name);
            opt.value = name;
            tierSelect.appendChild(opt);
        });
        document.getElementById("searchInput").addEventListener("input", render);
        tierSelect.addEventListener("change", render);
        document.getElementById("statusFilter").addEventListener("change", render);

        const mobileSort = document.getElementById("glickoSortSelect");
        COLUMNS.filter(c => !c.nosort).forEach(col => {
            const opt = el("option", "", col.label);
            opt.value = col.key;
            mobileSort.appendChild(opt);
        });
        mobileSort.addEventListener("change", () => {
            const col = COLUMNS.find(c => c.key === mobileSort.value);
            state.sort = { key: col.key, dir: col.firstDir };
            render();
        });
    }

    function setupTimeTravel() {
        const container = document.getElementById("matchIndexContainer");
        const toggle = document.getElementById("historicalToggle");
        const total = state.history.length;
        if (!total) {
            document.querySelector(".match-index-controls").style.display = "none";
            return;
        }
        ["matchIndexSlider", "matchIndexInput"].forEach(id => {
            document.getElementById(id).max = total;
        });
        toggle.addEventListener("change", () => {
            container.style.display = toggle.checked ? "block" : "none";
            if (!toggle.checked) setMatchIndex(total);
        });
        document.getElementById("matchIndexSlider").addEventListener("input", e => setMatchIndex(e.target.value));
        document.getElementById("matchIndexInput").addEventListener("change", e => setMatchIndex(e.target.value));
        document.getElementById("prevMatchBtn").addEventListener("click", () => setMatchIndex(state.matchIndex - 1));
        document.getElementById("nextMatchBtn").addEventListener("click", () => setMatchIndex(state.matchIndex + 1));
        document.getElementById("resetMatchBtn").addEventListener("click", () => setMatchIndex(total));
    }

    async function fetchCSV(path) {
        const res = await fetch(path);
        if (!res.ok) throw new Error("HTTP " + res.status);
        return parseCSV(await res.text());
    }

    async function init() {
        setupFilters();
        const message = document.getElementById("glickoMessage");
        try {
            state.history = await fetchCSV(DATA_PATHS.GLICKO_HISTORY_CSV);
        } catch (err) {
            state.history = [];
        }
        if (state.history.length) {
            state.matchIndex = state.history.length;
        } else {
            try {
                state.fallback = await fetchCSV(DATA_PATHS.GLICKO_LEADERBOARD_CSV);
            } catch (err) {
                message.textContent = "Glicko-Daten konnten nicht geladen werden. Läuft die Pipeline (update.py)?";
                return;
            }
        }
        setupTimeTravel();
        render();
    }

    document.addEventListener("DOMContentLoaded", init);
})();
