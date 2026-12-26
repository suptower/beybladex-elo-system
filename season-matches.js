// ==========================================
// season module: Tier matchday views: overview tables, match cards, upcoming fixtures, simulation toggles
// Classic script: shares the global scope of season.js (load order in season.html).
// ==========================================

/**
 * Display tier tables with integrated matchday view
 */
function displayTierTables(leagueTables) {
    const container = document.getElementById('tier-tables');
    
    if (Object.keys(leagueTables).length === 0) {
        container.innerHTML = '<p class="no-data">No league tables available</p>';
        return;
    }
    
    let html = '';
    
    // Display each tier
    for (let tier = 1; tier <= 4; tier++) {
        const table = leagueTables[tier.toString()];
        if (!table || table.length === 0) continue;
        
        // Record the full (final) tier size so snapshots use the right zone rules
        tierFullSizes[tier] = table.length;
        
        const tierNames = ['I', 'II', 'III', 'IV'];
        const sectionId = `tier-${tier}-content`;
        
        const allMatchdays = getTierAllMatchdays(tier);
        const currentMatchday = selectedMatchdays[tier] || allMatchdays[0] || 1;
        const hasUpcomingFixtures = tierHasUpcomingFixtures(tier);
        const simEnabled = Boolean(tierSimulationEnabled[tier]);
        const simLive = isTierSimulationLive(tier);
        
        // Get table snapshot data if available
        const hasSnapshots = tableSnapshotsData[tier] && Object.keys(tableSnapshotsData[tier]).length > 0;
        const snapshotMatchdays = hasSnapshots ? Object.keys(tableSnapshotsData[tier]).map(Number).sort((a, b) => a - b) : [];
        const currentSnapshotMatchday = selectedTableSnapshots[tier] || snapshotMatchdays[snapshotMatchdays.length - 1] || null;
        const displayTable = hasSnapshots && currentSnapshotMatchday ? tableSnapshotsData[tier][currentSnapshotMatchday] : table;
        
        const tierStats = getTierTableStats(displayTable);

        html += `
            <div class="tier-section-new">
                <h3 class="collapsible-header" onclick="toggleSection('${sectionId}')" data-section-id="${sectionId}">
                    <span class="section-toggle-icon">▼</span>
                    <span>Tier ${tierNames[tier-1]}</span>
                </h3>
                <div id="${sectionId}" class="collapsible-content">
                    <div class="tier-content-grid">
                        <div class="tier-table-column">
                            <div class="table-header-with-nav">
                                <h4 class="tier-subsection-header">
                                    Table
                                    <span id="tier-${tier}-sim-live">${simLive ? buildSimLiveBadge() : ''}</span>
                                </h4>
                                <button type="button" class="table-adv-toggle${tableAdvancedVisible ? ' is-on' : ''}" onclick="toggleTableAdvanced()" aria-pressed="${tableAdvancedVisible}">Advanced stats</button>
                                ${hasSnapshots ? `
                                    <div class="table-snapshot-navigator">
                                        <button class="snapshot-nav-btn" onclick="changeTableSnapshot(${tier}, -1)" ${currentSnapshotMatchday <= snapshotMatchdays[0] ? 'disabled' : ''}>
                                            <span class="nav-arrow">◀</span>
                                        </button>
                                        <span class="snapshot-matchday-label">MD ${currentSnapshotMatchday}</span>
                                        <button class="snapshot-nav-btn" onclick="changeTableSnapshot(${tier}, 1)" ${currentSnapshotMatchday >= snapshotMatchdays[snapshotMatchdays.length - 1] ? 'disabled' : ''}>
                                            <span class="nav-arrow">▶</span>
                                        </button>
                                    </div>
                                ` : ''}
                            </div>
                            <div class="table-responsive">
                                <table class="league-table${tableAdvancedVisible ? ' show-adv' : ''}">
                                    <thead>
                                        <tr>
                                            <th>Pos</th>
                                            ${hasSnapshots ? '<th style="width:1.75rem;min-width:0;">Δ</th>' : ''}
                                            <th class="bey-name-header">Bey</th>
                                            <th class="sortable base-col${tableSortStates[tier]?.col === 'matches' ? (' ' + (tableSortStates[tier].dir === 'asc' ? 'sorted-asc' : 'sorted-desc')) : ''}" onclick="sortTierTable(${tier}, 'matches')" title="Matches played">M</th>
                                            <th class="sortable base-col${tableSortStates[tier]?.col === 'wins' ? (' ' + (tableSortStates[tier].dir === 'asc' ? 'sorted-asc' : 'sorted-desc')) : ''}" onclick="sortTierTable(${tier}, 'wins')" title="Wins">W</th>
                                            <th class="sortable base-col${tableSortStates[tier]?.col === 'losses' ? (' ' + (tableSortStates[tier].dir === 'asc' ? 'sorted-asc' : 'sorted-desc')) : ''}" onclick="sortTierTable(${tier}, 'losses')" title="Losses">L</th>
                                            <th class="sortable${(tableSortStates[tier]?.col ?? TABLE_DEFAULT_SORT_COL) === 'season_points' ? (' ' + ((tableSortStates[tier]?.dir ?? TABLE_DEFAULT_SORT_DIR) === 'asc' ? 'sorted-asc' : 'sorted-desc')) : ''}" onclick="sortTierTable(${tier}, 'season_points')" title="Season Points">SP</th>
                                            <th class="sortable adv-col${tableSortStates[tier]?.col === 'points_for' ? (' ' + (tableSortStates[tier].dir === 'asc' ? 'sorted-asc' : 'sorted-desc')) : ''}" onclick="sortTierTable(${tier}, 'points_for')" title="Round Points Won">RPW</th>
                                            <th class="sortable adv-col${tableSortStates[tier]?.col === 'points_against' ? (' ' + (tableSortStates[tier].dir === 'asc' ? 'sorted-asc' : 'sorted-desc')) : ''}" onclick="sortTierTable(${tier}, 'points_against')" title="Round Points Lost">RPL</th>
                                            <th class="sortable${tableSortStates[tier]?.col === 'point_diff' ? (' ' + (tableSortStates[tier].dir === 'asc' ? 'sorted-asc' : 'sorted-desc')) : ''}" onclick="sortTierTable(${tier}, 'point_diff')" title="Round Points Difference">RPD</th>
                                            <th class="sortable adv-col${tableSortStates[tier]?.col === 'rw' ? (' ' + (tableSortStates[tier].dir === 'asc' ? 'sorted-asc' : 'sorted-desc')) : ''}" onclick="sortTierTable(${tier}, 'rw')" title="Rounds Won">RW</th>
                                            <th class="sortable adv-col${tableSortStates[tier]?.col === 'rl' ? (' ' + (tableSortStates[tier].dir === 'asc' ? 'sorted-asc' : 'sorted-desc')) : ''}" onclick="sortTierTable(${tier}, 'rl')" title="Rounds Lost">RL</th>
                                            <th class="sortable adv-col${tableSortStates[tier]?.col === 'ppr' ? (' ' + (tableSortStates[tier].dir === 'asc' ? 'sorted-asc' : 'sorted-desc')) : ''}" onclick="sortTierTable(${tier}, 'ppr')" title="Round Points per Round Played">PPR</th>
                                            <th class="sortable adv-col${tableSortStates[tier]?.col === 'ppw' ? (' ' + (tableSortStates[tier].dir === 'asc' ? 'sorted-asc' : 'sorted-desc')) : ''}" onclick="sortTierTable(${tier}, 'ppw')" title="Round Points per Round Won">PPW</th>
                                            <th class="sortable${tableSortStates[tier]?.col === 'elo' ? (' ' + (tableSortStates[tier].dir === 'asc' ? 'sorted-asc' : 'sorted-desc')) : ''}" onclick="sortTierTable(${tier}, 'elo')" title="ELO Rating">ELO</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                         ${displayTable.map((entry, idx) => createTableRow(entry, idx, tier, hasSnapshots, table.length, tierStats)).join('')}
                                    </tbody>
                                </table>
                            </div>
                            <div class="table-legend">
                                <span><strong>M</strong>=Matches, <strong>W</strong>=Wins, <strong>L</strong>=Losses, <strong>SP</strong>=Season Points</span>
                                <span><strong>RW</strong>=Rounds Won, <strong>RL</strong>=Rounds Lost</span>
                                <span><strong>PPR</strong>=Round Points per Round Played (RPW ÷ (RW+RL)), <strong>PPW</strong>=Round Points per Round Won (RPW ÷ RW)</span>
                                <span><strong>RPW</strong>=Round Points Won, <strong>RPL</strong>=Round Points Lost, <strong>RPD</strong>=Round Points Difference</span>
                            </div>
                            ${getPositionLegend(tier, table.length)}
                        </div>
                        <div class="tier-matches-column">
                            <div class="tier-matches-header">
                                <h4 class="tier-subsection-header">Matches</h4>
                                ${hasUpcomingFixtures ? `
                                    <div class="tier-matches-actions">
                                        <label class="tier-sim-toggle" title="Enable score simulation for upcoming fixtures">
                                            <span class="tier-sim-toggle-label">Simulate</span>
                                            <span class="toggle-switch">
                                                <input type="checkbox"
                                                    id="tier-${tier}-sim-toggle"
                                                    ${simEnabled ? 'checked' : ''}
                                                    onchange="toggleTierSimulation(${tier}, this.checked)">
                                                <span class="toggle-slider"></span>
                                            </span>
                                        </label>
                                        <button class="tier-sim-reset-btn"
                                            id="tier-${tier}-sim-reset"
                                            onclick="resetTierSimulations(${tier})"
                                            ${tierHasSimulatedScores(tier) ? '' : 'disabled'}>
                                            Reset
                                        </button>
                                    </div>
                                ` : ''}
                            </div>
                            ${allMatchdays.length > 0 ? `
                                <div class="matchday-navigator">
                                    <button class="matchday-nav-btn" onclick="changeMatchday(${tier}, -1)" ${currentMatchday <= allMatchdays[0] ? 'disabled' : ''}>
                                        <span class="nav-arrow">◀</span>
                                    </button>
                                    <h4 class="matchday-title">Matchday ${currentMatchday}</h4>
                                    <button class="matchday-nav-btn" onclick="changeMatchday(${tier}, 1)" ${currentMatchday >= allMatchdays[allMatchdays.length - 1] ? 'disabled' : ''}>
                                        <span class="nav-arrow">▶</span>
                                    </button>
                                </div>
                                <div class="tier-matches-container" id="tier-${tier}-matches">
                                    ${buildTierMatchdayTable(tier, currentMatchday)}
                                </div>
                            ` : '<p class="no-data">No match data available</p>'}
                        </div>
                    </div>
                </div>
            </div>
        `;
    }
    
    container.innerHTML = html;
}

