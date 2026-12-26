// Builds the static site into dist/: a home page and one page per league.
import { readFileSync, writeFileSync, mkdirSync, existsSync, cpSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDegenerates } from './degenerates.mjs';
import { buildKeepers } from './keepers.mjs';
import { buildHome } from './home.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const storiesFile = join(root, 'content', 'stories.json');
const stories = existsSync(storiesFile) ? JSON.parse(readFileSync(storiesFile, 'utf8')) : {};

function write(path, html) {
  const file = join(root, 'dist', path, 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

// Player cards and the NFL schedule, for the full matchup pages.
const readData = (file, empty) => (existsSync(join(root, 'data', file)) ? JSON.parse(readFileSync(join(root, 'data', file), 'utf8')) : empty);
const extras = { players: readData('players.json', { players: {} }), nfl: readData('nfl.json', { teams: {}, games: {}, status: {} }) };
// League pages live one folder down, so their links back to shared files start with "../".
const degenerates = buildDegenerates(root, stories, '../', extras);
const keepers = buildKeepers(root, stories, '../', extras);
write('degenerates', degenerates.html);
write('keepers', keepers.html);
write('degenerates/matchups', degenerates.matchupsHtml);
write('keepers/matchups', keepers.matchupsHtml);
write('', buildHome([degenerates.summary, keepers.summary], ''));
cpSync(join(root, 'assets'), join(root, 'dist', 'assets'), { recursive: true });
// The published copy of the player cards doubles as the news cache for the next update (see fetch.mjs).
if (existsSync(join(root, 'data', 'players.json'))) {
  mkdirSync(join(root, 'dist', 'data'), { recursive: true });
  cpSync(join(root, 'data', 'players.json'), join(root, 'dist', 'data', 'players.json'));
}
// Hand-made pages that are published as they are (not linked from the site's navigation).
if (existsSync(join(root, 'static'))) cpSync(join(root, 'static'), join(root, 'dist'), { recursive: true });
console.log('Built dist/: home, degenerates, keepers, and a matchups page for each league');
