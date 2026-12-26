// ==========================================
// season module: Promotion/relegation, challenge league, qualification pool, season cup and matchday lists
// Classic script: shares the global scope of season.js (load order in season.html).
// ==========================================

/**
 * Display promotion and relegation summary
 */
function displayPromotionRelegation(data) {
    const container = document.getElementById('promotion-relegation-content');
    const sectionContainer = document.getElementById('promotion-relegation-container');
    
    sectionContainer.style.display = 'block';
    
    let html = '<div class="pr-grid">';
    
    // Automatic Promotions
    if (data.automatic_promotion && data.automatic_promotion.length > 0) {
        html += `
            <div class="pr-section promotion-section">
                <h4>Automatic Promotions</h4>
                <ul>
                    ${data.automatic_promotion.map(p => {
                        const beyLink = `<a href="bey.html?name=${encodeURIComponent(p.bey)}" class="bey-link">${addSoftHyphens(p.bey)}</a>`;
                        const fromTierStr = p.from_tier === 'CL' ? 'Challenge League' : `Tier ${p.from_tier}`;
                        const toTierStr = p.to_tier === 'CL' ? 'Challenge League' : `Tier ${p.to_tier}`;
                        return `<li><strong>${beyLink}</strong> (${fromTierStr} → ${toTierStr})</li>`;
                    }).join('')}
                </ul>
            </div>
        `;
    }
    
    // Automatic Relegations
    if (data.automatic_relegation && data.automatic_relegation.length > 0) {
        html += `
            <div class="pr-section relegation-section">
                <h4>Automatic Relegations</h4>
                <ul>
                    ${data.automatic_relegation.map(r => {
                        const beyLink = `<a href="bey.html?name=${encodeURIComponent(r.bey)}" class="bey-link">${addSoftHyphens(r.bey)}</a>`;
                        const fromTierStr = r.from_tier === 'CL' ? 'Challenge League' : `Tier ${r.from_tier}`;
                        const toTierStr = r.to_tier === 'CL' ? 'Challenge League' : `Tier ${r.to_tier}`;
                        return `<li><strong>${beyLink}</strong> (${fromTierStr} → ${toTierStr})</li>`;
                    }).join('')}
                </ul>
            </div>
        `;
    }
    
    html += '</div>';
    
    // Relegation matches
    if (data.relegation_matches && data.relegation_matches.length > 0) {
        displayRelegationMatches(data.relegation_matches);
    }
    
    container.innerHTML = html;
}

/**
 * Display relegation matches
 */
function displayRelegationMatches(matches) {
    const container = document.getElementById('relegation-matches');
    const sectionContainer = document.getElementById('relegation-matches-container');
    
    sectionContainer.style.display = 'block';
    
    const html = `
        <div class="relegation-matches-list">
            ${matches.map(match => {
                const higherBeyLink = `<a href="bey.html?name=${encodeURIComponent(match.higher_bey)}" class="bey-link">${addSoftHyphens(match.higher_bey)}</a>`;
                const lowerBeyLink = `<a href="bey.html?name=${encodeURIComponent(match.lower_bey)}" class="bey-link">${addSoftHyphens(match.lower_bey)}</a>`;
                const scoreHigher = Number.isFinite(match.score_higher) ? match.score_higher : null;
                const scoreLower = Number.isFinite(match.score_lower) ? match.score_lower : null;
                const scoreLabel = (scoreHigher !== null && scoreLower !== null)
                    ? `${scoreHigher} - ${scoreLower}`
                    : 'TBD';
                
                return `
                <div class="relegation-match-card">
                    <div class="match-header">
                        <span class="tier-badge">Tier ${match.higher_tier} ↔ Tier ${match.lower_tier}</span>
                    </div>
                    <div class="match-participants">
                        <div class="participant">
                            <span class="position-badge">${match.higher_position}th</span>
                            <span class="bey-name">${higherBeyLink}</span>
                            <span class="tier-label">Tier ${match.higher_tier}</span>
                        </div>
                        <div class="vs">VS</div>
                        <div class="participant">
                            <span class="position-badge">${match.lower_position}rd</span>
                            <span class="bey-name">${lowerBeyLink}</span>
                            <span class="tier-label">Tier ${match.lower_tier}</span>
                        </div>
                    </div>
                    <div class="relegation-score">
                        <span class="score-label">Score</span>
                        <span class="score-value">${scoreLabel}</span>
                    </div>
                    <p class="match-note">Winner plays in Tier ${match.higher_tier} next season</p>
                </div>
            `;
            }).join('')}
        </div>
    `;
    
    container.innerHTML = html;
}

