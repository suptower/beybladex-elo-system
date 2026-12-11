// ==========================================
// quick-entry module: Live Elo tracking and live leaderboard
// Classic script: shares the global scope of quick-entry.js (load order in quick-entry.html).
// ==========================================

// ============================================
// LIVE ELO TRACKING
// ============================================

/**
 * Initialize live ELO ratings from baseline
 * @param {boolean} forceReset - Force reset even if live ELOs exist
 */
function initializeLiveElos(forceReset = false) {
    // If we have saved live ELOs and they're not empty, we're resuming (unless forced reset)
    if (!forceReset && Object.keys(state.liveElos).length > 0) {
        console.log('Resuming live tournament with existing ELOs');
        return;
    }
    
    // Otherwise, initialize from baseline
    state.liveElos = { ...state.baselineElos };
    state.liveStats = {};
    state.liveEloHistory = [];
    
    // Initialize stats for all beyblades
    for (const beyName in state.baselineElos) {
        state.liveStats[beyName] = newLiveStats(beyName);
    }
    
    // Generate baseline leaderboard to capture initial positions
    const baselineLeaderboard = generateLeaderboard(
        state.liveElos,
        state.liveStats,
        null  // No previous positions for baseline
    );
    
    // Set previousPositions to baseline positions so first match shows deltas
    state.previousPositions = getPositionMap(baselineLeaderboard);
    
    console.log('Initialized live ELO tracking with baseline values');
}

/**
 * Reset live tournament to baseline
 */
function resetLiveTournament() {
    const confirmed = confirm('Reset live tournament? This will clear all live ELO changes and match results.');
    if (!confirmed) return;
    
    state.liveElos = { ...state.baselineElos };
    state.liveStats = {};
    state.liveLeaderboard = [];
    state.liveEloHistory = [];
    
    // Initialize stats
    for (const beyName in state.baselineElos) {
        state.liveStats[beyName] = newLiveStats(beyName);
    }
    
    // Generate baseline leaderboard to capture initial positions
    const baselineLeaderboard = generateLeaderboard(
        state.liveElos,
        state.liveStats,
        null  // No previous positions for baseline
    );
    
    // Set previousPositions to baseline positions so first match shows deltas
    state.previousPositions = getPositionMap(baselineLeaderboard);
    
    // Clear matches
    state.matches = [];
    
    saveToStorage();
    updateLiveLeaderboard();
    renderMatches();
    updateStatusBar();
    
    showToast('Live tournament reset successfully', 'success');
}

/**
 * Process a match and update live ELO ratings
 */
function processMatchForLiveElo(match) {
    if (!state.liveMode) return;
    if (!match.beyA || !match.beyB) return;
    if (match.scoreA === '' || match.scoreB === '') return;
    
    const scoreA = parseInt(match.scoreA) || 0;
    const scoreB = parseInt(match.scoreB) || 0;
    
    // Ensure both beys have ELO ratings
    if (!state.liveElos[match.beyA]) {
        state.liveElos[match.beyA] = state.baselineElos[match.beyA] || ELO_START;
    }
    if (!state.liveElos[match.beyB]) {
        state.liveElos[match.beyB] = state.baselineElos[match.beyB] || ELO_START;
    }
    
    // Ensure both beys have stats
    if (!state.liveStats[match.beyA]) {
        state.liveStats[match.beyA] = newLiveStats(match.beyA);
    }
    if (!state.liveStats[match.beyB]) {
        state.liveStats[match.beyB] = newLiveStats(match.beyB);
    }
    
    // Use the elo-calculator.js functions
    const result = updateElo(
        match.beyA,
        match.beyB,
        scoreA,
        scoreB,
        state.liveElos,
        state.liveStats,
        undefined, // target: inferred from the score (Race to 4 / Race to 7)
        getPriorMatchesMap()
    );
    
    // Store in history
    state.liveEloHistory.push({
        matchId: match.id,
        timestamp: Date.now(),
        ...result
    });
    
    return result;
}

/**
 * Recalculate all live ELOs from scratch
 */
function recalculateAllLiveElos() {
    // Reset to baseline
    state.liveElos = { ...state.baselineElos };
    state.liveStats = {};
    state.liveEloHistory = [];
    
    // Initialize stats for all beyblades
    for (const beyName in state.baselineElos) {
        state.liveStats[beyName] = newLiveStats(beyName);
    }
    
    // Process all completed matches in order
    const completedMatches = state.matches.filter(m => 
        m.beyA && m.beyB && m.scoreA !== '' && m.scoreB !== ''
    );
    
    completedMatches.forEach(match => {
        processMatchForLiveElo(match);
    });
    
    console.log('Recalculated all live ELOs:', state.liveElos);
}

/**
 * Update the live leaderboard display
 * @param {boolean} savePositions - Whether to save current positions as the new baseline for future delta calculations.
 *                                   Set to true for match-level operations (add/delete/reset) but false for incremental round additions.
 */