/**
 * Get all matchdays available for a specific tier
 */
function getTierMatchdays(matchdays, tier) {
    const tierMatchdays = new Set();
    
    Object.keys(matchdays).forEach(md => {
        const matches = matchdays[md];
        if (Array.isArray(matches)) {
            matches.forEach(match => {
                if (match.tier === tier) {
                    tierMatchdays.add(parseInt(md));
                }
            });
        }
    });
    
    return Array.from(tierMatchdays).sort((a, b) => a - b);
}

/**
 * Get upcoming fixtures for a tier/matchday (excluding already played)
 */
function getUpcomingFixturesForTierMatchday(tier, matchday) {
    const tierFixtures = getTierFixtures(tier);
    const grouped = buildFixturesByMatchday(tierFixtures);
    const fixtures = grouped[matchday] || grouped[String(matchday)] || [];
    const seasonId = currentSeason?.season_id || currentSeason?.seasonId;
    const playedIds = collectPlayedFixtureIds(currentSeason?.matchdays || {}, seasonId);

    return fixtures.filter(fixture => {
        const key = getFixtureKey(fixture);
        return !playedIds.has(key);
    });
}

/**
 * Build unified matchday view (reported results + upcoming fixtures)
 * Renders matches as season-match-card style cards that support round information
 * and align with the tier table height (tier-matches-container has max-height + scroll).
 */
