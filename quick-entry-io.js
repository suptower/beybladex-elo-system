// ==========================================
// quick-entry module: JSON/CSV export and import
// Classic script: shares the global scope of quick-entry.js (load order in quick-entry.html).
// ==========================================

// ============================================
// EXPORT/IMPORT
// ============================================
function exportJSON() {
    const data = {
        tournament: state.tournament,
        matches: state.matches,
        exportDate: new Date().toISOString(),
        version: '2.0' // Updated version for rounds support
    };
    
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    // filename should be: ddmmyy_session.json
    const todayDate = new Date();
    const filename = `${String(todayDate.getDate()).padStart(2, '0')}${String(todayDate.getMonth() + 1).padStart(2, '0')}${String(todayDate.getFullYear()).slice(-2)}_session.json`;
    downloadFile(url, filename);
    
    showToast('Exported as JSON', 'success');
}

function exportCSV() {
    // Export match-level CSV with season fields from each match
    const headers = ['MatchID', 'Date', 'BeyA', 'BeyB', 'ScoreA', 'ScoreB', 'MatchType', 'SeasonID', 'Tier', 'Matchday', 'arena'];
    const rows = state.matches.map((match, i) => {
        const date = match.timestamp ? new Date(match.timestamp).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
        return [
            `M${String(i + 1).padStart(4, '0')}`,
            date,
            match.beyA || '',
            match.beyB || '',
            match.scoreA,
            match.scoreB,
            match.matchType || 'exhibition',
            match.seasonId || '',
            match.tier || '',
            match.matchday || '',
            match.arena || 'Xtreme'
        ];
    });
    
    const csv = [headers, ...rows].map(row => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    
    // filename should be: ddmmyy_session_matches.csv
    const todayDate = new Date();
    const filename = `${String(todayDate.getDate()).padStart(2, '0')}${String(todayDate.getMonth() + 1).padStart(2, '0')}${String(todayDate.getFullYear()).slice(-2)}_session_matches.csv`;
    downloadFile(url, filename);
    
    showToast('Exported as CSV', 'success');
}

// Export detailed rounds CSV
function exportRoundsCSV() {
    // Format compatible with ./data/matches/rounds.csv
    const headers = ['MatchID', 'round_number', 'winner', 'finish_type', 'points_awarded', 'notes'];
    const rows = [];
    
    state.matches.forEach((match, i) => {
        const matchId = `M${String(i + 1).padStart(4, '0')}`;
        if (match.rounds && match.rounds.length > 0) {
            match.rounds.forEach(round => {
                const winnerName = round.winner === 'A' ? match.beyA : match.beyB;
                const finishType = round.finishType || '';
                // Get points for the finish type
                const finishTypeObj = Object.values(FINISH_TYPES).find(ft => ft.id === finishType);
                const points = finishTypeObj ? finishTypeObj.points : '';
                rows.push([
                    matchId,
                    round.roundIndex + 1,
                    winnerName || round.winner,
                    finishType,
                    points,
                    '' // notes column (empty by default)
                ]);
            });
        }
    });
    
    const csv = [headers, ...rows].map(row => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    
    // filename should be: ddmmyy_session_rounds.csv
    const todayDate = new Date();
    const filename = `${String(todayDate.getDate()).padStart(2, '0')}${String(todayDate.getMonth() + 1).padStart(2, '0')}${String(todayDate.getFullYear()).slice(-2)}_session_rounds.csv`;
    downloadFile(url, filename);
    
    showToast('Exported rounds as CSV', 'success');
}

function downloadFile(url, filename) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

function handleImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    
    reader.onload = (event) => {
        try {
            const content = event.target.result;
            
            if (file.name.endsWith('.json')) {
                importJSON(content);
            } else if (file.name.endsWith('.csv')) {
                importCSV(content);
            } else {
                showToast('Unsupported file format', 'error');
            }
        } catch (error) {
            console.error('Import error:', error);
            showToast('Error importing file', 'error');
        }
    };
    
    reader.readAsText(file);
    e.target.value = ''; // Reset file input
}

function importJSON(content) {
    const data = JSON.parse(content);

    const mapImportedMatch = (match, i) => {
        const rounds = Array.isArray(match.rounds) ? match.rounds : [];
        const scoreA = parseInt(match.scoreA ?? match.score_a) || 0;
        const scoreB = parseInt(match.scoreB ?? match.score_b) || 0;
        const matchdayRaw = match.matchday ?? match.match_day ?? '';
        const parsedMatchday = parseInt(matchdayRaw);
        const matchday = Number.isFinite(parsedMatchday) ? parsedMatchday : '';

        const normalizedMatchType = String(match.matchType || match.match_type || DEFAULT_MATCH_TYPE).toLowerCase();
        const imported = {
            id: match.id || match.match_id || generateUniqueId(),
            matchNumber: match.matchNumber || match.match_number || i + 1,
            beyA: match.beyA || match.bey_a || '',
            beyB: match.beyB || match.bey_b || '',
            rounds,
            scoreA,
            scoreB,
            winner: match.winner || null,
            timestamp: match.timestamp || null,
            matchType: normalizedMatchType,
            seasonId: match.seasonId || match.season_id || '',
            tier: match.tier ?? '',
            matchday,
            arena: match.arena || 'Xtreme'
        };
        
        // If rounds exist, recalculate scores from rounds
        if (imported.rounds.length > 0) {
            const { scoreA: roundScoreA, scoreB: roundScoreB } = calculateScoresFromRounds(imported);
            imported.scoreA = roundScoreA;
            imported.scoreB = roundScoreB;
        }
        imported.winner = determineWinner(imported.scoreA, imported.scoreB);
        
        return imported;
    };
    
    if (data.tournament) {
        state.tournament = data.tournament;
        document.getElementById('tournamentName').value = state.tournament.name || '';
        document.getElementById('roundNumber').value = state.tournament.round || 1;
        document.getElementById('formatSelect').value = state.tournament.format || 'swiss';
    }
    
    if (Array.isArray(data)) {
        state.matches = data.map(mapImportedMatch);
    } else if (data.matches && Array.isArray(data.matches)) {
        state.matches = data.matches.map(mapImportedMatch);
    }
    
    saveToStorage();
    renderMatches();
    updateStatusBar();
    showToast('Imported JSON data', 'success');
}

function importCSV(content) {
    const lines = content.trim().split(/\r?\n/);
    const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
    const compactHeaders = headers.map(h => h.replace(/[\s_]+/g, ''));
    
    // Find column indices
    const beyAIndex = compactHeaders.findIndex(h => h === 'beya');
    const beyBIndex = compactHeaders.findIndex(h => h === 'beyb');
    const scoreAIndex = compactHeaders.findIndex(h => h === 'scorea');
    const scoreBIndex = compactHeaders.findIndex(h => h === 'scoreb');
    const matchTypeIndex = compactHeaders.findIndex(h => h === 'matchtype');
    const seasonIdIndex = compactHeaders.findIndex(h => h === 'seasonid');
    const tierIndex = compactHeaders.findIndex(h => h === 'tier');
    const matchdayIndex = compactHeaders.findIndex(h => h === 'matchday');
    const arenaIndex = compactHeaders.findIndex(h => h === 'arena');
    
    if (beyAIndex === -1 || beyBIndex === -1) {
        showToast('CSV must have BeyA and BeyB columns', 'error');
        return;
    }
    
    state.matches = lines.slice(1).filter(line => line.trim()).map((line, i) => {
        // Simple CSV parsing - handles basic cases
        const values = line.split(',').map(v => v.trim());
        const scoreA = scoreAIndex !== -1 ? parseInt(values[scoreAIndex]) || 0 : 0;
        const scoreB = scoreBIndex !== -1 ? parseInt(values[scoreBIndex]) || 0 : 0;
        const matchTypeRaw = matchTypeIndex !== -1 && values[matchTypeIndex] ? values[matchTypeIndex] : '';
        const matchType = matchTypeRaw ? matchTypeRaw.toLowerCase() : DEFAULT_MATCH_TYPE;
        const seasonId = seasonIdIndex !== -1 && values[seasonIdIndex] ? values[seasonIdIndex] : '';
        const tier = tierIndex !== -1 && values[tierIndex] ? values[tierIndex] : '';
        const parsedMatchday = matchdayIndex !== -1 ? parseInt(values[matchdayIndex]) : NaN;
        const matchday = Number.isFinite(parsedMatchday) ? parsedMatchday : '';
        const arena = arenaIndex !== -1 && values[arenaIndex] ? values[arenaIndex] : 'Xtreme';
        
        const winner = determineWinner(scoreA, scoreB);
        
        return {
            id: generateUniqueId(),
            matchNumber: i + 1,
            beyA: values[beyAIndex] || '',
            beyB: values[beyBIndex] || '',
            rounds: [], // Start with empty rounds for CSV imports
            scoreA,
            scoreB,
            winner,
            timestamp: new Date().toISOString(),
            matchType,
            seasonId,
            tier,
            matchday,
            arena
        };
    });
    
    saveToStorage();
    renderMatches();
    updateStatusBar();
    showToast(`Imported ${state.matches.length} matches from CSV`, 'success');
}