function updateLiveLeaderboard(savePositions = false) {
    if (!state.liveMode) {
        document.getElementById('liveLeaderboardPanel')?.classList.add('collapsed');
        return;
    }
    
    // Capture current positions BEFORE generating new leaderboard
    // This ensures we can show position deltas from the previous state
    const oldPositions = state.previousPositions || {};
    
    // Generate NEW leaderboard with OLD positions for delta calculation
    state.liveLeaderboard = generateLeaderboard(
        state.liveElos,
        state.liveStats,
        oldPositions
    );
    
    // Only update previous positions when explicitly requested
    // This prevents position deltas from being reset during incremental round additions
    if (savePositions) {
        state.previousPositions = getPositionMap(state.liveLeaderboard);
    }
    
    // Render the leaderboard
    renderLiveLeaderboard();
    
    // Save state
    saveToStorage();
}

/**
 * Render the live leaderboard table
 */
function renderLiveLeaderboard() {
    const tbody = document.getElementById('liveLeaderboardBody');
    if (!tbody) return;
    
    const leaderboard = state.liveLeaderboard;
    
    if (leaderboard.length === 0) {
        tbody.innerHTML = `
            <tr class="empty-state">
                <td colspan="7">No beys loaded. Please check if leaderboard.csv is available.</td>
            </tr>
        `;
        return;
    }
    
    // Always show all beys in the leaderboard
    tbody.innerHTML = leaderboard.map(entry => {
        const baselineElo = state.baselineElos[entry.bey] || ELO_START;
        const eloDelta = entry.elo - baselineElo;
        
        // Rank badge for top 3
        let rankDisplay;
        if (entry.position <= 3) {
            rankDisplay = `<span class="rank-badge rank-${entry.position}">${entry.position}</span>`;
        } else {
            rankDisplay = entry.position;
        }
        
        // Position delta
        let positionDeltaDisplay = '';
        if (entry.positionDelta > 0) {
            positionDeltaDisplay = `<span class="position-delta up">
                <span class="position-delta-icon"><span class="trend-ic up" aria-hidden="true"></span></span>${entry.positionDelta}
            </span>`;
        } else if (entry.positionDelta < 0) {
            positionDeltaDisplay = `<span class="position-delta down">
                <span class="position-delta-icon"><span class="trend-ic down" aria-hidden="true"></span></span>${Math.abs(entry.positionDelta)}
            </span>`;
        } else {
            positionDeltaDisplay = `<span class="position-delta neutral">—</span>`;
        }
        
        // ELO change
        let eloChangeDisplay;
        const roundedEloDelta = Math.round(eloDelta);
        if (roundedEloDelta > 0) {
            eloChangeDisplay = `<span class="elo-change positive">+${roundedEloDelta}</span>`;
        } else if (roundedEloDelta < 0) {
            eloChangeDisplay = `<span class="elo-change negative">${roundedEloDelta}</span>`;
        } else {
            eloChangeDisplay = `<span class="elo-change neutral">—</span>`;
        }
        
        // Record
        const recordDisplay = `<span class="record-display">
            <span class="record-wins">${entry.wins}</span>-<span class="record-losses">${entry.losses}</span>
        </span>`;
        
        // Winrate
        const winratePercent = (entry.winrate * 100).toFixed(0);
        let winrateClass = 'winrate-medium';
        if (entry.winrate >= 0.6) winrateClass = 'winrate-high';
        else if (entry.winrate < 0.4) winrateClass = 'winrate-low';
        
        const winrateDisplay = `<span class="winrate-display ${winrateClass}">${winratePercent}%</span>`;
        
        return `
            <tr class="leaderboard-row" data-bey="${escapeHtml(entry.bey)}">
                <td class="col-rank">${rankDisplay}</td>
                <td class="col-delta">${positionDeltaDisplay}</td>
                <td class="col-bey">${escapeHtml(entry.bey)}</td>
                <td class="col-elo">${Math.round(entry.elo)}</td>
                <td class="col-elo-change">${eloChangeDisplay}</td>
                <td class="col-record">${recordDisplay}</td>
                <td class="col-winrate">${winrateDisplay}</td>
            </tr>
        `;
    }).join('');
}

/**
 * Toggle live leaderboard panel
 */
function toggleLiveLeaderboard() {
    const panel = document.getElementById('liveLeaderboardPanel');
    if (panel) {
        panel.classList.toggle('collapsed');
    }
}

/**
 * Toggle live mode on/off
 */
function toggleLiveMode() {
    state.liveMode = !state.liveMode;
    saveToStorage();
    
    if (state.liveMode) {
        recalculateAllLiveElos();
        updateLiveLeaderboard();
        updateSeasonTierLeaderboard();
        showToast('Live mode enabled', 'success');
    } else {
        showToast('Live mode disabled', 'info');
    }
}
