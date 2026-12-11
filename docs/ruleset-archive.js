/**
 * ruleset-archive.js
 *
 * Renders the per-season ruleset cards on the Ruleset Archive sub-page.
 * Pulls season data from seasons.json / season_data.json and merges it with
 * a static catalogue of ruleset descriptions defined in RULESET_CATALOGUE.
 *
 * The catalogued data is intentionally human-curated so we can capture the
 * "why" behind each change - something the raw JSON can't express.
 */

const RULESET_CATALOGUE = {
    S1: {
        version: 1,
        versionLabel: 'v1 (Legacy)',
        headline: '3-tier flat league - original format',
        summary:
            'Season 1 launched the league as a 3-tier round-robin with 10 beys per tier, ' +
            'no Tier IV, and a single relegation-playoff pair at each tier boundary. ',
        structure: { tiers: 3, beysPerTier: 10, totalBeys: 30, totalMatches: 135, matchdaysPerTier: 9 },
        league: { format: 'Single round-robin within each tier', matchesPerBey: 9, pointsWin: 3, pointsDominant: 4, pointsLoss: 0, dominantThreshold: 'Shutout with score >= 4 (e.g. 4-0, 5-0, 6-0)' },
        promotionRelegation: { qualificationPool: 'Bottom 4 of T3 (positions 7-10) drop to the qualification pool' },
        seasonCup: { held: true, slots: { 1: 4, 2: 3, 3: 1}, format: 'Double-elimination (winners/losers brackets + grand final)', note: '8 qualifiers total: 4 (T1) + 3 (T2) + 1 (T3).' },
        notes: [
            'Tier size of 10 beys meant 45 round-robin matches per tier - a heavy schedule that often ran late into the season.',
            'No relegation playoff at the bottom of T3: positions 7-10 dropped straight to the qualification pool.'
        ]
    },
    S2: {
        version: 2,
        versionLabel: 'v2',
        headline: '4-tier pyramid with Qualification Pool',
        summary:
            'Season 2 introduced a major reformat: a fourth tier (Tier IV) for new and ' +
            'relegated beys, smaller tiers of 8 for tighter round-robins, tier-scaled ' +
            'promotion/relegation counts, and the inaugural Season Cup.',
        structure: { tiers: 4, beysPerTier: 8, totalBeys: 32, totalMatches: 112, matchdaysPerTier: 7 },
        league: { format: 'Single round-robin within each tier', matchesPerBey: 7, pointsWin: 3, pointsDominant: 4, pointsLoss: 0, dominantThreshold: 'Shutout with score >= 4 (e.g. 4-0, 5-0, 6-0) - unchanged from S1' },
        promotionRelegation: { qualificationPool: 'Bottom 4 of T4 (positions 5-8) drop to the qualification pool; the top 2 of T4 auto-promote to T3' },
        seasonCup: { held: true, slots: { 1: 4, 2: 2, 3: 1, 4: 1 }, format: 'Double-elimination (winners/losers brackets + grand final)', note: '8 qualifiers total: 4 (T1) + 2 (T2) + 1 (T3) + 1 (T4).' },
        notes: [
            'Tier IV acts as a dedicated "Challengers Tier" - its bottom 4 must re-qualify via the qualification tournament.',
            'Tier composition for the next season is derived from promotion/relegation results rather than a fresh ELO snapshot.'
        ]
    },
    S3: {
        version: 2,
        versionLabel: 'v2',
        headline: 'Continuation of the v2 format',
        summary:
            'Season 3 continues the v2 format without structural changes. Tier composition ' +
            'was rebuilt from S2 promotion/relegation results, and the qualification pool ' +
            'still feeds Tier IV vacancies.',
        structure: { tiers: 4, beysPerTier: 8, totalBeys: 32, totalMatches: 112, matchdaysPerTier: 7 },
        league: { format: 'Single round-robin within each tier', matchesPerBey: 7, pointsWin: 3, pointsDominant: 4, pointsLoss: 0, dominantThreshold: 'Shutout with score >= 4 (e.g. 4-0, 5-0, 6-0) - unchanged' },
        promotionRelegation: { qualificationPool: 'Bottom 4 of T4 (positions 5-8) drop to the qualification pool; the top 2 of T4 auto-promote to T3' },
        seasonCup: { held: true, slots: { 1: 4, 2: 2, 3: 1, 4: 1 }, format: 'Double-elimination (winners/losers brackets + grand final)', note: '8 qualifiers total: 4 (T1) + 2 (T2) + 1 (T3) + 1 (T4).' },
        notes: [
            'No structural change vs. S2 - ruleset v2 is now the stable "default" in src/season/season_manager.py.',
            'Tiers were initialised with initialize_season_from_results() using S2 promotion/relegation data.'
        ]
    },
    S4: {
        version: 4,
        versionLabel: 'v4',
        headline: '3 tiers with Round Robin + Swiss, Qualification Pool and Challenge League',
        summary:
            'Season 4 is the second big reformat. Tier IV is gone: three regular tiers of 8 beys each play ' +
            'a single round-robin followed by three Swiss rounds, and their points are added together. ' +
            'Every bey outside the three tiers sits in the Qualification Pool. Each season 24 of them are drawn ' +
            '(weighted towards beys with fewer relevant matches) into the Challenge League, which decides ' +
            'five of the eight Tier III places for the next season.',
        structure: { tiers: 3, beysPerTier: 8, totalBeys: '24 + 24', totalMatches: '120 + 48', matchdaysPerTier: 'Challonge' },
        league: { format: 'Round robin (28 matches per tier) followed by 3 Swiss rounds (12 matches per tier); both phases count towards the same table', matchesPerBey: '10 (7 round robin + 3 Swiss)', pointsWin: 3, pointsDominant: 4, pointsLoss: 0, dominantThreshold: 'Shutout with score >= 4 (e.g. 4-0, 5-0, 6-0) - unchanged' },
        promotionRelegation: { qualificationPool: 'Tier III positions 4-8 and every bey outside the three tiers (about 34 beys). 24 of them are drawn each season for the Challenge League.' },
        seasonCup: { held: true, slots: { 1: 4, 2: 2, 3: 1, challenge_league: 1 }, format: 'Double-elimination (winners/losers brackets + grand final), 8 participants', note: '8 qualifiers total: 4 (T1) + 2 (T2) + 1 (T3) + the Challenge League winner. Seeded in that order, so the Challenge League winner is seed 8. Qualification uses the final league standings, so a relegation playoff does not change a Cup place. The Cup is played after the Challenge League and the playoffs.' },
        notes: [
            'Swiss round 1 pairs the round-robin standings 1v2, 3v4, 5v6, 7v8; the next rounds pair by the current Swiss record and avoid rematches where possible. Pairings and schedules come from Challonge.',
            'Draw weight per pool bey: 1 / (1 + relevant matches), where only Challenge League and qualification matches count, so beys that played in the regular tiers are not penalised. Optional bonuses for beys that missed the previous Challenge League or several seasons are configurable.',
            'Season 4 matches in total: 120 in the tiers (3 x 40) plus 48 in the Challenge League = 168.'
        ]
    }
};

