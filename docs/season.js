/**
 * season.js
 * Loads and displays individual season details including tier tables,
 * promotion/relegation, matchdays, and Season Cup bracket.
 */

let currentSeason = null;
let tableAdvancedVisible = false; // league tables: show RPW/RPL/RW/RL/PPR/PPW columns
let roundsData = {}; // Mapping of match_id to rounds array
let expandedMatches = new Set(); // Track which matches are expanded
let xtremeEloData = {}; // Mapping of bey name to Xtreme ELO
let collapsedSections = new Set(['qualification-pool']); // Track which sections are collapsed (qualification pool collapsed by default)
let selectedMatchdays = {}; // Track selected matchday for each tier (tier -> matchday number)
let selectedTableSnapshots = {}; // Track selected table snapshot matchday for each tier (tier -> matchday number)
let tableSnapshotsData = {}; // Store loaded snapshot data (tier -> array of snapshots)
let tierFullSizes = {}; // Store the full (final) tier size for each tier to drive zone highlighting
let tableSortStates = {}; // Track sort column/direction per tier: {tier: {col, dir}} dir = 'asc'|'desc'|null
let fixtureMatchdays = []; // Track available matchdays for upcoming fixtures
let selectedFixtureMatchday = null; // Track selected matchday for upcoming fixtures
let fixturesByMatchday = {}; // Store fixtures grouped by matchday
let fixturesById = {}; // Map fixture_id -> fixture data
let simulatedFixtureResults = {}; // Map fixture_id -> simulated result data
let tierSimulationEnabled = {}; // Per-tier simulation mode toggle (tier -> boolean)

// Default sort applied to all tier tables on initial render
const TABLE_DEFAULT_SORT_COL = 'season_points';
const TABLE_DEFAULT_SORT_DIR = 'desc';

/**
 * Add soft hyphens before capital letters in compound Bey names for better line breaking
 * E.g., "CobaltDragoon" becomes "Cobalt&shy;Dragoon"
 */
function addSoftHyphens(name) {
    // Add soft hyphen before every capital letter that follows a lowercase letter
    return name.replace(/([a-z])([A-Z])/g, '$1&shy;$2');
}

// Finish type styling configuration
const FINISH_TYPE_STYLES = {
    spin: { color: '#10b981', bgColor: 'rgba(16, 185, 129, 0.15)', label: 'Spin', icon: '<span class="ic ic-spin"></span>', points: 1 },
    burst: { color: '#f87171', bgColor: 'rgba(239, 68, 68, 0.15)', label: 'Burst', icon: '<span class="ic ic-burst"></span>', points: 2 },
    pocket: { color: '#f59e0b', bgColor: 'rgba(245, 158, 11, 0.15)', label: 'Pocket', icon: '<span class="ic ic-pocket"></span>', points: 2 },
    stadium_exit: { color: '#06b6d4', bgColor: 'rgba(6, 182, 212, 0.15)', label: 'Stadium Exit', icon: '<span class="ic ic-stadium-exit"></span>', points: 2 },
    extreme: { color: '#a78bfa', bgColor: 'rgba(139, 92, 246, 0.15)', label: 'Extreme', icon: '<span class="ic ic-extreme"></span>', points: 3 }
};

// Load season data on page load
document.addEventListener('DOMContentLoaded', function() {
    const urlParams = new URLSearchParams(window.location.search);
    const seasonId = urlParams.get('id');
    
    if (seasonId) {
        // Load both rounds data and Xtreme ELO data before loading season
        Promise.all([loadRoundsData(), loadXtremeEloData()]).then(() => {
            loadSeason(seasonId);
        });
    } else {
        showError('No season ID provided');
    }
});

/**
 * Load rounds data from matches_with_rounds.json
 */
