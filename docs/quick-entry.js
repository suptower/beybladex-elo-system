// ============================================
// QUICK ENTRY SYSTEM - Fast Round Entry for Tournaments
// ============================================

// ============================================
// UTILITY FUNCTIONS
// ============================================

// HTML escape function to prevent XSS
function escapeHtml(text) {
    if (text == null) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Generate unique ID
let idCounter = 0;
function generateUniqueId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID();
    }
    // Fallback for older browsers
    return `${Date.now()}-${++idCounter}-${Math.random().toString(36).substr(2, 9)}`;
}

// Fisher-Yates shuffle for proper randomization
function shuffleArray(array) {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

// ============================================
// FINISH TYPES (for round-level data)
// ============================================
const FINISH_TYPES = {
    SPIN: { id: 'spin', label: 'Spin', points: 1 },
    BURST: { id: 'burst', label: 'Burst', points: 2 },
    POCKET: { id: 'pocket', label: 'Pocket', points: 2 },
    STADIUM_EXIT: { id: 'stadium_exit', label: 'Stadium Exit', points: 2 },
    EXTREME: { id: 'extreme', label: 'Extreme', points: 3 }
};

// Icon (docs/icons/ui/<name>.svg via CSS mask, siehe design.css .ic) for a finish type id.
function finishIcon(id) {
    return '<i class="ic ic-' + String(id).replace(/_/g, '-') + '" aria-hidden="true"></i>';
}

// Fallback image for missing bey images (SVG placeholder)
const BEY_IMAGE_FALLBACK = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23444'/%3E%3Ctext x='50' y='50' text-anchor='middle' dominant-baseline='middle' fill='white' font-size='40'%3E?%3C/text%3E%3C/svg%3E";

// ============================================
// ELO CALCULATION CONSTANTS
// ============================================
// The K-factor logic (dynamicK, kEffective, ...) lives in elo-calculator.js and mirrors
// beyblade_elo.py. Do NOT redefine dynamicK here: both scripts share the global scope,
// so a second definition silently replaces the calculator's one.
const DEFAULT_ELO = 1000; // Default ELO rating for new players
const DEFAULT_MATCH_TYPE = 'exhibition';

/**
 * Matches a bey has played before this session (from leaderboard.csv).
 */
function getPriorMatches(beyName) {
    const bey = state.beyblades.find(b => b.name === beyName);
    return bey ? bey.matches : 0;
}

/**
 * Map bey name -> matches played before this session, for updateElo().
 */
function getPriorMatchesMap() {
    const map = {};
    state.beyblades.forEach(bey => { map[bey.name] = bey.matches; });
    return map;
}

/**
 * Fresh live stats for a bey. form_ema starts from the bey's form at the end of
 * elo_history.csv (state.priorForm), so live K-factors match the pipeline.
 */
function newLiveStats(beyName) {
    const form = state.priorForm ? state.priorForm[beyName] : undefined;
    return {
        matches: 0, wins: 0, losses: 0, for: 0, against: 0, winrate: 0.0,
        form_ema: form === undefined ? null : form
    };
}

/**
 * Base K-factor (ELO v3, smooth) for a bey: prior matches plus matches in this session.
 */
function previewK(beyName) {
    const live = state.liveStats && state.liveStats[beyName] ? state.liveStats[beyName].matches : 0;
    return dynamicK(getPriorMatches(beyName) + live);
}

// Score prediction thresholds
const SCORE_PREDICTION_THRESHOLDS = {
    STRONG_FAVORITE: 0.7,   // Win probability above 70%
    SLIGHT_FAVORITE: 0.55,  // Win probability above 55%
    EVEN_MATCH: 0.45,       // Win probability between 45-55%
    SLIGHT_UNDERDOG: 0.3    // Win probability above 30%
};

// ============================================
// STORAGE KEYS
// ============================================
const STORAGE_KEYS = {
    MATCHES: 'quickEntry_matches',
    TOURNAMENT: 'quickEntry_tournament',
    PARTICIPANTS: 'quickEntry_participants',
    SETTINGS: 'quickEntry_settings',
    LIVE_ELOS: 'quickEntry_liveElos',
    LIVE_STATS: 'quickEntry_liveStats',
    LIVE_MODE: 'quickEntry_liveMode',
    BASELINE_ELOS: 'quickEntry_baselineElos',
    PREVIOUS_POSITIONS: 'quickEntry_previousPositions'
};

// ============================================
// ELO CALCULATION FUNCTIONS
// ============================================

/**
 * Calculate expected score (win probability) using ELO formula
 * @param {number} eloA - ELO rating of player A
 * @param {number} eloB - ELO rating of player B
 * @returns {number} Expected score for player A (0.0 to 1.0)
 */
function calculateExpectedScore(eloA, eloB) {
    return 1.0 / (1.0 + Math.pow(10, (eloB - eloA) / 400.0));
}

/**
 * Calculate ELO change for a given outcome
 * @param {number} elo - Current ELO rating
 * @param {number} opponentElo - Opponent's ELO rating
 * @param {number} actualScore - Actual score (1 for win, 0 for loss, 0.5 for draw)
 * @param {string} [beyName] - Bey name used to look up the dynamic K-factor
 * @returns {number} ELO change (can be positive or negative)
 */
function calculateEloChange(elo, opponentElo, actualScore, beyName) {
    const expectedScore = calculateExpectedScore(elo, opponentElo);
    const k = beyName ? previewK(beyName) : K_MIN;
    return Math.round(k * (actualScore - expectedScore));
}

// ============================================
// STATE
// ============================================
let state = {
    matches: [],
    tournament: {
        name: '',
        round: 1,
        format: 'swiss'
    },
    participants: [],
    beyblades: [],
    priorForm: {}, // Bey -> form EMA at the end of elo_history.csv
    matchHistory: [], // Historical match data
    roundsHistory: [], // Historical rounds data
    recommendedMatches: [], // Recommended match data
    focusedMatchIndex: -1,
    // Live ELO tracking
    liveMode: true,
    liveElos: {}, // Current ELO ratings during this tournament
    liveStats: {}, // Current stats (matches, wins, losses, etc.)
    liveLeaderboard: [], // Sorted leaderboard
    previousPositions: {}, // For tracking rank changes
    baselineElos: {}, // Starting ELOs at tournament start
    liveEloHistory: [], // Track all ELO changes in this session
    // Season Tier tracking
    seasonData: null, // Loaded season data (tier assignments)
    seasonTierStandings: {} // Live season standings by tier
};

// ============================================
// INITIALIZATION
// ============================================
if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', async () => {
        await loadBeybladeData();
        await loadSeasonData();
        await loadRecommendedMatches();
        loadFromStorage();
        // Re-sync baseline ELOs from current leaderboard.csv, adjusting live ELOs
        // to preserve any in-tournament delta from a resumed session.
        state.beyblades.forEach(bey => {
            const oldBaseline = state.baselineElos[bey.name];
            state.baselineElos[bey.name] = bey.elo;
            if (oldBaseline !== undefined && state.liveElos[bey.name] !== undefined) {
                state.liveElos[bey.name] += (bey.elo - oldBaseline);
            }
        });
        // Always anchor previousPositions to the current baseline ranking so that
        // position deltas in the live leaderboard only reflect in-tournament movement,
        // not global (static) leaderboard position changes.
        const baselineLeaderboard = generateLeaderboard(state.baselineElos, {}, null);
        state.previousPositions = getPositionMap(baselineLeaderboard);
        initializeLiveElos();
        initializeUI();
        setupEventListeners();
        renderMatches();
        updateStatusBar();
        updateLiveLeaderboard();
        updateSeasonTierLeaderboard();
    });
}

// Load beyblade data from CSV
async function loadBeybladeData() {
    try {
        const response = await fetch(DATA_PATHS.LEADERBOARD_CSV);
        const text = await response.text();
        const lines = text.trim().split(/\r?\n/);
        
        state.beyblades = lines.slice(1).map(line => {
            const values = line.split(',');
            return {
                rank: parseInt(values[0]) || null,
                name: values[1],
                elo: parseInt(values[2]) || 1000,
                matches: parseInt(values[3]) || 0,
                wins: parseInt(values[4]) || 0
            };
        }).sort((a, b) => b.elo - a.elo);
        
        // Initialize baseline ELOs from loaded data
        state.beyblades.forEach(bey => {
            state.baselineElos[bey.name] = bey.elo;
        });
        
        // Form EMA per bey from the Elo history (so live K-factors match the pipeline)
        await loadPriorForm();

        // Load match history
        await loadMatchHistory();
        
        // Load rounds history
        await loadRoundsHistory();
    } catch (error) {
        console.error('Error loading beyblade data:', error);
        state.beyblades = [];
    }
}

// Load the current form EMA of every bey from elo_history.csv (best effort)
async function loadPriorForm() {
    state.priorForm = {};
    try {
        const response = await fetch(DATA_PATHS.ELO_HISTORY_CSV);
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const lines = (await response.text()).trim().split(/\r?\n/);
        const headers = lines[0].split(',');
        const rows = lines.slice(1).map(line => {
            const values = line.split(',');
            const row = {};
            headers.forEach((h, i) => { row[h] = values[i]; });
            return row;
        });
        state.priorForm = computeFormFromHistory(rows);
    } catch (error) {
        console.warn('Could not load form history, live form starts empty:', error);
    }
}

// Load historical match data
async function loadMatchHistory() {
    try {
        const response = await fetch(DATA_PATHS.MATCHES_CSV);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const text = await response.text();
        const lines = text.trim().split(/\r?\n/);
        
        state.matchHistory = lines.slice(1).map(line => {
            const values = line.split(',');
            return {
                matchId: values[0],
                date: values[1],
                beyA: values[2],
                beyB: values[3],
                scoreA: parseInt(values[4]) || 0,
                scoreB: parseInt(values[5]) || 0,
                // Arena is at index 10 (11th column): MatchID,Date,BeyA,BeyB,ScoreA,ScoreB,MatchType,SeasonID,Tier,Matchday,arena
                arena: values[10] || 'Xtreme'
            };
        });
    } catch (error) {
        console.error('Error loading match history:', error);
        state.matchHistory = [];
    }
}

// Load historical rounds data
async function loadRoundsHistory() {
    try {
        const response = await fetch(DATA_PATHS.ROUNDS_CSV);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const text = await response.text();
        const lines = text.trim().split(/\r?\n/);
        
        state.roundsHistory = lines.slice(1).map(line => {
            const values = line.split(',');
            return {
                matchId: values[0],
                roundNumber: parseInt(values[1]) || 0,
                winner: values[2],
                finishType: values[3],
                points: parseInt(values[4]) || 0
            };
        });
    } catch (error) {
        console.error('Error loading rounds history:', error);
        state.roundsHistory = [];
    }
}

// Load recommended matches data
async function loadRecommendedMatches() {
    try {
        const response = await fetch(DATA_PATHS.RECOMMENDED_MATCHES_JSON);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();
        
        // Collect all recommendations from all categories
        const allRecommendations = [];
        if (data.by_category) {
            for (const category of Object.keys(data.by_category)) {
                allRecommendations.push(...data.by_category[category]);
            }
        }
        
        // Sort all recommendations by information value (descending)
        allRecommendations.sort((a, b) => (b.info_value || 0) - (a.info_value || 0));
        
        // Store all sorted recommendations
        state.recommendedMatches = allRecommendations;
        
        console.log(`Loaded ${state.recommendedMatches.length} recommended matches`);
    } catch (error) {
        console.error('Error loading recommended matches:', error);
        state.recommendedMatches = [];
    }
}