function buildTierMatchdayTable(tier, matchday) {
    const matchdays = currentSeason?.matchdays || {};
    const reported = (matchdays[matchday] || matchdays[String(matchday)] || [])
        .filter(match => match.tier === tier);
    const upcoming = getUpcomingFixturesForTierMatchday(tier, matchday);
    const simEnabled = Boolean(tierSimulationEnabled[tier]);

    if (reported.length === 0 && upcoming.length === 0) {
        return '<p class="no-data">No matches for this matchday</p>';
    }

    const reportedCards = reported.map(match => createMatchCard(match, matchday)).join('');
    const upcomingCards = upcoming
        .map(fixture => createUpcomingFixtureCard(fixture, tier, simEnabled))
        .join('');

    return `
        <div class="tier-matches-card-list">
            ${reportedCards}
            ${upcomingCards}
        </div>
    `;
}

/**
 * Create an upcoming-fixture card using the same season-match-card styling
 * (so it matches the tier table height and the reported match cards).
 * When simulation is enabled, the score cell becomes a pair of inputs.
 */
function createUpcomingFixtureCard(fixture, tier, simEnabled) {
    const fixtureKey = getFixtureKey(fixture);
    const simResult = simulatedFixtureResults[fixtureKey];
    const beyALink = `<a href="bey.html?name=${encodeURIComponent(fixture.bey_a)}" class="bey-link">${addSoftHyphens(fixture.bey_a)}</a>`;
    const beyBLink = `<a href="bey.html?name=${encodeURIComponent(fixture.bey_b)}" class="bey-link">${addSoftHyphens(fixture.bey_b)}</a>`;

    const arena = fixture.arena || 'Xtreme';
    const arenaBadge = arena === 'Xtreme' ? 'X' : 'DA';
    const arenaTitle = arena === 'Xtreme' ? 'Xtreme Stadium' : 'Drop Attack Beystadium';
    const date = fixture.date || 'TBD';

    // For upcoming fixtures, no winner is known; skip ELO delta badges.
    const eloA = xtremeEloData[fixture.bey_a] ?? 1000;
    const eloB = xtremeEloData[fixture.bey_b] ?? 1000;
    const eloDiff = Math.abs(Math.round(eloA) - Math.round(eloB));

    // Simulated scores (if any) for visual context
    const hasSimScores = simEnabled && simResult;
    const isAWinner = hasSimScores && simResult.score_a > simResult.score_b;
    const isBWinner = hasSimScores && simResult.score_b > simResult.score_a;
    const isTie = hasSimScores && simResult.score_a === simResult.score_b;
    const beyAClass = !hasSimScores ? '' : (isTie ? '' : (isAWinner ? 'winner' : ''));
    const beyBClass = !hasSimScores ? '' : (isTie ? '' : (isBWinner ? 'winner' : ''));

    const scoreA = hasSimScores ? simResult.score_a : '–';
    const scoreB = hasSimScores ? simResult.score_b : '–';

    // Human-readable status pill (replaces the long MatchID in the header).
    const statusLabel = hasSimScores ? 'Played (sim)' : 'Scheduled';
    const statusIcon = hasSimScores ? '<span class="ic ic-check"></span>' : '';
    const statusPillHtml = `<span class="status-pill ${hasSimScores ? 'is-played' : 'is-scheduled'}"><span class="status-pill-icon" aria-hidden="true">${statusIcon}</span>${statusLabel}</span>`;

    let scoreCell;
    if (simEnabled) {
        const scoreAValue = simResult ? simResult.score_a : '';
        const scoreBValue = simResult ? simResult.score_b : '';
        scoreCell = `
            <div class="fixture-sim-controls" data-fixture-id="${fixtureKey}">
                <input type="number" min="0" inputmode="numeric" class="fixture-score-input" data-team="a" value="${scoreAValue}" oninput="handleFixtureScoreInput(this)" aria-label="Simulated score for ${fixture.bey_a}">
                <span class="fixture-score-sep">–</span>
                <input type="number" min="0" inputmode="numeric" class="fixture-score-input" data-team="b" value="${scoreBValue}" oninput="handleFixtureScoreInput(this)" aria-label="Simulated score for ${fixture.bey_b}">
            </div>
        `;
    } else {
        scoreCell = '<span class="fixture-score-placeholder">—</span>';
    }

    return `
        <div class="season-match-card upcoming-fixture${simEnabled ? ' sim-editable' : ''}${hasSimScores ? ' is-simulated' : ''}" data-fixture-id="${fixtureKey}">
            <div class="season-card-header">
                <span class="card-status-pill">${statusPillHtml}</span>
                <span class="card-date">${date}</span>
                <span class="arena-badge arena-${arena.toLowerCase().replace(/\s+/g, '-')}" title="${arenaTitle}">${arenaBadge}</span>
                <span class="match-elo-diff" title="ELO Difference">Δ${eloDiff}</span>
            </div>
            <div class="season-card-match-compact">
                <div class="season-compact-bey season-compact-bey-left ${beyAClass}">
                    <span class="compact-bey-name">${beyALink}</span>
                    <span class="compact-bey-elo-change"></span>
                    <span class="compact-bey-score">${scoreA}</span>
                </div>
                <span class="compact-vs">vs.</span>
                <div class="season-compact-bey season-compact-bey-right ${beyBClass}">
                    <span class="compact-bey-name">${beyBLink}</span>
                    <span class="compact-bey-elo-change"></span>
                    <span class="compact-bey-score">${scoreB}</span>
                </div>
            </div>
            ${simEnabled ? `
            <div class="card-sim-section">
                <span class="sim-label">Simulate score</span>
                ${scoreCell}
            </div>
            ` : ''}
        </div>
    `;
}

