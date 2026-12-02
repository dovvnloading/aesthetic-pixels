import test from 'node:test';
import assert from 'node:assert/strict';
import { readPreferences, type Preferences } from '../src/preferences.ts';

const defaults: Preferences = {
  version: 1, rider: 'female', sound: false, volume: 0.55, music: 1, coast: 1, board: 1, assist: true,
  reducedMotion: false, hints: true, light: 'day', direction: 1,
};

test('missing or corrupt saved preferences recover with the system motion preference', () => {
  for (const raw of [null, '', '{', '{"volume":', 'null', '[]', '42', '"not preferences"']) {
    assert.deepEqual(readPreferences(raw), defaults, `recover ${String(raw)}`);
    assert.equal(readPreferences(raw, true).reducedMotion, true);
  }
});

test('unknown, missing, and incorrectly typed versions cannot partially apply an old save', () => {
  for (const version of [undefined, 0, 2, 99, '1', true, null]) {
    const raw = JSON.stringify({ version, sound: true, volume: 1, assist: false, light: 'moon', direction: -1 });
    assert.deepEqual(readPreferences(raw), defaults);
  }
});

test('a complete valid save round-trips every preference', () => {
  const saved: Preferences = {
    version: 1, rider: 'male', sound: true, volume: 0.37, music: 0, coast: .75, board: .2, assist: false,
    reducedMotion: true, hints: false, light: 'dusk', direction: -1,
  };
  assert.deepEqual(readPreferences(JSON.stringify(saved)), saved);
});

test('explicit false and zero preferences are preserved instead of replaced by defaults', () => {
  const saved: Preferences = { ...defaults, sound: false, volume: 0, assist: false, reducedMotion: false, hints: false };
  assert.deepEqual(readPreferences(JSON.stringify(saved), true), saved);
});

test('older saves retain their master level and malformed channel levels recover independently', () => {
  const legacy = readPreferences('{"version":1,"volume":0.23}');
  assert.deepEqual([legacy.volume, legacy.music, legacy.coast, legacy.board], [.23, 1, 1, 1]);
  const mixed = readPreferences('{"version":1,"music":-0.5,"coast":"quiet","board":0.37}');
  assert.deepEqual([mixed.music, mixed.coast, mixed.board], [0, 1, .37]);
});

test('volume is clamped at both boundaries while valid levels remain unchanged', () => {
  for (const [volume, expected] of [[-100, 0], [-0.01, 0], [0, 0], [0.25, 0.25], [1, 1], [1.01, 1], [100, 1]]) {
    assert.equal(readPreferences(JSON.stringify({ version: 1, volume })).volume, expected);
  }
});

test('non-finite and wrongly typed volume fields safely restore the default level', () => {
  for (const volume of ['0.8', null, true, [], {}]) {
    assert.equal(readPreferences(JSON.stringify({ version: 1, volume })).volume, defaults.volume);
  }
  assert.equal(readPreferences('{"version":1,"volume":1e309}').volume, defaults.volume);
  assert.equal(readPreferences('{"version":1,"volume":-1e309}').volume, defaults.volume);
});

test('partial or malformed fields fall back independently without losing valid choices', () => {
  const saved = {
    version: 1, sound: 'yes', volume: 0.2, assist: 0,
    reducedMotion: 'false', hints: null, light: 'moon', direction: -1,
  };
  assert.deepEqual(readPreferences(JSON.stringify(saved), true), {
    ...defaults, volume: 0.2, reducedMotion: true, light: 'moon', direction: -1,
  });
  assert.deepEqual(readPreferences('{"version":1,"assist":false}'), { ...defaults, assist: false });
});

test('lighting and break direction accept only supported values', () => {
  for (const light of ['day', 'dusk', 'moon'] as const) {
    assert.equal(readPreferences(JSON.stringify({ version: 1, light })).light, light);
  }
  for (const light of ['night', '', 'DAY', 1, null, ['moon']]) {
    assert.equal(readPreferences(JSON.stringify({ version: 1, light })).light, 'day');
  }
  assert.equal(readPreferences('{"version":1,"direction":-1}').direction, -1);
  for (const direction of [1, 0, 2, -2, '-1', null]) {
    assert.equal(readPreferences(JSON.stringify({ version: 1, direction })).direction, 1);
  }
});
