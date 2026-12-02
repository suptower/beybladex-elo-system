// ==========================================
// quick-entry module: Fullscreen match mode and touch-friendly bey picker
// Classic script: shares the global scope of quick-entry.js (load order in quick-entry.html).
// ==========================================

// ============================================
// FULLSCREEN MODE FOR MOBILE
// ============================================

/**
 * Enter fullscreen mode for a specific match
 * Provides larger touch-friendly interface for mobile devices
 */
function enterFullscreenMatch(matchIndex) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    const overlay = document.getElementById('fullscreenMatchOverlay');
    if (!overlay) return;
    
    const isComplete = match.winner && match.beyA && match.beyB;
    const hasRounds = match.rounds && match.rounds.length > 0;
    
    // Get sorted beyblade names
    const sortedBeyNames = [...state.beyblades].sort((a, b) => a.name.localeCompare(b.name)).map(bey => bey.name);
    
    // Build fullscreen content
    overlay.innerHTML = `
        <div class="fullscreen-header">
            <span class="fullscreen-title">Match ${match.matchNumber}</span>
            <button class="fullscreen-close-btn" onclick="exitFullscreenMatch()">
                Exit
            </button>
        </div>
        
        <div class="fullscreen-match-content">
            <!-- Bey A Selection -->
            <div class="fullscreen-bey-section">
                <label class="fullscreen-bey-label">Player A</label>
                <button class="fullscreen-bey-picker-btn" onclick="openBeyPicker(${matchIndex}, 'A')">
                    ${match.beyA ? `
                        <img src="./data/beys/${match.beyA}.webp" 
                             alt="${escapeHtml(match.beyA)}" 
                             class="fullscreen-bey-picker-img"
                             onerror="this.style.display='none'">
                        <span class="fullscreen-bey-picker-name">${escapeHtml(match.beyA)}</span>
                    ` : `
                        <span class="fullscreen-bey-picker-placeholder">Tap to Select Bey</span>
                    `}
                </button>
            </div>
            
            <!-- Scores Display -->
            <div class="fullscreen-scores-section">
                <div class="fullscreen-scores-display">
                    <div class="fullscreen-score-value score-a ${match.winner === 'A' ? 'score-winner' : ''}">${match.scoreA}</div>
                    <span class="fullscreen-score-separator">:</span>
                    <div class="fullscreen-score-value score-b ${match.winner === 'B' ? 'score-winner' : ''}">${match.scoreB}</div>
                </div>
                ${isComplete ? `<div class="fullscreen-winner-display">Winner: ${match.winner === 'A' ? match.beyA : match.beyB}</div>` : ''}
            </div>
            
            <!-- Bey B Selection -->
            <div class="fullscreen-bey-section">
                <label class="fullscreen-bey-label">Player B</label>
                <button class="fullscreen-bey-picker-btn" onclick="openBeyPicker(${matchIndex}, 'B')">
                    ${match.beyB ? `
                        <img src="./data/beys/${match.beyB}.webp" 
                             alt="${escapeHtml(match.beyB)}" 
                             class="fullscreen-bey-picker-img"
                             onerror="this.style.display='none'">
                        <span class="fullscreen-bey-picker-name">${escapeHtml(match.beyB)}</span>
                    ` : `
                        <span class="fullscreen-bey-picker-placeholder">Tap to Select Bey</span>
                    `}
                </button>
            </div>
            
            <!-- Match Data Section -->
            ${renderSeasonFields(matchIndex, match)}
            
            <!-- Rounds Section -->
            <div class="fullscreen-rounds-section">
                <div class="fullscreen-rounds-header">
                    Rounds (${match.rounds?.length || 0})
                </div>
                
                ${match.beyA && match.beyB ? renderFullscreenQuickAddButtons(matchIndex, match) : '<div style="padding: 1rem; text-align: center; color: var(--text-light);">Select both Beys to add rounds</div>'}
                
                ${hasRounds ? `
                    <div class="fullscreen-rounds-list">
                        ${renderFullscreenRoundsList(match, matchIndex)}
                    </div>
                ` : ''}
            </div>
            
            <!-- Actions -->
            <div class="fullscreen-actions">
                <button class="fullscreen-action-btn btn-delete" onclick="deleteMatch(${matchIndex}); exitFullscreenMatch();">
                    Delete Match
                </button>
            </div>
        </div>
    `;
    
    // Close hamburger menu if open to ensure clean state before entering fullscreen
    const hamburger = document.getElementById('hamburger');
    const navMenu = document.getElementById('navMenu');
    if (hamburger && navMenu && hamburger.classList.contains('active')) {
        hamburger.classList.remove('active');
        navMenu.classList.remove('active');
        hamburger.setAttribute('aria-expanded', 'false');
    }
    
    // Show overlay
    overlay.classList.add('active');
    
    // Prevent body scroll
    document.body.style.overflow = 'hidden';
}

