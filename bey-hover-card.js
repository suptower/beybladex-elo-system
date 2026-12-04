// bey-hover-card.js - Reusable hover card component for bey previews
// Shows a mini preview card similar to wiki cards when hovering over bey names

// Constants for hover card dimensions
const HOVER_CARD_WIDTH = 280;
const HOVER_CARD_ESTIMATED_HEIGHT = 300; // Estimated height before card is rendered
const HOVER_CARD_PADDING = 10;

let beysDataCache = null;
let leaderboardDataCache = null;
let rpgStatsDataCache = null;
let hoverCardElement = null;
let hoverTimeout = null;
let hideTimeout = null;

// Load bey data once and cache it
async function loadBeysData() {
    if (beysDataCache) return beysDataCache;
    
    try {
        const response = await fetch(DATA_PATHS.BEYS_DATA_JSON);
        if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
        beysDataCache = await response.json();
        return beysDataCache;
    } catch (error) {
        console.warn('Could not load beys data for hover cards:', error);
        return [];
    }
}

// Load leaderboard data for ELO and Power Index
async function loadLeaderboardData() {
    if (leaderboardDataCache) return leaderboardDataCache;
    
    try {
        const response = await fetch(DATA_PATHS.ADVANCED_LEADERBOARD_CSV);
        if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
        const text = await response.text();
        leaderboardDataCache = parseHoverCardCSV(text);
        return leaderboardDataCache;
    } catch (error) {
        console.warn('Could not load leaderboard data for hover cards:', error);
        return [];
    }
}

// Load RPG stats data for archetype information
async function loadRpgStatsData() {
    if (rpgStatsDataCache) return rpgStatsDataCache;
    
    try {
        const response = await fetch(DATA_PATHS.RPG_STATS_JSON);
        if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
        rpgStatsDataCache = await response.json();
        return rpgStatsDataCache;
    } catch (error) {
        console.warn('Could not load RPG stats data for hover cards:', error);
        return {};
    }
}

// Parse CSV text to array of objects
function parseHoverCardCSV(text) {
    const lines = text.trim().split(/\r?\n/);
    const headers = lines[0].split(',').map(h => h.trim());
    
    return lines.slice(1).map(line => {
        const values = line.split(',').map(v => v.trim());
        const obj = {};
        headers.forEach((h, i) => obj[h] = values[i]);
        return obj;
    });
}

// Find leaderboard entry by name
function findLeaderboardEntry(name) {
    if (!leaderboardDataCache || !name) return null;
    const normalizedSearch = normalizeHoverBeyName(name);
    
    return leaderboardDataCache.find(entry => {
        const entryName = entry.Name || entry.Bey || '';
        return normalizeHoverBeyName(entryName) === normalizedSearch;
    });
}

// Find archetype data by name
function findArchetypeData(name) {
    if (!rpgStatsDataCache || !name) return null;
    const normalizedSearch = normalizeHoverBeyName(name);
    
    // Try exact match on key first
    for (const [key, value] of Object.entries(rpgStatsDataCache)) {
        if (normalizeHoverBeyName(key) === normalizedSearch) {
            return value.archetype || null;
        }
    }
    
    return null;
}

// Normalize bey name for matching
function normalizeHoverBeyName(name) {
    if (!name) return '';
    return name.toLowerCase().replace(/[\s\-_]/g, '');
}

// Find bey by name in cached data
function findBeyByName(name) {
    if (!beysDataCache || !name) return null;
    const normalizedSearch = normalizeHoverBeyName(name);
    
    // Try exact match on blade name first
    let found = beysDataCache.find(b => normalizeHoverBeyName(b.blade) === normalizedSearch);
    if (found) return found;
    
    // Then try full name match
    found = beysDataCache.find(b => normalizeHoverBeyName(b.name) === normalizedSearch);
    if (found) return found;
    
    // Try partial match on blade
    found = beysDataCache.find(b => 
        normalizeHoverBeyName(b.blade).includes(normalizedSearch) || 
        normalizedSearch.includes(normalizeHoverBeyName(b.blade))
    );
    return found;
}

// Create the hover card element if it doesn't exist
function createHoverCard() {
    if (hoverCardElement) return hoverCardElement;
    
    hoverCardElement = document.createElement('div');
    hoverCardElement.className = 'bey-hover-card';
    hoverCardElement.innerHTML = `
        <div class="hover-card-inner">
            <div class="hover-card-image">
                <img src="" alt="" loading="lazy">
                <div class="hover-card-type"></div>
            </div>
            <div class="hover-card-content">
                <div class="hover-card-title-row">
                    <h4 class="hover-card-title"></h4>
                    <span class="hover-card-rank"></span>
                </div>
                <p class="hover-card-code"></p>
                <div class="hover-card-archetype"></div>
                <div class="hover-card-stats"></div>
                <p class="hover-card-description"></p>
                <div class="hover-card-parts"></div>
                <div class="hover-card-footer">Click to view full profile</div>
            </div>
        </div>
    `;
    document.body.appendChild(hoverCardElement);
    
    // Keep hover card visible when mouse is over it
    hoverCardElement.addEventListener('mouseenter', () => {
        clearTimeout(hideTimeout);
    });
    
    hoverCardElement.addEventListener('mouseleave', () => {
        hideHoverCard();
    });
    
    return hoverCardElement;
}