// Load season data (tier assignments & league tables)
async function loadSeasonData() {
    try {
        const response = await fetch(DATA_PATHS.SEASON_DATA_JSON);
        if (response.ok) {
            const data = await response.json();
            state.seasonData = data;
        } else {
            console.log('No season data found, attempting fallback to seasons.json');
            state.seasonData = { seasons: {} };
        }
        
        // Also fetch seasons.json to ensure full tier metadata is available
        try {
            const sResponse = await fetch(DATA_PATHS.SEASONS_JSON);
            if (sResponse.ok) {
                const seasonsObj = await sResponse.json();
                state.seasonsMetadata = seasonsObj;
                if (!state.seasonData) state.seasonData = { seasons: {} };
                if (!state.seasonData.seasons) state.seasonData.seasons = {};
                for (const sId in seasonsObj) {
                    if (!state.seasonData.seasons[sId]) {
                        state.seasonData.seasons[sId] = seasonsObj[sId];
                    } else {
                        if (!state.seasonData.seasons[sId].tiers && seasonsObj[sId].tiers) {
                            state.seasonData.seasons[sId].tiers = seasonsObj[sId].tiers;
                        }
                        if (!state.seasonData.seasons[sId].challenge_league && seasonsObj[sId].challenge_league) {
                            state.seasonData.seasons[sId].challenge_league = seasonsObj[sId].challenge_league;
                        }
                    }
                }
            }
        } catch (e) {
            console.warn('Could not fetch seasons.json:', e);
        }
    } catch (error) {
        console.error('Error loading season data:', error);
        state.seasonData = null;
    }
}

// Load state from localStorage
function loadFromStorage() {
    try {
        const matchesData = localStorage.getItem(STORAGE_KEYS.MATCHES);
        const tournamentData = localStorage.getItem(STORAGE_KEYS.TOURNAMENT);
        const participantsData = localStorage.getItem(STORAGE_KEYS.PARTICIPANTS);
        const liveElosData = localStorage.getItem(STORAGE_KEYS.LIVE_ELOS);
        const liveStatsData = localStorage.getItem(STORAGE_KEYS.LIVE_STATS);
        const liveModeData = localStorage.getItem(STORAGE_KEYS.LIVE_MODE);
        const baselineElosData = localStorage.getItem(STORAGE_KEYS.BASELINE_ELOS);
        const previousPositionsData = localStorage.getItem(STORAGE_KEYS.PREVIOUS_POSITIONS);
        
        if (matchesData) {
            const parsed = JSON.parse(matchesData);
            // Validate that parsed data is an array
            if (Array.isArray(parsed)) {
                state.matches = parsed;
            }
        }
        if (tournamentData) {
            const parsed = JSON.parse(tournamentData);
            // Validate tournament data structure
            if (parsed && typeof parsed === 'object') {
                state.tournament = {
                    name: String(parsed.name || ''),
                    round: parseInt(parsed.round) || 1,
                    format: String(parsed.format || 'swiss'),
                    arena: String(parsed.arena || 'Xtreme'),
                    seasonTemplate: String(parsed.seasonTemplate || ''),
                    matchType: String(parsed.matchType || ''),
                    seasonId: String(parsed.seasonId || ''),
                    tier: String(parsed.tier || '')
                };
            }
        }
        if (participantsData) {
            const parsed = JSON.parse(participantsData);
            // Validate that parsed data is an array of strings
            if (Array.isArray(parsed)) {
                state.participants = parsed.filter(p => typeof p === 'string');
            }
        }
        if (liveElosData) {
            const parsed = JSON.parse(liveElosData);
            if (parsed && typeof parsed === 'object') {
                state.liveElos = parsed;
            }
        }
        if (liveStatsData) {
            const parsed = JSON.parse(liveStatsData);
            if (parsed && typeof parsed === 'object') {
                state.liveStats = parsed;
            }
        }
        if (liveModeData !== null) {
            state.liveMode = liveModeData === 'true';
        }
        if (baselineElosData) {
            const parsed = JSON.parse(baselineElosData);
            if (parsed && typeof parsed === 'object') {
                state.baselineElos = parsed;
            }
        }
        if (previousPositionsData) {
            const parsed = JSON.parse(previousPositionsData);
            if (parsed && typeof parsed === 'object') {
                state.previousPositions = parsed;
            }
        }
    } catch (error) {
        console.error('Error loading from storage:', error);
    }
}

// Save state to localStorage
function saveToStorage() {
    if (typeof updatePlacementPanel === 'function') updatePlacementPanel();
    try {
        localStorage.setItem(STORAGE_KEYS.MATCHES, JSON.stringify(state.matches));
        localStorage.setItem(STORAGE_KEYS.TOURNAMENT, JSON.stringify(state.tournament));
        localStorage.setItem(STORAGE_KEYS.PARTICIPANTS, JSON.stringify(state.participants));
        localStorage.setItem(STORAGE_KEYS.LIVE_ELOS, JSON.stringify(state.liveElos));
        localStorage.setItem(STORAGE_KEYS.LIVE_STATS, JSON.stringify(state.liveStats));
        localStorage.setItem(STORAGE_KEYS.LIVE_MODE, String(state.liveMode));
        localStorage.setItem(STORAGE_KEYS.BASELINE_ELOS, JSON.stringify(state.baselineElos));
        localStorage.setItem(STORAGE_KEYS.PREVIOUS_POSITIONS, JSON.stringify(state.previousPositions));
        showAutoSaveStatus();
    } catch (error) {
        console.error('Error saving to storage:', error);
    }
}

// Initialize UI with stored values
function initializeUI() {
    const tournamentNameInput = document.getElementById('tournamentName');
    const roundNumberInput = document.getElementById('roundNumber');
    const formatSelect = document.getElementById('formatSelect');
    const matchCountInput = document.getElementById('matchCount');
    const liveModeToggle = document.getElementById('liveModeToggle');
    const arenaSelect = document.getElementById('arenaSelect');
    const seasonTemplateSelect = document.getElementById('seasonTemplateSelect');
    
    if (tournamentNameInput) tournamentNameInput.value = state.tournament.name || '';
    if (roundNumberInput) roundNumberInput.value = state.tournament.round || 1;
    if (formatSelect) formatSelect.value = state.tournament.format || 'swiss';
    if (matchCountInput) matchCountInput.value = state.matches.length || 8;
    if (liveModeToggle) liveModeToggle.checked = state.liveMode;
    if (arenaSelect) arenaSelect.value = state.tournament.arena || 'Xtreme';
    if (seasonTemplateSelect) seasonTemplateSelect.value = state.tournament.seasonTemplate || '';
    
    // Render selected participants
    renderSelectedParticipants();
}

// ============================================
// EVENT LISTENERS
// ============================================
function setupEventListeners() {
    // Tournament controls
    document.getElementById('tournamentName')?.addEventListener('input', handleTournamentChange);
    document.getElementById('roundNumber')?.addEventListener('input', handleTournamentChange);
    document.getElementById('formatSelect')?.addEventListener('change', handleTournamentChange);
    document.getElementById('arenaSelect')?.addEventListener('change', handleTournamentChange);
    document.getElementById('seasonTemplateSelect')?.addEventListener('change', handleSeasonTemplateChange);
    
    // Action buttons
    document.getElementById('generateMatchesBtn')?.addEventListener('click', generateMatches);
    document.getElementById('addMatchBtn')?.addEventListener('click', addMatch);
    document.getElementById('addMatchBtnBottom')?.addEventListener('click', addMatch);
    document.getElementById('addMatchBtnBottomMobile')?.addEventListener('click', addMatch);
    document.getElementById('resetRoundBtn')?.addEventListener('click', resetRound);
    document.getElementById('deleteEmptyBtn')?.addEventListener('click', deleteEmptyMatches);
    document.getElementById('clearAllBtn')?.addEventListener('click', clearAll);
    
    // Export/Import
    document.getElementById('exportJsonBtn')?.addEventListener('click', exportJSON);
    document.getElementById('exportCsvBtn')?.addEventListener('click', exportCSV);
    document.getElementById('exportRoundsCsvBtn')?.addEventListener('click', exportRoundsCSV);
    document.getElementById('importFile')?.addEventListener('change', handleImport);
    
    // Swiss pairing
    document.getElementById('pairingPresetSelect')?.addEventListener('change', () => {});
    document.getElementById('loadPresetBtn')?.addEventListener('click', loadPresetParticipants);
    document.getElementById('participantSearch')?.addEventListener('input', handleParticipantSearch);
    document.getElementById('participantSearch')?.addEventListener('focus', handleParticipantSearch);
    document.getElementById('generatePairingsBtn')?.addEventListener('click', generateSwissPairings);
    document.getElementById('randomPairingsBtn')?.addEventListener('click', generateRandomPairings);
    document.getElementById('recommendedPairingsBtn')?.addEventListener('click', generateRecommendedPairings);
    
    // Shortcuts legend toggle
    document.getElementById('shortcutsHeader')?.addEventListener('click', toggleShortcutsLegend);
    
    // Live leaderboard controls
    document.getElementById('leaderboardHeader')?.addEventListener('click', toggleLiveLeaderboard);
    document.getElementById('leaderboardToggleBtn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleLiveLeaderboard();
    });
    document.getElementById('liveModeToggle')?.addEventListener('change', toggleLiveMode);
    
    // Season tier leaderboard controls
    document.getElementById('seasonLeaderboardHeader')?.addEventListener('click', toggleSeasonTierLeaderboard);
    document.getElementById('seasonLeaderboardToggleBtn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleSeasonTierLeaderboard();
    });
    
    // Global keyboard shortcuts
    document.addEventListener('keydown', handleGlobalKeydown);
    
    // Click outside to close dropdown
    document.addEventListener('click', (e) => {
        const dropdown = document.getElementById('participantDropdown');
        const searchContainer = document.querySelector('.participant-search-container');
        if (dropdown && !searchContainer?.contains(e.target)) {
            dropdown.classList.remove('active');
        }
    });
}

function handleTournamentChange() {
    state.tournament.name = document.getElementById('tournamentName')?.value || '';
    state.tournament.round = parseInt(document.getElementById('roundNumber')?.value) || 1;
    state.tournament.format = document.getElementById('formatSelect')?.value || 'swiss';
    state.tournament.arena = document.getElementById('arenaSelect')?.value || 'Xtreme';
    state.tournament.seasonTemplate = document.getElementById('seasonTemplateSelect')?.value || '';
    
    // Update arena for all existing matches when it changes
    const selectedArena = state.tournament.arena;
    state.matches.forEach(match => {
        match.arena = selectedArena;
    });
    
    saveToStorage();
    renderMatches(); // Re-render to show updated arena info
}

