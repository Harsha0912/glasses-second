import test from 'node:test';
import assert from 'node:assert/strict';

import {
  APP_MODES,
  buildConnectorUrl,
  capabilityDefinitions,
  decodeSharedCards,
  encodeSharedCards,
  normalizeMode,
  sanitizeCardText,
} from '../src/app-core.js';

test('normalizeMode defaults unknown values to launcher and accepts aliases', () => {
  assert.equal(normalizeMode(undefined), 'launcher');
  assert.equal(normalizeMode(''), 'launcher');
  assert.equal(normalizeMode('home'), 'launcher');
  assert.equal(normalizeMode('caps'), 'capabilities');
  assert.equal(normalizeMode('camera'), 'camera');
  assert.equal(normalizeMode('voice'), 'voice');
  assert.equal(normalizeMode('wayfinder'), 'wayfinder');
  assert.equal(normalizeMode('cards'), 'cards');
  assert.equal(normalizeMode('surprise'), 'launcher');
});

test('all app modes have display-safe labels and connector paths', () => {
  const ids = APP_MODES.map((mode) => mode.id);
  assert.deepEqual(ids, ['launcher', 'capabilities', 'camera', 'voice', 'wayfinder', 'cards']);
  for (const mode of APP_MODES) {
    assert.match(mode.label, /\S/);
    assert.match(mode.summary, /\S/);
    assert.ok(mode.href.startsWith('?mode='), `${mode.id} should use query links for GitHub Pages subpaths`);
  }
});

test('buildConnectorUrl preserves GitHub Pages base paths and encodes params', () => {
  assert.equal(
    buildConnectorUrl('https://harsha0912.github.io/glasses-second/', 'voice', { prompt: 'hello glasses' }),
    'https://harsha0912.github.io/glasses-second/?mode=voice&prompt=hello+glasses',
  );
  assert.equal(
    buildConnectorUrl('https://example.com/path/index.html?old=1#x', 'camera'),
    'https://example.com/path/index.html?mode=camera',
  );
});

test('capabilityDefinitions cover the hardware-facing web APIs we need to test', () => {
  const ids = capabilityDefinitions.map((capability) => capability.id);
  assert.deepEqual(ids, [
    'viewport',
    'camera',
    'microphone',
    'geolocation',
    'deviceorientation',
    'speech-recognition',
    'speech-synthesis',
    'barcode-detector',
    'clipboard',
  ]);
  for (const capability of capabilityDefinitions) {
    assert.match(capability.label, /\S/);
    assert.match(capability.testPlan, /\S/);
    assert.ok(['passive', 'permission', 'gesture'].includes(capability.activation));
    if (capability.activation !== 'passive') {
      assert.match(capability.actionLabel, /\S/, `${capability.id} needs an individual tap action`);
    }
  }
});

test('card payloads round trip through URL-safe base64 and sanitize visible text', () => {
  const cards = [
    { eyebrow: 'Now', title: 'Walk north', body: 'Turn left at 7th & Main <script>alert(1)</script>' },
    { eyebrow: '', title: 'Weather', body: 'Foggy, 61°F' },
  ];
  const encoded = encodeSharedCards(cards);
  assert.doesNotMatch(encoded, /[+/=]/, 'payload should be URL-safe');
  const decoded = decodeSharedCards(encoded);
  assert.deepEqual(decoded, [
    { eyebrow: 'Now', title: 'Walk north', body: 'Turn left at 7th & Main scriptalert(1)/script' },
    { eyebrow: '', title: 'Weather', body: 'Foggy, 61°F' },
  ]);
  assert.equal(sanitizeCardText('  <b>Hello</b>\nworld  ', 20), 'bHello/b world');
});

test('card decoder rejects oversized query payloads before parsing', () => {
  assert.deepEqual(decodeSharedCards('a'.repeat(5001)), []);
});
