// ==========================================
// season module: Upcoming fixtures and score simulation (simulated tables)
// Classic script: shares the global scope of season.js (load order in season.html).
// ==========================================

function getFixtureKey(fixture) {
    if (fixture.fixture_id) return fixture.fixture_id;
    const seasonId = fixture.season_id || 'S?';
    const tier = fixture.tier || '?';
    const matchday = fixture.matchday ?? 'TBD';
    return `${seasonId}_T${tier}_${fixture.bey_a}_${fixture.bey_b}_${matchday}`;
}

function makeFixtureId(beyA, beyB, seasonId, tier, occurrence = 1) {
    if (!beyA || !beyB || !seasonId || !tier) return null;
    const sorted = [beyA.trim(), beyB.trim()].sort((a, b) => a.localeCompare(b));
    const suffix = occurrence > 1 ? `_R${occurrence}` : '';
    return `${seasonId}_T${tier}_${sorted[0]}_${sorted[1]}${suffix}`;
}

function buildFixturesByMatchday(fixtures) {
    return fixtures.reduce((acc, fixture) => {
        const key = fixture.matchday != null ? String(fixture.matchday) : 'TBD';
        if (!acc[key]) {
            acc[key] = [];
        }
        acc[key].push(fixture);
        return acc;
    }, {});
}

function buildFixturesByTier(fixtures) {
    return fixtures.reduce((acc, fixture) => {
        if (!fixture.tier) return acc;
        const key = String(fixture.tier);
        if (!acc[key]) {
            acc[key] = [];
        }
        acc[key].push(fixture);
        return acc;
    }, {});
}

function collectPlayedFixtureIds(matchdays, seasonId) {
    const playedFixtureIds = new Set();
    const meetings = new Map(); // pair in a tier -> number of played meetings (Swiss rematches)
    Object.values(matchdays || {}).forEach(matches => {
        if (!Array.isArray(matches)) return;
        matches.forEach(match => {
            const scoreA = parseInt(match.score_a ?? match.ScoreA ?? 0, 10) || 0;
            const scoreB = parseInt(match.score_b ?? match.ScoreB ?? 0, 10) || 0;
            if (scoreA + scoreB === 0) return;

            const beyA = (match.bey_a ?? match.BeyA ?? '').trim();
            const beyB = (match.bey_b ?? match.BeyB ?? '').trim();
            const tierValue = Number(match.tier ?? match.Tier);
            if (!beyA || !beyB || Number.isNaN(tierValue)) return;

            const pairKey = `${tierValue}|${[beyA, beyB].sort().join('|')}`;
            const occurrence = (meetings.get(pairKey) || 0) + 1;
            meetings.set(pairKey, occurrence);

            const fixtureId = makeFixtureId(beyA, beyB, seasonId, tierValue, occurrence);
            if (fixtureId) {
                playedFixtureIds.add(fixtureId);
            }
        });
    });
    return playedFixtureIds;
}