function getLatestSeasonId() {
    if (!state.seasonData || !state.seasonData.seasons) return 'S4';
    const keys = Object.keys(state.seasonData.seasons);
    if (keys.length === 0) return 'S4';
    keys.sort((a, b) => {
        const numA = parseInt(String(a).replace(/^\D+/, ''), 10);
        const numB = parseInt(String(b).replace(/^\D+/, ''), 10);
        if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
            return numA - numB;
        }
        return String(a).localeCompare(String(b));
    });
    return keys[keys.length - 1] || 'S4';
}

function getSeasonFormat(seasonId) {
    const sId = seasonId || getLatestSeasonId();
    if (sId === 'S4') {
        return {
            tiers: 3,
            beysPerTier: 8,
            regularMatchdays: 10,
            hasChallengeLeague: true,
            challengeGroups: ['A', 'B', 'C', 'D'],
            challengeGroupRounds: 3,
            challengeFinalRounds: 3,
            rulesVersion: 4
        };
    } else if (sId === 'S2' || sId === 'S3') {
        return {
            tiers: 4,
            beysPerTier: 8,
            regularMatchdays: 7,
            hasChallengeLeague: false,
            challengeGroups: [],
            challengeGroupRounds: 0,
            challengeFinalRounds: 0,
            rulesVersion: 2
        };
    } else if (sId === 'S1') {
        return {
            tiers: 3,
            beysPerTier: 10,
            regularMatchdays: 9,
            hasChallengeLeague: false,
            challengeGroups: [],
            challengeGroupRounds: 0,
            challengeFinalRounds: 0,
            rulesVersion: 1
        };
    }
    return {
        tiers: 3,
        beysPerTier: 8,
        regularMatchdays: 10,
        hasChallengeLeague: true,
        challengeGroups: ['A', 'B', 'C', 'D'],
        challengeGroupRounds: 3,
        challengeFinalRounds: 3,
        rulesVersion: 4
    };
}

function handleSeasonTemplateChange() {
    const templateSelect = document.getElementById('seasonTemplateSelect');
    const template = templateSelect?.value || '';
    state.tournament.seasonTemplate = template;
    
    if (!template) {
        saveToStorage();
        return;
    }
    
    const roundNumber = parseInt(document.getElementById('roundNumber')?.value) || 1;
    let name = '';
    let matchCount = 4;
    let format = 'round-robin';
    let matchType = 'season';
    let seasonId = 'S4';
    let tier = '1';
    
    if (template === 's4_t1') {
        name = `Season 4 Tier I MD ${roundNumber}`;
        matchCount = 4;
        format = roundNumber <= 7 ? 'round-robin' : 'swiss';
        matchType = 'season';
        tier = '1';
    } else if (template === 's4_t2') {
        name = `Season 4 Tier II MD ${roundNumber}`;
        matchCount = 4;
        format = roundNumber <= 7 ? 'round-robin' : 'swiss';
        matchType = 'season';
        tier = '2';
    } else if (template === 's4_t3') {
        name = `Season 4 Tier III MD ${roundNumber}`;
        matchCount = 4;
        format = roundNumber <= 7 ? 'round-robin' : 'swiss';
        matchType = 'season';
        tier = '3';
    } else if (template === 's4_cl_a') {
        name = `Season 4 CL Group A Round ${roundNumber}`;
        matchCount = 3;
        format = 'swiss';
        matchType = 'challenge_group';
        tier = 'A';
    } else if (template === 's4_cl_b') {
        name = `Season 4 CL Group B Round ${roundNumber}`;
        matchCount = 3;
        format = 'swiss';
        matchType = 'challenge_group';
        tier = 'B';
    } else if (template === 's4_cl_c') {
        name = `Season 4 CL Group C Round ${roundNumber}`;
        matchCount = 3;
        format = 'swiss';
        matchType = 'challenge_group';
        tier = 'C';
    } else if (template === 's4_cl_d') {
        name = `Season 4 CL Group D Round ${roundNumber}`;
        matchCount = 3;
        format = 'swiss';
        matchType = 'challenge_group';
        tier = 'D';
    } else if (template === 's4_cl_final') {
        name = `Season 4 CL Final Round ${roundNumber}`;
        matchCount = 4;
        format = 'swiss';
        matchType = 'challenge_final';
        tier = 'final';
    } else if (template === 's4_relegation') {
        name = `Season 4 Relegation Playoffs`;
        matchCount = 2;
        format = 'knockout';
        matchType = 'relegation';
        tier = '1';
    }
    
    const tournamentNameInput = document.getElementById('tournamentName');
    const matchCountInput = document.getElementById('matchCount');
    const formatSelect = document.getElementById('formatSelect');
    
    if (tournamentNameInput) tournamentNameInput.value = name;
    if (matchCountInput) matchCountInput.value = matchCount;
    if (formatSelect) formatSelect.value = format;
    
    state.tournament.name = name;
    state.tournament.format = format;
    state.tournament.matchType = matchType;
    state.tournament.seasonId = seasonId;
    state.tournament.tier = tier;
    state.tournament.round = roundNumber;
    
    // Sync the participant preset dropdown to match this template
    const pairingPresetSelect = document.getElementById('pairingPresetSelect');
    if (pairingPresetSelect) {
        if (template === 's4_t1') pairingPresetSelect.value = 'tier_1';
        else if (template === 's4_t2') pairingPresetSelect.value = 'tier_2';
        else if (template === 's4_t3') pairingPresetSelect.value = 'tier_3';
        else if (template === 's4_cl_a') pairingPresetSelect.value = 'group_A';
        else if (template === 's4_cl_b') pairingPresetSelect.value = 'group_B';
        else if (template === 's4_cl_c') pairingPresetSelect.value = 'group_C';
        else if (template === 's4_cl_d') pairingPresetSelect.value = 'group_D';
        else if (template === 's4_cl_final') pairingPresetSelect.value = 'finals';
    }
    
    saveToStorage();
    showToast(`Loaded ${name} template`, 'success');
}

function loadPresetParticipants() {
    const presetSelect = document.getElementById('pairingPresetSelect');
    const preset = presetSelect?.value;
    if (!preset) {
        showToast('Please select a tier or group first', 'warning');
        return;
    }
    
    const currentSeasonId = getLatestSeasonId();
    const currentSeason = state.seasonData?.seasons?.[currentSeasonId];
    if (!currentSeason) {
        showToast('Season data not loaded yet', 'error');
        return;
    }
    
    let beys = [];
    if (preset.startsWith('tier_')) {
        const tierNum = preset.replace('tier_', '');
        const table = currentSeason.league_tables?.[tierNum] || [];
        beys = table.map(entry => entry.bey);
        if (beys.length === 0 && currentSeason.tiers?.[tierNum]?.beys) {
            beys = currentSeason.tiers[tierNum].beys;
        }
    } else if (preset.startsWith('group_')) {
        const groupLetter = preset.replace('group_', '');
        const cl = currentSeason.challenge_league;
        if (cl?.groups?.[groupLetter]) {
            beys = cl.groups[groupLetter].map(item => (typeof item === 'string' ? item : item.bey));
        } else if (cl?.group_tables?.[groupLetter]) {
            beys = cl.group_tables[groupLetter].map(entry => entry.bey);
        }
    } else if (preset === 'finals') {
        const cl = currentSeason.challenge_league;
        if (cl?.final_stage && cl.final_stage.length > 0) {
            beys = cl.final_stage.map(item => (typeof item === 'string' ? item : item.bey));
        } else if (cl?.group_qualifiers && cl.group_qualifiers.length > 0) {
            beys = cl.group_qualifiers;
        } else {
            showToast('Finalists not yet determined in season data', 'warning');
            return;
        }
    }
    
    if (beys.length === 0) {
        showToast('No participants found for selected preset', 'warning');
        return;
    }
    
    state.participants = [...beys];
    saveToStorage();
    renderSelectedParticipants();
    showToast(`Loaded ${beys.length} participants`, 'success');
}

function handleGlobalKeydown(e) {
    // Ctrl+S to force save
    if (e.ctrlKey && e.key === 's') {
        e.preventDefault();
        saveToStorage();
        showToast('Data saved!', 'success');
    }
}

// ============================================
// MATCH MANAGEMENT
// ============================================

// Create an empty round object
function createEmptyRound(index) {
    return {
        roundIndex: index,
        winner: null, // 'A' or 'B'
        finishType: null // burst, ko, outspin, xtreme
    };
}

// Create an empty match with rounds support
function createEmptyMatch(index) {
    // Get settings from tournament template, tournament setup, or most recent match (if any)
    let matchType = state.tournament.matchType || DEFAULT_MATCH_TYPE;
    let seasonId = state.tournament.seasonId || (matchType !== 'exhibition' ? getLatestSeasonId() : '');
    let tier = state.tournament.tier || '';
    let matchday = state.tournament.round || '';
    let arena = state.tournament.arena || 'Xtreme';
    
    if (!state.tournament.matchType && state.matches.length > 0) {
        const lastMatch = state.matches[state.matches.length - 1];
        matchType = lastMatch.matchType || DEFAULT_MATCH_TYPE;
        seasonId = lastMatch.seasonId || '';
        tier = lastMatch.tier || '';
        matchday = lastMatch.matchday || '';
        if (!state.tournament.arena) {
            arena = lastMatch.arena || 'Xtreme';
        }
    }
    
    return {
        id: generateUniqueId(),
        matchNumber: index + 1,
        beyA: '',
        beyB: '',
        rounds: [], // Array of round objects
        scoreA: 0,  // Computed from rounds
        scoreB: 0,  // Computed from rounds
        winner: null,
        timestamp: null,
        // Season fields
        matchType: matchType,
        seasonId: seasonId,
        tier: tier,
        matchday: matchday,
        arena: arena
    };
}

// Calculate scores from rounds
function calculateScoresFromRounds(match) {
    let scoreA = 0;
    let scoreB = 0;
    
    match.rounds.forEach(round => {
        if (round.winner === 'A') {
            const finishType = FINISH_TYPES[round.finishType?.toUpperCase()];
            scoreA += finishType ? finishType.points : 1;
        } else if (round.winner === 'B') {
            const finishType = FINISH_TYPES[round.finishType?.toUpperCase()];
            scoreB += finishType ? finishType.points : 1;
        }
    });
    
    return { scoreA, scoreB };
}

function determineWinner(scoreA, scoreB) {
    const a = parseInt(scoreA) || 0;
    const b = parseInt(scoreB) || 0;
    if (a > b && a > 0) return 'A';
    if (b > a && b > 0) return 'B';
    if (a === b && a > 0) return 'draw';
    return null;
}

// Update match scores from rounds and determine winner
function updateMatchFromRounds(matchIndex) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    const { scoreA, scoreB } = calculateScoresFromRounds(match);
    match.scoreA = scoreA;
    match.scoreB = scoreB;
    
    match.winner = determineWinner(scoreA, scoreB);
    
    match.timestamp = new Date().toISOString();
    
    // Process for live ELO if match is complete
    if (state.liveMode && match.beyA && match.beyB && scoreA !== '' && scoreB !== '') {
        recalculateAllLiveElos();
        updateLiveLeaderboard();
        updateSeasonTierLeaderboard();
    }
}