const SEASONS_ORDER = ['S1', 'S2', 'S3', 'S4'];

const V2_TIER_RULES = {
    1: { autoPromotions: 0, autoRelegations: 1, playoff: 'T1 #7 plays T2 #2 (relegation playoff)' },
    2: { autoPromotions: 1, autoRelegations: 2, playoff: 'T2 #6 plays T3 #3' },
    3: { autoPromotions: 2, autoRelegations: 2, playoff: 'T3 #6 plays T4 #3' },
    4: { autoPromotions: 2, autoRelegations: 0, playoff: 'No lower tier - bottom 4 (5-8) drop to qualification pool' }
};

const V1_TIER_RULES = {
    1: { autoPromotions: 0, autoRelegations: 2, playoff: 'T1 #8 plays T2 #3' },
    2: { autoPromotions: 2, autoRelegations: 2, playoff: 'T2 #8 plays T3 #3' },
    3: { autoPromotions: 2, autoRelegations: 0, playoff: 'No lower tier - bottom 4 (7-10) drop to qualification pool' }
};

const V4_TIER_RULES = {
    1: { autoPromotions: 0, autoRelegations: 1, playoff: 'T1 #7 plays T2 #2 (relegation playoff)' },
    2: { autoPromotions: 1, autoRelegations: 2, playoff: 'T2 #2 plays T1 #7; T2 #6 plays T3 #3' },
    3: { autoPromotions: 2, autoRelegations: 0, playoff: 'T3 #3 plays T2 #6; positions 4-8 drop to the Qualification Pool' }
};