async function loadFixturesFromCsv(seasonId, matchdays) {
    try {
        const response = await fetch(DATA_PATHS.FIXTURES_CSV);
        if (!response.ok) {
            return [];
        }
        const csvText = await response.text();
        if (!csvText.trim()) {
            return [];
        }

        const lines = csvText.trim().split('\n');
        if (lines.length < 2) {
            return [];
        }

        const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
        const headerIndex = Object.create(null);
        headers.forEach((header, idx) => {
            headerIndex[header] = idx;
        });

        const getField = (values, ...keys) => {
            for (const key of keys) {
                const idx = headerIndex[key];
                if (idx != null && values[idx] != null) {
                    return values[idx].trim();
                }
            }
            return '';
        };

        const seasonKey = seasonId?.toUpperCase();
        const playedFixtureIds = collectPlayedFixtureIds(matchdays, seasonKey);
        const fixtures = [];

        for (let i = 1; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line) continue;

            const values = line.split(',');
            const rawSeason = getField(values, 'seasonid', 'season_id');
            if (seasonKey && rawSeason && rawSeason.toUpperCase() !== seasonKey) {
                continue;
            }

            const matchType = getField(values, 'matchtype', 'match_type').toLowerCase() || 'season';
            if (matchType !== 'season') {
                continue;
            }

            const tierValue = parseInt(getField(values, 'tier'), 10);
            const matchdayValue = parseInt(getField(values, 'matchday'), 10);
            const tier = Number.isNaN(tierValue) ? null : tierValue;
            const matchday = Number.isNaN(matchdayValue) ? null : matchdayValue;

            const beyA = getField(values, 'beya', 'bey_a');
            const beyB = getField(values, 'beyb', 'bey_b');
            if (!beyA || !beyB) {
                continue;
            }

            const fixtureId = getField(values, 'fixtureid', 'fixture_id') || makeFixtureId(beyA, beyB, seasonKey, tier);
            if (fixtureId && playedFixtureIds.has(fixtureId)) {
                continue;
            }

            fixtures.push({
                fixture_id: fixtureId,
                date: getField(values, 'date') || 'TBD',
                bey_a: beyA,
                bey_b: beyB,
                match_type: matchType,
                season_id: rawSeason || seasonKey,
                tier,
                matchday,
                status: 'scheduled'
            });
        }

        return fixtures;
    } catch (error) {
        console.error('Error loading fixtures CSV:', error);
        return [];
    }
}

async function ensureSeasonFixtures(seasonId, season) {
    if (!season) return null;

    const fixturesData = season.fixtures || {};
    const upcomingMatches = Array.isArray(fixturesData.upcoming_matches)
        ? fixturesData.upcoming_matches
        : [];

    if (upcomingMatches.length > 0) {
        const fixturesByMatchday = Object.keys(fixturesData.fixtures_by_matchday || {}).length > 0
            ? fixturesData.fixtures_by_matchday
            : buildFixturesByMatchday(upcomingMatches);
        const fixturesByTier = Object.keys(fixturesData.fixtures_by_tier || {}).length > 0
            ? fixturesData.fixtures_by_tier
            : buildFixturesByTier(upcomingMatches);

        return {
            ...fixturesData,
            upcoming_matches: upcomingMatches,
            fixtures_by_matchday: fixturesByMatchday,
            fixtures_by_tier: fixturesByTier,
            total_fixtures: fixturesData.total_fixtures ?? upcomingMatches.length
        };
    }

    const loadedFixtures = await loadFixturesFromCsv(seasonId, season.matchdays || {});
    if (loadedFixtures.length === 0) {
        return null;
    }

    return {
        upcoming_matches: loadedFixtures,
        total_fixtures: loadedFixtures.length,
        fixtures_by_matchday: buildFixturesByMatchday(loadedFixtures),
        fixtures_by_tier: buildFixturesByTier(loadedFixtures)
    };
}

function formatFixtureMatchdayLabel(matchdayKey) {
    const matchdayNum = Number.parseInt(matchdayKey, 10);
    if (Number.isNaN(matchdayNum)) {
        return `Matchday ${matchdayKey}`;
    }
    return `Matchday ${matchdayNum}`;
}

function sortFixtureMatchdays(matchdays) {
    return matchdays.sort((a, b) => {
        const numA = parseInt(a, 10);
        const numB = parseInt(b, 10);
        const isNumA = !Number.isNaN(numA);
        const isNumB = !Number.isNaN(numB);
        if (isNumA && isNumB) return numA - numB;
        if (isNumA) return -1;
        if (isNumB) return 1;
        return a.localeCompare(b);
    });
}