function createReportedMatchRow(match) {
    const beyALink = `<a href="bey.html?name=${encodeURIComponent(match.bey_a)}" class="bey-link fixture-bey">${addSoftHyphens(match.bey_a)}</a>`;
    const beyBLink = `<a href="bey.html?name=${encodeURIComponent(match.bey_b)}" class="bey-link fixture-bey">${addSoftHyphens(match.bey_b)}</a>`;
    const isAWinner = match.score_a > match.score_b;
    const isBWinner = match.score_b > match.score_a;
    const isTie = match.score_a === match.score_b;
    const beyAClass = isTie ? '' : (isAWinner ? 'winner' : '');
    const beyBClass = isTie ? '' : (isBWinner ? 'winner' : '');
    const arena = match.arena || 'Xtreme';
    const arenaBadge = arena === 'Xtreme' ? 'X' : 'DA';

    return `
        <tr class="fixture-row is-played" data-match-id="${match.match_id || ''}">
            <td class="fixture-date">${match.date || '—'}</td>
            <td class="fixture-bey-home ${beyAClass}">${beyALink}</td>
            <td class="fixture-vs"><span class="vs-text">vs</span></td>
            <td class="fixture-bey-away ${beyBClass}">${beyBLink}</td>
            <td class="fixture-score"><strong>${match.score_a} – ${match.score_b}</strong></td>
            <td class="fixture-status">
                <span class="result-badge">${isTie ? 'Draw' : 'Played'}</span>
                <span class="arena-badge-inline" title="${arena}">${arenaBadge}</span>
            </td>
        </tr>
    `;
}

