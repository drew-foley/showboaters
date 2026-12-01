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

// League pages live one folder down, so their links back to shared files start with "../".
const degenerates = buildDegenerates(root, stories, '../');
const keepers = buildKeepers(root, stories, '../');
write('degenerates', degenerates.html);
write('keepers', keepers.html);
write('', buildHome([degenerates.summary, keepers.summary], ''));
cpSync(join(root, 'assets'), join(root, 'dist', 'assets'), { recursive: true });
// Hand-made pages that are published as they are (not linked from the site's navigation).
if (existsSync(join(root, 'static'))) cpSync(join(root, 'static'), join(root, 'dist'), { recursive: true });
console.log('Built dist/: home, degenerates, keepers');