const V4_FORMAT_PHASES = [
    { title: 'Phase 1: Round Robin', text: 'Every bey plays every other bey in its tier once: 7 matches per bey, 28 per tier. The standings seed Phase 2.' },
    { title: 'Phase 2: Swiss', text: 'Three Swiss rounds with all 8 beys (12 matches per tier). Round 1 pairs 1v2, 3v4, 5v6, 7v8 by the Phase 1 standings; later rounds pair by current record without rematches where possible.' },
    { title: 'Final standings', text: 'Points from both phases are added up. All 10 matches per bey decide promotion, relegation and playoffs. Scoring is unchanged: 3 / 4 / 0.' }
];

const V4_CHALLENGE_LEAGUE = [
    { title: 'Qualification Pool', text: 'All beys outside Tiers I-III (about 34). 24 are drawn each season by weighted random sampling without replacement.' },
    { title: 'Group stage', text: '4 groups of 6, 3 Swiss rounds each (36 matches). Groups are seeded by ELO (snake draw). The top 2 of every group advance.' },
    { title: 'Final Swiss', text: 'The 8 qualifiers start again at 0 points and play 3 Swiss rounds (12 matches). Group points do not carry over.' },
    { title: 'Outcome', text: 'Positions 1-5 join Tier III next season. Positions 6-8 return to the Qualification Pool.' }
];

/* --- Date helpers --- */

function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatSeasonDateRange(meta) {
    const start = formatDate(meta && meta.start_date);
    const end = formatDate(meta && meta.end_date);
    if (start && end) return start + ' - ' + end;
    if (start) return 'From ' + start;
    if (end) return 'Until ' + end;
    return 'Dates TBD';
}

/* --- Entry point --- */

document.addEventListener('DOMContentLoaded', () => {
    loadAndRender();
});

async function loadAndRender() {
    const container = document.getElementById('ruleset-seasons-container');
    const toc = document.getElementById('ruleset-toc-list');

    try {
        const [metaResp, dataResp] = await Promise.all([
            fetch(DATA_PATHS.SEASONS_JSON).then((r) => (r.ok ? r.json() : {})),
            fetch(DATA_PATHS.SEASON_DATA_JSON).then((r) => (r.ok ? r.json() : {}))
        ]);

        const seasons = (dataResp && dataResp.seasons) || {};
        const meta = metaResp || {};

        // Overlay authoritative status / dates from seasons.json
        for (const seasonId of Object.keys(seasons)) {
            const m = meta[seasonId];
            if (m) {
                seasons[seasonId].status = m.status;
                seasons[seasonId].start_date = m.start_date;
                if (m.end_date !== undefined) seasons[seasonId].end_date = m.end_date;
            }
        }

        const seasonIds = SEASONS_ORDER.filter((id) => seasons[id] || RULESET_CATALOGUE[id]);

        if (!seasonIds.length) {
            container.innerHTML =
                '<div class="ruleset-empty">No seasons found in the data files yet.</div>';
            return;
        }

        // Latest season with a known catalogue is the "current" ruleset
        const catalogued = seasonIds.filter((id) => RULESET_CATALOGUE[id]);
        const currentSeasonId = catalogued.length
            ? catalogued[catalogued.length - 1]
            : seasonIds[seasonIds.length - 1];

        renderToc(toc, seasonIds, seasons, currentSeasonId);
        container.innerHTML = seasonIds
            .map((sid) => renderSeasonCard(sid, seasons[sid], currentSeasonId === sid))
            .join('');
    } catch (err) {
        console.error('Failed to load ruleset data', err);
        container.innerHTML =
            '<div class="ruleset-empty">Failed to load ruleset data. Check the console for details.</div>';
    }
}

/* --- Table of contents --- */