function createUpcomingFixtureRow(fixture, tier, simEnabled) {
    const fixtureKey = getFixtureKey(fixture);
    const simResult = simulatedFixtureResults[fixtureKey];
    const beyALink = `<a href="bey.html?name=${encodeURIComponent(fixture.bey_a)}" class="bey-link fixture-bey">${addSoftHyphens(fixture.bey_a)}</a>`;
    const beyBLink = `<a href="bey.html?name=${encodeURIComponent(fixture.bey_b)}" class="bey-link fixture-bey">${addSoftHyphens(fixture.bey_b)}</a>`;

    let scoreCell;
    if (simEnabled) {
        const scoreAValue = simResult ? simResult.score_a : '';
        const scoreBValue = simResult ? simResult.score_b : '';
        scoreCell = `
            <div class="fixture-sim-controls" data-fixture-id="${fixtureKey}">
                <input type="number" min="0" inputmode="numeric" class="fixture-score-input" data-team="a" value="${scoreAValue}" oninput="handleFixtureScoreInput(this)" aria-label="Simulated score for ${fixture.bey_a}">
                <span class="fixture-score-sep">–</span>
                <input type="number" min="0" inputmode="numeric" class="fixture-score-input" data-team="b" value="${scoreBValue}" oninput="handleFixtureScoreInput(this)" aria-label="Simulated score for ${fixture.bey_b}">
            </div>
        `;
    } else {
        scoreCell = '<span class="fixture-score-placeholder">—</span>';
    }

    const statusHtml = simResult
        ? '<span class="fixture-sim-tag is-active">Simulated</span>'
        : '<span class="fixture-badge">Scheduled</span>';

    return `
        <tr class="fixture-row is-upcoming${simEnabled ? ' sim-editable' : ''}" data-fixture-id="${fixtureKey}">
            <td class="fixture-date">${fixture.date || 'TBD'}</td>
            <td class="fixture-bey-home">${beyALink}</td>
            <td class="fixture-vs"><span class="vs-text">vs</span></td>
            <td class="fixture-bey-away">${beyBLink}</td>
            <td class="fixture-sim">${scoreCell}</td>
            <td class="fixture-status">
                <div class="fixture-sim-status" data-fixture-id="${fixtureKey}">
                    ${statusHtml}
                </div>
            </td>
        </tr>
    `;
}

