// ==========================================
// season module: Tier league table: snapshots, sorting, position legend, row rendering
// Classic script: shares the global scope of season.js (load order in season.html).
// ==========================================

/**
 * Update only the table for a specific tier
 */
function updateTierTable(tier) {
    const hasSnapshots = tableSnapshotsData[tier] && Object.keys(tableSnapshotsData[tier]).length > 0;
    const displayTable = getDisplayTableForTier(tier);
    if (!displayTable) return;
    const tierStats = getTierTableStats(displayTable);
    const snapshotMatchdays = hasSnapshots
        ? Object.keys(tableSnapshotsData[tier]).map(Number).sort((a, b) => a - b)
        : [];
    
    // Update table body, applying current sort state
    const tbody = document.querySelector(`#tier-${tier}-content .league-table tbody`);
    if (tbody) {
        const sortState = tableSortStates[tier] || { col: TABLE_DEFAULT_SORT_COL, dir: TABLE_DEFAULT_SORT_DIR };
        const sorted = [...displayTable].sort((a, b) => {
            let valA = a[sortState.col] ?? 0;
            let valB = b[sortState.col] ?? 0;
            if (typeof valA === 'string') {
                return sortState.dir === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
            }
            return sortState.dir === 'asc' ? valA - valB : valB - valA;
        });
        tbody.innerHTML = sorted.map((entry, idx) => createTableRow(
            entry,
            idx,
            tier,
            hasSnapshots,
            tierFullSizes[tier] || displayTable.length,
            tierStats
        )).join('');
    }
    
    // Update navigation buttons
    const navContainer = document.querySelector(`#tier-${tier}-content .table-snapshot-navigator`);
    if (navContainer && hasSnapshots) {
        const currentSnapshotMatchday = selectedTableSnapshots[tier];
        const prevBtn = navContainer.querySelector('.snapshot-nav-btn:first-child');
        const nextBtn = navContainer.querySelector('.snapshot-nav-btn:last-child');
        const label = navContainer.querySelector('.snapshot-matchday-label');
        
        if (prevBtn) {
            prevBtn.disabled = currentSnapshotMatchday <= snapshotMatchdays[0];
        }
        if (nextBtn) {
            nextBtn.disabled = currentSnapshotMatchday >= snapshotMatchdays[snapshotMatchdays.length - 1];
        }
        if (label) {
            label.textContent = `MD ${currentSnapshotMatchday}`;
        }
    }
}

/**
 * Sort the league table for a specific tier by a given column.
 * Clicking the same column toggles between descending and ascending.
 * Clicking a different column sorts descending by default.
 */
function sortTierTable(tier, column) {
    // Determine current sort direction for this tier/column
    const current = tableSortStates[tier] || { col: TABLE_DEFAULT_SORT_COL, dir: TABLE_DEFAULT_SORT_DIR };
    let dir;
    if (current.col === column) {
        dir = current.dir === 'desc' ? 'asc' : 'desc';
    } else {
        // First click on a new column: always descending (best first)
        dir = 'desc';
    }
    tableSortStates[tier] = { col: column, dir };

    // Get current display table
    const hasSnapshots = tableSnapshotsData[tier] && Object.keys(tableSnapshotsData[tier]).length > 0;
    const displayTable = getDisplayTableForTier(tier);
    if (!displayTable) return;
    const tierStats = getTierTableStats(displayTable);

    // Sort a copy of the table
    const sorted = [...displayTable].sort((a, b) => {
        let valA = a[column] ?? 0;
        let valB = b[column] ?? 0;
        // For string columns, use locale compare
        if (typeof valA === 'string') {
            return dir === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        }
        return dir === 'asc' ? valA - valB : valB - valA;
    });

    // Re-render rows
    const tbody = document.querySelector(`#tier-${tier}-content .league-table tbody`);
    if (tbody) {
        tbody.innerHTML = sorted.map((entry, idx) =>
            createTableRow(
                entry,
                idx,
                tier,
                hasSnapshots,
                tierFullSizes[tier] || displayTable.length,
                tierStats
            )
        ).join('');
    }

    // Update header sort indicators
    const thead = document.querySelector(`#tier-${tier}-content .league-table thead`);
    if (thead) {
        thead.querySelectorAll('th.sortable').forEach(th => {
            th.classList.remove('sorted-asc', 'sorted-desc');
        });
        // Find the header that matches the column by its onclick attribute
        const activeHeader = Array.from(thead.querySelectorAll('th.sortable')).find(th => {
            const onclick = th.getAttribute('onclick') || '';
            return onclick.includes(`'${column}'`);
        });
        if (activeHeader) {
            activeHeader.classList.add(dir === 'asc' ? 'sorted-asc' : 'sorted-desc');
        }
    }
}