async function loadRoundsData() {
    try {
        const response = await fetch(DATA_PATHS.MATCHES_WITH_ROUNDS_JSON, { cache: 'no-cache' });
        const data = await response.json();
        
        // Create a mapping of match_id to rounds and ELO values
        if (data.matches) {
            data.matches.forEach(match => {
                if (match.rounds && match.rounds.length > 0) {
                    roundsData[match.match_id] = {
                        rounds: match.rounds,
                        bey_a: match.bey_a ?? match.BeyA ?? '',
                        bey_b: match.bey_b ?? match.BeyB ?? '',
                        score_a: match.score_a ?? match.ScoreA ?? 0,
                        score_b: match.score_b ?? match.ScoreB ?? 0,
                        elo_a: match.elo_a,
                        elo_b: match.elo_b,
                        post_elo_a: match.post_elo_a,
                        post_elo_b: match.post_elo_b
                    };
                }
            });
        }
        
        console.log(`Loaded rounds data for ${Object.keys(roundsData).length} matches`);
    } catch (error) {
        console.error('Error loading rounds data:', error);
        roundsData = {};
    }
}

/**
 * Load Xtreme stadium ELO data from leaderboard
 */
async function loadXtremeEloData() {
    try {
        const response = await fetch(DATA_PATHS.LEADERBOARD_XTREME_CSV, { cache: 'no-cache' });
        if (!response.ok) {
            throw new Error('Failed to load Xtreme leaderboard');
        }
        
        const csvText = await response.text();
        const lines = csvText.trim().split('\n');
        
        // Skip header row
        for (let i = 1; i < lines.length; i++) {
            const line = lines[i];
            if (!line.trim()) continue;
            
            const values = line.split(',');
            if (values.length >= 3) {
                const beyName = values[1]; // Name is in second column
                const elo = parseFloat(values[2]); // ELO is in third column
                
                if (beyName && !isNaN(elo)) {
                    xtremeEloData[beyName] = elo;
                }
            }
        }
        
        console.log(`Loaded Xtreme ELO data for ${Object.keys(xtremeEloData).length} Beys`);
    } catch (error) {
        console.error('Error loading Xtreme ELO data:', error);
        xtremeEloData = {};
    }
}

/**
 * Load table snapshots CSV data for a specific tier
 */
async function loadTableSnapshots(seasonId, tier) {
    try {
        const response = await fetch(DATA_PATHS.tableSnapshots(seasonId, tier), { cache: 'no-cache' });
        if (!response.ok) {
            console.log(`No table snapshots found for ${seasonId} Tier ${tier}`);
            return [];
        }
        
        const csvText = await response.text();
        const lines = csvText.trim().split('\n');
        
        const snapshots = {};
        
        // Skip header row
        for (let i = 1; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line) continue;
            
            const values = line.split(',');
            if (values.length >= 12) {
                const matchday = parseInt(values[0]);
                const position = parseInt(values[1]);
                const bey = values[2];
                const matches = parseInt(values[3]);
                const wins = parseInt(values[4]);
                const losses = parseInt(values[5]);
                const seasonPoints = parseInt(values[6]);
                const pointsFor = parseInt(values[7]);
                const pointsAgainst = parseInt(values[8]);
                const pointDiff = parseInt(values[9]);
                const elo = parseFloat(values[10]);
                const positionDelta = parseInt(values[11]);
                // New stats (columns 12-15, present in updated CSVs; fall back to 0)
                const rw = values.length > 12 ? parseInt(values[12]) || 0 : 0;
                const rl = values.length > 13 ? parseInt(values[13]) || 0 : 0;
                const ppr = values.length > 14 ? parseFloat(values[14]) || 0 : 0;
                const ppw = values.length > 15 ? parseFloat(values[15]) || 0 : 0;
                
                if (!snapshots[matchday]) {
                    snapshots[matchday] = [];
                }
                
                snapshots[matchday].push({
                    position,
                    bey,
                    matches,
                    wins,
                    losses,
                    season_points: seasonPoints,
                    points_for: pointsFor,
                    points_against: pointsAgainst,
                    point_diff: pointDiff,
                    elo,
                    position_delta: positionDelta,
                    rw,
                    rl,
                    ppr,
                    ppw,
                });
            }
        }
        
        console.log(`Loaded table snapshots for ${seasonId} Tier ${tier}: ${Object.keys(snapshots).length} matchdays`);
        return snapshots;
    } catch (error) {
        console.error(`Error loading table snapshots for ${seasonId} Tier ${tier}:`, error);
        return [];
    }
}