/**
 * Exit fullscreen mode and return to normal view
 */
function exitFullscreenMatch() {
    const overlay = document.getElementById('fullscreenMatchOverlay');
    if (!overlay) return;
    
    overlay.classList.remove('active');
    document.body.style.overflow = '';
    
    // Re-render matches to update any changes
    renderMatches();
}

/**
 * Re-render the fullscreen overlay if it is currently active
 */
function refreshFullscreenIfActive(matchIndex) {
    const overlay = document.getElementById('fullscreenMatchOverlay');
    if (overlay && overlay.classList.contains('active')) {
        enterFullscreenMatch(matchIndex);
    }
}

/**
 * Render quick add buttons for fullscreen mode
 */
function renderFullscreenQuickAddButtons(matchIndex, match) {
    const MAX_BEY_NAME_LENGTH_FULLSCREEN = 10; // Maximum characters to display for Bey names in fullscreen buttons
    const beyAName = match.beyA ? escapeHtml(match.beyA.substring(0, MAX_BEY_NAME_LENGTH_FULLSCREEN)) : 'A';
    const beyBName = match.beyB ? escapeHtml(match.beyB.substring(0, MAX_BEY_NAME_LENGTH_FULLSCREEN)) : 'B';
    
    return `
        <div class="fullscreen-quick-add">
            ${Object.values(FINISH_TYPES).map(finish => `
                <button class="fullscreen-quick-add-btn" onclick="handleFullscreenRoundClick(this, ${matchIndex}, 'A', '${finish.id}');">
                    <span class="btn-player">${beyAName}</span>
                    <span class="btn-finish">${finishIcon(finish.id)} ${finish.label}</span>
                </button>
                <button class="fullscreen-quick-add-btn" onclick="handleFullscreenRoundClick(this, ${matchIndex}, 'B', '${finish.id}');">
                    <span class="btn-player">${beyBName}</span>
                    <span class="btn-finish">${finishIcon(finish.id)} ${finish.label}</span>
                </button>
            `).join('')}
        </div>
    `;
}

/**
 * Handle fullscreen round button click with visual feedback
 */
function handleFullscreenRoundClick(button, matchIndex, winner, finishType) {
    // Add success class for visual feedback
    button.classList.add('btn-success');
    
    // Add the round
    addRound(matchIndex, winner, finishType);
    
    // Remove success class after animation completes
    setTimeout(() => {
        button.classList.remove('btn-success');
    }, 400);
    
    // Update fullscreen view after a brief delay to show the feedback
    setTimeout(() => {
        updateFullscreenRounds(matchIndex);
    }, 100);
}

/**
 * Render rounds list for fullscreen mode
 */
function renderFullscreenRoundsList(match, matchIndex) {
    if (!match.rounds || match.rounds.length === 0) {
        return '<div style="padding: 1rem; text-align: center; color: var(--text-light);">No rounds recorded</div>';
    }
    
    return match.rounds.map((round, roundIndex) => {
        const winnerLabel = round.winner === 'A' ? (match.beyA || 'A') : (match.beyB || 'B');
        const finishType = FINISH_TYPES[round.finishType?.toUpperCase()] || { label: round.finishType || 'Win' };
        
        return `
            <div class="fullscreen-round-item">
                <span class="round-number">R${roundIndex + 1}</span>
                <span class="round-winner">${escapeHtml(winnerLabel)}</span>
                <span class="round-finish">${escapeHtml(finishType.label)}</span>
                <button class="round-remove-btn" onclick="removeRound(${matchIndex}, ${roundIndex}); updateFullscreenRounds(${matchIndex});" aria-label="Remove round"><i class="ic ic-close" aria-hidden="true"></i></button>
            </div>
        `;
    }).join('');
}

/**
 * Update the rounds section in fullscreen mode after changes
 */
function updateFullscreenRounds(matchIndex) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    // Re-render the entire fullscreen view to reflect changes
    enterFullscreenMatch(matchIndex);
}

// ============================================
// BEY PICKER MODAL (for touch-friendly selection)
// ============================================

/**
 * Open the bey picker modal for selecting a bey
 * @param {number} matchIndex - Index of the match
 * @param {string} player - 'A' or 'B' to indicate which player's bey is being selected
 */