/**
 * Display matches for a specific tier and matchday (legacy card view — kept for reference)
 */
function displayTierMatches(matchdays, tier, matchday) {
    const matches = matchdays[matchday.toString()] || [];
    const tierMatches = matches.filter(match => match.tier === tier);
    
    if (tierMatches.length === 0) {
        return '<p class="no-data">No matches for this matchday</p>';
    }
    
    let html = '<div class="matches-grid">';
    
    tierMatches.forEach(match => {
        html += createMatchCard(match, matchday);
    });
    
    html += '</div>';
    return html;
}

/**
 * Create a compact match card with horizontal layout
 */
function createMatchCard(match, md) {
    const beyALink = `<a href="bey.html?name=${encodeURIComponent(match.bey_a)}" class="bey-link">${addSoftHyphens(match.bey_a)}</a>`;
    const beyBLink = `<a href="bey.html?name=${encodeURIComponent(match.bey_b)}" class="bey-link">${addSoftHyphens(match.bey_b)}</a>`;
    
    // Determine winner, loser, or tie
    const isAWinner = match.score_a > match.score_b;
    const isBWinner = match.score_b > match.score_a;
    const isTie = match.score_a === match.score_b;
    
    // Get bey classes based on result
    const beyAClass = isTie ? '' : (isAWinner ? 'winner' : '');
    const beyBClass = isTie ? '' : (isBWinner ? 'winner' : '');

    const arena = match.arena || 'Xtreme';
    const date = match.date || '';
    
    // Get rounds data and ELO values
    const matchData = roundsData[match.match_id];
    const hasRounds = matchData && matchData.rounds && matchData.rounds.length > 0;
    const isExpanded = expandedMatches.has(match.match_id);
    
    // Use ELO from roundsData if available, otherwise fallback to Xtreme ELO
    const eloA = matchData?.elo_a || 
                (match.elo_a && match.elo_a !== 1000 ? match.elo_a : null) || 
                xtremeEloData[match.bey_a] || 1000;
    const eloB = matchData?.elo_b || 
                (match.elo_b && match.elo_b !== 1000 ? match.elo_b : null) || 
                xtremeEloData[match.bey_b] || 1000;
    const postEloA = matchData?.post_elo_a;
    const postEloB = matchData?.post_elo_b;
    
    // Calculate ELO changes and difference
    const eloChangeA = postEloA ? Math.round(postEloA - eloA) : null;
    const eloChangeB = postEloB ? Math.round(postEloB - eloB) : null;
    const eloDiff = Math.abs(Math.round(eloA) - Math.round(eloB));
    
    // Create ELO delta badges
    const deltaBadgeA = eloChangeA !== null ? `<span class="elo-delta-badge ${eloChangeA >= 0 ? 'delta-elo-up' : 'delta-elo-down'}">${eloChangeA >= 0 ? '+' : ''}${eloChangeA}</span>` : '';
    const deltaBadgeB = eloChangeB !== null ? `<span class="elo-delta-badge ${eloChangeB >= 0 ? 'delta-elo-up' : 'delta-elo-down'}">${eloChangeB >= 0 ? '+' : ''}${eloChangeB}</span>` : '';
    
    // Arena badge
    const arenaBadge = arena === 'Xtreme' ? 'X' : 'DA';
    const arenaTitle = arena === 'Xtreme' ? 'Xtreme Stadium' : 'Drop Attack Beystadium';
    
    // Only generate rounds HTML if expanded (optimization)
    const roundsHtml = (hasRounds && isExpanded) ? createRoundsHtml(match, matchData.rounds) : '';
    
    return `
        <div class="season-match-card" data-match-id="${match.match_id}">
            <div class="season-card-header">
                <span class="card-match-id match-id" title="Click to copy" onclick="copyMatchId('${match.match_id}')">${match.match_id}</span>
                <span class="card-date">${date}</span>
                <span class="arena-badge arena-${arena.toLowerCase().replace(/\s+/g, '-')}" title="${arenaTitle}">${arenaBadge}</span>
                <span class="match-elo-diff" title="ELO Difference">Δ${eloDiff}</span>
                ${hasRounds ? `<button type="button" class="card-rounds-pill ${isExpanded ? 'expanded' : ''}" onclick="toggleMatchRounds('${match.match_id}', ${matchData.rounds.length})" aria-label="Show round details" title="Show round details"><span class="toggle-icon">${isExpanded ? '▲' : '▼'}</span><span class="toggle-text">${matchData.rounds.length} ${matchData.rounds.length === 1 ? 'round' : 'rounds'}</span></button>` : ''}
            </div>
            <div class="season-card-match-compact">
                <div class="season-compact-bey season-compact-bey-left ${beyAClass}">
                    <span class="compact-bey-name">${beyALink}</span>
                    <span class="compact-bey-elo-change">${deltaBadgeA}</span>
                    <span class="compact-bey-score">${match.score_a}</span>
                </div>
                <span class="compact-vs">vs.</span>
                <div class="season-compact-bey season-compact-bey-right ${beyBClass}">
                    <span class="compact-bey-name">${beyBLink}</span>
                    <span class="compact-bey-elo-change">${deltaBadgeB}</span>
                    <span class="compact-bey-score">${match.score_b}</span>
                </div>
            </div>
            ${hasRounds ? createFinishStrip(match, matchData.rounds) : ''}
            ${hasRounds ? `<div class="card-rounds-content ${isExpanded ? 'expanded' : ''}" id="rounds-${match.match_id}">${roundsHtml}</div>` : ''}
        </div>
    `;
}