/**
 * Load specific season data
 */
async function loadSeason(seasonId) {
    try {
        const response = await fetch(DATA_PATHS.SEASON_DATA_JSON, { cache: 'no-cache' });
        if (!response.ok) {
            throw new Error('Failed to load season data');
        }
        
        const data = await response.json();
        const seasons = data.seasons || {};
        const season = Object.prototype.hasOwnProperty.call(seasons, seasonId)
            ? seasons[seasonId]
            : null;
        
        if (!season) {
            showError(`Season ${seasonId} not found`);
            return;
        }
        
        currentSeason = season;
        displaySeason(seasonId, season);
    } catch (error) {
        console.error('Error loading season:', error);
        showError('Failed to load season data');
    }
}

/**
 * Initialize selected matchdays for each tier (reported + upcoming)
 */
function initializeSelectedMatchdays() {
    selectedMatchdays = {};

    for (let tier = 1; tier <= 4; tier++) {
        const allMatchdays = getTierAllMatchdays(tier);
        if (allMatchdays.length > 0) {
            selectedMatchdays[tier] = allMatchdays[0];
        }
    }
}

/**
 * Register all upcoming fixtures in the global lookup map
 */
function registerAllFixturesInIndex(fixturesData) {
    fixturesById = {};
    const upcoming = fixturesData?.upcoming_matches || [];
    upcoming.forEach(fixture => {
        fixturesById[getFixtureKey(fixture)] = fixture;
    });
}

function getTierFixtures(tier) {
    const fixturesData = currentSeason?.fixtures || {};
    const fixturesByTier = fixturesData.fixtures_by_tier || {};
    const allUpcoming = fixturesData.upcoming_matches || [];
    if (Object.keys(fixturesByTier).length > 0) {
        return fixturesByTier[tier] || fixturesByTier[tier.toString()] || [];
    }
    return allUpcoming.filter(fixture => Number(fixture.tier) === tier);
}

function getTierAllMatchdays(tier) {
    const matchdays = currentSeason?.matchdays || {};
    const reported = getTierMatchdays(matchdays, tier);
    const tierFixtures = getTierFixtures(tier);
    const upcoming = Object.keys(buildFixturesByMatchday(tierFixtures))
        .map(Number)
        .filter(n => !Number.isNaN(n));
    return [...new Set([...reported, ...upcoming])].sort((a, b) => a - b);
}

function tierHasUpcomingFixtures(tier) {
    return getTierFixtures(tier).length > 0;
}

function tierHasSimulatedScores(tier) {
    return Object.entries(simulatedFixtureResults).some(([, result]) => Number(result.tier) === tier);
}

function isTierSimulationLive(tier) {
    return Boolean(tierSimulationEnabled[tier]) && tierHasSimulatedScores(tier);
}

function buildSimLiveBadge() {
    return `
        <span class="sim-live-badge" title="Standings include simulated scores — not official results">
            <span class="sim-live-dot" aria-hidden="true"></span>
            <span class="sim-live-text">SIM</span>
        </span>
    `;
}

/**
 * Load table snapshots for all tiers
 */
async function loadAllTableSnapshots(seasonId) {
    tableSnapshotsData = {};
    selectedTableSnapshots = {};
    
    for (let tier = 1; tier <= 4; tier++) {
        const snapshots = await loadTableSnapshots(seasonId, tier);
        if (snapshots && Object.keys(snapshots).length > 0) {
            tableSnapshotsData[tier] = snapshots;
            // Initialize to last matchday (final standings) by default
            const matchdays = Object.keys(snapshots).map(Number).sort((a, b) => b - a);
            selectedTableSnapshots[tier] = matchdays[0]; // Start with final standings
        }
    }
}

