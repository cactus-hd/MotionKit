import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('package and document metadata use Motion Kit branding', async () => {
  const pkg = JSON.parse(await read('package.json'));
  const html = await read('index.html');
  const locale = await read('src/i18n.ts');
  assert.equal(pkg.name, 'motion-kit');
  assert.equal(pkg.version, '0.7.0');
  assert.match(await read('src/components/HomePage.tsx'), /<code>0\.7\.0<\/code>/);
  assert.match(html, /<title>Motion Kit<\/title>/);
  assert.match(html, /href="\/logo\.png"/);
  assert.match(locale, /appName: 'Motion Kit'/);
});

test('the supplied logo is installed as the app logo asset', () => {
  assert.equal(existsSync(new URL('../public/logo.png', import.meta.url)), true);
});

test('bottom dock has four real destinations and a separate create action', async () => {
  const component = await read('src/components/HomePage.tsx');
  const styles = await read('src/styles.css');
  assert.match(component, /id: 'home'/);
  assert.match(component, /id: 'templates'/);
  assert.match(component, /id: 'projects'/);
  assert.match(component, /id: 'settings'/);
  assert.match(component, /className="bottom-nav-create"[\s\S]*?onClick=\{onCreate\}/);
  assert.match(component, /className="bottom-nav-glass"/);
  assert.match(styles, /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(styles, /\.bottom-nav-dock\s*\{/);
});

test('Projects destination scrolls to the existing saved-project section', async () => {
  const component = await read('src/components/HomePage.tsx');
  assert.match(component, /activePage === 'projects'[\s\S]*?scrollIntoView/);
  assert.match(component, /id="recent-projects"/);
});

test('existing local database and backup format remain compatible', async () => {
  const store = await read('src/project-store.js');
  const backup = await read('src/project-backup.js');
  assert.match(store, /word-capsule-studio-v4/);
  assert.match(backup, /word-capsule-project/);
});


test('Projects route reuses the Home project library without creating a fake page', async () => {
  const app = await read('src/App.tsx');
  const home = await read('src/components/HomePage.tsx');
  assert.match(app, /'home' \| 'templates' \| 'projects' \| 'settings' \| 'editor'/);
  assert.match(app, /onNavigate: \(next: 'home' \| 'templates' \| 'projects' \| 'settings'\)/);
  assert.match(home, /id="recent-projects"/);
});

test('photo library thumbnails fill the tile and action buttons remain independently clickable', async () => {
  const styles = await read('src/styles.css');
  const editor = await read('src/components/EditorPage.tsx');
  assert.match(editor, /className="photo-library-select"/);
  assert.match(styles, /\.photo-library-item \.photo-library-select\s*\{[\s\S]*?inset:\s*0[\s\S]*?width:\s*100%[\s\S]*?height:\s*100%/);
  assert.match(styles, /\.photo-library-item \.photo-library-actions button\s*\{[\s\S]*?position:\s*static/);
});

test('keyboard shortcuts preserve native button and link activation', async () => {
  const editor = await read('src/components/EditorPage.tsx');
  assert.match(editor, /isNativeAction = !!target\?\.closest\('button, a, \[role=\"button\"\], \[role=\"tab\"\], \[role=\"switch\"\]'\)/);
  assert.match(editor, /if \(!modifier && isNativeAction\) return/);
});