// Add a round to a match
function addRound(matchIndex, winner, finishType) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    const roundIndex = match.rounds.length;
    match.rounds.push({
        roundIndex: roundIndex,
        winner: winner, // 'A' or 'B'
        finishType: finishType || 'spin'
    });
    
    updateMatchFromRounds(matchIndex);
    saveToStorage();
    updateMatchRowOnly(matchIndex);
    updateStatusBar();
}

// Remove a round from a match
function removeRound(matchIndex, roundIndex) {
    const match = state.matches[matchIndex];
    if (!match || roundIndex < 0 || roundIndex >= match.rounds.length) return;
    
    match.rounds.splice(roundIndex, 1);
    // Re-index remaining rounds
    match.rounds.forEach((round, i) => {
        round.roundIndex = i;
    });
    
    updateMatchFromRounds(matchIndex);
    saveToStorage();
    updateMatchRowOnly(matchIndex);
    updateStatusBar();
}

// Update a round's winner or finish type
function updateRound(matchIndex, roundIndex, winner, finishType) {
    const match = state.matches[matchIndex];
    if (!match || roundIndex < 0 || roundIndex >= match.rounds.length) return;
    
    const round = match.rounds[roundIndex];
    if (winner !== undefined) round.winner = winner;
    if (finishType !== undefined) round.finishType = finishType;
    
    updateMatchFromRounds(matchIndex);
    saveToStorage();
    updateMatchRowOnly(matchIndex);
    updateStatusBar();
}

// Update only a specific match row and its rounds panel (keeps panel open)
function updateMatchRowOnly(matchIndex) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    // Update table row score display
    const row = document.querySelector(`.match-row[data-index="${matchIndex}"]`);
    if (row) {
        const scoreADisplay = row.querySelector('.col-score-a .score-display-large');
        const scoreBDisplay = row.querySelector('.col-score-b .score-display-large');
        const winnerCell = row.querySelector('.col-winner');
        const roundsBtn = row.querySelector('.rounds-btn');
        
        if (scoreADisplay) {
            scoreADisplay.textContent = match.scoreA;
            scoreADisplay.classList.toggle('score-winner', match.winner === 'A');
        }
        if (scoreBDisplay) {
            scoreBDisplay.textContent = match.scoreB;
            scoreBDisplay.classList.toggle('score-winner', match.winner === 'B');
        }
        if (winnerCell) {
            winnerCell.innerHTML = renderWinnerIndicator(match);
        }
        if (roundsBtn) {
            const hasRounds = match.rounds && match.rounds.length > 0;
            roundsBtn.classList.toggle('has-rounds', hasRounds);
            roundsBtn.querySelector('.rounds-count').innerHTML = `<i class="ic ic-rounds" aria-hidden="true"></i>${match.rounds?.length || 0}`;
        }
        
        // Update row class
        const isComplete = match.winner && match.beyA && match.beyB;
        const isIncomplete = !isComplete && (match.scoreA > 0 || match.scoreB > 0 || match.beyA || match.beyB);
        row.classList.remove('complete', 'incomplete');
        if (isComplete) row.classList.add('complete');
        else if (isIncomplete) row.classList.add('incomplete');
    }
    
    // Update rounds panel content (without closing it)
    const panel = document.getElementById(`roundsPanel_${matchIndex}`);
    if (panel) {
        const roundsList = panel.querySelector('.rounds-list');
        if (roundsList) {
            roundsList.innerHTML = renderRoundsList(match, matchIndex);
        }
    }
    
    // Update card view too (mobile)
    const card = document.querySelector(`.match-card[data-index="${matchIndex}"]`);
    if (card) {
        const cardScoreA = card.querySelector('.match-card-scores .score-a');
        const cardScoreB = card.querySelector('.match-card-scores .score-b');
        const cardWinner = card.querySelector('.match-card-winner');
        const roundsToggle = card.querySelector('.rounds-toggle');
        
        if (cardScoreA) {
            cardScoreA.textContent = match.scoreA;
            cardScoreA.classList.toggle('score-winner', match.winner === 'A');
        }
        if (cardScoreB) {
            cardScoreB.textContent = match.scoreB;
            cardScoreB.classList.toggle('score-winner', match.winner === 'B');
        }
        if (cardWinner) {
            cardWinner.innerHTML = renderWinnerIndicator(match);
        }
        if (roundsToggle) {
            roundsToggle.innerHTML = `Rounds (${match.rounds?.length || 0}) <span class="toggle-arrow">▼</span>`;
        }
        
        // Update card completion state
        const isComplete = match.winner && match.beyA && match.beyB;
        const isIncomplete = !isComplete && (match.scoreA > 0 || match.scoreB > 0 || match.beyA || match.beyB);
        card.classList.remove('complete', 'incomplete');
        if (isComplete) card.classList.add('complete');
        else if (isIncomplete) card.classList.add('incomplete');
        
        const cardRoundsPanel = document.getElementById(`cardRoundsPanel_${matchIndex}`);
        if (cardRoundsPanel) {
            const cardRoundsList = cardRoundsPanel.querySelector('.rounds-list');
            if (cardRoundsList) {
                cardRoundsList.innerHTML = renderRoundsList(match, matchIndex);
            }
        }
    }
}

function generateMatches() {
    const count = parseInt(document.getElementById('matchCount')?.value) || 8;
    state.matches = [];
    
    for (let i = 0; i < count; i++) {
        state.matches.push(createEmptyMatch(i));
    }
    
    saveToStorage();
    renderMatches();
    updateStatusBar();
    showToast(`Generated ${count} matches`, 'success');
}

function addMatch() {
    const newIndex = state.matches.length;
    state.matches.push(createEmptyMatch(newIndex));
    
    // DO NOT update previousPositions here - it should always reference the baseline positions from tournament start
    // Position deltas will show change from tournament start, not from previous match
    
    saveToStorage();
    renderMatches();
    updateStatusBar();
}

function deleteMatch(index) {
    state.matches.splice(index, 1);
    // Renumber matches
    state.matches.forEach((match, i) => {
        match.matchNumber = i + 1;
    });
    saveToStorage();
    renderMatches();
    updateStatusBar();
    
    // Recalculate live ELOs after match deletion
    if (state.liveMode) {
        recalculateAllLiveElos();
        updateLiveLeaderboard(); // Don't update baseline positions - maintain comparison to tournament start
        updateSeasonTierLeaderboard();
    }
}

function resetRound() {
    if (!confirm('Reset all scores for this round? Bey selections will be preserved.')) {
        return;
    }
    
    state.matches.forEach(match => {
        match.rounds = []; // Clear all rounds
        match.scoreA = 0;
        match.scoreB = 0;
        match.winner = null;
        match.timestamp = null;
    });
    
    saveToStorage();
    renderMatches();
    updateStatusBar();
    
    // Recalculate live leaderboard after reset
    if (state.liveMode) {
        // Recalculate from baseline (will reset previousPositions to baseline)
        recalculateAllLiveElos();
        
        // Generate baseline leaderboard to reset position tracking
        const baselineLeaderboard = generateLeaderboard(
            state.liveElos,
            state.liveStats,
            null
        );
        state.previousPositions = getPositionMap(baselineLeaderboard);
        
        // Don't pass savePositions=true since we just set previousPositions above
        updateLiveLeaderboard();
        updateSeasonTierLeaderboard();
    }
    
    showToast('Round reset', 'warning');
}

function deleteEmptyMatches() {
    const isEmptyMatch = (match) => {
        const scoreA = parseInt(match.scoreA) || 0;
        const scoreB = parseInt(match.scoreB) || 0;
        const roundsEmpty = !Array.isArray(match.rounds) || match.rounds.length === 0;
        return roundsEmpty && scoreA === 0 && scoreB === 0;
    };

    const emptyCount = state.matches.filter(isEmptyMatch).length;
    if (emptyCount === 0) {
        showToast('No empty matches to delete', 'warning');
        return;
    }

    if (!confirm(`Delete ${emptyCount} empty match${emptyCount === 1 ? '' : 'es'}?`)) {
        return;
    }

    state.matches = state.matches.filter(match => !isEmptyMatch(match));
    state.matches.forEach((match, i) => {
        match.matchNumber = i + 1;
    });

    saveToStorage();
    renderMatches();
    updateStatusBar();

    if (state.liveMode) {
        recalculateAllLiveElos();
        updateLiveLeaderboard();
        updateSeasonTierLeaderboard();
    }

    showToast(`Deleted ${emptyCount} empty match${emptyCount === 1 ? '' : 'es'}`, 'warning');
}

function clearAll() {
    if (!confirm('Clear all match data? This cannot be undone.')) {
        return;
    }
    
    state.matches = [];
    state.participants = [];
    
    // Also reset live tournament state (force reset)
    // initializeLiveElos() will set previousPositions to baseline
    initializeLiveElos(true);
    
    saveToStorage();
    renderMatches();
    renderSelectedParticipants();
    updateStatusBar();
    // Don't pass savePositions=true since initializeLiveElos() already set previousPositions
    updateLiveLeaderboard();
    updateSeasonTierLeaderboard();
    showToast('All data cleared', 'warning');
}

// ============================================
// SCORE HANDLING
// ============================================
function updateScore(matchIndex, player, delta) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    if (player === 'A') {
        match.scoreA = Math.max(0, match.scoreA + delta);
    } else {
        match.scoreB = Math.max(0, match.scoreB + delta);
    }
    
    // Auto-detect winner
    updateWinner(matchIndex);
    
    // Mark timestamp
    match.timestamp = new Date().toISOString();
    
    saveToStorage();
    renderMatches();
    updateStatusBar();
    
    // Update live ELOs if both beys are selected and live mode is enabled
    if (state.liveMode && match.beyA && match.beyB) {
        recalculateAllLiveElos();
        updateLiveLeaderboard();
        updateSeasonTierLeaderboard();
    }
}

function setScore(matchIndex, player, value) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    const score = Math.max(0, parseInt(value) || 0);
    
    if (player === 'A') {
        match.scoreA = score;
    } else {
        match.scoreB = score;
    }
    
    updateWinner(matchIndex);
    match.timestamp = new Date().toISOString();
    
    saveToStorage();
    renderMatches();
    updateStatusBar();
    
    // Update live ELOs if both beys are selected and live mode is enabled
    if (state.liveMode && match.beyA && match.beyB) {
        recalculateAllLiveElos();
        updateLiveLeaderboard();
        updateSeasonTierLeaderboard();
    }
}

/**
 * Get head-to-head record between two beys
 * @param {string} beyA - Name of first bey
 * @param {string} beyB - Name of second bey
 * @returns {object} Object with winsA, winsB, and matches array
 */
function getHeadToHead(beyA, beyB) {
    const h2h = {
        winsA: 0,
        winsB: 0,
        matches: []
    };
    
    state.matchHistory.forEach(match => {
        const isAinMatch = match.beyA === beyA || match.beyB === beyA;
        const isBinMatch = match.beyA === beyB || match.beyB === beyB;
        
        if (isAinMatch && isBinMatch) {
            h2h.matches.push(match);
            
            // Determine winner
            const aIsFirst = match.beyA === beyA;
            const aWon = aIsFirst ? (match.scoreA > match.scoreB) : (match.scoreB > match.scoreA);
            
            if (aWon) {
                h2h.winsA++;
            } else if (match.scoreA !== match.scoreB) {
                h2h.winsB++;
            }
        }
    });
    
    return h2h;
}