/**
 * Display season overview and all components
 */
async function displaySeason(seasonId, season) {
    // Update title
    document.getElementById('season-title').textContent = seasonId;
    document.getElementById('season-subtitle').textContent = 
        `${season.start_date ? new Date(season.start_date).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''} - ${season.end_date ? new Date(season.end_date).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : 'Ongoing'}`;
    
    // Load table snapshots for all tiers
    await loadAllTableSnapshots(seasonId);

    const fixturesData = await ensureSeasonFixtures(seasonId, season);
    const seasonData = fixturesData ? { ...season, fixtures: fixturesData } : season;
    currentSeason = seasonData;
    registerAllFixturesInIndex(seasonData.fixtures);
    initializeSelectedMatchdays();
    
    // Display overview
    displayOverview(seasonData, seasonId);
    
    // Display tier tables
    displayTierTables(seasonData.league_tables || {});
    // #region agent log
    fetch('http://127.0.0.1:7374/ingest/eff29b44-cf33-4c9d-853e-a30254b566d8',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'7a9a99'},body:JSON.stringify({sessionId:'7a9a99',location:'season.js:displaySeason',message:'Season rendered',data:{seasonId,fixtureCount:seasonData.fixtures?.upcoming_matches?.length||0},timestamp:Date.now(),hypothesisId:'render'})}).catch(()=>{});
    // #endregion
    
    // Display fixtures if available
    // if (seasonData.fixtures && seasonData.fixtures.upcoming_matches && seasonData.fixtures.upcoming_matches.length > 0) {
    //     displayFixtures(seasonData.fixtures);
    // }
    
    // Display promotion/relegation
    if (seasonData.promotion_relegation) {
        displayPromotionRelegation(seasonData.promotion_relegation);
    }

    // Display Challenge League
    if (seasonData.challenge_league) {
        displayChallengeLeague(seasonData.challenge_league);
    }
    
    // Display Qualification Pool
    if (seasonData.qualification_pool) {
        displayQualificationPool(seasonData.qualification_pool);
    }
    
    // Display Season Cup
    if (seasonData.season_cup || seasonData.season_cup_qualifiers) {
        displaySeasonCup(seasonData.season_cup, seasonData.season_cup_qualifiers);
    }
    
    // Hide matchdays section - matches are now displayed per tier
    document.getElementById('matchdays-container').style.display = 'none';
}

/**
 * Display season overview stats
 */