/**
 * Get position legend for tier
 */
function getPositionLegend(tier, tierSize = 8) {
    let html = '<div class="position-legend">';

    const isS4 = currentSeason?.season_id === 'S4' || Boolean(currentSeason?.challenge_league) || currentSeason?.rules_version === 4;

    if (isS4) {
        if (tier === 1) {
            html += `
                <div class="position-legend-item">
                    <div class="position-legend-indicator playoff"></div>
                    <span>Relegation Playoff (7th)</span>
                </div>
                <div class="position-legend-item">
                    <div class="position-legend-indicator relegation"></div>
                    <span>Direct Relegation (8th)</span>
                </div>
            `;
        } else if (tier === 2) {
            html += `
                <div class="position-legend-item">
                    <div class="position-legend-indicator promotion"></div>
                    <span>Direct Promotion (1st)</span>
                </div>
                <div class="position-legend-item">
                    <div class="position-legend-indicator playoff"></div>
                    <span>Promotion Playoff (2nd)</span>
                </div>
                <div class="position-legend-item">
                    <div class="position-legend-indicator playoff"></div>
                    <span>Relegation Playoff (6th)</span>
                </div>
                <div class="position-legend-item">
                    <div class="position-legend-indicator relegation"></div>
                    <span>Direct Relegation (7th–8th)</span>
                </div>
            `;
        } else if (tier === 3) {
            html += `
                <div class="position-legend-item">
                    <div class="position-legend-indicator promotion"></div>
                    <span>Direct Promotion (1st–2nd)</span>
                </div>
                <div class="position-legend-item">
                    <div class="position-legend-indicator playoff"></div>
                    <span>Promotion Playoff (3rd)</span>
                </div>
                <div class="position-legend-item">
                    <div class="position-legend-indicator qualification"></div>
                    <span>Qualification Pool (4th–8th)</span>
                </div>
            `;
        }
    } else if (tierSize >= 10) {
        // Legacy S1 rules (10 beys per tier, 3 tiers)
        if (tier > 1) {
            html += `
                <div class="position-legend-item">
                    <div class="position-legend-indicator promotion"></div>
                    <span>Promotion (Ranks 1–2)</span>
                </div>
                <div class="position-legend-item">
                    <div class="position-legend-indicator playoff"></div>
                    <span>Promotion Playoff (3rd)</span>
                </div>
            `;
        }
        if (tier < 3) {
            html += `
                <div class="position-legend-item">
                    <div class="position-legend-indicator qualification"></div>
                    <span>Relegation Playoff (8th)</span>
                </div>
                <div class="position-legend-item">
                    <div class="position-legend-indicator relegation"></div>
                    <span>Relegation (9th–10th)</span>
                </div>
            `;
        }
        if (tier === 3) {
            html += `
                <div class="position-legend-item">
                    <div class="position-legend-indicator qualification"></div>
                    <span>Qualification Tournament (7th–10th)</span>
                </div>
            `;
        }
    } else {
        // S2+ rules (8 beys per tier, 4 tiers)
        if (tier === 2) {
            html += `
                <div class="position-legend-item">
                    <div class="position-legend-indicator promotion"></div>
                    <span>Promotion (1st)</span>
                </div>
                <div class="position-legend-item">
                    <div class="position-legend-indicator playoff"></div>
                    <span>Promotion Playoff (2nd)</span>
                </div>
            `;
        } else if (tier > 2) {
            html += `
                <div class="position-legend-item">
                    <div class="position-legend-indicator promotion"></div>
                    <span>Promotion (Ranks 1–2)</span>
                </div>
                <div class="position-legend-item">
                    <div class="position-legend-indicator playoff"></div>
                    <span>Promotion Playoff (3rd)</span>
                </div>
            `;
        }
        if (tier === 1) {
            html += `
                <div class="position-legend-item">
                    <div class="position-legend-indicator qualification"></div>
                    <span>Relegation Playoff (7th)</span>
                </div>
                <div class="position-legend-item">
                    <div class="position-legend-indicator relegation"></div>
                    <span>Relegation (8th)</span>
                </div>
            `;
        } else if (tier === 2 || tier === 3) {
            html += `
                <div class="position-legend-item">
                    <div class="position-legend-indicator qualification"></div>
                    <span>Relegation Playoff (6th)</span>
                </div>
                <div class="position-legend-item">
                    <div class="position-legend-indicator relegation"></div>
                    <span>Relegation (7th–8th)</span>
                </div>
            `;
        }
        if (tier === 4) {
            html += `
                <div class="position-legend-item">
                    <div class="position-legend-indicator qualification"></div>
                    <span>Qualification Pool (5th–8th)</span>
                </div>
            `;
        }
    }

    html += '</div>';
    return html;
}

