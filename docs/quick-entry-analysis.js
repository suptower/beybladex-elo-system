// ==========================================
// quick-entry module: Pre-match analysis panel (head-to-head, finish stats, predictions)
// Classic script: shares the global scope of quick-entry.js (load order in quick-entry.html).
// ==========================================

// ============================================
// PRE-MATCH ANALYSIS PANEL
// ============================================

/**
 * Get Bey data including ELO from state
 * @param {string} beyName - Name of the Bey
 * @returns {object|null} Bey data or null if not found
 */
function getBeyData(beyName) {
    if (!beyName) return null;
    return state.beyblades.find(bey => bey.name === beyName) || null;
}

/**
 * Find recommendation info for a matchup
 * @param {string} beyA - Name of first bey
 * @param {string} beyB - Name of second bey
 * @returns {object|null} Recommendation object or null if not found
 */
function findRecommendation(beyA, beyB) {
    if (!beyA || !beyB) return null;
    
    return state.recommendedMatches.find(rec => 
        (rec.bey_a === beyA && rec.bey_b === beyB) ||
        (rec.bey_a === beyB && rec.bey_b === beyA)
    ) || null;
}

/**
 * Render pre-match analysis panel for a match
 * @param {number} matchIndex - Index of the match
 * @param {string} idPrefix - ID prefix for the panel (default: 'analysisPanel')
 * @returns {string} HTML string for the analysis panel
 */