function renderToc(tocEl, seasonIds, seasons, currentSeasonId) {
    if (!tocEl) return;
    tocEl.innerHTML = seasonIds
        .map((sid) => {
            const meta = seasons[sid] || {};
            const cat = RULESET_CATALOGUE[sid];
            const isCurrent = sid === currentSeasonId;
            const isLegacy = cat && cat.version === 1;
            const dateStr = formatSeasonDateRange(meta);
            const badges = isCurrent
                ? ' <span class="toc-badge">Current</span>'
                : isLegacy
                ? ' <span class="toc-badge legacy">Legacy</span>'
                : '';
            return (
                '<li>' +
                '<a href="#ruleset-' + sid.toLowerCase() + '">' +
                '<span>' + sid + badges + '</span>' +
                '<span class="toc-date">' + dateStr + '</span>' +
                '</a>' +
                '</li>'
            );
        })
        .join('');
}

/* --- Summary card helpers --- */

function summaryItem(label, value) {
    return (
        '<div class="ruleset-summary-item">' +
        '<div class="ruleset-summary-label">' + label + '</div>' +
        '<div class="ruleset-summary-value">' + value + '</div>' +
        '</div>'
    );
}

/* --- Per-season card --- */

function renderSeasonCard(seasonId, seasonData, isCurrent) {
    const cat = RULESET_CATALOGUE[seasonId];
    if (!cat) {
        return '<div class="ruleset-empty">No ruleset data available for ' + seasonId + '.</div>';
    }

    const versionClass = cat.version === 1 ? 'v1' : 'v2';
    const versionLabel = isCurrent ? cat.versionLabel + ' - Current' : cat.versionLabel;
    const headerBadgeClass = isCurrent ? 'current' : versionClass;

    const dateStr = formatSeasonDateRange(seasonData);
    const status = (seasonData && seasonData.status) || 'unknown';
    const metaExtras = [];
    if (status === 'upcoming') metaExtras.push('<em>Upcoming</em>');
    if (status === 'active' && !(seasonData && seasonData.end_date)) metaExtras.push('<em>Active</em>');
    const metaLine = metaExtras.length ? ' - ' + metaExtras.join(', ') : '';

    return (
        '<article class="ruleset-season-card' + (isCurrent ? ' is-current' : '') +
        '" id="ruleset-' + seasonId.toLowerCase() + '">' +
        '<div class="ruleset-season-header">' +
        '<div class="ruleset-season-title">' +
        '<h3>' + seasonId + '</h3>' +
        '<span class="ruleset-version-badge ' + headerBadgeClass + '">' + versionLabel + '</span>' +
        '</div>' +
        '<div class="ruleset-season-meta">' + dateStr + metaLine + '</div>' +
        '</div>' +

        '<div class="ruleset-season-body">' +
        '<div>' +
        '<h4>' + cat.headline + '</h4>' +
        '<p>' + cat.summary + '</p>' +
        '</div>' +

        '<div>' +
        '<h4>League structure</h4>' +
        '<div class="ruleset-summary-grid">' +
        summaryItem('Tiers', cat.structure.tiers) +
        summaryItem('Beys per tier', cat.structure.beysPerTier) +
        summaryItem('Beys in league', cat.structure.totalBeys) +
        summaryItem('League matches', cat.structure.totalMatches) +
        summaryItem('Matchdays / tier', cat.structure.matchdaysPerTier) +
        '</div>' +
        '</div>' +

        '<div class="ruleset-subsection">' +
        '<h4>League matches</h4>' +
        '<ul>' +
        '<li>' + cat.league.format + '</li>' +
        '<li>Each bey plays <strong>' + cat.league.matchesPerBey + '</strong> matches</li>' +
        '<li>Win &rarr; <strong>' + cat.league.pointsWin + '</strong> pts &middot; Dominant win &rarr; <strong>' +
        cat.league.pointsDominant + '</strong> pts &middot; Loss &rarr; ' + cat.league.pointsLoss + ' pts</li>' +
        '<li>Dominant-win definition: <strong>' + cat.league.dominantThreshold + '</strong></li>' +
        '</ul>' +
        '</div>' +

        (cat.version === 4 ? '<div>' +
        '<h4>Tier format</h4>' +
        renderPhaseCards(V4_FORMAT_PHASES) +
        '</div>' : '') +
        (cat.version === 4 ? '<div>' +
        '<h4>Challenge League</h4>' +
        renderPhaseCards(V4_CHALLENGE_LEAGUE) +
        '</div>' : '') +

        '<div>' +
        '<h4>Promotion & relegation</h4>' +
        renderPromotionRelegation(cat) +
        '</div>' +

        '<div class="ruleset-subsection">' +
        '<h4>Season Cup</h4>' +
        renderSeasonCup(cat) +
        '</div>' +

        (cat.notes && cat.notes.length
            ? '<div class="ruleset-notes">' +
              '<strong>Notes:</strong>' +
              '<ul style="margin:0.4rem 0 0;padding-left:1.25rem;">' +
              cat.notes.map((n) => '<li>' + n + '</li>').join('') +
              '</ul>' +
              '</div>'
            : '') +
        '</div>' +
        '</article>'
    );
}