/**
 * Compute tier-level stats for conditional formatting.
 */
function getTierTableStats(table = []) {
    if (!Array.isArray(table) || table.length === 0) {
        return {
            maxSeasonPoints: 0,
            maxAbsPointDiff: 0,
            minElo: 0,
            maxElo: 0,
            eloLow: 0,
            eloHigh: 0
        };
    }

    const seasonPoints = table.map(entry => entry.season_points ?? 0);
    const pointDiffs = table.map(entry => entry.point_diff ?? 0);
    const elos = table.map(entry => {
        const value = xtremeEloData[entry.bey] !== undefined ? xtremeEloData[entry.bey] : entry.elo;
        return value ?? 0;
    });

    const maxSeasonPoints = Math.max(...seasonPoints);
    const maxAbsPointDiff = Math.max(...pointDiffs.map(diff => Math.abs(diff)));

    const sortedElos = [...elos].sort((a, b) => a - b);
    const minElo = sortedElos[0] ?? 0;
    const maxElo = sortedElos[sortedElos.length - 1] ?? 0;
    const lowIndex = Math.floor((sortedElos.length - 1) / 3);
    const highIndex = Math.floor(((sortedElos.length - 1) * 2) / 3);

    return {
        maxSeasonPoints,
        maxAbsPointDiff,
        minElo,
        maxElo,
        eloLow: sortedElos[lowIndex] ?? minElo,
        eloHigh: sortedElos[highIndex] ?? maxElo
    };
}

/**
 * Determine trend class for point differential values.
 */
function getPointDiffClass(value, maxAbs) {
    if (!maxAbs || value === 0) return 'trend-neutral';

    const ratio = Math.abs(value) / maxAbs;
    if (value > 0) return ratio >= 0.66 ? 'trend-very-positive' : 'trend-positive';
    if (value < 0) return ratio >= 0.66 ? 'trend-very-negative' : 'trend-negative';
    return 'trend-neutral';
}

/**
 * Determine ELO trend class within a tier.
 */
function getEloTrendClass(value, stats) {
    if (!stats || stats.maxElo === stats.minElo) return 'trend-neutral';
    if (value === stats.maxElo) return 'trend-very-positive';
    if (value === stats.minElo) return 'trend-very-negative';
    if (value >= stats.eloHigh) return 'trend-positive';
    if (value <= stats.eloLow) return 'trend-negative';
    return 'trend-neutral';
}

