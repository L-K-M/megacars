// Runs in the renderer before the game starts. The game needs nothing from
// the main process: this only documents the sandbox setup and keeps the
// door open for a future, minimal API. Everything here runs with
// contextIsolation on, nodeIntegration off and sandbox on.

module.exports = {};
