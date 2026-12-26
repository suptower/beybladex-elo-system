// ==========================================
// season module: global handlers for inline onclick attributes
// Must load after every other season script, because the functions have to exist when these lines run.
// ==========================================

// Expose handlers to global scope for onclick attributes
window.toggleSection = toggleSection;
window.toggleTierSimulation = toggleTierSimulation;
window.resetTierSimulations = resetTierSimulations;
window.changeMatchday = changeMatchday;
window.handleFixtureScoreInput = handleFixtureScoreInput;

// Expose copyMatchId to global scope for onclick handlers
window.copyMatchId = copyMatchId;