/**
 * Calculate predicted score based on win probability
 * Assumes matches typically go to 4 points (first to 4 wins)
 * @param {number} winProb - Win probability (0-1) for player A
 * @returns {object} Object with scoreA and scoreB
 */
function calculatePredictedScore(winProb) {
    // Deterministic score prediction based on win probability
    // Winner gets 4 points, loser gets points based on probability difference
    
    if (winProb > SCORE_PREDICTION_THRESHOLDS.STRONG_FAVORITE) {
        // Strong favorite A: likely 4-1
        return { scoreA: 4, scoreB: 1 };
    } else if (winProb > SCORE_PREDICTION_THRESHOLDS.SLIGHT_FAVORITE) {
        // Slight favorite A: likely 4-2
        return { scoreA: 4, scoreB: 2 };
    } else if (winProb >= SCORE_PREDICTION_THRESHOLDS.EVEN_MATCH) {
        // Even match: could go either way, likely 4-3
        return { scoreA: 4, scoreB: 3 };
    } else if (winProb >= SCORE_PREDICTION_THRESHOLDS.SLIGHT_UNDERDOG) {
        // Slight underdog A (B is favorite): likely 2-4
        return { scoreA: 2, scoreB: 4 };
    } else {
        // Strong underdog A (B is strong favorite): likely 1-4
        return { scoreA: 1, scoreB: 4 };
    }
}

/**
 * Get finish type statistics for a bey
 * @param {string} beyName - Name of the bey
 * @returns {object} Object with finish type counts
 */
function getFinishTypeStats(beyName) {
    const stats = {
        spin: 0,
        burst: 0,
        pocket: 0,
        stadium_exit: 0,
        extreme: 0,
        total: 0
    };
    
    // Get all matches involving this bey
    const beyMatches = state.matchHistory.filter(m => m.beyA === beyName || m.beyB === beyName);
    const matchIdsSet = new Set(beyMatches.map(m => m.matchId));
    
    // Get rounds for these matches where the bey won
    state.roundsHistory.forEach(round => {
        if (matchIdsSet.has(round.matchId) && round.winner === beyName) {
            const finishType = round.finishType?.toLowerCase();
            if (finishType && stats[finishType] !== undefined) {
                stats[finishType]++;
                stats.total++;
            }
        }
    });
    
    return stats;
}

/**
 * Get most likely finish type for a bey
 * @param {string} beyName - Name of the bey
 * @returns {string} Most common finish type
 */
function getMostLikelyFinish(beyName) {
    const stats = getFinishTypeStats(beyName);
    
    if (stats.total === 0) {
        return 'spin'; // Default if no data
    }
    
    let maxCount = 0;
    let mostLikely = 'spin';
    
    ['spin', 'burst', 'pocket', 'stadium_exit', 'extreme'].forEach(type => {
        if (stats[type] > maxCount) {
            maxCount = stats[type];
            mostLikely = type;
        }
    });
    
    return mostLikely;
}

function updateWinner(matchIndex) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    // Determine winner based on score
    if (match.scoreA > match.scoreB && match.scoreA > 0) {
        match.winner = 'A';
    } else if (match.scoreB > match.scoreA && match.scoreB > 0) {
        match.winner = 'B';
    } else if (match.scoreA === match.scoreB && match.scoreA > 0) {
        // Tie - highlight as warning but valid in some formats
        match.winner = 'draw';
    } else {
        match.winner = null;
    }
}

function updateBey(matchIndex, player, beyName) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    if (player === 'A') {
        match.beyA = beyName;
    } else {
        match.beyB = beyName;
    }
    
    saveToStorage();
    renderMatches();
    
    // Update analysis panel when both Beys are selected
    updateAnalysisPanel(matchIndex);
    
    // Recalculate live ELOs if match has scores and live mode is enabled
    if (state.liveMode && match.beyA && match.beyB && 
        (match.scoreA > 0 || match.scoreB > 0)) {
        recalculateAllLiveElos();
        updateLiveLeaderboard();
    }
}

function updateArena(matchIndex, arena) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    match.arena = arena;
    saveToStorage();
    renderMatches();
    refreshFullscreenIfActive(matchIndex);
}

// Season field update functions
function updateMatchType(matchIndex, matchType) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    match.matchType = matchType;
    
    // Clear or initialize fields appropriate for this match type
    if (matchType === 'exhibition') {
        match.seasonId = '';
        match.tier = '';
        match.matchday = '';
    } else {
        if (!match.seasonId) {
            match.seasonId = getLatestSeasonId();
        }
        
        if (matchType === 'challenge_group') {
            if (!['A', 'B', 'C', 'D'].includes(match.tier)) {
                match.tier = 'A';
            }
            if (!match.matchday || match.matchday > 3) {
                match.matchday = 1;
            }
        } else if (matchType === 'challenge_final') {
            match.tier = 'final';
            if (!match.matchday || match.matchday > 3) {
                match.matchday = 1;
            }
        } else if (matchType === 'relegation') {
            if (!['1', '2', ''].includes(String(match.tier))) {
                match.tier = '1';
            }
            match.matchday = '';
        } else if (matchType === 'season_cup') {
            match.tier = '';
            match.matchday = '';
        } else if (matchType === 'season') {
            if (['A', 'B', 'C', 'D', 'final'].includes(match.tier) || !match.tier) {
                match.tier = '1';
            }
            if (!match.matchday) {
                match.matchday = 1;
            }
        }
    }
    
    saveToStorage();
    renderMatches();
    updateSeasonTierLeaderboard();
    refreshFullscreenIfActive(matchIndex);
}

function updateSeasonId(matchIndex, seasonId) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    match.seasonId = seasonId;
    saveToStorage();
    renderMatches();
    refreshFullscreenIfActive(matchIndex);
}

function updateTier(matchIndex, tier) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    match.tier = tier;
    saveToStorage();
    renderMatches();
    updateSeasonTierLeaderboard();
    refreshFullscreenIfActive(matchIndex);
}

function updateMatchday(matchIndex, matchday) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    match.matchday = matchday ? parseInt(matchday) : '';
    saveToStorage();
    renderMatches();
    refreshFullscreenIfActive(matchIndex);
}

// ============================================
// RENDERING
// ============================================
function renderMatches() {
    renderMatchTable();
    renderMatchCards();
}

// Render rounds list for a match
function renderRoundsList(match, matchIndex) {
    if (!match.rounds || match.rounds.length === 0) {
        return '<div class="rounds-empty">No rounds recorded</div>';
    }
    
    return match.rounds.map((round, roundIndex) => {
        const winnerLabel = round.winner === 'A' ? (match.beyA || 'A') : (match.beyB || 'B');
        const finishType = FINISH_TYPES[round.finishType?.toUpperCase()] || { label: round.finishType || 'Win' };
        
        return `
            <div class="round-item round-winner-${round.winner?.toLowerCase() || 'none'}">
                <span class="round-number">R${round.roundIndex + 1}</span>
                <span class="round-winner">${escapeHtml(winnerLabel)}</span>
                <span class="round-finish">${escapeHtml(finishType.label)}</span>
                <button class="round-remove-btn" onclick="removeRound(${matchIndex}, ${roundIndex})" aria-label="Remove round" title="Remove round"><i class="ic ic-close" aria-hidden="true"></i></button>
            </div>
        `;
    }).join('');
}

// Render quick add buttons for rounds
function renderQuickAddButtons(matchIndex, match) {
    const beyAName = match.beyA ? escapeHtml(match.beyA.substring(0, 8)) : 'A';
    const beyBName = match.beyB ? escapeHtml(match.beyB.substring(0, 8)) : 'B';
    
    return `
        <div class="quick-add-rounds">
            <div class="quick-add-group">
                <span class="quick-add-label">${beyAName} wins:</span>
                <button class="quick-add-btn spin-a" onclick="addRound(${matchIndex}, 'A', 'spin')" title="Spin Finish (+1)">${finishIcon('spin')}<span class="qa-name">Spin</span><span class="qa-pts">+1</span></button>
                <button class="quick-add-btn burst-a" onclick="addRound(${matchIndex}, 'A', 'burst')" title="Burst Finish (+2)">${finishIcon('burst')}<span class="qa-name">Burst</span><span class="qa-pts">+2</span></button>
                <button class="quick-add-btn pocket-a" onclick="addRound(${matchIndex}, 'A', 'pocket')" title="Pocket Finish (+2)">${finishIcon('pocket')}<span class="qa-name">Pocket</span><span class="qa-pts">+2</span></button>
                <button class="quick-add-btn stadium-exit-a" onclick="addRound(${matchIndex}, 'A', 'stadium_exit')" title="Stadium Exit (+2)">${finishIcon('stadium_exit')}<span class="qa-name">Stadium Exit</span><span class="qa-pts">+2</span></button>
                <button class="quick-add-btn extreme-a" onclick="addRound(${matchIndex}, 'A', 'extreme')" title="Extreme Finish (+3)">${finishIcon('extreme')}<span class="qa-name">Extreme</span><span class="qa-pts">+3</span></button>
            </div>
            <div class="quick-add-group">
                <span class="quick-add-label">${beyBName} wins:</span>
                <button class="quick-add-btn spin-b" onclick="addRound(${matchIndex}, 'B', 'spin')" title="Spin Finish (+1)">${finishIcon('spin')}<span class="qa-name">Spin</span><span class="qa-pts">+1</span></button>
                <button class="quick-add-btn burst-b" onclick="addRound(${matchIndex}, 'B', 'burst')" title="Burst Finish (+2)">${finishIcon('burst')}<span class="qa-name">Burst</span><span class="qa-pts">+2</span></button>
                <button class="quick-add-btn pocket-b" onclick="addRound(${matchIndex}, 'B', 'pocket')" title="Pocket Finish (+2)">${finishIcon('pocket')}<span class="qa-name">Pocket</span><span class="qa-pts">+2</span></button>
                <button class="quick-add-btn stadium-exit-b" onclick="addRound(${matchIndex}, 'B', 'stadium_exit')" title="Stadium Exit (+2)">${finishIcon('stadium_exit')}<span class="qa-name">Stadium Exit</span><span class="qa-pts">+2</span></button>
                <button class="quick-add-btn extreme-b" onclick="addRound(${matchIndex}, 'B', 'extreme')" title="Extreme Finish (+3)">${finishIcon('extreme')}<span class="qa-name">Extreme</span><span class="qa-pts">+3</span></button>
            </div>
        </div>
    `;
}