/**
 * Display Challenge League (Season 4+)
 */
function displayChallengeLeague(challengeLeague) {
    const sectionContainer = document.getElementById('challenge-league-container');
    const container = document.getElementById('challenge-league-content');
    
    if (!sectionContainer || !container) return;
    
    if (!challengeLeague) {
        sectionContainer.style.display = 'none';
        return;
    }
    
    sectionContainer.style.display = 'block';
    
    const groups = challengeLeague.groups || {};
    const groupTables = challengeLeague.group_tables || {};
    const finalStage = challengeLeague.final_stage || {};
    // seasons.json only holds an empty placeholder (final_stage); the processed
    // standings of the Final Swiss come from final_swiss once matches exist.
    const processedFinal = (challengeLeague.final_swiss || []).filter(e => (e.matches || 0) > 0).length > 0
        ? challengeLeague.final_swiss : [];
    const finalStandings = (finalStage.standings && finalStage.standings.length > 0)
        ? finalStage.standings : processedFinal;
    
    let html = `
        <div class="challenge-league-section">
            <div class="cl-header-box" style="margin-bottom: 1.5rem; padding: 1rem; background: var(--bg-alt); border-radius: var(--radius-sm); border-left: 4px solid var(--accent);">
                <p style="margin: 0; color: var(--text);">
                    <strong>Challenge League Format:</strong> 24 Beys selected from the Qualification Pool compete in 4 groups of 6 (3 Swiss rounds). 
                    Top 2 from each group advance to the Final Swiss Stage (8 Beys, points reset to 0). 
                    The <strong>Top 5</strong> finishers in the Final Stage qualify for <strong>Tier III</strong> next season!
                </p>
            </div>

            <h3 style="margin: 1.5rem 0 1rem 0; color: var(--text);">Phase 1: Group Stage (4 Groups of 6)</h3>
            <div class="cl-groups-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 600px), 1fr)); gap: 1.25rem; margin-bottom: 2rem;">
    `;
    
    const groupNames = ['A', 'B', 'C', 'D'];
    groupNames.forEach(gName => {
        const gTable = groupTables[gName];
        const gBeys = groups[gName] || [];
        
        const hasPlayedMatches = gTable && gTable.some(entry => entry.matches > 0);
        html += `
            <div class="cl-group-card" style="background: var(--bg-alt); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 1rem; box-shadow: var(--shadow);">
                <h4 style="margin: 0 0 0.75rem 0; color: var(--text); display: flex; justify-content: space-between; align-items: center;">
                    <span>Group ${gName}</span>
                    <span style="font-size: 0.8rem; font-weight: normal; color: var(--text-light);">${hasPlayedMatches ? '3 Swiss Rounds' : 'Seeded'}</span>
                </h4>
        `;
        
        if (hasPlayedMatches) {
            html += `
                <div class="table-responsive">
                    <table class="league-table" style="font-size: 0.85rem; width: 100%;">
                        <thead>
                            <tr>
                                <th>Pos</th>
                                <th>Bey</th>
                                <th title="Matches">M</th>
                                <th title="Wins">W</th>
                                <th title="Losses">L</th>
                                <th title="Points">SP</th>
                                <th title="Point Diff">RPD</th>
                                <th title="ELO">ELO</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${gTable.map((entry, idx) => {
                                const isAdvancing = idx < 2;
                                const rowClass = isAdvancing ? 'promotion-zone' : '';
                                const advBadge = isAdvancing ? ' <span style="color:#22c55e;font-size:0.75rem;font-weight:bold;">(Q)</span>' : '';
                                const beyLink = `<a href="bey.html?name=${encodeURIComponent(entry.bey)}" class="bey-link">${addSoftHyphens(entry.bey)}</a>`;
                                const displayElo = xtremeEloData[entry.bey] !== undefined ? xtremeEloData[entry.bey] : entry.elo;
                                return `
                                    <tr class="${rowClass}">
                                        <td><strong>${idx + 1}</strong></td>
                                        <td>${beyLink}${advBadge}</td>
                                        <td>${entry.matches}</td>
                                        <td>${entry.wins}</td>
                                        <td>${entry.losses}</td>
                                        <td><strong>${entry.season_points}</strong></td>
                                        <td>${(entry.point_diff > 0 ? '+' : '')}${entry.point_diff}</td>
                                        <td>${Math.round(displayElo)}</td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        } else {
            html += `
                <div class="cl-seeded-list">
                    <ul style="list-style: none; padding: 0; margin: 0;">
                        ${gBeys.map((b, idx) => {
                            const name = typeof b === 'object' ? b.bey : b;
                            const displayElo = xtremeEloData[name] !== undefined 
                                ? xtremeEloData[name] 
                                : (typeof b === 'object' && b.elo ? b.elo : 1000);
                            const beyLink = `<a href="bey.html?name=${encodeURIComponent(name)}" class="bey-link">${addSoftHyphens(name)}</a>`;
                            return `
                                <li style="display: flex; justify-content: space-between; padding: 0.35rem 0; border-bottom: 1px solid var(--border);">
                                    <span>${idx + 1}. ${beyLink}</span>
                                    <span style="color: var(--text-light); font-size: 0.85rem;">ELO: ${Math.round(displayElo)}</span>
                                </li>
                            `;
                        }).join('')}
                    </ul>
                </div>
            `;
        }
        
        html += `</div>`;
    });
    
    html += `</div>`; // Close cl-groups-grid
    
    // Phase 2: Final Swiss Stage
    html += `
        <h3 style="margin: 2rem 0 1rem 0; color: var(--text);">Phase 2: Final Swiss Stage (8 Qualifiers)</h3>
    `;
    
    if (finalStandings && finalStandings.length > 0) {
        html += `
            <div class="cl-final-table-card" style="background: var(--bg-alt); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 1rem; box-shadow: var(--shadow); margin-bottom: 1.5rem;">
                <p style="margin: 0 0 1rem 0; font-size: 0.85rem; color: var(--text-light);">
                    All qualifiers started with 0 points. Top 5 earn promotion to Tier III next season.
                </p>
                <div class="table-responsive">
                    <table class="league-table">
                        <thead>
                            <tr>
                                <th>Pos</th>
                                <th>Bey</th>
                                <th>M</th>
                                <th>W</th>
                                <th>L</th>
                                <th>SP</th>
                                <th>RPW</th>
                                <th>RPL</th>
                                <th>RPD</th>
                                <th>Outcome</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${finalStandings.map((entry, idx) => {
                                const isPromoted = idx < 5;
                                const rowClass = isPromoted ? 'promotion-zone' : 'qualification-zone';
                                const outcomeBadge = isPromoted 
                                    ? '<span style="color:#22c55e;font-weight:bold;"><span class="trend-ic up" aria-hidden="true"></span> Promoted to Tier III</span>' 
                                    : '<span style="color:var(--text-light);">Returns to Pool</span>';
                                const beyLink = `<a href="bey.html?name=${encodeURIComponent(entry.bey)}" class="bey-link">${addSoftHyphens(entry.bey)}</a>`;
                                return `
                                    <tr class="${rowClass}">
                                        <td><strong>${idx + 1}</strong></td>
                                        <td>${beyLink}</td>
                                        <td>${entry.matches}</td>
                                        <td>${entry.wins}</td>
                                        <td>${entry.losses}</td>
                                        <td><strong>${entry.season_points}</strong></td>
                                        <td>${entry.points_for ?? 0}</td>
                                        <td>${entry.points_against ?? 0}</td>
                                        <td>${(entry.point_diff ?? 0) > 0 ? '+' : ''}${entry.point_diff ?? 0}</td>
                                        <td>${outcomeBadge}</td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    } else {
        const finalParts = (finalStage.participants && finalStage.participants.length ? finalStage.participants : null) || challengeLeague.group_qualifiers || challengeLeague.final_qualifiers || [];
        html += `
            <div class="cl-final-stage-pending" style="background: var(--bg-alt); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 1.25rem; box-shadow: var(--shadow);">
                ${finalParts.length > 0 ? `
                    <p style="margin: 0 0 0.5rem 0; color: var(--text);"><strong>Qualifiers for Final Stage:</strong></p>
                    <div style="display: flex; flex-wrap: wrap; gap: 0.5rem;">
                        ${finalParts.map(name => `<span class="badge" style="padding: 0.35rem 0.75rem; background: var(--bg-subtle); border-radius: var(--radius-sm);"><a href="bey.html?name=${encodeURIComponent(name)}" class="bey-link">${addSoftHyphens(name)}</a></span>`).join('')}
                    </div>
                ` : `
                    <p style="margin: 0; color: var(--text-light); font-style: italic;">
                        Pending completion of the 4 Group stages. The top 2 from each group will advance here to play 3 Swiss rounds.
                    </p>
                `}
            </div>
        `;
    }
    
    html += `</div>`; // Close challenge-league-section
    container.innerHTML = html;
}

