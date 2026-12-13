// ==========================================
// quick-entry module: Season tier leaderboard rendering
// Classic script: shares the global scope of quick-entry.js (load order in quick-entry.html).
// ==========================================

/**
 * Update the season tier leaderboard display
 */
function updateSeasonTierLeaderboard() {
    const panel = document.getElementById('seasonTierLeaderboardPanel');
    if (!panel) return;
    
    if (!state.seasonData) {
        panel.style.display = 'none';
        return;
    }
    
    panel.style.display = 'block';
    
    // Calculate standings
    state.seasonTierStandings = calculateSeasonTierStandings();
    
    // Render
    renderSeasonTierLeaderboard();
}

/**
 * Render the season tier leaderboard
 */
function renderSeasonTierLeaderboard() {
    const container = document.getElementById('seasonTiersContainer');
    if (!container) return;
    
    const standingsData = state.seasonTierStandings;
    const currentSeasonId = standingsData.seasonId || getLatestSeasonId();
    const isS4 = currentSeasonId === 'S4';
    const tierStandings = standingsData.tiers || {};
    const tiers = Object.keys(tierStandings).map(n => parseInt(n)).sort((a, b) => a - b);
    
    const clGroups = standingsData.challengeGroups || {};
    const groupKeys = Object.keys(clGroups).sort();
    const clFinals = standingsData.challengeFinals || {};
    const hasFinals = Object.keys(clFinals).length > 0;
    
    if (tiers.length === 0 && groupKeys.length === 0) {
        container.innerHTML = '<div class="empty-state-message">Enter season matches to see live tier standings!</div>';
        return;
    }
    
    let html = '';
    
    // 1. Regular Tiers
    html += `<div class="season-section-title" style="margin: 0.5rem 0; font-weight: 700; color: var(--primary, #0ea5e9);">Regular League Tiers (${escapeHtml(currentSeasonId)})</div>`;
    
    tiers.forEach(tier => {
        const standings = sortTierStandings(tierStandings[tier], {
            headToHead: (getSeasonFormat(currentSeasonId).rulesVersion || 0) >= 4
        });
        const activeStandings = standings;
        const matchCount = Math.round(activeStandings.reduce((sum, s) => sum + s.matches, 0) / 2);
        const matchesString = matchCount === 1 ? '1 match' : `${matchCount} matches`;
        
        html += `
            <div class="tier-section" data-tier="${tier}">
                <div class="tier-header" onclick="toggleTierSection('${tier}')">
                    <span class="tier-title">Tier ${tier}</span>
                    <span class="tier-subtitle">${activeStandings.length} beys • ${matchesString}</span>
                    <button class="tier-toggle">▼</button>
                </div>
                <div class="tier-content">
                    <div class="tier-table-wrapper">
                        <table class="season-tier-table">
                            <thead>
                                <tr>
                                    <th class="col-pos">Pos</th>
                                    <th class="col-bey">Bey</th>
                                    <th class="col-played">P</th>
                                    <th class="col-wins">W</th>
                                    <th class="col-losses">L</th>
                                    <th class="col-points">Pts</th>
                                    <th class="col-for">PF</th>
                                    <th class="col-against">PA</th>
                                    <th class="col-diff">+/-</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${activeStandings.map((stat, index) => {
                                    const position = index + 1;
                                    let rowClass = '';
                                    
                                    if (isS4) {
                                        if (tier === 1) {
                                            if (position === 7) rowClass = 'playoff-zone';
                                            else if (position === 8) rowClass = 'relegation-zone';
                                        } else if (tier === 2) {
                                            if (position === 1) rowClass = 'promotion-zone';
                                            else if (position === 2 || position === 6) rowClass = 'playoff-zone';
                                            else if (position >= 7) rowClass = 'relegation-zone';
                                        } else if (tier === 3) {
                                            if (position <= 2) rowClass = 'promotion-zone';
                                            else if (position === 3) rowClass = 'playoff-zone';
                                            else if (position >= 4) rowClass = 'qualification-zone';
                                        }
                                    } else {
                                        // Legacy S1 / S2 / S3 rules
                                        if (tier === 1) {
                                            if (position === 7) rowClass = 'playoff-zone';
                                            else if (position === 8) rowClass = 'relegation-zone';
                                        } else if (tier === 2) {
                                            if (position === 1) rowClass = 'promotion-zone';
                                            else if (position === 2 || position === 6) rowClass = 'playoff-zone';
                                            else if (position >= 7) rowClass = 'relegation-zone';
                                        } else if (tier === 3) {
                                            if (position <= 2) rowClass = 'promotion-zone';
                                            else if (position === 3 || position === 6) rowClass = 'playoff-zone';
                                            else if (position >= 7) rowClass = 'relegation-zone';
                                        } else if (tier === 4) {
                                            if (position <= 2) rowClass = 'promotion-zone';
                                            else if (position === 3) rowClass = 'playoff-zone';
                                            else if (position >= 5) rowClass = 'relegation-zone';
                                        }
                                    }
                                    
                                    return `
                                        <tr class="season-row ${rowClass}" data-bey="${escapeHtml(stat.bey)}">
                                            <td class="col-pos">${position}</td>
                                            <td class="col-bey">${escapeHtml(stat.bey)}</td>
                                            <td class="col-played">${stat.matches}</td>
                                            <td class="col-wins">${stat.wins}</td>
                                            <td class="col-losses">${stat.losses}</td>
                                            <td class="col-points"><strong>${stat.seasonPoints}</strong></td>
                                            <td class="col-for">${stat.pointsFor}</td>
                                            <td class="col-against">${stat.pointsAgainst}</td>
                                            <td class="col-diff ${stat.pointDiff >= 0 ? 'positive' : 'negative'}">${stat.pointDiff >= 0 ? '+' : ''}${stat.pointDiff}</td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                    <div class="tier-legend">
                        ${tier === 1 ? '' : `<span class="legend-item"><span class="legend-color promotion-color"></span>Promotion</span>`}
                        <span class="legend-item"><span class="legend-color playoff-color"></span>Playoff</span>
                        ${tier === 3 && isS4 ? `<span class="legend-item"><span class="legend-color qualification-color"></span>Qualification Pool</span>` : `<span class="legend-item"><span class="legend-color relegation-color"></span>Relegation</span>`}
                    </div>
                </div>
            </div>
        `;
    });
    
    // 2. Challenge League (Groups A, B, C, D)
    if (isS4 && groupKeys.length > 0) {
        html += `<div class="season-section-title" style="margin: 1.5rem 0 0.5rem 0; font-weight: 700; color: var(--primary, #0ea5e9);">Challenge League (Groups A–D)</div>`;
        
        groupKeys.forEach(groupKey => {
            const standings = sortTierStandings(clGroups[groupKey]);
            const activeStandings = standings;
            const matchCount = Math.round(activeStandings.reduce((sum, s) => sum + s.matches, 0) / 2);
            const matchesString = matchCount === 1 ? '1 match' : `${matchCount} matches`;
            const sectionId = `CL-${groupKey}`;
            
            html += `
                <div class="tier-section" data-tier="${sectionId}">
                    <div class="tier-header" onclick="toggleTierSection('${sectionId}')">
                        <span class="tier-title">Group ${groupKey}</span>
                        <span class="tier-subtitle">${activeStandings.length} beys • ${matchesString}</span>
                        <button class="tier-toggle">▼</button>
                    </div>
                    <div class="tier-content">
                        <div class="tier-table-wrapper">
                            <table class="season-tier-table">
                                <thead>
                                    <tr>
                                        <th class="col-pos">Pos</th>
                                        <th class="col-bey">Bey</th>
                                        <th class="col-played">P</th>
                                        <th class="col-wins">W</th>
                                        <th class="col-losses">L</th>
                                        <th class="col-points">Pts</th>
                                        <th class="col-for">PF</th>
                                        <th class="col-against">PA</th>
                                        <th class="col-diff">+/-</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${activeStandings.map((stat, index) => {
                                        const position = index + 1;
                                        const rowClass = position <= 2 ? 'promotion-zone' : '';
                                        return `
                                            <tr class="season-row ${rowClass}" data-bey="${escapeHtml(stat.bey)}">
                                                <td class="col-pos">${position}</td>
                                                <td class="col-bey">${escapeHtml(stat.bey)}</td>
                                                <td class="col-played">${stat.matches}</td>
                                                <td class="col-wins">${stat.wins}</td>
                                                <td class="col-losses">${stat.losses}</td>
                                                <td class="col-points"><strong>${stat.seasonPoints}</strong></td>
                                                <td class="col-for">${stat.pointsFor}</td>
                                                <td class="col-against">${stat.pointsAgainst}</td>
                                                <td class="col-diff ${stat.pointDiff >= 0 ? 'positive' : 'negative'}">${stat.pointDiff >= 0 ? '+' : ''}${stat.pointDiff}</td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>
                        <div class="tier-legend">
                            <span class="legend-item"><span class="legend-color promotion-color"></span>Top 2 Advance to Finals</span>
                            <span class="legend-item"><span class="legend-color" style="background: rgba(100, 116, 139, 0.3); border-color: rgba(100, 116, 139, 0.5);"></span>Positions 3–6 Return to Pool</span>
                        </div>
                    </div>
                </div>
            `;
        });
        
        // 3. Challenge League Final Stage
        if (hasFinals) {
            const standings = sortTierStandings(clFinals);
            const activeStandings = standings;
            const matchCount = Math.round(activeStandings.reduce((sum, s) => sum + s.matches, 0) / 2);
            const matchesString = matchCount === 1 ? '1 match' : `${matchCount} matches`;
            const sectionId = `CL-Final`;
            
            html += `
                <div class="tier-section" data-tier="${sectionId}">
                    <div class="tier-header" onclick="toggleTierSection('${sectionId}')">
                        <span class="tier-title">Challenge League • Final Swiss Stage</span>
                        <span class="tier-subtitle">${activeStandings.length} finalists • ${matchesString}</span>
                        <button class="tier-toggle">▼</button>
                    </div>
                    <div class="tier-content">
                        <div class="tier-table-wrapper">
                            <table class="season-tier-table">
                                <thead>
                                    <tr>
                                        <th class="col-pos">Pos</th>
                                        <th class="col-bey">Bey</th>
                                        <th class="col-played">P</th>
                                        <th class="col-wins">W</th>
                                        <th class="col-losses">L</th>
                                        <th class="col-points">Pts</th>
                                        <th class="col-for">PF</th>
                                        <th class="col-against">PA</th>
                                        <th class="col-diff">+/-</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${activeStandings.map((stat, index) => {
                                        const position = index + 1;
                                        const rowClass = position <= 5 ? 'promotion-zone' : 'qualification-zone';
                                        return `
                                            <tr class="season-row ${rowClass}" data-bey="${escapeHtml(stat.bey)}">
                                                <td class="col-pos">${position}</td>
                                                <td class="col-bey">${escapeHtml(stat.bey)}</td>
                                                <td class="col-played">${stat.matches}</td>
                                                <td class="col-wins">${stat.wins}</td>
                                                <td class="col-losses">${stat.losses}</td>
                                                <td class="col-points"><strong>${stat.seasonPoints}</strong></td>
                                                <td class="col-for">${stat.pointsFor}</td>
                                                <td class="col-against">${stat.pointsAgainst}</td>
                                                <td class="col-diff ${stat.pointDiff >= 0 ? 'positive' : 'negative'}">${stat.pointDiff >= 0 ? '+' : ''}${stat.pointDiff}</td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>
                        <div class="tier-legend">
                            <span class="legend-item"><span class="legend-color promotion-color"></span>Top 5 Promoted to Tier III</span>
                            <span class="legend-item"><span class="legend-color qualification-color"></span>Positions 6–8 Return to Pool</span>
                        </div>
                    </div>
                </div>
            `;
        }
    }
    
    container.innerHTML = html;
}

/**
 * Toggle a tier section
 */
function toggleTierSection(tier) {
    const section = document.querySelector(`.tier-section[data-tier="${tier}"]`);
    if (section) {
        section.classList.toggle('collapsed');
    }
}

/**
 * Toggle season tier leaderboard panel
 */
function toggleSeasonTierLeaderboard() {
    const panel = document.getElementById('seasonTierLeaderboardPanel');
    if (panel) {
        panel.classList.toggle('collapsed');
    }
}

// /**
//  * Show a post-match summary modal with ELO changes
//  */
// function showPostMatchSummary(eloResult) {
//     if (!eloResult) return;
    
//     const summary = `
//         <div class="post-match-summary">
//             <h3>Match Complete!</h3>
//             <div class="summary-row">
//                 <span class="summary-label">${escapeHtml(eloResult.beyA)}</span>
//                 <span class="summary-value">${Math.round(eloResult.eloA)} → ${Math.round(eloResult.newEloA)}</span>
//                 <span class="summary-delta ${eloResult.eloChangeA >= 0 ? 'positive' : 'negative'}">
//                     ${eloResult.eloChangeA >= 0 ? '+' : ''}${Math.round(eloResult.eloChangeA)}
//                 </span>
//             </div>
//             <div class="summary-row">
//                 <span class="summary-label">${escapeHtml(eloResult.beyB)}</span>
//                 <span class="summary-value">${Math.round(eloResult.eloB)} → ${Math.round(eloResult.newEloB)}</span>
//                 <span class="summary-delta ${eloResult.eloChangeB >= 0 ? 'positive' : 'negative'}">
//                     ${eloResult.eloChangeB >= 0 ? '+' : ''}${Math.round(eloResult.eloChangeB)}
//                 </span>
//             </div>
//         </div>
//     `;
    
//     // You could show this in a toast or modal
//     // For now, we'll just log it
//     console.log('Post-match summary:', eloResult);
// }