// Get color class for ELO value
function getHoverEloClass(elo) {
    if (isNaN(elo)) return '';
    if (elo >= 1050) return 'trend-very-positive';
    if (elo >= 1010) return 'trend-positive';
    if (elo >= 990) return 'trend-neutral';
    if (elo >= 950) return 'trend-negative';
    return 'trend-very-negative';
}

// Get color class for Power Index value
function getHoverPowerIndexClass(pwr) {
    if (isNaN(pwr)) return '';
    if (pwr >= 80) return 'trend-very-positive';
    if (pwr >= 60) return 'trend-positive';
    if (pwr >= 40) return 'trend-neutral';
    if (pwr >= 20) return 'trend-negative';
    return 'trend-very-negative';
}

// Show hover card with bey data
function showHoverCard(beyData, targetElement, leaderboardEntry, archetypeData) {
    if (!beyData) return;
    
    const card = createHoverCard();
    
    // Populate card content
    const img = card.querySelector('.hover-card-image img');
    img.src = beyData.image;
    img.alt = beyData.name;
    
    const type = card.querySelector('.hover-card-type');
    type.textContent = beyData.type;
    type.className = `hover-card-type ${beyData.type.toLowerCase()}`;
    
    card.querySelector('.hover-card-title').textContent = beyData.name;
    
    // Populate rank badge
    const rankBadge = card.querySelector('.hover-card-rank');
    if (leaderboardEntry && leaderboardEntry.Platz) {
        const rank = leaderboardEntry.Platz;
        let rankClass = 'hover-card-rank';
        if (rank === '1') rankClass += ' rank-gold';
        else if (rank === '2') rankClass += ' rank-silver';
        else if (rank === '3') rankClass += ' rank-bronze';
        rankBadge.className = rankClass;
        rankBadge.textContent = `#${rank}`;
        rankBadge.style.display = 'inline-block';
    } else {
        rankBadge.style.display = 'none';
    }
    
    const codeEl = card.querySelector('.hover-card-code');
    if (beyData.code) {
        codeEl.textContent = beyData.code;
        codeEl.style.display = 'inline-block';
        // Set line class
        codeEl.className = 'hover-card-code';
        if (beyData.code.startsWith('BX')) codeEl.classList.add('basic-line');
        else if (beyData.code.startsWith('UX')) codeEl.classList.add('unique-line');
        else if (beyData.code.startsWith('CX')) codeEl.classList.add('custom-line');
    } else {
        codeEl.style.display = 'none';
    }
    
    // Populate archetype section
    const archetypeEl = card.querySelector('.hover-card-archetype');
    if (archetypeData && archetypeData.name) {
        // Clear previous content and remove old category classes
        archetypeEl.innerHTML = '';
        archetypeEl.className = 'hover-card-archetype';
        
        // Add category-based color class to the container
        if (archetypeData.category) {
            archetypeEl.classList.add(`archetype-category-${archetypeData.category}`);
        }
        
        // Create and append icon
        const iconSpan = document.createElement('span');
        iconSpan.className = 'hover-card-archetype-icon';
        const iconImg = document.createElement('img');
        iconImg.className = 'arch-ic';
        iconImg.alt = '';
        iconImg.src = 'icons/archetypes/' + String(archetypeData.name).toLowerCase().replace(/[^a-z]+/g, '-') + '.svg';
        iconImg.onerror = () => iconImg.remove();
        iconSpan.appendChild(iconImg);
        archetypeEl.appendChild(iconSpan);
        
        // Create and append name
        const nameSpan = document.createElement('span');
        nameSpan.className = 'hover-card-archetype-name';
        nameSpan.textContent = archetypeData.name;
        archetypeEl.appendChild(nameSpan);
        
        archetypeEl.style.display = 'flex';
    } else {
        archetypeEl.style.display = 'none';
    }
    
    card.querySelector('.hover-card-description').textContent = beyData.description || '';
    
    // Build stats section (ELO and Power Index)
    const statsContainer = card.querySelector('.hover-card-stats');
    statsContainer.innerHTML = '';
    
    if (leaderboardEntry) {
        const elo = parseInt(leaderboardEntry.ELO);
        const powerIndex = parseFloat(leaderboardEntry.PowerIndex);
        
        // Get the ELO class for the glow effect
        const eloClass = getHoverEloClass(elo);
        
        // Remove any existing trend classes from stats container
        statsContainer.className = 'hover-card-stats';
        
        // Add the ELO trend class to the stats container for glow effect
        if (eloClass) {
            statsContainer.classList.add(eloClass);
        }
        
        statsContainer.innerHTML = `
            <div class="hover-card-stat">
                <span class="hover-stat-label">ELO</span>
                <span class="hover-stat-value ${eloClass}">${leaderboardEntry.ELO || '-'}</span>
            </div>
            <div class="hover-card-stat">
                <span class="hover-stat-label">PWR</span>
                <span class="hover-stat-value ${getHoverPowerIndexClass(powerIndex)}">${leaderboardEntry.PowerIndex || '-'}</span>
            </div>
        `;
        statsContainer.style.display = 'flex';
    } else {
        statsContainer.style.display = 'none';
    }
    
    // Build parts list
    const partsContainer = card.querySelector('.hover-card-parts');
    partsContainer.innerHTML = '';
    
    const parts = [
        { label: 'Blade', value: beyData.blade },
        { label: 'Ratchet', value: beyData.ratchet_integrated_bit ? null : beyData.ratchet },
        { label: 'Bit', value: beyData.ratchet_integrated_bit || beyData.bit }
    ];
    
    parts.forEach(part => {
        if (part.value) {
            const partEl = document.createElement('div');
            partEl.className = 'hover-card-part';
            partEl.innerHTML = `<span class="part-label">${part.label}:</span> <span class="part-value">${part.value}</span>`;
            partsContainer.appendChild(partEl);
        }
    });
    
    // Position the card near the target element
    positionHoverCard(card, targetElement);
    
    // Show the card
    card.classList.add('visible');
}

