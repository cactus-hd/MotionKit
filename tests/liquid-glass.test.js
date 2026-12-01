import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const wrapper = await readFile(new URL('../src/components/GlassSurface.tsx', import.meta.url), 'utf8');
const styles = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
const home = await readFile(new URL('../src/components/HomePage.tsx', import.meta.url), 'utf8');
const index = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('Liquid Glass is a direct runtime dependency and the wrapper uses the real Glass primitive', () => {
  assert.equal(pkg.dependencies['@samasante/liquid-glass'], '0.1.1');
  assert.match(wrapper, /import \{ Glass \} from '@samasante\/liquid-glass'/);
  assert.match(wrapper, /optics=\{OPTICS\}/);
  assert.match(wrapper, /brightness: 0/);
  assert.doesNotMatch(wrapper, /brightness: 1\./);
});

test('Home surfaces have a dark CSS fallback when optical refraction is unavailable', () => {
  assert.match(styles, /\.app-shell\s*\{[^}]*background:\s*#090b0e/s);
  assert.match(styles, /\.liquid-glass-surface/);
  assert.match(index, /name="theme-color" content="#090b0e"/);
});

test('Liquid Glass is applied selectively to real interactive Home surfaces', () => {
  assert.match(home, /className="bottom-nav-glass"/);
  assert.match(home, /className="start-glass start-glass-primary"/);
  assert.match(home, /className="header-import-glass"/);
  assert.match(styles, /\.app-shell \.start-card[\s\S]*color: #f3f5f8 !important/);
  assert.match(styles, /\.app-shell \.bottom-nav button[\s\S]*color: #aeb8c6 !important/);
  assert.match(styles, /\.app-shell \.start-card \{[\s\S]*color: #f3f5f8 !important/);
  assert.match(styles, /\.app-shell \.import-button \{[\s\S]*color: #edf1f7 !important/);
  assert.match(styles, /\.app-shell \.settings-panel[\s\S]*color: #eef2f7 !important/);
  assert.doesNotMatch(home, /language-switch/);
});