function renderPhaseCards(phases) {
    const cards = phases
        .map((p) =>
            '<div class="ruleset-tier-card">' +
            '<div class="ruleset-tier-name">' + p.title + '</div>' +
            '<div class="ruleset-tier-rules">' + p.text + '</div>' +
            '</div>'
        )
        .join('');
    return '<div class="ruleset-tier-grid">' + cards + '</div>';
}

/* --- Promotion / relegation per-tier card grid --- */

function renderPromotionRelegation(cat) {
    const rules = cat.version === 1 ? V1_TIER_RULES : cat.version === 4 ? V4_TIER_RULES : V2_TIER_RULES;
    const tierKeys = Object.keys(rules)
        .map((n) => parseInt(n, 10))
        .sort((a, b) => a - b);

    const cards = tierKeys
        .map((tier) => {
            const r = rules[tier];
            const parts = [];
            if (r.autoPromotions > 0) {
                parts.push('<span class="auto-promo"><span class="trend-ic up" aria-hidden="true"></span>' + r.autoPromotions + ' auto-promote</span>');
            }
            if (r.autoRelegations > 0) {
                parts.push('<span class="auto-rel"><span class="trend-ic down" aria-hidden="true"></span>' + r.autoRelegations + ' auto-relegate</span>');
            }
            if (r.playoff) {
                parts.push('<span class="playoff">Playoff: ' + r.playoff + '</span>');
            }
            return (
                '<div class="ruleset-tier-card t' + tier + '">' +
                '<div class="ruleset-tier-name">Tier ' + tier + '</div>' +
                '<div class="ruleset-tier-rules">' + parts.join('<br>') + '</div>' +
                '</div>'
            );
        })
        .join('');

    const qualNote = cat.promotionRelegation.qualificationPool
        ? '<div class="ruleset-notes" style="margin-top:0.6rem;">' +
          '<strong>Qualification pool:</strong> ' + cat.promotionRelegation.qualificationPool +
          '</div>'
        : '';

    return '<div class="ruleset-tier-grid">' + cards + '</div>' + qualNote;
}

/* --- Season Cup block --- */

function renderSeasonCup(cat) {
    if (!cat.seasonCup.held) {
        return '<p style="color:var(--text-light);margin:0;">' + cat.seasonCup.note + '</p>';
    }
    const slots = cat.seasonCup.slots || {};
    const slotRank = (k) => (/^\d+$/.test(k) ? parseInt(k, 10) : Infinity);
    const slotKeys = Object.keys(slots).sort((a, b) => slotRank(a) - slotRank(b));
    const total = slotKeys.reduce((acc, k) => acc + (slots[k] || 0), 0);
    const slotCards = slotKeys
        .map((t) =>
            '<div class="ruleset-cup-slot">' +
            '<div class="ruleset-cup-tier">' + (/^\d+$/.test(t) ? 'Tier ' + t : 'Challenge League') + '</div>' +
            '<div class="ruleset-cup-count">' + slots[t] + ' slot' + (slots[t] === 1 ? '' : 's') + '</div>' +
            '</div>'
        )
        .join('');

    return (
        '<p style="color:var(--text-light);margin:0 0 0.6rem;">' +
        '<strong>Format:</strong> ' + cat.seasonCup.format + '<br>' +
        '<strong>Qualification:</strong> ' + cat.seasonCup.note +
        '</p>' +
        '<div class="ruleset-cup-quals">' + slotCards + '</div>' +
        '<p style="color:var(--text-light);font-size:0.85rem;margin:0.5rem 0 0;">' +
        '<strong>Total qualifiers:</strong> ' + total +
        '</p>'
    );
}
