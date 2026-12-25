const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const sandbox = {};
new Function('localStorage', fs.readFileSync(path.join(root, 'js/i18n.js'), 'utf8')).call(sandbox, undefined);
const { HI } = sandbox.I18N;

test('every translated string in the app has Hindi text with the same placeholders', () => {
  const source = ['js/app.js', 'js/share.js', 'js/lock.js'].map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  const keys = [...source.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map(m => m[1]);
  keys.push(...[...fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/data-t="([^"]+)"/g)].map(m => m[1]));
  assert.ok(keys.length > 150);
  assert.deepEqual([...new Set(keys.filter(k => !HI[k]))], []);
  const holes = s => (s.match(/\{\w+\}/g) || []).sort();
  for (const [en, hi] of Object.entries(HI)) assert.deepEqual(holes(hi), holes(en), en);
});

test('nothing hides the translate function behind a local called t', () => {
  for (const f of ['js/app.js', 'js/share.js', 'js/lock.js']) {
    assert.equal(fs.readFileSync(path.join(root, f), 'utf8').match(/\b(const|let|var) t\b/g).length, 1, f);
  }
});