function buildFixturesTable(fixtures) {
    if (!fixtures || fixtures.length === 0) {
        return '<p class="no-data">No upcoming fixtures for this matchday</p>';
    }

    return `
        <div class="fixtures-table-container">
            <table class="fixtures-table">
                <thead>
                    <tr>
                        <th>Date</th>
                        <th>Tier</th>
                        <th colspan="3">Match</th>
                        <th>Sim Score</th>
                    </tr>
                </thead>
                <tbody>
                    ${fixtures.map(fixture => {
                        const fixtureKey = getFixtureKey(fixture);
                        const simResult = simulatedFixtureResults[fixtureKey];
                        const beyALink = `<a href="bey.html?name=${encodeURIComponent(fixture.bey_a)}" class="bey-link fixture-bey">${addSoftHyphens(fixture.bey_a)}</a>`;
                        const beyBLink = `<a href="bey.html?name=${encodeURIComponent(fixture.bey_b)}" class="bey-link fixture-bey">${addSoftHyphens(fixture.bey_b)}</a>`;
                        const scoreAValue = simResult ? simResult.score_a : '';
                        const scoreBValue = simResult ? simResult.score_b : '';
                        const simLabel = simResult ? '<span class="fixture-sim-tag is-active">Simulated</span>' : '';

                        return `
                        <tr class="fixture-row">
                            <td class="fixture-date">${fixture.date || 'TBD'}</td>
                            <td class="fixture-tier"><span class="tier-badge-compact">T${fixture.tier || '?'}</span></td>
                            <td class="fixture-bey-home">${beyALink}</td>
                            <td class="fixture-vs"><span class="vs-text">vs</span></td>
                            <td class="fixture-bey-away">${beyBLink}</td>
                            <td class="fixture-sim">
                                <div class="fixture-sim-controls" data-fixture-id="${fixtureKey}">
                                    <input type="number" min="0" inputmode="numeric" class="fixture-score-input" data-team="a" value="${scoreAValue}" oninput="handleFixtureScoreInput(this)">
                                    <span class="fixture-score-sep">-</span>
                                    <input type="number" min="0" inputmode="numeric" class="fixture-score-input" data-team="b" value="${scoreBValue}" oninput="handleFixtureScoreInput(this)">
                                </div>
                                <div class="fixture-sim-status" data-fixture-id="${fixtureKey}">
                                    <span class="fixture-badge">Scheduled</span>
                                    ${simLabel}
                                </div>
                            </td>
                        </tr>
                    `;
                    }).join('')}
                </tbody>
            </table>
        </div>
    `;
}

function updateFixturesMatchday() {
    const tableSlot = document.getElementById('fixtures-table-slot');
    if (!tableSlot) return;

    const fixtures = fixturesByMatchday[selectedFixtureMatchday] || [];
    tableSlot.innerHTML = buildFixturesTable(fixtures);

    const title = document.getElementById('fixtures-matchday-title');
    if (title) {
        title.textContent = `Matchday ${selectedFixtureMatchday}`;
    }

    const prevBtn = document.getElementById('fixtures-prev-btn');
    const nextBtn = document.getElementById('fixtures-next-btn');
    if (prevBtn) {
        prevBtn.disabled = fixtureMatchdays.indexOf(selectedFixtureMatchday) <= 0;
    }
    if (nextBtn) {
        nextBtn.disabled = fixtureMatchdays.indexOf(selectedFixtureMatchday) >= fixtureMatchdays.length - 1;
    }

    updateFixtureResetState();
}

function changeFixtureMatchday(direction) {
    if (fixtureMatchdays.length === 0) return;
    const currentIndex = fixtureMatchdays.indexOf(selectedFixtureMatchday);
    if (currentIndex === -1) return;
    const nextIndex = currentIndex + direction;
    if (nextIndex < 0 || nextIndex >= fixtureMatchdays.length) return;
    selectedFixtureMatchday = fixtureMatchdays[nextIndex];
    updateFixturesMatchday();
}

function handleFixtureScoreInput(input) {
    const controls = input.closest('.fixture-sim-controls');
    if (!controls) return;
    const fixtureId = controls.dataset.fixtureId;
    const scoreAInput = controls.querySelector('input[data-team="a"]');
    const scoreBInput = controls.querySelector('input[data-team="b"]');
    updateSimulatedFixture(fixtureId, scoreAInput?.value, scoreBInput?.value);
}

function parseSimScore(value) {
    if (value === '' || value === null || value === undefined) {
        return null;
    }
    const parsed = Number.parseInt(value, 10);
    if (Number.isNaN(parsed)) {
        return null;
    }
    return parsed;
}