function displayOverview(season, seasonId) {
    const container = document.getElementById('season-overview');
    
    const champion = season.league_champion || 'TBD';
    const cupWinner = season.cup_winner || 'TBD';
    
    // Calculate additional statistics from match data
    const matchdays = season.matchdays || {};
    const allMatches = [];
    Object.values(matchdays).forEach(matches => {
        if (Array.isArray(matches)) {
            allMatches.push(...matches);
        }
    });
    
    // Calculate comprehensive statistics
    let totalPoints = 0;
    let highestScore = 0;
    let lowestScore = Infinity;
    let totalPointDiff = 0;
    let blowouts = 0; // 3+ point difference
    
    allMatches.forEach(match => {
        const scoreA = match.score_a || 0;
        const scoreB = match.score_b || 0;
        const pointDiff = Math.abs(scoreA - scoreB);
        
        totalPoints += scoreA + scoreB;
        highestScore = Math.max(highestScore, scoreA, scoreB);
        if (scoreA > 0) lowestScore = Math.min(lowestScore, scoreA);
        if (scoreB > 0) lowestScore = Math.min(lowestScore, scoreB);
        totalPointDiff += pointDiff;
        
        if (pointDiff >= 3) {
            blowouts++;
        }
    });
    
    const avgPointsPerMatch = allMatches.length > 0 ? (totalPoints / allMatches.length).toFixed(1) : 0;
    const avgPointDiff = allMatches.length > 0 ? (totalPointDiff / allMatches.length).toFixed(1) : 0;
    
    if (lowestScore === Infinity) lowestScore = 0;
    
    // Create champion link if not TBD
    const championHtml = champion !== 'TBD' 
        ? `<a href="bey.html?name=${encodeURIComponent(champion)}" class="bey-link">${addSoftHyphens(champion)}</a>`
        : champion;
    const cupWinnerHtml = cupWinner !== 'TBD'
        ? `<a href="bey.html?name=${encodeURIComponent(cupWinner)}" class="bey-link">${addSoftHyphens(cupWinner)}</a>`
        : cupWinner;
    
    container.innerHTML = `
        <div class="season-overview-grid">
            <div class="overview-card champion-card">
                <h3>League Champion</h3>
                <p class="champion-name">${championHtml}</p>
                <p class="champion-note">Most consistent performer of the season</p>
            </div>
            <div class="overview-card cup-card">
                <h3>Season Cup Winner</h3>
                <p class="champion-name">${cupWinnerHtml}</p>
                <p class="champion-note">Post-season tournament champion</p>
            </div>
            <div class="overview-card stats-card">
                <h3>Match Statistics</h3>
                <div class="stats-grid">
                    <div class="stat-item">
                        <span class="stat-label">Total Matches</span>
                        <span class="stat-value">${allMatches.length}</span>
                    </div>
                    <div class="stat-item">
                        <span class="stat-label">Total Points</span>
                        <span class="stat-value">${totalPoints}</span>
                    </div>
                    <div class="stat-item">
                        <span class="stat-label">Avg Points/Match</span>
                        <span class="stat-value">${avgPointsPerMatch}</span>
                    </div>
                    <div class="stat-item">
                        <span class="stat-label">Highest Score</span>
                        <span class="stat-value">${highestScore}</span>
                    </div>
                    <div class="stat-item">
                        <span class="stat-label">Blowouts</span>
                        <span class="stat-value">${blowouts}</span>
                    </div>
                    <div class="stat-item">
                        <span class="stat-label">Avg Point Diff</span>
                        <span class="stat-value">${avgPointDiff}</span>
                    </div>
                </div>
                <a href="season-stats.html?season=${seasonId}" class="view-stats-button">
                    View Advanced Statistics
                </a>
            </div>
        </div>
    `;
}

/**
 * Show error message
 */
function showError(message) {
    document.getElementById('season-title').textContent = 'Error';
    document.getElementById('season-subtitle').textContent = message;
    document.getElementById('season-overview').innerHTML = `
        <div class="error-message">
            <p>${message}</p>
            <p><a href="seasons.html">← Back to Seasons Overview</a></p>
        </div>
    `;
}

/**
 * Create rounds HTML for match card (compact single-row format)
 */
function createRoundsHtml(match, rounds) {
    if (!rounds || rounds.length === 0) return '';

    let html = '<div class="rounds-compact">';
    let runningScoreA = 0;
    let runningScoreB = 0;

    rounds.forEach((round, index) => {
        const finishStyle = FINISH_TYPE_STYLES[round.finish_type] || FINISH_TYPE_STYLES.spin;
        const isWinnerA = round.winner === match.bey_a;
        const isWinnerB = round.winner === match.bey_b;

        if (isWinnerA) runningScoreA += round.points_awarded;
        else if (isWinnerB) runningScoreB += round.points_awarded;

        const winnerClass = isWinnerA ? 'rc-winner-a' : (isWinnerB ? 'rc-winner-b' : '');

        html += `
            <div class="rc-row ${winnerClass}">
                <div class="rc-top">
                    <span class="rc-num">R${round.round_number || index + 1}</span>
                    <span class="rc-badge" style="background:${finishStyle.bgColor};color:${finishStyle.color};">${finishStyle.icon} ${finishStyle.label}</span>
                    <span class="rc-pts">+${round.points_awarded}</span>
                    <span class="rc-score">${runningScoreA}–${runningScoreB}</span>
                </div>
                <div class="rc-bottom">
                    <span class="rc-winner">${round.winner || '—'}</span>
                </div>
            </div>
        `;
    });

    // Finish type summary
    const finishCounts = {};
    rounds.forEach(round => {
        const type = round.finish_type || 'spin';
        finishCounts[type] = (finishCounts[type] || 0) + 1;
    });

    html += '<div class="rc-summary">';
    Object.entries(finishCounts).forEach(([type, count]) => {
        const style = FINISH_TYPE_STYLES[type] || FINISH_TYPE_STYLES.spin;
        html += `<span class="finish-summary-badge" style="background:${style.bgColor};color:${style.color};">${style.icon} ${style.label}: ${count}</span>`;
    });
    html += '</div>';

    html += '</div>';
    return html;
}