/**
 * Finish chips shown directly on a match card: every round is a small chip
 * (finish icon + points) under the Bey that won it, so the finishes are
 * visible without opening the round list.
 */
function createFinishStrip(match, rounds) {
    if (!rounds || rounds.length === 0) return '';
    const chipsFor = beyName => rounds
        .filter(r => r.winner === beyName)
        .map(r => {
            const st = FINISH_TYPE_STYLES[r.finish_type] || FINISH_TYPE_STYLES.spin;
            return `<span class="fin-chip" style="background:${st.bgColor};color:${st.color};" title="Round ${r.round_number}: ${st.label} (+${r.points_awarded})">${st.icon}<b>+${r.points_awarded}</b></span>`;
        }).join('');
    return `
        <div class="season-card-finishes" aria-label="Round finishes">
            <div class="fin-side fin-left">${chipsFor(match.bey_a)}</div>
            <div class="fin-side fin-right">${chipsFor(match.bey_b)}</div>
        </div>`;
}

/**
 * Update matchday table and navigator for a specific tier
 */
function updateTierMatchdayContent(tier) {
    const allMatchdays = getTierAllMatchdays(tier);
    const currentMatchday = selectedMatchdays[tier] || allMatchdays[0] || 1;

    const titleElement = document.querySelector(`#tier-${tier}-content .matchday-title`);
    if (titleElement) {
        titleElement.textContent = `Matchday ${currentMatchday}`;
    }

    const nav = document.querySelector(`#tier-${tier}-content .matchday-navigator`);
    if (nav) {
        const prevBtn = nav.querySelector('.matchday-nav-btn:first-of-type');
        const nextBtn = nav.querySelector('.matchday-nav-btn:last-of-type');
        if (prevBtn) prevBtn.disabled = currentMatchday <= allMatchdays[0];
        if (nextBtn) nextBtn.disabled = currentMatchday >= allMatchdays[allMatchdays.length - 1];
    }

    const matchesContainer = document.getElementById(`tier-${tier}-matches`);
    if (matchesContainer) {
        matchesContainer.innerHTML = buildTierMatchdayTable(tier, currentMatchday);
    }
}

