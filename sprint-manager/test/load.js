// Loads the game's browser scripts into Node for headless tests.
const path = require('path');
const FILES = ['rng', 'data', 'sprint', 'wardrobe', 'athlete', 'calendar', 'race', 'records', 'world', 'lab', 'game'];
for (const f of FILES) require(path.join(__dirname, '..', 'js', f + '.js'));
module.exports = globalThis.OSS;
