import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('original prototype and AGPL license are preserved', () => {
  assert.match(readFileSync(new URL('../prototype/game.js', import.meta.url), 'utf8'), /requestAnimationFrame/);
  assert.match(readFileSync(new URL('../LICENSE', import.meta.url), 'utf8'), /GNU AFFERO GENERAL PUBLIC LICENSE/);
});