function updateTierSimLiveIndicator(tier) {
    const container = document.getElementById(`tier-${tier}-sim-live`);
    if (!container) return;
    container.innerHTML = isTierSimulationLive(tier) ? buildSimLiveBadge() : '';
}

function updateTierSimResetState(tier) {
    const resetBtn = document.getElementById(`tier-${tier}-sim-reset`);
    if (resetBtn) {
        resetBtn.disabled = !tierHasSimulatedScores(tier);
    }
}

function toggleTierSimulation(tier, enabled) {
    tierSimulationEnabled[tier] = enabled;
    // #region agent log
    fetch('http://127.0.0.1:7374/ingest/eff29b44-cf33-4c9d-853e-a30254b566d8',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'7a9a99'},body:JSON.stringify({sessionId:'7a9a99',location:'season.js:toggleTierSimulation',message:'Tier sim toggle',data:{tier,enabled,hasScores:tierHasSimulatedScores(tier)},timestamp:Date.now(),hypothesisId:'sim-toggle'})}).catch(()=>{});
    // #endregion
    updateTierMatchdayContent(tier);
    updateTierTable(tier);
    updateTierSimLiveIndicator(tier);
}

function resetTierSimulations(tier) {
    Object.keys(simulatedFixtureResults).forEach(key => {
        const result = simulatedFixtureResults[key];
        if (Number(result.tier) === tier) {
            delete simulatedFixtureResults[key];
        }
    });
    updateTierMatchdayContent(tier);
    updateTierTable(tier);
    updateTierSimLiveIndicator(tier);
    updateTierSimResetState(tier);
}

/**
 * @deprecated Use updateTierMatchdayContent
 */
function updateTierMatches(tier) {
    updateTierMatchdayContent(tier);
}

/**
 * Change matchday for a specific tier
 */
function changeMatchday(tier, direction) {
    const allMatchdays = getTierAllMatchdays(tier);

    if (allMatchdays.length === 0) return;

    const currentIdx = allMatchdays.indexOf(selectedMatchdays[tier]);
    const newIdx = currentIdx + direction;

    if (newIdx >= 0 && newIdx < allMatchdays.length) {
        selectedMatchdays[tier] = allMatchdays[newIdx];
        updateTierMatchdayContent(tier);
    }
}

/**
 * Change table snapshot matchday for a tier
 */
function changeTableSnapshot(tier, direction) {
    const snapshots = tableSnapshotsData[tier];
    if (!snapshots) return;
    
    const snapshotMatchdays = Object.keys(snapshots).map(Number).sort((a, b) => a - b);
    const currentIdx = snapshotMatchdays.indexOf(selectedTableSnapshots[tier]);
    const newIdx = currentIdx + direction;
    
    if (newIdx >= 0 && newIdx < snapshotMatchdays.length) {
        selectedTableSnapshots[tier] = snapshotMatchdays[newIdx];
        
        // Update only this tier's table
        updateTierTable(tier);
    }
}