/**
 * Create table row with position indicators.
 * tierSize is the number of entries in the tier (used to pick S1 vs S2+ rules).
 */
// Advanced league-table columns (RPW, RPL, RW, RL, PPR, PPW) are hidden unless toggled on
// (state tableAdvancedVisible lives in season.js).
function toggleTableAdvanced() {
    tableAdvancedVisible = !tableAdvancedVisible;
    document.querySelectorAll('table.league-table').forEach(t => t.classList.toggle('show-adv', tableAdvancedVisible));
    document.querySelectorAll('.table-adv-toggle').forEach(b => {
        b.classList.toggle('is-on', tableAdvancedVisible);
        b.setAttribute('aria-pressed', String(tableAdvancedVisible));
    });
}

function createTableRow(entry, idx, tier, hasSnapshots = false, tierSize = 8, tierStats = null) {
    let positionClass = '';
    let positionIndicator = '';

    const isS4 = currentSeason?.season_id === 'S4' || Boolean(currentSeason?.challenge_league) || currentSeason?.rules_version === 4;

    if (isS4) {
        // Season 4+ rules: 3 tiers of 8 Beys
        if (tier === 1) {
            if (idx === 6) {
                positionClass = 'playoff-zone';
                positionIndicator = ' ↕';
            } else if (idx === 7) {
                positionClass = 'relegation-zone';
                positionIndicator = ' <span class="trend-ic down" aria-hidden="true"></span>';
            }
        } else if (tier === 2) {
            if (idx === 0) {
                positionClass = 'promotion-zone';
                positionIndicator = ' <span class="trend-ic up" aria-hidden="true"></span>';
            } else if (idx === 1) {
                positionClass = 'playoff-zone';
                positionIndicator = ' ↕';
            } else if (idx === 5) {
                positionClass = 'playoff-zone';
                positionIndicator = ' ↕';
            } else if (idx >= 6) {
                positionClass = 'relegation-zone';
                positionIndicator = ' <span class="trend-ic down" aria-hidden="true"></span>';
            }
        } else if (tier === 3) {
            if (idx < 2) {
                positionClass = 'promotion-zone';
                positionIndicator = ' <span class="trend-ic up" aria-hidden="true"></span>';
            } else if (idx === 2) {
                positionClass = 'playoff-zone';
                positionIndicator = ' ↕';
            } else if (idx >= 3) {
                positionClass = 'qualification-zone';
                positionIndicator = ' Q';
            }
        }
    } else if (tierSize >= 10) {
        // Legacy S1 rules (10 beys per tier, 3 tiers)
        if (tier > 1 && idx < 2) {
            positionClass = 'promotion-zone';
            positionIndicator = ' <span class="trend-ic up" aria-hidden="true"></span>';
        } else if (tier > 1 && idx === 2) {
            positionClass = 'playoff-zone';
            positionIndicator = ' ↕';
        } else if (tier < 3 && idx === 7) {
            positionClass = 'qualification-zone';
            positionIndicator = ' ↕';
        } else if (tier < 3 && idx >= 8) {
            positionClass = 'relegation-zone';
            positionIndicator = ' <span class="trend-ic down" aria-hidden="true"></span>';
        } else if (tier === 3 && idx >= 6) {
            positionClass = 'qualification-zone';
            positionIndicator = ' Q';
        }
    } else {
        // S2+ rules (8 beys per tier, 4 tiers)
        // Promotion zone (top 1 for Tier II, else top 2, except Tier I)
        if ((tier > 2 && idx < 2) || (tier === 2 && idx < 1)) {
            positionClass = 'promotion-zone';
            positionIndicator = ' <span class="trend-ic up" aria-hidden="true"></span>';
        }
        // Promotion playoff zone (2nd place in Tier II, 3rd place in Tiers III & IV)
        else if ((tier > 2 && idx === 2) || (tier === 2 && idx === 1)) {
            positionClass = 'playoff-zone';
            positionIndicator = ' ↕';
        }
        // Relegation match zone (7th in Tier I, 6th in Tiers II & III)
        else if ((tier < 4 && idx === 5 && tier > 1) || (tier === 1 && idx === 6)) {
            positionClass = 'qualification-zone';
            positionIndicator = ' ↕';
        }
        // Relegation zone (bottom 2 for Tiers II-III, last rank for Tier I)
        else if ((tier < 4 && tier > 1 && idx >= 6) || (tier === 1 && idx === 7)) {
            positionClass = 'relegation-zone';
            positionIndicator = ' <span class="trend-ic down" aria-hidden="true"></span>';
        }
        // Qualification zone (Tier IV positions 5-8 enter qualification)
        else if (tier === 4 && idx >= 4) {
            positionClass = 'qualification-zone';
            positionIndicator = ' Q';
        }
    }
    
    // Create Bey link with soft hyphens
    const beyLink = `<a href="bey.html?name=${encodeURIComponent(entry.bey)}" class="bey-link">${addSoftHyphens(entry.bey)}</a>`;
    
    // Use Xtreme ELO if available, otherwise fall back to entry.elo
    const displayElo = xtremeEloData[entry.bey] !== undefined ? xtremeEloData[entry.bey] : entry.elo;
    const eloTrendClass = tierStats ? getEloTrendClass(displayElo ?? 0, tierStats) : '';
    const pointDiffClass = tierStats ? getPointDiffClass(entry.point_diff ?? 0, tierStats.maxAbsPointDiff) : '';
    const seasonPointsClass = tierStats && entry.season_points === tierStats.maxSeasonPoints ? 'stat-leader' : '';
    
    // Format position delta if snapshots are available
    let deltaCell = '';
    if (hasSnapshots && entry.position_delta !== undefined) {
        const delta = entry.position_delta;
        let deltaClass = '';
        let deltaSymbol = '';
        
        if (delta > 0) {
            deltaClass = 'delta-up';
            deltaSymbol = `<span class="trend-ic up" aria-hidden="true"></span>${delta}`;
        } else if (delta < 0) {
            deltaClass = 'delta-down';
            deltaSymbol = `<span class="trend-ic down" aria-hidden="true"></span>${Math.abs(delta)}`;
        } else {
            deltaClass = 'delta-same';
            deltaSymbol = '<span class="trend-ic same" aria-hidden="true"></span>';
        }
        
        deltaCell = `<td class="position-delta ${deltaClass}" style="width:2.0rem;min-width:0;">${deltaSymbol}</td>`;
    }
    
    return `
        <tr class="${positionClass}">
            <td>${entry.position}${positionIndicator}</td>
            ${deltaCell}
            <td class="bey-name"><strong>${beyLink}</strong></td>
            <td class="base-col">${entry.matches}</td>
            <td class="base-col">${entry.wins}</td>
            <td class="base-col">${entry.losses}</td>
            <td class="${seasonPointsClass}"><strong>${entry.season_points}</strong></td>
            <td class="adv-col">${entry.points_for}</td>
            <td class="adv-col">${entry.points_against}</td>
            <td class="${pointDiffClass}">${entry.point_diff > 0 ? '+' : ''}${entry.point_diff}</td>
            <td class="adv-col">${entry.rw ?? 0}</td>
            <td class="adv-col">${entry.rl ?? 0}</td>
            <td class="adv-col">${entry.ppr != null && (entry.rw + entry.rl) > 0 ? entry.ppr.toFixed(2) : '—'}</td>
            <td class="adv-col">${entry.ppw != null && entry.rw > 0 ? entry.ppw.toFixed(2) : '—'}</td>
            <td class="${eloTrendClass}">${Math.round(displayElo)}</td>
        </tr>
    `;
}
