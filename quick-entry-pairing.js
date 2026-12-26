// ==========================================
// quick-entry module: Participant selection and Swiss/random/recommended pairings
// Classic script: shares the global scope of quick-entry.js (load order in quick-entry.html).
// ==========================================

// ============================================
// SWISS PAIRING
// ============================================
function handleParticipantSearch(e) {
    const query = e.target.value.toLowerCase();
    const dropdown = document.getElementById('participantDropdown');
    if (!dropdown) return;
    
    if (query.length === 0 && e.type !== 'focus') {
        dropdown.classList.remove('active');
        return;
    }
    
    const filtered = state.beyblades.filter(bey => 
        bey.name.toLowerCase().includes(query) &&
        !state.participants.includes(bey.name)
    ).slice(0, 10);
    
    if (filtered.length === 0) {
        dropdown.innerHTML = '<div class="participant-option" style="color: var(--text-light)">No matches found</div>';
    } else {
        dropdown.innerHTML = filtered.map(bey => {
            const escapedName = escapeHtml(bey.name);
            return `
            <div class="participant-option" onclick="addParticipant('${escapedName}')">
                <span>${escapedName}</span>
                <span class="elo-badge">${bey.elo} ELO</span>
            </div>
        `}).join('');
    }
    
    dropdown.classList.add('active');
}

function addParticipant(name) {
    if (!state.participants.includes(name)) {
        state.participants.push(name);
        saveToStorage();
        renderSelectedParticipants();
    }
    
    const search = document.getElementById('participantSearch');
    const dropdown = document.getElementById('participantDropdown');
    if (search) search.value = '';
    if (dropdown) dropdown.classList.remove('active');
}

function removeParticipant(name) {
    state.participants = state.participants.filter(p => p !== name);
    saveToStorage();
    renderSelectedParticipants();
}

function renderSelectedParticipants() {
    const container = document.getElementById('selectedParticipants');
    if (!container) return;
    
    if (state.participants.length === 0) {
        container.innerHTML = '<span style="color: var(--text-light); font-size: 0.875rem;">No participants selected</span>';
        return;
    }
    
    container.innerHTML = state.participants.map(name => {
        const escapedName = escapeHtml(name);
        return `
        <div class="participant-chip">
            <span>${escapedName}</span>
            <button class="remove-participant" onclick="removeParticipant('${escapedName}')" aria-label="Remove ${escapedName}">×</button>
        </div>
    `}).join('');
}

function generateSwissPairings() {
    if (state.participants.length < 2) {
        showToast('Need at least 2 participants', 'error');
        return;
    }
    
    // Sort participants by ELO
    const sortedParticipants = [...state.participants].sort((a, b) => {
        const beyA = state.beyblades.find(bey => bey.name === a);
        const beyB = state.beyblades.find(bey => bey.name === b);
        return (beyB?.elo || 1000) - (beyA?.elo || 1000);
    });
    
    const defaultMatchType = state.tournament.matchType || DEFAULT_MATCH_TYPE;
    const defaultSeasonId = state.tournament.seasonId || (defaultMatchType !== 'exhibition' ? getLatestSeasonId() : '');
    const defaultTier = state.tournament.tier || '';
    const defaultMatchday = state.tournament.round || '';
    const defaultArena = state.tournament.arena || 'Xtreme';

    // Swiss pairing: pair adjacent players
    state.matches = [];
    for (let i = 0; i < sortedParticipants.length - 1; i += 2) {
        state.matches.push({
            id: generateUniqueId(),
            matchNumber: state.matches.length + 1,
            beyA: sortedParticipants[i],
            beyB: sortedParticipants[i + 1],
            rounds: [],
            scoreA: 0,
            scoreB: 0,
            winner: null,
            timestamp: null,
            matchType: defaultMatchType,
            seasonId: defaultSeasonId,
            tier: defaultTier,
            matchday: defaultMatchday,
            arena: defaultArena
        });
    }
    
    // Handle odd participant (bye)
    if (sortedParticipants.length % 2 === 1) {
        showToast(`${escapeHtml(sortedParticipants[sortedParticipants.length - 1])} gets a bye`, 'warning');
    }
    
    saveToStorage();
    renderMatches();
    updateStatusBar();
    showToast(`Generated ${state.matches.length} Swiss pairings`, 'success');
}

function generateRandomPairings() {
    if (state.participants.length < 2) {
        showToast('Need at least 2 participants', 'error');
        return;
    }
    
    // Shuffle participants using Fisher-Yates algorithm
    const shuffled = shuffleArray(state.participants);
    
    const defaultMatchType = state.tournament.matchType || DEFAULT_MATCH_TYPE;
    const defaultSeasonId = state.tournament.seasonId || (defaultMatchType !== 'exhibition' ? getLatestSeasonId() : '');
    const defaultTier = state.tournament.tier || '';
    const defaultMatchday = state.tournament.round || '';
    const defaultArena = state.tournament.arena || 'Xtreme';

    // Create pairings
    state.matches = [];
    for (let i = 0; i < shuffled.length - 1; i += 2) {
        state.matches.push({
            id: generateUniqueId(),
            matchNumber: state.matches.length + 1,
            beyA: shuffled[i],
            beyB: shuffled[i + 1],
            rounds: [],
            scoreA: 0,
            scoreB: 0,
            winner: null,
            timestamp: null,
            matchType: defaultMatchType,
            seasonId: defaultSeasonId,
            tier: defaultTier,
            matchday: defaultMatchday,
            arena: defaultArena
        });
    }
    
    if (shuffled.length % 2 === 1) {
        showToast(`${escapeHtml(shuffled[shuffled.length - 1])} gets a bye`, 'warning');
    }
    
    saveToStorage();
    renderMatches();
    updateStatusBar();
    showToast(`Generated ${state.matches.length} random pairings`, 'success');
}

function generateRecommendedPairings() {
    if (state.recommendedMatches.length === 0) {
        showToast('No recommended matches available', 'error');
        return;
    }
    
    // Get the top N recommended matches that haven't been played yet
    const count = parseInt(document.getElementById('matchCount')?.value) || 8;
    
    // Warn if fewer recommendations than requested
    if (state.recommendedMatches.length < count) {
        showToast(`Only ${state.recommendedMatches.length} recommendations available (requested ${count})`, 'warning');
    }
    
    const topRecommendations = state.recommendedMatches.slice(0, count);
    
    // Create matches from recommendations
    state.matches = [];
    topRecommendations.forEach((rec, i) => {
        state.matches.push({
            id: generateUniqueId(),
            matchNumber: i + 1,
            beyA: rec.bey_a,
            beyB: rec.bey_b,
            rounds: [],
            scoreA: 0,
            scoreB: 0,
            winner: null,
            timestamp: null,
            recommendation: {
                category: rec.category,
                infoValue: rec.info_value,
                explanation: rec.explanation
            }
        });
    });
    
    saveToStorage();
    renderMatches();
    updateStatusBar();
    showToast(`Generated ${state.matches.length} recommended pairings`, 'success');
}