function updateSimulatedFixture(fixtureId, scoreAValue, scoreBValue) {
    let fixture = fixturesById[fixtureId];
    if (!fixture) {
        for (let tier = 1; tier <= 4; tier++) {
            fixture = getTierFixtures(tier).find(f => getFixtureKey(f) === fixtureId);
            if (fixture) {
                fixturesById[fixtureId] = fixture;
                break;
            }
        }
    }
    if (!fixture) return;

    const scoreA = parseSimScore(scoreAValue);
    const scoreB = parseSimScore(scoreBValue);
    const hasScores = Number.isInteger(scoreA) && Number.isInteger(scoreB);
    const hadSimulation = Boolean(simulatedFixtureResults[fixtureId]);
    const tierValue = fixture.tier != null ? Number(fixture.tier) : null;

    if (!hasScores || (scoreA === 0 && scoreB === 0)) {
        delete simulatedFixtureResults[fixtureId];
    } else {
        simulatedFixtureResults[fixtureId] = {
            score_a: scoreA,
            score_b: scoreB,
            tier: Number.isNaN(tierValue) ? fixture.tier : tierValue,
            bey_a: fixture.bey_a,
            bey_b: fixture.bey_b
        };
    }

    const hasSimulation = Boolean(simulatedFixtureResults[fixtureId]);
    updateFixtureSimStatus(fixtureId, hasSimulation);

    const tier = Number.isNaN(tierValue) ? null : tierValue;
    if (tier != null) {
        updateTierSimResetState(tier);
        updateTierSimLiveIndicator(tier);
    }

    // #region agent log
    fetch('http://127.0.0.1:7374/ingest/eff29b44-cf33-4c9d-853e-a30254b566d8',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'7a9a99'},body:JSON.stringify({sessionId:'7a9a99',location:'season.js:updateSimulatedFixture',message:'Sim score updated',data:{fixtureId,scoreA,scoreB,hasSimulation,tier,simEnabled:Boolean(tierSimulationEnabled[tier])},timestamp:Date.now(),hypothesisId:'sim-score'})}).catch(()=>{});
    // #endregion

    if (hadSimulation || hasSimulation) {
        refreshSimulatedTables();
    }
}

function resetFixtureSimulations() {
    simulatedFixtureResults = {};
    tierSimulationEnabled = {};
    updateFixturesMatchday();
    refreshSimulatedTables();
}

function updateFixtureResetState() {
    const resetBtn = document.getElementById('fixtures-reset-btn');
    if (resetBtn) {
        resetBtn.disabled = Object.keys(simulatedFixtureResults).length === 0;
    }
}

function updateFixtureSimStatus(fixtureId, isSimulated) {
    const status = document.querySelector(`.fixture-sim-status[data-fixture-id="${fixtureId}"]`);
    if (!status) return;

    let simTag = status.querySelector('.fixture-sim-tag');
    if (isSimulated) {
        if (!simTag) {
            simTag = document.createElement('span');
            simTag.className = 'fixture-sim-tag is-active';
            simTag.textContent = 'Simulated';
            status.appendChild(simTag);
        }
    } else if (simTag) {
        simTag.remove();
    }
}

function calculateSeasonPoints(scoreA, scoreB) {
    const POINTS_WIN = 3;
    const POINTS_DOMINANT_WIN = 4;
    const DOMINANT_WIN_THRESHOLD = 4;

    if (scoreA === scoreB) {
        return [0, 0];
    }

    const winnerScore = Math.max(scoreA, scoreB);
    const loserScore = Math.min(scoreA, scoreB);
    const difference = winnerScore - loserScore;
    const isDominant = difference >= DOMINANT_WIN_THRESHOLD && loserScore === 0;
    const winnerPoints = isDominant ? POINTS_DOMINANT_WIN : POINTS_WIN;

    return scoreA > scoreB ? [winnerPoints, 0] : [0, winnerPoints];
}

