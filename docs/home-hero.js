// Home page hero: live top three by Elo and a few league numbers.
// All text goes in through textContent; data comes from the CSV files of the pipeline.
(function () {
    "use strict";

    function parseCsv(text) {
        const lines = text.trim().split(/\r?\n/);
        const headers = lines[0].split(",").map(h => h.trim());
        return lines.slice(1).map(line => {
            const cells = line.split(",").map(c => c.trim());
            const row = {};
            headers.forEach((h, i) => { row[h] = cells[i]; });
            return row;
        });
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function formatDelta(raw) {
        const n = parseFloat(raw);
        if (isNaN(n) || n === 0) return { text: "0", cls: "flat" };
        return { text: (n > 0 ? "+" : "") + n, cls: n > 0 ? "up" : "down" };
    }

    function renderTop(rows) {
        const list = document.getElementById("heroTopList");
        if (!list) return;
        list.replaceChildren();
        rows.slice(0, 3).forEach((row, i) => {
            const li = el("li", "hero-board-row");
            const link = el("a", "hero-board-link-row");
            link.href = "bey.html?name=" + encodeURIComponent(row.Name);

            link.appendChild(el("span", "hero-rank", String(i + 1)));

            const img = el("img", "hero-bey");
            img.src = "data/beys/" + encodeURIComponent(row.Name) + ".webp";
            img.alt = "";
            img.width = 56;
            img.height = 56;
            img.loading = "lazy";
            img.addEventListener("error", () => img.remove());
            link.appendChild(img);

            const name = el("span", "hero-name");
            name.appendChild(el("span", "hero-name-text", row.Name));
            name.appendChild(el("span", "hero-record", row.Siege + " W  " + row.Niederlagen + " L"));
            link.appendChild(name);

            const elo = el("span", "hero-elo");
            elo.appendChild(el("span", "hero-elo-value", row.ELO));
            const d = formatDelta(row.ELOdelta);
            elo.appendChild(el("span", "hero-elo-delta " + d.cls, d.text));
            link.appendChild(elo);

            li.appendChild(link);
            list.appendChild(li);
        });
    }

    function renderStats(items) {
        const dl = document.getElementById("heroStats");
        if (!dl) return;
        dl.replaceChildren();
        items.forEach(item => {
            const group = el("div", "hero-stat");
            group.appendChild(el("dd", "hero-stat-value", item.value));
            group.appendChild(el("dt", "hero-stat-label", item.label));
            dl.appendChild(group);
        });
    }

    async function load() {
        try {
            const [lbRes, mRes] = await Promise.all([
                fetch(DATA_PATHS.LEADERBOARD_CSV),
                fetch(DATA_PATHS.MATCHES_CSV)
            ]);
            const board = parseCsv(await lbRes.text());
            const matches = parseCsv(await mRes.text());
            renderTop(board);

            const rawLast = matches.length ? matches[matches.length - 1].Date : "";
            const dm = /^(\d{4})-(\d{2})-(\d{2})/.exec(rawLast);
            const last = dm ? `${dm[3]}.${dm[2]}.${dm[1]}` : rawLast;
            renderStats([
                { value: String(matches.length), label: "Matches played" },
                { value: String(board.length), label: "Beys rated" },
                { value: last, label: "Latest match" }
            ]);
        } catch (err) {
            console.error("Home hero failed to load", err);
            const list = document.getElementById("heroTopList");
            if (list) list.replaceChildren(el("li", "hero-board-loading", "Ratings are not available right now."));
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", load);
    } else {
        load();
    }
})();
