// Navigation enhancements - active page indicators and breadcrumbs
(function() {
    'use strict';
    
    // Get current page path
    const currentPath = window.location.pathname;
    const currentPage = currentPath.split('/').pop() || 'index.html';
    
    // Add active class to current page link in navigation
    function setActiveNavLink() {
        const navLinks = document.querySelectorAll('nav a[href]:not(.nav-dropdown-toggle)');
        navLinks.forEach(link => {
            const href = link.getAttribute('href');
            if (href === currentPage || (currentPage === '' && href === 'index.html')) {
                link.classList.add('active');
                // Also mark parent dropdown as active
                const dropdown = link.closest('.nav-dropdown');
                if (dropdown) {
                    const toggle = dropdown.querySelector('.nav-dropdown-toggle');
                    if (toggle) {
                        toggle.classList.add('active');
                    }
                }
            }
        });
    }
    
    // Generate and insert breadcrumb navigation
    function addBreadcrumbs() {
        // Don't add breadcrumbs on homepage
        if (currentPage === 'index.html' || currentPage === '') {
            return;
        }
        
        // Define page titles and categories
        const pageInfo = {
            'leaderboard.html': { title: 'Leaderboard', category: 'Rankings' },
            'glicko-leaderboard.html': { title: 'Glicko-2 Ranking', category: 'Rankings' },
            'levels.html': { title: 'Levels', category: 'Rankings' },
            'milestones.html': { title: 'Milestones', category: 'Rankings' },
            'wiki.html': { title: 'Wiki', category: 'Beys' },
            'beys.html': { title: 'Beys', category: 'Beys' },
            'bey.html': { title: 'Bey Details', category: 'Beys' },
            'compare.html': { title: 'Compare', category: 'Beys' },
            'head-to-head.html': { title: 'Head-to-Head', category: 'Beys' },
            'counters.html': { title: 'Counters', category: 'Beys' },
            'matches.html': { title: 'Matches', category: 'Matches & Seasons' },
            'seasons.html': { title: 'Seasons', category: 'Matches & Seasons' },
            'season.html': { title: 'Season Details', category: 'Matches & Seasons' },
            'tournaments.html': { title: 'Tournaments', category: 'Matches & Seasons' },
            'upsets.html': { title: 'Upsets', category: 'Matches & Seasons' },
            'newsfeed.html': { title: 'Newsfeed', category: 'Matches & Seasons' },
            'analytics.html': { title: 'Analysis', category: 'Analysis' },
            'plots.html': { title: 'Plots', category: 'Analysis' },
            'gallery.html': { title: 'Gallery', category: 'Analysis' },
            'matchup-matrix.html': { title: 'Matchup Matrix', category: 'Analysis' },
            'archetype-dashboard.html': { title: 'Archetypes', category: 'Analysis' },
            'beytype-dashboard.html': { title: 'Native Types', category: 'Analysis' },
            'stadium-stats.html': { title: 'Stadium Stats', category: 'Analysis' },
            'meta-balance.html': { title: 'Meta Balance', category: 'Analysis' },
            'stats-table.html': { title: 'Full Statistics', category: 'Analysis' },
            'network.html': { title: 'Network Graph', category: 'Analysis' },
            'quick-entry.html': { title: 'Quick Entry', category: 'Tools' },
            'random-draw.html': { title: 'Random Draw', category: 'Tools' },
            'simulator.html': { title: 'Simulator', category: 'Tools' },
            'predictor.html': { title: 'Predictor', category: 'Tools' },
            'recommended-matches.html': { title: 'Recommended Matches', category: 'Tools' },
            'elo-system.html': { title: 'How Elo Works', category: 'Info' },
            'changelog.html': { title: 'Changelog', category: 'Info' },
            'ruleset-archive.html': { title: 'Ruleset Archive', category: 'Matches & Seasons' },
            'season-stats.html': { title: 'Season Statistics', category: 'Matches & Seasons' }
        };
        
        const info = pageInfo[currentPage];
        if (!info) {
            return; // Unknown page, skip breadcrumbs
        }
        
        // Create breadcrumb HTML
        const breadcrumbHTML = `
            <nav class="breadcrumb" aria-label="Breadcrumb">
                <a href="index.html">Home</a>
                <span class="breadcrumb-separator">›</span>
                ${info.category && info.category !== info.title ? `<span class="breadcrumb-current">${info.category}</span>
                <span class="breadcrumb-separator">›</span>` : ''}
                <span class="breadcrumb-current">${info.title}</span>
            </nav>
        `;
        
        // Insert breadcrumb after header, before main content
        // Own bar in the site frame, so the position does not depend on the
        // padding of the page container.
        const main = document.querySelector('main');
        if (main) {
            main.insertAdjacentHTML('beforebegin', '<div class="breadcrumb-bar">' + breadcrumbHTML + '</div>');
        }
    }
    
    // Initialize when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function() {
            setActiveNavLink();
            addBreadcrumbs();
        });
    } else {
        setActiveNavLink();
        addBreadcrumbs();
    }
})();