/**
 * Display Qualification Pool
 */
function displayQualificationPool(qualificationPool) {
    const container = document.getElementById('qualification-pool');
    const sectionContainer = document.getElementById('qualification-pool-container');
    
    if (!qualificationPool || qualificationPool.length === 0) {
        sectionContainer.style.display = 'none';
        return;
    }
    
    sectionContainer.style.display = 'block';

    const isS4 = currentSeason?.season_id === 'S4' || Boolean(currentSeason?.challenge_league) || currentSeason?.rules_version === 4;
    const selectedBeys = new Set(currentSeason?.challenge_league?.selected_beys || []);
    
    // For Season 4+, only display Beys that are NOT participating in the current Challenge League
    let poolToDisplay = qualificationPool;
    if (isS4 && selectedBeys.size > 0) {
        poolToDisplay = qualificationPool.filter(entry => !selectedBeys.has(entry.bey));
    }

    const headerTitle = isS4 ? `Qualification Pool (${poolToDisplay.length} Beys)` : 'Beys Competing for Tier III Slots';
    const introText = isS4 
        ? `These ${poolToDisplay.length} Beys occupy the Qualification Pool reserve while 24 Beys compete in the Challenge League. Inactive Beys gain higher selection weights for future Challenge League draws.`
        : 'These Beys will compete in the Qualification Tournament. Top 4 finishers earn Tier III placement for the next season.';
    
    // Update the collapsible section header if present
    const sectionHeader = document.querySelector('[data-section-id="qualification-pool"]');
    if (sectionHeader && isS4) {
        const toggleIcon = sectionHeader.querySelector('.section-toggle-icon');
        const iconHtml = toggleIcon ? toggleIcon.outerHTML : '<span class="section-toggle-icon">▶</span>';
        sectionHeader.innerHTML = `${iconHtml} Qualification Pool (${poolToDisplay.length} Beys)`;
    }

    let html = `
        <div class="qualification-pool-section">
            <h4>${headerTitle}</h4>
            <p class="qualification-intro">${introText}</p>
            <div class="qualification-grid">
                ${poolToDisplay.map((entry, idx) => {
                    const beyLink = `<a href="bey.html?name=${encodeURIComponent(entry.bey)}" class="bey-link">${addSoftHyphens(entry.bey)}</a>`;
                    const displayElo = xtremeEloData[entry.bey] !== undefined ? xtremeEloData[entry.bey] : entry.elo;
                    return `
                    <div class="qualification-card">
                        <div class="qualification-rank">${idx + 1}</div>
                        <div class="qualification-bey">${beyLink}</div>
                        <div class="qualification-elo">ELO: ${Math.round(displayElo)}</div>
                    </div>
                `;
                }).join('')}
            </div>
        </div>
    `;
    
    container.innerHTML = html;
}