// Render season fields for a match
function renderSeasonFields(matchIndex, match) {
    const matchType = match.matchType || 'exhibition';
    const seasonId = match.seasonId || (matchType !== 'exhibition' ? getLatestSeasonId() : '');
    const tier = match.tier !== undefined && match.tier !== null ? String(match.tier) : '';
    const matchday = match.matchday || '';
    const arena = match.arena || 'Xtreme';
    
    const isExhibition = matchType === 'exhibition';
    const isSeasonMatch = matchType === 'season';
    const isChallengeGroup = matchType === 'challenge_group';
    const isChallengeFinal = matchType === 'challenge_final';
    const isRelegation = matchType === 'relegation';
    const needsSeasonId = !isExhibition;
    
    // Build season ID options
    let seasonKeys = (state.seasonData && state.seasonData.seasons)
        ? Object.keys(state.seasonData.seasons)
        : ['S1', 'S2', 'S3', 'S4'];
    if (!seasonKeys.includes('S4')) seasonKeys.push('S4');
    if (seasonId && !seasonKeys.includes(seasonId)) {
        seasonKeys.push(seasonId);
    }
    // Sort descending so latest season is top
    seasonKeys.sort((a, b) => {
        const numA = parseInt(String(a).replace(/^\D+/, ''), 10) || 0;
        const numB = parseInt(String(b).replace(/^\D+/, ''), 10) || 0;
        return numB - numA;
    });
    
    const seasonOptions = ['', ...seasonKeys].map(key => {
        const label = key ? escapeHtml(key) : '—';
        return `<option value="${escapeHtml(key)}" ${seasonId === key ? 'selected' : ''}>${label}</option>`;
    }).join('');

    const fmt = getSeasonFormat(seasonId);

    // Build Tier / Group / Stage options and label based on matchType
    let tierLabel = 'Tier';
    let tierOptions = '';
    let isTierDisabled = false;

    if (isSeasonMatch) {
        tierLabel = 'Tier';
        const tierNumbers = Array.from({length: fmt.tiers}, (_, i) => String(i + 1));
        tierOptions = ['', ...tierNumbers].map(tKey =>
            `<option value="${tKey}" ${tier === tKey ? 'selected' : ''}>${tKey ? `Tier ${tKey}` : '—'}</option>`
        ).join('');
    } else if (isChallengeGroup) {
        tierLabel = 'Group';
        tierOptions = ['', ...fmt.challengeGroups].map(gKey =>
            `<option value="${gKey}" ${tier.toUpperCase() === gKey ? 'selected' : ''}>${gKey ? `Group ${gKey}` : '—'}</option>`
        ).join('');
    } else if (isChallengeFinal) {
        tierLabel = 'Stage';
        tierOptions = `<option value="final" selected>Finals</option>`;
    } else if (isRelegation) {
        tierLabel = 'Playoff';
        tierOptions = `
            <option value="" ${tier === '' ? 'selected' : ''}>—</option>
            <option value="1" ${tier === '1' ? 'selected' : ''}>T1 Playoff (T1#7 vs T2#2)</option>
            <option value="2" ${tier === '2' ? 'selected' : ''}>T2 Playoff (T2#6 vs T3#3)</option>
        `;
    } else {
        tierLabel = 'Tier';
        tierOptions = `<option value="">—</option>`;
        isTierDisabled = true;
    }

    // Build Matchday / Round options and label based on matchType
    let matchdayLabel = 'Matchday';
    let matchdayOptions = '';
    let isMatchdayDisabled = false;

    if (isSeasonMatch) {
        matchdayLabel = 'Matchday';
        if (fmt.rulesVersion === 4) {
            matchdayOptions = ['', ...Array.from({length: 10}, (_, i) => i + 1)].map(mdKey => {
                if (mdKey === '') return `<option value="">—</option>`;
                const suffix = mdKey <= 7 ? 'RR' : `Swiss R${mdKey - 7}`;
                return `<option value="${mdKey}" ${String(matchday) === String(mdKey) ? 'selected' : ''}>MD ${mdKey} (${suffix})</option>`;
            }).join('');
        } else {
            matchdayOptions = ['', ...Array.from({length: fmt.regularMatchdays}, (_, i) => i + 1)].map(mdKey =>
                `<option value="${mdKey}" ${String(matchday) === String(mdKey) ? 'selected' : ''}>${mdKey === '' ? '—' : `MD ${mdKey}`}</option>`
            ).join('');
        }
    } else if (isChallengeGroup || isChallengeFinal) {
        matchdayLabel = 'Round';
        const totalRounds = isChallengeGroup ? fmt.challengeGroupRounds : fmt.challengeFinalRounds;
        matchdayOptions = ['', ...Array.from({length: totalRounds}, (_, i) => i + 1)].map(rKey =>
            `<option value="${rKey}" ${String(matchday) === String(rKey) ? 'selected' : ''}>${rKey === '' ? '—' : `Round ${rKey}`}</option>`
        ).join('');
    } else {
        matchdayLabel = 'Matchday';
        matchdayOptions = `<option value="">—</option>`;
        isMatchdayDisabled = true;
    }

    return `
        <div class="match-season-fields">
            <div class="season-field-group">
                <label class="season-field-label">Match Type</label>
                <select class="season-field-select" onchange="updateMatchType(${matchIndex}, this.value)" data-match="${matchIndex}">
                    <option value="exhibition" ${matchType === 'exhibition' ? 'selected' : ''}>Exhibition</option>
                    <option value="season" ${matchType === 'season' ? 'selected' : ''}>Season League</option>
                    <option value="challenge_group" ${matchType === 'challenge_group' ? 'selected' : ''}>Challenge League (Group)</option>
                    <option value="challenge_final" ${matchType === 'challenge_final' ? 'selected' : ''}>Challenge League (Final)</option>
                    <option value="relegation" ${matchType === 'relegation' ? 'selected' : ''}>Relegation Match</option>
                    <option value="qualification" ${matchType === 'qualification' ? 'selected' : ''}>Qualification Tournament</option>
                    <option value="season_cup" ${matchType === 'season_cup' ? 'selected' : ''}>Season Cup</option>
                </select>
            </div>
            <div class="season-field-group">
                <label class="season-field-label">Arena</label>
                <select class="season-field-select" onchange="updateArena(${matchIndex}, this.value)" data-match="${matchIndex}">
                    <option value="Xtreme" ${arena === 'Xtreme' ? 'selected' : ''}>Xtreme Stadium</option>
                    <option value="DropAttack" ${arena === 'DropAttack' ? 'selected' : ''}>Drop Attack Beystadium</option>
                    <option value="DoubleXtreme" ${arena === 'DoubleXtreme' ? 'selected' : ''}>Double Xtreme Stadium</option>
                </select>
            </div>
            <div class="season-field-group ${needsSeasonId ? '' : 'field-disabled'}">
                <label class="season-field-label">Season ID</label>
                <select class="season-field-select" onchange="updateSeasonId(${matchIndex}, this.value)" ${needsSeasonId ? '' : 'disabled'}>
                    ${seasonOptions}
                </select>
            </div>
            <div class="season-field-group ${isTierDisabled ? 'field-disabled' : ''}">
                <label class="season-field-label">${tierLabel}</label>
                <select class="season-field-select season-field-small" onchange="updateTier(${matchIndex}, this.value)" ${isTierDisabled ? 'disabled' : ''}>
                    ${tierOptions}
                </select>
            </div>
            <div class="season-field-group ${isMatchdayDisabled ? 'field-disabled' : ''}">
                <label class="season-field-label">${matchdayLabel}</label>
                <select class="season-field-select season-field-small" onchange="updateMatchday(${matchIndex}, this.value)" ${isMatchdayDisabled ? 'disabled' : ''}>
                    ${matchdayOptions}
                </select>
            </div>
        </div>
    `;
}