// Position the hover card near the target element
function positionHoverCard(card, targetElement) {
    const targetRect = targetElement.getBoundingClientRect();
    const cardHeight = card.offsetHeight || HOVER_CARD_ESTIMATED_HEIGHT;
    
    let left = targetRect.left + window.scrollX;
    let top = targetRect.bottom + window.scrollY + HOVER_CARD_PADDING;
    
    // Check if card would go off right edge of screen
    if (left + HOVER_CARD_WIDTH > window.innerWidth) {
        left = window.innerWidth - HOVER_CARD_WIDTH - HOVER_CARD_PADDING;
    }
    
    // Check if card would go off left edge
    if (left < HOVER_CARD_PADDING) {
        left = HOVER_CARD_PADDING;
    }
    
    // Check if card would go off bottom of viewport
    if (targetRect.bottom + cardHeight + HOVER_CARD_PADDING > window.innerHeight) {
        // Position above the element instead
        top = targetRect.top + window.scrollY - cardHeight - HOVER_CARD_PADDING;
    }
    
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
}

// Hide the hover card
function hideHoverCard() {
    if (hoverCardElement) {
        hoverCardElement.classList.remove('visible');
    }
}

// Initialize hover functionality for bey links
function initBeyHoverCards() {
    // Load beys data, leaderboard data, and RPG stats data first
    Promise.all([loadBeysData(), loadLeaderboardData(), loadRpgStatsData()]).then(() => {
        // Use event delegation for better performance
        document.addEventListener('mouseover', handleMouseOver);
        document.addEventListener('mouseout', handleMouseOut);
    });
}

// Handle mouseover events
async function handleMouseOver(event) {
    const link = event.target.closest('.bey-link');
    if (!link) return;
    
    // Clear any pending hide timeout
    clearTimeout(hideTimeout);
    
    // Debounce the show to prevent flickering
    clearTimeout(hoverTimeout);
    hoverTimeout = setTimeout(async () => {
        // Get the bey name from the link
        let beyName = link.textContent.trim();
        
        // Try to extract from href if available (e.g., bey.html?name=FoxBrush)
        const href = link.getAttribute('href');
        if (href && href.includes('?') && href.includes('name=')) {
            const queryString = href.split('?')[1];
            if (queryString) {
                const urlParams = new URLSearchParams(queryString);
                beyName = urlParams.get('name') || beyName;
            }
        }
        
        // Find bey data and leaderboard entry
        const beyData = findBeyByName(beyName);
        const leaderboardEntry = findLeaderboardEntry(beyName);
        const archetypeData = findArchetypeData(beyName);
        if (beyData) {
            showHoverCard(beyData, link, leaderboardEntry, archetypeData);
        }
    }, 200); // 200ms delay before showing
}

// Handle mouseout events
function handleMouseOut(event) {
    const link = event.target.closest('.bey-link');
    if (!link) return;
    
    // Clear pending show timeout
    clearTimeout(hoverTimeout);
    
    // Delay hiding to allow moving to the hover card
    hideTimeout = setTimeout(() => {
        hideHoverCard();
    }, 100);
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBeyHoverCards);
} else {
    initBeyHoverCards();
}