function renderAnalysisPanel(matchIndex, idPrefix = 'analysisPanel') {
    const match = state.matches[matchIndex];
    if (!match || !match.beyA || !match.beyB) {
        return `
            <div class="match-analysis-panel collapsed" id="${idPrefix}_${matchIndex}">
                <div class="analysis-toggle" onclick="toggleAnalysisPanel('${idPrefix}_${matchIndex}')">
                    <span class="analysis-toggle-icon">▶</span>
                    <span class="analysis-toggle-text">📊 Pre-Match Analysis</span>
                    <span class="analysis-toggle-hint">Select both Beys to see predictions</span>
                </div>
            </div>
        `;
    }
    
    const beyAData = getBeyData(match.beyA);
    const beyBData = getBeyData(match.beyB);
    
    if (!beyAData || !beyBData) {
        return `
            <div class="match-analysis-panel collapsed" id="${idPrefix}_${matchIndex}">
                <div class="analysis-toggle" onclick="toggleAnalysisPanel('${idPrefix}_${matchIndex}')">
                    <span class="analysis-toggle-icon">▶</span>
                    <span class="analysis-toggle-text">📊 Pre-Match Analysis</span>
                    <span class="analysis-toggle-hint">ELO data not available</span>
                </div>
            </div>
        `;
    }
    
    // Check if this match is a recommended match
    const recommendationInfo = match.recommendation || findRecommendation(match.beyA, match.beyB);
    
    // Use live ELOs if available and live mode is enabled, otherwise use static data
    let eloA, eloB, livePositionA, livePositionB, offlinePositionA, offlinePositionB;
    
    // Always get offline positions from CSV
    offlinePositionA = beyAData.rank || null;
    offlinePositionB = beyBData.rank || null;
    
    if (state.liveMode && state.liveElos[match.beyA] && state.liveElos[match.beyB]) {
        eloA = state.liveElos[match.beyA];
        eloB = state.liveElos[match.beyB];
        
        // Get current positions from live leaderboard
        if (state.liveLeaderboard && state.liveLeaderboard.length > 0) {
            const entryA = state.liveLeaderboard.find(entry => entry.bey === match.beyA);
            const entryB = state.liveLeaderboard.find(entry => entry.bey === match.beyB);
            livePositionA = entryA ? entryA.position : null;
            livePositionB = entryB ? entryB.position : null;
        }
    } else {
        eloA = beyAData.elo || DEFAULT_ELO;
        eloB = beyBData.elo || DEFAULT_ELO;
        livePositionA = null;
        livePositionB = null;
    }
    const eloDiff = eloA - eloB;
    
    // Calculate win probabilities
    const probA = calculateExpectedScore(eloA, eloB);
    const probB = 1 - probA;
    
    // Calculate expected ELO changes
    const eloChangeAWin = calculateEloChange(eloA, eloB, 1, match.beyA);
    const eloChangeALoss = calculateEloChange(eloA, eloB, 0, match.beyA);
    const eloChangeBWin = calculateEloChange(eloB, eloA, 1, match.beyB);
    const eloChangeBLoss = calculateEloChange(eloB, eloA, 0, match.beyB);
    
    // Get head-to-head record
    const h2h = getHeadToHead(match.beyA, match.beyB);
    
    // Get predicted score
    const predictedScore = calculatePredictedScore(probA);
    
    // Get likely finish types
    const finishA = getMostLikelyFinish(match.beyA);
    const finishB = getMostLikelyFinish(match.beyB);
    const finishStatsA = getFinishTypeStats(match.beyA);
    const finishStatsB = getFinishTypeStats(match.beyB);
    
    // Determine favored status
    let favoredText = '';
    if (Math.abs(eloDiff) < 50) {
        favoredText = '<span class="favored-even">Even Match</span>';
    } else if (eloDiff > 0) {
        favoredText = `<span class="favored-a">${escapeHtml(match.beyA)} Favored</span>`;
    } else {
        favoredText = `<span class="favored-b">${escapeHtml(match.beyB)} Favored</span>`;
    }
    
    // Build head-to-head display
    let h2hDisplay = '';
    if (h2h.matches.length > 0) {
        h2hDisplay = `
            <div class="analysis-section head-to-head">
                <div class="h2h-label">Head-to-Head Record</div>
                <div class="h2h-record">
                    <span class="h2h-stat">
                        <span class="h2h-bey">${escapeHtml(match.beyA)}</span>
                        <span class="h2h-wins">${h2h.winsA}W</span>
                    </span>
                    <span class="h2h-separator">-</span>
                    <span class="h2h-stat">
                        <span class="h2h-wins">${h2h.winsB}W</span>
                        <span class="h2h-bey">${escapeHtml(match.beyB)}</span>
                    </span>
                </div>
                <div class="h2h-total">${h2h.matches.length} previous ${h2h.matches.length === 1 ? 'match' : 'matches'}</div>
            </div>
        `;
    }
    
    // Build finish type predictions
    const finishIcons = {
        spin: '🔄',
        burst: '💥',
        pocket: '🎯',
        extreme: '⚡'
    };
    
    let finishDisplay = '';
    if (finishStatsA.total > 0 || finishStatsB.total > 0) {
        finishDisplay = `
            <div class="analysis-section finish-predictions">
                <div class="finish-label">Most Likely Finish Types</div>
                <div class="finish-types">
                    ${finishStatsA.total > 0 ? `
                        <div class="finish-type-item">
                            <span class="finish-bey">${escapeHtml(match.beyA)}</span>
                            <span class="finish-icon">${finishIcons[finishA]} ${finishA.charAt(0).toUpperCase() + finishA.slice(1)}</span>
                            <span class="finish-percent">${((finishStatsA[finishA] / finishStatsA.total) * 100).toFixed(0)}%</span>
                        </div>
                    ` : ''}
                    ${finishStatsB.total > 0 ? `
                        <div class="finish-type-item">
                            <span class="finish-bey">${escapeHtml(match.beyB)}</span>
                            <span class="finish-icon">${finishIcons[finishB]} ${finishB.charAt(0).toUpperCase() + finishB.slice(1)}</span>
                            <span class="finish-percent">${((finishStatsB[finishB] / finishStatsB.total) * 100).toFixed(0)}%</span>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }
    
    // Build recommendation display if this match is recommended
    let recommendationDisplay = '';
    if (recommendationInfo) {
        const categoryIcons = {
            'meta_balance': '⚖️',
            'high_uncertainty': '🎲',
            'elo_clarity': '🔍',
            'low_data_exploration': '📊',
            'upset_testing': '⚡'
        };
        const categoryLabels = {
            'meta_balance': 'Meta Balance',
            'high_uncertainty': 'High Uncertainty',
            'elo_clarity': 'ELO Clarity',
            'low_data_exploration': 'Low Data Exploration',
            'upset_testing': 'Upset Testing'
        };
        
        const categoryIcon = categoryIcons[recommendationInfo.category] || '🎯';
        const categoryLabel = categoryLabels[recommendationInfo.category] || recommendationInfo.category;
        const infoValue = recommendationInfo.info_value || recommendationInfo.infoValue || 0;
        
        recommendationDisplay = `
            <div class="analysis-section recommendation-info">
                <div class="recommendation-badge">
                    ${categoryIcon} <strong>Recommended Match</strong>
                </div>
                <div class="recommendation-details">
                    <div class="recommendation-category">
                        <span class="recommendation-label">Category:</span>
                        <span class="recommendation-value">${categoryLabel}</span>
                    </div>
                    <div class="recommendation-score">
                        <span class="recommendation-label">Info Value:</span>
                        <span class="recommendation-value">${infoValue.toFixed(1)}</span>
                    </div>
                </div>
                <div class="recommendation-explanation">
                    ${escapeHtml(recommendationInfo.explanation)}
                </div>
            </div>
        `;
    }
    
    // Determine which tabs to show
    const showRecommendationTab = recommendationInfo !== null;
    const showHistoryTab = (h2hDisplay !== '' || finishDisplay !== '');
    
    return `
        <div class="match-analysis-panel collapsed" id="${idPrefix}_${matchIndex}">
            <div class="analysis-toggle" onclick="toggleAnalysisPanel('${idPrefix}_${matchIndex}')">
                <span class="analysis-toggle-icon">▶</span>
                <span class="analysis-toggle-text">📊 Pre-Match Analysis</span>
                ${favoredText}
            </div>
            
            <div class="analysis-content" style="display: none;">
                <div class="analysis-tabs">
                    <button class="analysis-tab active" onclick="switchAnalysisTab(event, '${idPrefix}_${matchIndex}', 'overview')">
                        📊 Overview
                    </button>
                    ${showHistoryTab ? `
                        <button class="analysis-tab" onclick="switchAnalysisTab(event, '${idPrefix}_${matchIndex}', 'history')">
                            📜 History
                        </button>
                    ` : ''}
                    <button class="analysis-tab" onclick="switchAnalysisTab(event, '${idPrefix}_${matchIndex}', 'whatif')">
                        🔮 What-If
                    </button>
                    ${showRecommendationTab ? `
                        <button class="analysis-tab" onclick="switchAnalysisTab(event, '${idPrefix}_${matchIndex}', 'recommendation')">
                            🎯 Recommended
                        </button>
                    ` : ''}
                </div>
                
                <div class="analysis-tab-content active" id="${idPrefix}_${matchIndex}_overview">
                    <div class="analysis-section elo-ratings">
                        <div class="elo-rating-item elo-a">
                            <span class="elo-bey-name">${escapeHtml(match.beyA)}</span>
                            ${livePositionA && offlinePositionA ? `<span class="elo-position">#${offlinePositionA} → #${livePositionA}</span>` : 
                              livePositionA ? `<span class="elo-position">#${livePositionA}</span>` :
                              offlinePositionA ? `<span class="elo-position">#${offlinePositionA}</span>` : ''}
                            <span class="elo-value">${Math.round(eloA)}</span>
                        </div>
                        <div class="elo-diff">
                            <span class="elo-diff-label">ΔELO</span>
                            <span class="elo-diff-value ${eloDiff >= 0 ? 'positive' : 'negative'}">${eloDiff >= 0 ? '+' : ''}${Math.round(eloDiff)}</span>
                        </div>
                        <div class="elo-rating-item elo-b">
                            <span class="elo-bey-name">${escapeHtml(match.beyB)}</span>
                            ${livePositionB && offlinePositionB ? `<span class="elo-position">#${offlinePositionB} → #${livePositionB}</span>` : 
                              livePositionB ? `<span class="elo-position">#${livePositionB}</span>` :
                              offlinePositionB ? `<span class="elo-position">#${offlinePositionB}</span>` : ''}
                            <span class="elo-value">${Math.round(eloB)}</span>
                        </div>
                    </div>
                    
                    <div class="analysis-section win-probability">
                        <div class="probability-label">Win Probability</div>
                        <div class="probability-bars">
                            <div class="probability-bar-container">
                                <div class="probability-bar prob-a" style="width: ${probA * 100}%">
                                    <span class="probability-text">${(probA * 100).toFixed(0)}%</span>
                                </div>
                            </div>
                            <div class="probability-bar-container">
                                <div class="probability-bar prob-b" style="width: ${probB * 100}%">
                                    <span class="probability-text">${(probB * 100).toFixed(0)}%</span>
                                </div>
                            </div>
                        </div>
                    </div>
                    
                    <div class="analysis-section predicted-score">
                        <div class="predicted-score-label">Predicted Score</div>
                        <div class="predicted-score-value">
                            <span class="score-team score-a">${predictedScore.scoreA}</span>
                            <span class="score-separator">-</span>
                            <span class="score-team score-b">${predictedScore.scoreB}</span>
                        </div>
                        <div class="predicted-score-hint">Based on ${(probA * 100).toFixed(0)}% win probability</div>
                    </div>
                </div>
                
                ${showHistoryTab ? `
                    <div class="analysis-tab-content" id="${idPrefix}_${matchIndex}_history" style="display: none;">
                        ${h2hDisplay}
                        ${finishDisplay}
                    </div>
                ` : ''}
                
                <div class="analysis-tab-content" id="${idPrefix}_${matchIndex}_whatif" style="display: none;">
                    <div class="analysis-section elo-changes">
                        <div class="elo-change-label">Expected ELO Changes</div>
                        <div class="elo-change-outcomes">
                            <div class="elo-outcome">
                                <span class="outcome-label">If ${escapeHtml(match.beyA)} wins:</span>
                                <span class="outcome-values">
                                    <span class="elo-change ${eloChangeAWin >= 0 ? 'positive' : 'negative'}">${eloChangeAWin >= 0 ? '+' : ''}${Math.round(eloChangeAWin)}</span>
                                    <span class="outcome-separator">/</span>
                                    <span class="elo-change ${eloChangeBLoss >= 0 ? 'positive' : 'negative'}">${eloChangeBLoss >= 0 ? '+' : ''}${Math.round(eloChangeBLoss)}</span>
                                </span>
                            </div>
                            <div class="elo-outcome">
                                <span class="outcome-label">If ${escapeHtml(match.beyB)} wins:</span>
                                <span class="outcome-values">
                                    <span class="elo-change ${eloChangeALoss >= 0 ? 'positive' : 'negative'}">${eloChangeALoss >= 0 ? '+' : ''}${Math.round(eloChangeALoss)}</span>
                                    <span class="outcome-separator">/</span>
                                    <span class="elo-change ${eloChangeBWin >= 0 ? 'positive' : 'negative'}">${eloChangeBWin >= 0 ? '+' : ''}${Math.round(eloChangeBWin)}</span>
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
                
                ${showRecommendationTab ? `
                    <div class="analysis-tab-content" id="${idPrefix}_${matchIndex}_recommendation" style="display: none;">
                        ${recommendationDisplay}
                    </div>
                ` : ''}
            </div>
        </div>
    `;
}

/**
 * Update analysis panel for a specific match
 * @param {number} matchIndex - Index of the match to update
 */
function updateAnalysisPanel(matchIndex) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    // Update table row analysis panel
    const panel = document.getElementById(`analysisPanel_${matchIndex}`);
    if (panel) {
        panel.outerHTML = renderAnalysisPanel(matchIndex);
    }
    
    // Update card view analysis panel
    const cardPanel = document.getElementById(`cardAnalysisPanel_${matchIndex}`);
    if (cardPanel) {
        cardPanel.outerHTML = renderAnalysisPanel(matchIndex, 'cardAnalysisPanel');
    }
}
