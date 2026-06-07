import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const appSource = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');

test('Voice Cards should not render the HUD transcript from a stale clone', () => {
  assert.doesNotMatch(appSource, /\.cloneNode\(/);
});

test('speech recognition start is guarded instead of throwing synchronously', () => {
  assert.match(appSource, /try\s*{\s*\n\s*recognition\.start\(\);\s*\n\s*state\.voiceRecognition/s);
  assert.match(appSource, /catch \(error\)\s*{[\s\S]*Speech recognition failed to start/);
});

test('orientation listeners are tracked and cleaned up', () => {
  assert.match(appSource, /orientationHandler:\s*null/);
  assert.match(appSource, /removeOrientationListeners\(\)/);
  assert.match(appSource, /window\.removeEventListener\('deviceorientationabsolute', state\.orientationHandler\)/);
});

test('starting captions stops any prior recognizer first', () => {
  assert.match(appSource, /if \(state\.voiceRecognition\) \{/);
  assert.match(appSource, /state\.voiceRecognition\.stop\(\)/);
});