/**
 * Season Cup qualifiers (seed order) with their source: tier position or Challenge League winner.
 */
function renderCupQualifiers(qualifiers) {
    const roman = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };
    const rows = qualifiers.qualified.map(entry => {
        const source = entry.source === 'challenge_league'
            ? 'Challenge League winner'
            : `Tier ${roman[entry.tier] || entry.tier} #${entry.position}`;
        const link = `<a href="bey.html?name=${encodeURIComponent(entry.bey)}" class="bey-link">${addSoftHyphens(entry.bey)}</a>`;
        return `<tr><td>${entry.seed}</td><td>${link}</td><td>${source}</td></tr>`;
    }).join('');
    const total = qualifiers.participants || qualifiers.qualified.length;
    const open = total - qualifiers.qualified.length;
    const note = qualifiers.provisional
        ? `<p class="cup-qualifier-note"><em>Provisional, based on the current standings${open > 0 ? `; ${open} slot${open === 1 ? '' : 's'} still open` : ''}.</em></p>`
        : '';
    return `
        <div class="cup-qualifiers">
            <h3>Qualified for the Season Cup</h3>
            <table class="league-table cup-qualifier-table">
                <thead><tr><th>Seed</th><th>Bey</th><th>Qualified as</th></tr></thead>
                <tbody>${rows}</tbody>
            </table>
            ${note}
        </div>
    `;
}