/**
 * Toggle match rounds visibility
 */
function toggleMatchRounds(matchId, roundCount) {
    const content = document.getElementById(`rounds-${matchId}`);
    const toggle = document.querySelector(`[data-match-id="${matchId}"] .card-rounds-pill, [data-match-id="${matchId}"] .card-rounds-toggle, [data-match-id="${matchId}"] .rounds-toggle`);
    const icon = toggle?.querySelector('.toggle-icon');
    const text = toggle?.querySelector('.toggle-text');
    
    if (expandedMatches.has(matchId)) {
        expandedMatches.delete(matchId);
        if (content) content.classList.remove('expanded');
        if (toggle) toggle.classList.remove('expanded');
        if (icon) icon.textContent = '▼';
        if (text) {
            text.textContent = `${roundCount} ${roundCount === 1 ? 'round' : 'rounds'}`;
        }
    } else {
        expandedMatches.add(matchId);
        
        // Generate rounds HTML on first expand if not already present
        if (content && content.innerHTML.trim() === '') {
            const matchData = roundsData[matchId];
            if (matchData && matchData.rounds) {
                const match = {
                    match_id: matchId,
                    bey_a: matchData.bey_a || '',
                    bey_b: matchData.bey_b || '',
                    score_a: matchData.score_a || 0,
                    score_b: matchData.score_b || 0,
                };
                content.innerHTML = createRoundsHtml(match, matchData.rounds);
            }
        }
        
        if (content) content.classList.add('expanded');
        if (toggle) toggle.classList.add('expanded');
        if (icon) icon.textContent = '▲';
        if (text) {
            text.textContent = `${roundCount} ${roundCount === 1 ? 'round' : 'rounds'}`;
        }
    }
}

/**
 * Toggle section visibility (for collapsible sections)
 */
function toggleSection(sectionId) {
    const content = document.getElementById(sectionId);
    const button = document.querySelector(`[data-section-id="${sectionId}"]`);
    const icon = button?.querySelector('.section-toggle-icon');
    
    if (collapsedSections.has(sectionId)) {
        // Expand
        collapsedSections.delete(sectionId);
        if (content) content.classList.remove('collapsed');
        if (button) button.classList.remove('collapsed');
        if (icon) icon.textContent = '▼';
    } else {
        // Collapse
        collapsedSections.add(sectionId);
        if (content) content.classList.add('collapsed');
        if (button) button.classList.add('collapsed');
        if (icon) icon.textContent = '▶';
    }
}

/**
 * Copy match ID to clipboard
 */
function copyMatchId(matchId) {
    const showCopiedFeedback = () => {
        const elements = document.querySelectorAll(`.match-id`);
        elements.forEach(el => {
            if (el.textContent === matchId) {
                el.classList.add('copied');
                setTimeout(() => el.classList.remove('copied'), 1000);
            }
        });
    };

    // Use modern clipboard API if available, fallback to legacy method
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(matchId).then(showCopiedFeedback).catch(err => {
            console.error('Failed to copy match ID:', err);
        });
    } else {
        // Fallback for older browsers or non-HTTPS contexts
        const textArea = document.createElement('textarea');
        textArea.value = matchId;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.select();
        try {
            document.execCommand('copy');
            showCopiedFeedback();
        } catch (err) {
            console.error('Failed to copy match ID:', err);
        }
        document.body.removeChild(textArea);
    }
}