function renderMatchTable() {
    const tbody = document.getElementById('matchEntryBody');
    if (!tbody) return;
    
    // Preserve open rounds panel state before re-rendering
    const openRoundsPanels = new Set();
    state.matches.forEach((_, index) => {
        const panel = document.getElementById(`roundsPanel_${index}`);
        if (panel && panel.style.display !== 'none') {
            openRoundsPanels.add(index);
        }
    });
    
    tbody.innerHTML = state.matches.map((match, index) => {
        const isComplete = match.winner && match.beyA && match.beyB;
        const isIncomplete = !isComplete && (match.scoreA > 0 || match.scoreB > 0 || match.beyA || match.beyB);
        const rowClass = isComplete ? 'complete' : (isIncomplete ? 'incomplete' : '');
        const hasRounds = match.rounds && match.rounds.length > 0;
        
        return `
            <tr class="match-row ${rowClass}" data-index="${index}">
                <td class="col-match">
                    <span class="match-number">${match.matchNumber}</span>
                </td>
                <td class="col-bey-a">
                    ${renderBeySelect(match.beyA, index, 'A')}
                </td>
                <td class="col-score-a">
                    <div class="score-display-large ${match.winner === 'A' ? 'score-winner' : ''}">${match.scoreA}</div>
                </td>
                <td class="col-vs">
                    <span class="vs-text">VS</span>
                </td>
                <td class="col-score-b">
                    <div class="score-display-large ${match.winner === 'B' ? 'score-winner' : ''}">${match.scoreB}</div>
                </td>
                <td class="col-bey-b">
                    ${renderBeySelect(match.beyB, index, 'B')}
                </td>
                <td class="col-winner">
                    ${renderWinnerIndicator(match)}
                </td>
                <td class="col-actions">
                    <div class="row-actions">
                        <button class="row-action-btn rounds-btn ${hasRounds ? 'has-rounds' : ''}" onclick="toggleRoundsPanel(${index})" title="Rounds (${match.rounds?.length || 0})">
                            <span class="rounds-count"><i class="ic ic-rounds" aria-hidden="true"></i>${match.rounds?.length || 0}</span>
                        </button>
                        <button class="row-action-btn fullscreen-btn" onclick="enterFullscreenMatch(${index})" aria-label="Fullscreen mode" title="Fullscreen"><i class="ic ic-fullscreen" aria-hidden="true"></i></button>
                        <button class="row-action-btn delete-btn" onclick="deleteMatch(${index})" aria-label="Delete match" title="Delete"><i class="ic ic-delete" aria-hidden="true"></i></button>
                    </div>
                </td>
            </tr>
            <tr class="analysis-panel-row" id="analysisPanelRow_${index}">
                <td colspan="8">
                    ${renderAnalysisPanel(index)}
                </td>
            </tr>
            <tr class="rounds-panel-row" id="roundsPanel_${index}" style="display: none;">
                <td colspan="8">
                    <div class="rounds-panel">
                        <div class="rounds-panel-header">
                            <h4>Rounds for Match ${match.matchNumber}</h4>
                            <div class="finish-legend">
                                <span>${finishIcon('spin')} Spin (+1)</span>
                                <span>${finishIcon('burst')} Burst (+2)</span>
                                <span>${finishIcon('pocket')} Pocket (+2)</span>
                                <span>${finishIcon('stadium_exit')} Stadium Exit (+2)</span>
                                <span>${finishIcon('extreme')} Extreme (+3)</span>
                            </div>
                        </div>
                        ${renderSeasonFields(index, match)}
                        ${renderQuickAddButtons(index, match)}
                        <div class="rounds-list">
                            ${renderRoundsList(match, index)}
                        </div>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
    
    // Restore open rounds panel state after re-rendering
    openRoundsPanels.forEach(index => {
        const panel = document.getElementById(`roundsPanel_${index}`);
        if (panel) panel.style.display = 'table-row';
    });
}

function renderMatchCards() {
    const container = document.getElementById('matchCardsContainer');
    if (!container) return;
    
    // Preserve open card rounds panel state before re-rendering
    const openCardPanels = new Set();
    state.matches.forEach((_, index) => {
        const panel = document.getElementById(`cardRoundsPanel_${index}`);
        if (panel && panel.style.display !== 'none') {
            openCardPanels.add(index);
        }
    });
    
    container.innerHTML = state.matches.map((match, index) => {
        const isComplete = match.winner && match.beyA && match.beyB;
        const isIncomplete = !isComplete && (match.scoreA > 0 || match.scoreB > 0 || match.beyA || match.beyB);
        const cardClass = isComplete ? 'complete' : (isIncomplete ? 'incomplete' : '');
        const hasRounds = match.rounds && match.rounds.length > 0;
        
        return `
            <div class="match-card ${cardClass}" data-index="${index}">
                <div class="match-card-header">
                    <span class="match-card-number">Match ${match.matchNumber}</span>
                    <div style="display: flex; gap: 0.5rem; align-items: center;">
                        <button class="match-card-fullscreen-btn" onclick="enterFullscreenMatch(${index})" title="Open in fullscreen">
                            Fullscreen
                        </button>
                        <span class="match-card-winner">${renderWinnerIndicator(match)}</span>
                    </div>
                </div>
                <div class="match-card-content">
                    <div class="match-card-names">
                        ${renderBeySelect(match.beyA, index, 'A')}
                        <span class="vs-text">VS</span>
                        ${renderBeySelect(match.beyB, index, 'B')}
                    </div>
                    <div class="match-card-scores">
                        <div class="score-display-large score-a ${match.winner === 'A' ? 'score-winner' : ''}">${match.scoreA}</div>
                        <span class="score-separator">:</span>
                        <div class="score-display-large score-b ${match.winner === 'B' ? 'score-winner' : ''}">${match.scoreB}</div>
                    </div>
                </div>
                ${renderAnalysisPanel(index, 'cardAnalysisPanel')}
                <div class="match-card-rounds">
                    <div class="rounds-toggle" onclick="toggleCardRounds(${index})">
                        Rounds (${match.rounds?.length || 0}) <span class="toggle-arrow">▼</span>
                    </div>
                    <div class="card-rounds-panel" id="cardRoundsPanel_${index}" style="display: none;">
                        ${renderSeasonFields(index, match)}
                        ${renderQuickAddButtons(index, match)}
                        <div class="rounds-list">
                            ${renderRoundsList(match, index)}
                        </div>
                    </div>
                </div>
                <div class="match-card-actions">
                    <button class="row-action-btn delete-btn" onclick="deleteMatch(${index})">Delete</button>
                </div>
            </div>
        `;
    }).join('');
    
    // Restore open card rounds panel state after re-rendering
    openCardPanels.forEach(index => {
        const panel = document.getElementById(`cardRoundsPanel_${index}`);
        if (panel) panel.style.display = 'block';
    });
}

// Toggle rounds panel visibility (table view)
function toggleRoundsPanel(matchIndex) {
    const panel = document.getElementById(`roundsPanel_${matchIndex}`);
    if (panel) {
        panel.style.display = panel.style.display === 'none' ? 'table-row' : 'none';
    }
}

// Toggle rounds panel visibility (card view)
function toggleCardRounds(matchIndex) {
    const panel = document.getElementById(`cardRoundsPanel_${matchIndex}`);
    if (panel) {
        panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    }
}

// Toggle analysis panel visibility
function toggleAnalysisPanel(panelId) {
    const panel = document.getElementById(panelId);
    if (!panel) return;
    
    const content = panel.querySelector('.analysis-content');
    const icon = panel.querySelector('.analysis-toggle-icon');
    
    if (content && icon) {
        const isCollapsed = panel.classList.contains('collapsed');
        
        if (isCollapsed) {
            // Expand
            panel.classList.remove('collapsed');
            content.style.display = 'block';
            icon.textContent = '▼';
        } else {
            // Collapse
            panel.classList.add('collapsed');
            content.style.display = 'none';
            icon.textContent = '▶';
        }
    }
}

// Switch between analysis tabs
function switchAnalysisTab(event, panelId, tabName) {
    event.stopPropagation();
    
    const panel = document.getElementById(panelId);
    if (!panel) return;
    
    // Remove active class from all tabs in this panel
    const tabs = panel.querySelectorAll('.analysis-tab');
    tabs.forEach(tab => tab.classList.remove('active'));
    
    // Hide all tab contents in this panel
    const tabContents = panel.querySelectorAll('.analysis-tab-content');
    tabContents.forEach(content => {
        content.style.display = 'none';
        content.classList.remove('active');
    });
    
    // Activate the clicked tab
    event.target.classList.add('active');
    
    // Show the corresponding tab content
    const targetContent = document.getElementById(`${panelId}_${tabName}`);
    if (targetContent) {
        targetContent.style.display = 'block';
        targetContent.classList.add('active');
    }
}

function getParticipantsForMatch(match) {
    if (!match || !state.seasonData) return null;
    const seasonId = match.seasonId || getLatestSeasonId();
    const season = state.seasonData?.seasons?.[seasonId];
    if (!season) return null;
    
    if (match.matchType === 'season' && match.tier) {
        const tierStr = String(match.tier);
        if (season.league_tables?.[tierStr]) {
            return {
                title: `Tier ${tierStr} Participants`,
                beys: season.league_tables[tierStr].map(e => e.bey)
            };
        }
        if (season.tiers?.[tierStr]?.beys) {
            return {
                title: `Tier ${tierStr} Participants`,
                beys: season.tiers[tierStr].beys
            };
        }
    } else if (match.matchType === 'challenge_group' && match.tier) {
        const groupKey = String(match.tier).toUpperCase();
        const cl = season.challenge_league;
        if (cl?.groups?.[groupKey]) {
            return {
                title: `Group ${groupKey} Participants`,
                beys: cl.groups[groupKey].map(item => (typeof item === 'string' ? item : item.bey))
            };
        }
        if (cl?.group_tables?.[groupKey]) {
            return {
                title: `Group ${groupKey} Participants`,
                beys: cl.group_tables[groupKey].map(e => e.bey)
            };
        }
    } else if (match.matchType === 'challenge_final') {
        const cl = season.challenge_league;
        if (cl?.final_stage && cl.final_stage.length > 0) {
            return {
                title: `Challenge Finalists`,
                beys: cl.final_stage.map(item => (typeof item === 'string' ? item : item.bey))
            };
        }
        if (cl?.group_qualifiers && cl.group_qualifiers.length > 0) {
            return {
                title: `Challenge Finalists`,
                beys: cl.group_qualifiers
            };
        }
    }
    return null;
}

function renderBeySelect(selectedBey, matchIndex, player) {
    const escapedSelectedBey = escapeHtml(selectedBey);
    const match = state.matches[matchIndex] || {};
    const groupInfo = getParticipantsForMatch(match);
    
    // Sort beyblades alphabetically for quick entry
    const sortedBeyblades = [...state.beyblades].sort((a, b) => a.name.localeCompare(b.name));
    
    let optionsHtml = '';
    if (groupInfo && Array.isArray(groupInfo.beys) && groupInfo.beys.length > 0) {
        const groupSet = new Set(groupInfo.beys);
        const groupBeys = sortedBeyblades.filter(b => groupSet.has(b.name));
        const otherBeys = sortedBeyblades.filter(b => !groupSet.has(b.name));
        
        const groupOptions = groupBeys.map(bey => {
            const escapedName = escapeHtml(bey.name);
            return `<option value="${escapedName}" ${bey.name === selectedBey ? 'selected' : ''}>${escapedName}</option>`;
        }).join('');
        
        const otherOptions = otherBeys.map(bey => {
            const escapedName = escapeHtml(bey.name);
            return `<option value="${escapedName}" ${bey.name === selectedBey ? 'selected' : ''}>${escapedName}</option>`;
        }).join('');
        
        optionsHtml = `
            <optgroup label="${escapeHtml(groupInfo.title)}">
                ${groupOptions}
            </optgroup>
            <optgroup label="All Other Beys">
                ${otherOptions}
            </optgroup>
        `;
    } else {
        optionsHtml = sortedBeyblades.map(bey => {
            const escapedName = escapeHtml(bey.name);
            return `<option value="${escapedName}" ${bey.name === selectedBey ? 'selected' : ''}>${escapedName}</option>`;
        }).join('');
    }
    
    return `
        <select class="bey-select ${selectedBey ? 'has-value' : ''}" 
                onchange="updateBey(${matchIndex}, '${escapeHtml(player)}', this.value)"
                data-match="${matchIndex}" 
                data-player="${escapeHtml(player)}">
            <option value="">Select Bey...</option>
            ${optionsHtml}
        </select>
    `;
}

function renderArenaSelect(selectedArena, matchIndex) {
    return `
        <select class="arena-select has-value" 
                onchange="updateArena(${matchIndex}, this.value)"
                data-match="${matchIndex}">
            <option value="Xtreme" ${selectedArena === 'Xtreme' ? 'selected' : ''}>Xtreme</option>
            <option value="DropAttack" ${selectedArena === 'DropAttack' ? 'selected' : ''}>Drop Attack</option>
            <option value="DoubleXtreme" ${selectedArena === 'DoubleXtreme' ? 'selected' : ''}>Double Xtreme</option>
        </select>
    `;
}

function renderWinnerIndicator(match) {
    if (!match.winner) {
        return '<span class="winner-indicator winner-none">—</span>';
    }
    
    if (match.winner === 'draw') {
        return '<span class="winner-indicator winner-draw">Draw</span>';
    }
    
    const winnerName = match.winner === 'A' ? (match.beyA || 'A') : (match.beyB || 'B');
    const winnerClass = match.winner === 'A' ? 'winner-a' : 'winner-b';
    
    // Truncate long names
    const displayName = winnerName.length > 12 ? winnerName.substring(0, 10) + '…' : winnerName;
    
    return `<span class="winner-indicator ${winnerClass}" title="${escapeHtml(winnerName)}">${escapeHtml(displayName)}</span>`;
}

// ============================================
// STATUS BAR
// ============================================
function updateStatusBar() {
    if (typeof updatePlacementPanel === 'function') updatePlacementPanel();
    const total = state.matches.length;
    const completed = state.matches.filter(m => m.winner && m.beyA && m.beyB).length;
    const incomplete = total - completed;
    
    document.getElementById('totalMatchesCount').textContent = total;
    document.getElementById('completedMatchesCount').textContent = completed;
    document.getElementById('incompleteMatchesCount').textContent = incomplete;
}

function showAutoSaveStatus() {
    const icon = document.getElementById('autoSaveIcon');
    const text = document.getElementById('autoSaveStatus');
    
    if (icon) icon.innerHTML = '<i class="ic ic-check" aria-hidden="true"></i>';
    if (text) text.textContent = 'Saved';
    
    setTimeout(() => {
        if (icon) icon.innerHTML = '<i class="ic ic-save" aria-hidden="true"></i>';
        if (text) text.textContent = 'Auto-saved';
    }, 1500);
}

// ============================================
// KEYBOARD SHORTCUTS
// ============================================
function toggleShortcutsLegend() {
    const legend = document.getElementById('shortcutsLegend');
    if (legend) {
        legend.classList.toggle('collapsed');
    }
}

// ============================================
// TOAST NOTIFICATIONS
// ============================================
function showToast(message, type = 'success') {
    let container = document.querySelector('.toast-container');
    if (!container) {
        container = document.createElement('div');
        container.className = 'toast-container';
        document.body.appendChild(container);
    }
    
    const icons = {
        success: '✓',
        error: '✗',
        warning: '⚠'
    };
    
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<span>${icons[type] || ''}</span> ${message}`;
    
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(100%)';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// ============================================
// VALIDATION
// ============================================
function validateMatches() {
    const warnings = [];
    
    state.matches.forEach((match, index) => {
        // Check for ties
        if (match.scoreA === match.scoreB && match.scoreA > 0) {
            warnings.push(`Match ${match.matchNumber}: Tie detected (${match.scoreA}-${match.scoreB})`);
        }
        
        // Check for 0-0
        if (match.scoreA === 0 && match.scoreB === 0 && (match.beyA || match.beyB)) {
            warnings.push(`Match ${match.matchNumber}: No scores entered`);
        }
        
        // Check for missing beys
        if ((match.scoreA > 0 || match.scoreB > 0) && (!match.beyA || !match.beyB)) {
            warnings.push(`Match ${match.matchNumber}: Missing Bey selection`);
        }
        
        // Check for unusual scores (e.g., 10-0)
        if (Math.abs(match.scoreA - match.scoreB) >= 10 && (match.scoreA >= 10 || match.scoreB >= 10)) {
            warnings.push(`Match ${match.matchNumber}: Unusual score (${match.scoreA}-${match.scoreB})`);
        }
    });
    
    if (warnings.length > 0) {
        console.warn('Match validation warnings:', warnings);
    }
    
    return warnings;
}

// ============================================
// SEASON TIER LEADERBOARD FUNCTIONS
// ============================================

/**
 * Calculate season tier and challenge league standings from current matches
 */
function calculateSeasonTierStandings() {
    if (!state.seasonData) {
        return { seasonId: 'S4', tiers: {}, challengeGroups: {}, challengeFinals: {} };
    }
    
    const currentSeasonId = getLatestSeasonId();
    const currentSeason = state.seasonData.seasons?.[currentSeasonId];
    if (!currentSeason) {
        return { seasonId: currentSeasonId, tiers: {}, challengeGroups: {}, challengeFinals: {} };
    }
    
    const result = {
        seasonId: currentSeasonId,
        tiers: {},
        challengeGroups: {},
        challengeFinals: {}
    };
    
    // 1. Initialize Regular Tiers
    if (currentSeason.league_tables) {
        for (const tierNum in currentSeason.league_tables) {
            const tier = parseInt(tierNum);
            result.tiers[tier] = {};
            currentSeason.league_tables[tierNum].forEach(entry => {
                result.tiers[tier][entry.bey] = {
                    bey: entry.bey,
                    tier: tier,
                    matches: entry.matches || 0,
                    wins: entry.wins || 0,
                    losses: entry.losses || 0,
                    seasonPoints: entry.season_points || 0,
                    pointsFor: entry.points_for || 0,
                    pointsAgainst: entry.points_against || 0,
                    pointDiff: entry.point_diff || 0,
                    elo: entry.elo || state.baselineElos[entry.bey] || 1000
                };
            });
            // Expose on top-level result for backward compatibility
            result[tier] = result.tiers[tier];
        }
    }
    
    // 2. Initialize Challenge League Groups
    const cl = currentSeason.challenge_league;
    if (cl) {
        const groups = cl.groups || {};
        ['A', 'B', 'C', 'D'].forEach(groupKey => {
            result.challengeGroups[groupKey] = {};
            if (cl.group_tables && cl.group_tables[groupKey]) {
                cl.group_tables[groupKey].forEach(entry => {
                    result.challengeGroups[groupKey][entry.bey] = {
                        bey: entry.bey,
                        group: groupKey,
                        matches: entry.matches || 0,
                        wins: entry.wins || 0,
                        losses: entry.losses || 0,
                        seasonPoints: entry.season_points || 0,
                        pointsFor: entry.points_for || 0,
                        pointsAgainst: entry.points_against || 0,
                        pointDiff: entry.point_diff || 0,
                        elo: entry.elo || state.baselineElos[entry.bey] || 1000
                    };
                });
            } else if (groups[groupKey]) {
                groups[groupKey].forEach(item => {
                    const beyName = typeof item === 'string' ? item : item.bey;
                    const elo = (typeof item === 'object' && item.elo) ? item.elo : (state.baselineElos[beyName] || 1000);
                    result.challengeGroups[groupKey][beyName] = {
                        bey: beyName,
                        group: groupKey,
                        matches: 0,
                        wins: 0,
                        losses: 0,
                        seasonPoints: 0,
                        pointsFor: 0,
                        pointsAgainst: 0,
                        pointDiff: 0,
                        elo: elo
                    };
                });
            }
        });
        
        // 3. Initialize Challenge League Final Stage
        if (cl.final_swiss && cl.final_swiss.length > 0) {
            cl.final_swiss.forEach(entry => {
                result.challengeFinals[entry.bey] = {
                    bey: entry.bey,
                    matches: entry.matches || 0,
                    wins: entry.wins || 0,
                    losses: entry.losses || 0,
                    seasonPoints: entry.season_points || 0,
                    pointsFor: entry.points_for || 0,
                    pointsAgainst: entry.points_against || 0,
                    pointDiff: entry.point_diff || 0,
                    elo: entry.elo || state.baselineElos[entry.bey] || 1000
                };
            });
        }
    }
    
    // Process matches
    const validMatches = state.matches.filter(m =>
        m.beyA && m.beyB &&
        m.scoreA !== '' && m.scoreB !== '' &&
        (!m.seasonId || m.seasonId === currentSeasonId)
    );
    
    validMatches.forEach(match => {
        const scoreA = parseInt(match.scoreA) || 0;
        const scoreB = parseInt(match.scoreB) || 0;
        const mType = match.matchType;
        
        let targetTable = null;
        let beyKeyA = match.beyA;
        let beyKeyB = match.beyB;
        
        if (mType === 'season') {
            let matchTier = null;
            if (match.tier) {
                matchTier = parseInt(match.tier);
            } else {
                for (const t in result.tiers) {
                    if (result.tiers[t][beyKeyA] || result.tiers[t][beyKeyB]) {
                        matchTier = parseInt(t);
                        break;
                    }
                }
            }
            if (matchTier && result.tiers[matchTier]) {
                targetTable = result.tiers[matchTier];
            }
        } else if (mType === 'challenge_group') {
            const groupKey = (match.tier || '').toUpperCase();
            if (groupKey && result.challengeGroups[groupKey]) {
                targetTable = result.challengeGroups[groupKey];
            } else {
                for (const g in result.challengeGroups) {
                    if (result.challengeGroups[g][beyKeyA] || result.challengeGroups[g][beyKeyB]) {
                        targetTable = result.challengeGroups[g];
                        break;
                    }
                }
            }
        } else if (mType === 'challenge_final') {
            targetTable = result.challengeFinals;
        }
        
        if (!targetTable) return;
        
        if (!targetTable[beyKeyA]) {
            targetTable[beyKeyA] = {
                bey: beyKeyA,
                matches: 0,
                wins: 0,
                losses: 0,
                seasonPoints: 0,
                pointsFor: 0,
                pointsAgainst: 0,
                pointDiff: 0,
                h2h: {},
                elo: state.baselineElos[beyKeyA] || 1000
            };
        }
        if (!targetTable[beyKeyB]) {
            targetTable[beyKeyB] = {
                bey: beyKeyB,
                matches: 0,
                wins: 0,
                losses: 0,
                seasonPoints: 0,
                pointsFor: 0,
                pointsAgainst: 0,
                pointDiff: 0,
                h2h: {},
                elo: state.baselineElos[beyKeyB] || 1000
            };
        }
        
        const statA = targetTable[beyKeyA];
        const statB = targetTable[beyKeyB];
        
        statA.h2h = statA.h2h || {};
        statB.h2h = statB.h2h || {};
        statA.matches++;
        statB.matches++;
        statA.pointsFor += scoreA;
        statA.pointsAgainst += scoreB;
        statB.pointsFor += scoreB;
        statB.pointsAgainst += scoreA;
        statA.pointDiff = statA.pointsFor - statA.pointsAgainst;
        statB.pointDiff = statB.pointsFor - statB.pointsAgainst;
        
        if (scoreA > scoreB) {
            const spA = (scoreA >= 4 && scoreB === 0) ? 4 : 3;
            statA.h2h[beyKeyB] = (statA.h2h[beyKeyB] || 0) + spA;
            statB.h2h[beyKeyA] = statB.h2h[beyKeyA] || 0;
            statA.wins++;
            statB.losses++;
            statA.seasonPoints += spA;
        } else if (scoreB > scoreA) {
            const spB = (scoreB >= 4 && scoreA === 0) ? 4 : 3;
            statB.h2h[beyKeyA] = (statB.h2h[beyKeyA] || 0) + spB;
            statA.h2h[beyKeyB] = statA.h2h[beyKeyB] || 0;
            statB.wins++;
            statA.losses++;
            statB.seasonPoints += spB;
        }
    });
    
    return result;
}

/**
 * Sort tier standings according to season rules.
 * With options.headToHead (regular tiers of Season 4+): season points, head-to-head
 * among the tied Beys, point difference, points scored, ELO.
 * Otherwise (older seasons, Challenge League tables): season points, point
 * difference, points scored, ELO.
 */
function sortTierStandings(standings, options = {}) {
    if (!standings) return [];
    const entries = Object.values(standings);
    const byPlainRules = (a, b) => (
        (b.pointDiff - a.pointDiff) ||
        (b.pointsFor - a.pointsFor) ||
        ((b.elo || 1000) - (a.elo || 1000))
    );
    if (!options.headToHead) {
        return entries.sort((a, b) => (b.seasonPoints - a.seasonPoints) || byPlainRules(a, b));
    }
    entries.sort((a, b) => b.seasonPoints - a.seasonPoints);
    const result = [];
    let i = 0;
    while (i < entries.length) {
        let j = i;
        while (j < entries.length && entries[j].seasonPoints === entries[i].seasonPoints) j++;
        const group = entries.slice(i, j);
        if (group.length > 1) {
            const names = new Set(group.map(e => e.bey));
            const mini = new Map(group.map(e => [
                e.bey,
                Object.entries(e.h2h || {})
                    .filter(([opp]) => names.has(opp))
                    .reduce((sum, [, pts]) => sum + pts, 0)
            ]));
            group.sort((a, b) => (mini.get(b.bey) - mini.get(a.bey)) || byPlainRules(a, b));
        }
        result.push(...group);
        i = j;
    }
    return result;
}


// Export for Node.js unit testing environments
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        state,
        setSeasonData: (d) => { state.seasonData = d; },
        setMatches: (m) => { state.matches = m; },
        getLatestSeasonId,
        getSeasonFormat,
        calculateScoresFromRounds,
        determineWinner,
        calculateSeasonTierStandings,
        sortTierStandings,
        getParticipantsForMatch
    };
}