function getBaseTableForTier(tier) {
    const hasSnapshots = tableSnapshotsData[tier] && Object.keys(tableSnapshotsData[tier]).length > 0;
    if (hasSnapshots && selectedTableSnapshots[tier]) {
        return tableSnapshotsData[tier][selectedTableSnapshots[tier]];
    }
    const leagueTables = currentSeason?.league_tables || {};
    return leagueTables[tier.toString()];
}

function getSimulatedFixturesForTier(tier) {
    if (!tierSimulationEnabled[tier]) return [];
    return Object.values(simulatedFixtureResults).filter(result => Number(result.tier) === tier);
}

/**
 * Sort a league table in place. Tables that carry head-to-head data (Season 4+)
 * use: season points, head-to-head among the tied Beys, point difference,
 * points scored, ELO. Older tables keep the original order without head-to-head.
 */
function sortLeagueTable(table) {
    const useH2H = table.length > 0 && table.every(entry => entry.h2h && typeof entry.h2h === 'object');
    if (!useH2H) {
        return table.sort((a, b) => (
            b.season_points - a.season_points ||
            b.point_diff - a.point_diff ||
            b.points_for - a.points_for ||
            b.elo - a.elo
        ));
    }
    const sorted = [...table].sort((a, b) => b.season_points - a.season_points);
    const result = [];
    let i = 0;
    while (i < sorted.length) {
        let j = i;
        while (j < sorted.length && sorted[j].season_points === sorted[i].season_points) j++;
        const group = sorted.slice(i, j);
        if (group.length > 1) {
            const names = new Set(group.map(entry => entry.bey));
            const mini = new Map(group.map(entry => [
                entry.bey,
                Object.entries(entry.h2h)
                    .filter(([opp]) => names.has(opp))
                    .reduce((sum, [, pts]) => sum + pts, 0)
            ]));
            group.sort((a, b) => (
                mini.get(b.bey) - mini.get(a.bey) ||
                b.point_diff - a.point_diff ||
                b.points_for - a.points_for ||
                b.elo - a.elo
            ));
        }
        result.push(...group);
        i = j;
    }
    table.splice(0, table.length, ...result);
    return table;
}

function buildSimulatedTable(baseTable, simulatedFixtures, hasSnapshots) {
    const table = baseTable.map(entry => ({ ...entry, h2h: entry.h2h ? { ...entry.h2h } : entry.h2h }));
    const entryMap = new Map(table.map(entry => [entry.bey, entry]));
    const basePositions = new Map(baseTable.map(entry => [entry.bey, entry.position]));

    table.forEach(entry => {
        entry.matches = Number(entry.matches || 0);
        entry.wins = Number(entry.wins || 0);
        entry.losses = Number(entry.losses || 0);
        entry.season_points = Number(entry.season_points || 0);
        entry.points_for = Number(entry.points_for || 0);
        entry.points_against = Number(entry.points_against || 0);
        entry.point_diff = Number(entry.point_diff || 0);
        entry.rw = Number(entry.rw || 0);
        entry.rl = Number(entry.rl || 0);
        entry.elo = Number(entry.elo || 0);
    });

    simulatedFixtures.forEach(fixture => {
        const entryA = entryMap.get(fixture.bey_a);
        const entryB = entryMap.get(fixture.bey_b);
        if (!entryA || !entryB) return;

        const scoreA = fixture.score_a;
        const scoreB = fixture.score_b;
        const [spA, spB] = calculateSeasonPoints(scoreA, scoreB);

        if (entryA.h2h && entryB.h2h) {
            entryA.h2h[fixture.bey_b] = (entryA.h2h[fixture.bey_b] || 0) + spA;
            entryB.h2h[fixture.bey_a] = (entryB.h2h[fixture.bey_a] || 0) + spB;
        }

        entryA.matches += 1;
        entryB.matches += 1;
        entryA.season_points += spA;
        entryB.season_points += spB;
        entryA.points_for += scoreA;
        entryA.points_against += scoreB;
        entryB.points_for += scoreB;
        entryB.points_against += scoreA;

        if (scoreA > scoreB) {
            entryA.wins += 1;
            entryB.losses += 1;
        } else if (scoreB > scoreA) {
            entryB.wins += 1;
            entryA.losses += 1;
        }

        entryA.rw = (entryA.rw ?? 0) + scoreA;
        entryA.rl = (entryA.rl ?? 0) + scoreB;
        entryB.rw = (entryB.rw ?? 0) + scoreB;
        entryB.rl = (entryB.rl ?? 0) + scoreA;
    });

    table.forEach(entry => {
        entry.point_diff = entry.points_for - entry.points_against;
        const totalRounds = (entry.rw ?? 0) + (entry.rl ?? 0);
        entry.ppr = totalRounds > 0 ? entry.points_for / totalRounds : 0;
        entry.ppw = (entry.rw ?? 0) > 0 ? entry.points_for / entry.rw : 0;
    });

    sortLeagueTable(table);

    table.forEach((entry, index) => {
        entry.position = index + 1;
        if (hasSnapshots) {
            const basePos = basePositions.get(entry.bey) ?? entry.position;
            entry.position_delta = basePos - entry.position;
        }
    });

    return table;
}