/**
 * Display Season Cup bracket
 */
function displaySeasonCup(cupData, qualifiers) {
    const container = document.getElementById('season-cup-bracket');
    const sectionContainer = document.getElementById('season-cup-container');
    
    sectionContainer.style.display = 'block';
    
    const winner = cupData?.cup_winner;
    
    let html = '';

    if (qualifiers && Array.isArray(qualifiers.qualified) && qualifiers.qualified.length > 0) {
        html += renderCupQualifiers(qualifiers);
    }
    
    if (winner) {
        const winnerLink = `<a href="bey.html?name=${encodeURIComponent(winner)}" class="bey-link">${addSoftHyphens(winner)}</a>`;
        html += `
            <div class="cup-winner-banner">
                <h3>Season Cup Champion: ${winnerLink}</h3>
            </div>
        `;
    }
    
    html += `
        <div class="bracket-info">
            <p>Double-elimination tournament featuring the top performers from each tier.</p>
            <p><em>Full bracket visualization coming soon</em></p>
        </div>
    `;
    
    container.innerHTML = html;
}

/**
 * Format ELO display with optional change indicator
 */
function formatEloWithChange(elo, eloChange) {
    const roundedElo = Math.round(elo);
    if (eloChange === null) {
        return `ELO: ${roundedElo}`;
    }
    const sign = eloChange >= 0 ? '+' : '';
    const changeClass = eloChange >= 0 ? 'positive' : 'negative';
    return `ELO: ${roundedElo} <span class="elo-change ${changeClass}">(${sign}${eloChange})</span>`;
}

/**
 * Display matchdays
 */