function openBeyPicker(matchIndex, player) {
    const match = state.matches[matchIndex];
    if (!match) return;
    
    const currentSelection = player === 'A' ? match.beyA : match.beyB;
    
    // Get bey data with images
    const sortedBeys = [...state.beyblades].sort((a, b) => a.name.localeCompare(b.name));
    
    // Create modal HTML
    const modalHTML = `
        <div class="bey-picker-backdrop" onclick="closeBeyPicker()"></div>
        <div class="bey-picker-modal">
            <div class="bey-picker-header">
                <h3 class="bey-picker-title">Select Bey for Player ${player}</h3>
                <button class="bey-picker-close" onclick="closeBeyPicker()" aria-label="Close"><i class="ic ic-close" aria-hidden="true"></i></button>
            </div>
            <div class="bey-picker-search">
                <input 
                    type="text" 
                    id="beyPickerSearch" 
                    class="bey-picker-search-input" 
                    placeholder="Search beys..." 
                    oninput="filterBeyPicker(this.value)"
                />
            </div>
            <div class="bey-picker-grid" id="beyPickerGrid">
                ${sortedBeys.map(bey => {
                    const imagePath = `./data/beys/${bey.name}.webp`;
                    const isSelected = currentSelection === bey.name;
                    const escapedName = escapeHtml(bey.name);
                    return `
                        <div class="bey-picker-item ${isSelected ? 'selected' : ''}" 
                             onclick="selectBeyFromPicker(${matchIndex}, '${player}', '${bey.name}')"
                             data-bey-name="${escapedName.toLowerCase()}">
                            <div class="bey-picker-item-image">
                                <img src="${imagePath}" alt="${escapedName}" onerror="this.src='${BEY_IMAGE_FALLBACK}'">
                            </div>
                            <div class="bey-picker-item-name">${escapedName}</div>
                            ${isSelected ? '<div class="bey-picker-item-check">✓</div>' : ''}
                        </div>
                    `;
                }).join('')}
            </div>
            <div class="bey-picker-footer">
                <button class="bey-picker-cancel" onclick="closeBeyPicker()">Cancel</button>
            </div>
        </div>
    `;
    
    // Create or get the picker container
    let pickerContainer = document.getElementById('beyPickerContainer');
    if (!pickerContainer) {
        pickerContainer = document.createElement('div');
        pickerContainer.id = 'beyPickerContainer';
        pickerContainer.className = 'bey-picker-container';
        document.body.appendChild(pickerContainer);
    }
    
    pickerContainer.innerHTML = modalHTML;
    pickerContainer.classList.add('active');
    
    // Prevent body scroll
    document.body.style.overflow = 'hidden';
    
    // Do not auto-focus the search input — on mobile this would immediately
    // pop up the on-screen keyboard before the user requests it.
}

/**
 * Close the bey picker modal
 */
function closeBeyPicker() {
    const pickerContainer = document.getElementById('beyPickerContainer');
    if (pickerContainer) {
        pickerContainer.classList.remove('active');
        // Restore body scroll if fullscreen is still active, otherwise let exitFullscreenMatch handle it
        const overlay = document.getElementById('fullscreenMatchOverlay');
        if (overlay && overlay.classList.contains('active')) {
            document.body.style.overflow = 'hidden'; // Keep scroll disabled while fullscreen is active
        } else {
            document.body.style.overflow = '';
        }
    }
}

/**
 * Select a bey from the picker and update the match
 * @param {number} matchIndex - Index of the match
 * @param {string} player - 'A' or 'B'
 * @param {string} beyName - Name of the selected bey
 */
function selectBeyFromPicker(matchIndex, player, beyName) {
    updateBey(matchIndex, player, beyName);
    closeBeyPicker();
    // Refresh the fullscreen view to show the updated selection
    enterFullscreenMatch(matchIndex);
}

/**
 * Filter bey picker grid based on search input
 * @param {string} searchTerm - The search term entered by user
 */
function filterBeyPicker(searchTerm) {
    const grid = document.getElementById('beyPickerGrid');
    if (!grid) return;
    
    const items = grid.querySelectorAll('.bey-picker-item');
    const lowerSearch = searchTerm.toLowerCase().trim();
    
    items.forEach(item => {
        const beyName = item.getAttribute('data-bey-name');
        if (beyName && beyName.includes(lowerSearch)) {
            item.style.display = '';
        } else {
            item.style.display = 'none';
        }
    });
}