function getDisplayTableForTier(tier) {
    const baseTable = getBaseTableForTier(tier);
    if (!baseTable) return baseTable;

    const simulatedFixtures = getSimulatedFixturesForTier(tier);
    if (simulatedFixtures.length === 0) {
        return baseTable;
    }

    const hasSnapshots = tableSnapshotsData[tier] && Object.keys(tableSnapshotsData[tier]).length > 0;
    return buildSimulatedTable(baseTable, simulatedFixtures, hasSnapshots);
}

function refreshSimulatedTables() {
    const leagueTables = currentSeason?.league_tables || {};
    Object.keys(leagueTables).forEach(tierKey => {
        const tier = parseInt(tierKey, 10);
        updateTierTable(tier);
        updateTierSimLiveIndicator(tier);
        updateTierSimResetState(tier);
    });
}

/**
 * Display upcoming fixtures
 */
function displayFixtures(fixturesData) {
    const container = document.getElementById('fixtures-section');
    if (!container) return;

    const upcomingMatches = fixturesData.upcoming_matches || [];
    const groupedByMatchday = fixturesData.fixtures_by_matchday || {};

    if (upcomingMatches.length === 0) {
        container.style.display = 'none';
        return;
    }

    fixturesByMatchday = Object.keys(groupedByMatchday).length > 0
        ? groupedByMatchday
        : buildFixturesByMatchday(upcomingMatches);
    fixtureMatchdays = sortFixtureMatchdays(Object.keys(fixturesByMatchday));
    selectedFixtureMatchday = fixtureMatchdays.includes(selectedFixtureMatchday)
        ? selectedFixtureMatchday
        : fixtureMatchdays[0];

    fixturesById = {};
    upcomingMatches.forEach(fixture => {
        fixturesById[getFixtureKey(fixture)] = fixture;
    });

    container.style.display = 'block';

    const navigatorHtml = fixtureMatchdays.length > 1 ? `
        <div class="matchday-navigator fixtures-matchday-navigator">
            <button class="matchday-nav-btn" id="fixtures-prev-btn" onclick="changeFixtureMatchday(-1)">
                <span class="nav-arrow">◀</span>
            </button>
            <h4 class="matchday-title" id="fixtures-matchday-title">Matchday ${selectedFixtureMatchday}</h4>
            <button class="matchday-nav-btn" id="fixtures-next-btn" onclick="changeFixtureMatchday(1)">
                <span class="nav-arrow">▶</span>
            </button>
        </div>
    ` : '';

    container.innerHTML = `
        <div class="fixtures-header">
            <h2 class="section-header">Upcoming Fixtures</h2>
            <div class="fixtures-actions">
                <button class="fixtures-reset-btn" id="fixtures-reset-btn" onclick="resetFixtureSimulations()">Reset Simulations</button>
            </div>
        </div>
        <p class="fixtures-intro">Enter hypothetical scores to preview how standings would change.</p>
        ${navigatorHtml}
        <div id="fixtures-table-slot"></div>
        <p class="fixtures-sim-note">Simulated results update the tier tables above without saving any data.</p>
    `;

    updateFixturesMatchday();
}