function displayMatchdays(matchdays) {
    const container = document.getElementById('matchdays');
    const sectionContainer = document.getElementById('matchdays-container');
    
    if (Object.keys(matchdays).length === 0) return;
    
    sectionContainer.style.display = 'block';
    
    // Sort matchdays numerically
    const sortedMatchdays = Object.keys(matchdays)
        .map(Number)
        .filter(n => !isNaN(n))
        .sort((a, b) => a - b);
    
    let html = '';
    
    sortedMatchdays.forEach(md => {
        const matches = matchdays[md];
        if (!matches || matches.length === 0) return;
        
        const sectionId = `matchday-${md}-content`;
        
        html += `
            <div class="matchday-section">
                <h4 class="collapsible-header" onclick="toggleSection('${sectionId}')" data-section-id="${sectionId}">
                    <span class="section-toggle-icon">▼</span>
                    <span>Matchday ${md}</span>
                </h4>
                <div id="${sectionId}" class="collapsible-content">
                    <div class="matches-grid">
                        ${matches.map(match => {
                        const beyALink = `<a href="bey.html?name=${encodeURIComponent(match.bey_a)}" class="bey-link">${addSoftHyphens(match.bey_a)}</a>`;
                        const beyBLink = `<a href="bey.html?name=${encodeURIComponent(match.bey_b)}" class="bey-link">${addSoftHyphens(match.bey_b)}</a>`;
                        
                        // Determine winner, loser, or tie
                        const isAWinner = match.score_a > match.score_b;
                        const isBWinner = match.score_b > match.score_a;
                        const isTie = match.score_a === match.score_b;
                        
                        // Get bey classes based on result
                        const beyAClass = isTie ? '' : (isAWinner ? 'winner' : 'loser');
                        const beyBClass = isTie ? '' : (isBWinner ? 'winner' : 'loser');
                        
                        // Get season and arena info
                        const seasonId = match.season_id || currentSeason?.season_id || 'S?';
                        const tierNum = match.tier || '?';
                        const arena = match.arena || 'Xtreme';
                        
                        // Get rounds data and ELO values
                        const matchData = roundsData[match.match_id];
                        const hasRounds = matchData && matchData.rounds && matchData.rounds.length > 0;
                        const isExpanded = expandedMatches.has(match.match_id);
                        
                        // Use ELO from roundsData if available, otherwise fallback to Xtreme ELO
                        // Skip match.elo_a/elo_b if they're default 1000 values
                        const eloA = matchData?.elo_a || 
                                    (match.elo_a && match.elo_a !== 1000 ? match.elo_a : null) || 
                                    xtremeEloData[match.bey_a] || 1000;
                        const eloB = matchData?.elo_b || 
                                    (match.elo_b && match.elo_b !== 1000 ? match.elo_b : null) || 
                                    xtremeEloData[match.bey_b] || 1000;
                        const postEloA = matchData?.post_elo_a;
                        const postEloB = matchData?.post_elo_b;
                        
                        // Calculate ELO changes if post-ELO is available
                        const eloChangeA = postEloA ? Math.round(postEloA - eloA) : null;
                        const eloChangeB = postEloB ? Math.round(postEloB - eloB) : null;
                        
                        // Determine if it's a blowout (3+ point difference) or close match (1 point)
                        const pointDiff = Math.abs(match.score_a - match.score_b);
                        const isBlowout = pointDiff >= 3 && !isTie;
                        const isClose = pointDiff === 1;
                        
                        // Generate rounds HTML if available
                        const roundsHtml = hasRounds ? createRoundsHtml(match, matchData.rounds) : '';
                        
                        return `
                        <div class="match-card" data-match-id="${match.match_id}">
                            <div class="match-card-header">
                                <div class="match-card-context">
                                    <span class="match-card-context-item">${seasonId}</span>
                                    <span class="match-card-context-separator">·</span>
                                    <span class="match-card-context-item tier-badge-subtle">Tier ${tierNum}</span>
                                    <span class="match-card-context-separator">·</span>
                                    <span class="match-card-context-item">MD ${md}</span>
                                    <span class="match-card-context-separator">·</span>
                                    <span class="match-card-context-item">${arena}</span>
                                </div>
                                <span class="match-date">${match.date || ''}</span>
                            </div>
                            <div class="match-card-body">
                                <div class="card-match">
                                    <div class="card-bey ${beyAClass}">
                                        <div class="bey-name">${beyALink}</div>
                                        <div class="bey-elo">${formatEloWithChange(eloA, eloChangeA)}</div>
                                        <div class="bey-score">${match.score_a}</div>
                                    </div>
                                    <div class="card-vs">VS</div>
                                    <div class="card-bey ${beyBClass}">
                                        <div class="bey-name">${beyBLink}</div>
                                        <div class="bey-elo">${formatEloWithChange(eloB, eloChangeB)}</div>
                                        <div class="bey-score">${match.score_b}</div>
                                    </div>
                                </div>
                            </div>
                            <div class="match-card-footer">
                                <span class="match-id">${match.match_id || ''}</span>
                                <div class="match-tags">
                                    ${isTie ? '<span class="match-tag">Tie</span>' : ''}
                                    ${isBlowout ? '<span class="match-tag">Blowout</span>' : ''}
                                    ${isClose ? '<span class="match-tag">Close Match</span>' : ''}
                                </div>
                            </div>
                            ${hasRounds ? `
                            <div class="match-card-rounds">
                                <button class="rounds-toggle ${isExpanded ? 'expanded' : ''}" onclick="toggleMatchRounds('${match.match_id}', ${matchData.rounds.length})">
                                    <span class="toggle-icon">${isExpanded ? '▲' : '▼'}</span>
                                    <span class="toggle-text">${isExpanded ? 'Hide' : 'Show'} Round Details (${matchData.rounds.length})</span>
                                </button>
                                <div class="rounds-content ${isExpanded ? 'expanded' : ''}" id="rounds-${match.match_id}">
                                    ${roundsHtml}
                                </div>
                            </div>
                            ` : ''}
                        </div>
                    `;
                    }).join('')}
                </div>
                </div>
            </div>
        `;
    });
    
    container.innerHTML = html;
}
