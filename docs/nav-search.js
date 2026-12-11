// Navigation search: pages + Beys, opened with Ctrl/Cmd+K, "/" or the nav button
(function () {
    'use strict';
    const PAGES = [
        ['leaderboard.html', 'Leaderboard', 'Elo ranking of all Beys', 'Rankings'],
        ['glicko-leaderboard.html', 'Glicko-2 Ranking', 'Rating with uncertainty', 'Rankings'],
        ['levels.html', 'Levels', 'XP and level progress', 'Rankings'],
        ['milestones.html', 'Milestones', 'Records and streaks', 'Rankings'],
        ['wiki.html', 'Wiki', 'Every Bey with stats and profile', 'Beys'],
        ['compare.html', 'Compare', 'Put Beys side by side', 'Beys'],
        ['head-to-head.html', 'Head-to-Head', 'Direct record of two Beys', 'Beys'],
        ['counters.html', 'Counters', 'Which Bey beats which', 'Beys'],
        ['matches.html', 'Matches', 'Every match with round details', 'Matches & Seasons'],
        ['seasons.html', 'Seasons', 'Tables, tiers and standings', 'Matches & Seasons'],
        ['tournaments.html', 'Tournaments', 'Results and winners', 'Matches & Seasons'],
        ['upsets.html', 'Upsets', 'Biggest surprises', 'Matches & Seasons'],
        ['newsfeed.html', 'Newsfeed', 'Latest updates', 'Matches & Seasons'],
        ['plots.html', 'Plots', 'Elo and position charts', 'Analysis'],
        ['matchup-matrix.html', 'Matchup Matrix', 'Win rate of every pairing', 'Analysis'],
        ['archetype-dashboard.html', 'Archetypes', 'Attack, defense, stamina, balance', 'Analysis'],
        ['beytype-dashboard.html', 'Native Types', 'Performance by type', 'Analysis'],
        ['stadium-stats.html', 'Stadium Stats', 'How each arena plays', 'Analysis'],
        ['meta-balance.html', 'Meta Balance', 'Health of the meta', 'Analysis'],
        ['stats-table.html', 'Full Statistics', 'Ranked tables per statistic', 'Analysis'],
        ['network.html', 'Network Graph', 'Who played whom', 'Analysis'],
        ['quick-entry.html', 'Quick Entry', 'Record matches fast', 'Tools'],
        ['random-draw.html', 'Random Draw', 'Draw Beys for a round', 'Tools'],
        ['simulator.html', 'Simulator', 'Preview Elo changes', 'Tools'],
        ['predictor.html', 'Predictor', 'Win chance of a matchup', 'Tools'],
        ['recommended-matches.html', 'Recommended Matches', 'Most useful matches to play', 'Tools'],
        ['elo-system.html', 'How Elo Works', 'Formulas and versions', 'Info'],
        ['changelog.html', 'Changelog', 'What changed and when', 'Info']
    ].map(p => ({ url: p[0], title: p[1], desc: p[2], kind: p[3], key: (p[1] + ' ' + p[2] + ' ' + p[3]).toLowerCase() }));

    let beys = null, overlay = null, input = null, list = null, items = [], sel = 0, lastFocus = null;

    function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

    async function loadBeys() {
        if (beys) return beys;
        beys = [];
        try {
            const path = (window.DATA_PATHS && window.DATA_PATHS.LEADERBOARD_CSV) || 'data/leaderboard/leaderboard.csv';
            const text = await (await fetch(path)).text();
            const lines = text.trim().split(/\r?\n/).slice(1);
            beys = lines.map(l => l.split(',')).filter(c => c[1]).map(c => ({
                url: 'bey.html?name=' + encodeURIComponent(c[1]), title: c[1], desc: 'Elo ' + c[2] + ' · rank ' + c[0],
                kind: 'Bey', key: c[1].toLowerCase()
            }));
        } catch (e) { /* offline: pages only */ }
        return beys;
    }

    function build() {
        if (overlay) return;
        overlay = document.createElement('div');
        overlay.className = 'nav-search';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', 'Search');
        overlay.innerHTML = '<div class="nav-search-box"><input type="search" placeholder="Search pages and Beys" autocomplete="off" aria-label="Search pages and Beys">' +
            '<ul class="nav-search-results" role="listbox"></ul><div class="nav-search-hint">Up/Down to move · Enter to open · Esc to close</div></div>';
        document.body.appendChild(overlay);
        input = overlay.querySelector('input');
        list = overlay.querySelector('ul');
        overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });
        input.addEventListener('input', render);
        input.addEventListener('keydown', e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
            else if (e.key === 'Enter' && items[sel]) { window.location.href = items[sel].url; }
            else if (e.key === 'Escape') { close(); }
        });
    }

    function render() {
        const q = input.value.trim().toLowerCase();
        const pool = PAGES.concat(beys || []);
        let hits;
        if (!q) { hits = PAGES.slice(0, 8); }
        else {
            const words = q.split(/\s+/);
            hits = pool.filter(p => words.every(w => p.key.includes(w)))
                .sort((a, b) => (b.title.toLowerCase().startsWith(q) - a.title.toLowerCase().startsWith(q)) || a.title.localeCompare(b.title))
                .slice(0, 12);
        }
        items = hits; sel = 0;
        list.innerHTML = hits.length ? hits.map((h, i) =>
            '<li role="option" class="' + (i === 0 ? 'sel' : '') + '"><a href="' + esc(h.url) + '"><strong>' + esc(h.title) +
            '</strong><span class="nr-desc">' + esc(h.desc) + '</span><span class="nr-kind">' + esc(h.kind) + '</span></a></li>').join('')
            : '<li class="nav-search-empty">No match</li>';
    }

    function move(d) {
        if (!items.length) return;
        sel = (sel + d + items.length) % items.length;
        [...list.children].forEach((li, i) => li.classList.toggle('sel', i === sel));
        list.children[sel].scrollIntoView({ block: 'nearest' });
    }

    async function open() {
        build();
        lastFocus = document.activeElement;
        overlay.classList.add('open');
        input.value = '';
        render();
        input.focus();
        await loadBeys();
        if (overlay.classList.contains('open')) render();
    }

    function close() {
        if (!overlay) return;
        overlay.classList.remove('open');
        if (lastFocus && lastFocus.focus) lastFocus.focus();
    }

    document.addEventListener('keydown', e => {
        const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || '')) || e.target.isContentEditable;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); open(); }
        else if (e.key === '/' && !typing) { e.preventDefault(); open(); }
        else if (e.key === 'Escape' && overlay && overlay.classList.contains('open')) { close(); }
    });
    document.addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('#navSearchBtn');
        if (b) { e.preventDefault(); e.stopPropagation(); if (typeof closeMobileMenu === 'function') closeMobileMenu(); open(); }
    });
    window.BeyNavSearch = { open, close };
})();
