export const APP_MODES = [
  {
    id: 'launcher',
    label: 'Connector Launchpad',
    href: '?mode=launcher',
    summary: '600×600 menu of every glasses-first demo link.',
  },
  {
    id: 'capabilities',
    label: 'Capability Probe',
    href: '?mode=capabilities',
    summary: 'Checks camera, mic, speech, location, sensors, QR, viewport, and clipboard.',
  },
  {
    id: 'camera',
    label: 'Camera / QR Lens',
    href: '?mode=camera',
    summary: 'Requests camera access, captures stills, and tries native BarcodeDetector scans.',
  },
  {
    id: 'voice',
    label: 'Voice Cards',
    href: '?mode=voice',
    summary: 'Tests speech recognition, speech synthesis, and manual caption-card fallback.',
  },
  {
    id: 'wayfinder',
    label: 'Wayfinder HUD',
    href: '?mode=wayfinder',
    summary: 'Geolocation + orientation compass with glance-sized navigation cards.',
  },
  {
    id: 'cards',
    label: 'Shareable Card Deck',
    href: '?mode=cards',
    summary: 'Build a URL-encoded HUD card payload for connector testing.',
  },
];

const MODE_ALIASES = new Map([
  ['home', 'launcher'],
  ['launchpad', 'launcher'],
  ['caps', 'capabilities'],
  ['capability', 'capabilities'],
  ['qr', 'camera'],
  ['scanner', 'camera'],
  ['speech', 'voice'],
  ['caption', 'voice'],
  ['nav', 'wayfinder'],
  ['compass', 'wayfinder'],
  ['deck', 'cards'],
  ['card', 'cards'],
]);

export const capabilityDefinitions = [
  {
    id: 'viewport',
    label: 'Display viewport',
    activation: 'passive',
    testPlan: 'Measure CSS pixels, DPR, visual viewport, safe-area hints, and user agent.',
  },
  {
    id: 'camera',
    label: 'Camera stream',
    activation: 'permission',
    permission: 'camera',
    actionLabel: 'Test camera',
    testPlan: 'Call navigator.mediaDevices.getUserMedia({ video: true }) after a tap.',
  },
  {
    id: 'microphone',
    label: 'Microphone stream',
    activation: 'permission',
    permission: 'microphone',
    actionLabel: 'Test mic',
    testPlan: 'Call navigator.mediaDevices.getUserMedia({ audio: true }) after a tap.',
  },
  {
    id: 'geolocation',
    label: 'Location',
    activation: 'permission',
    permission: 'geolocation',
    actionLabel: 'Test location',
    testPlan: 'Call navigator.geolocation.getCurrentPosition and report accuracy.',
  },
  {
    id: 'deviceorientation',
    label: 'Orientation / compass',
    activation: 'gesture',
    actionLabel: 'Test compass',
    testPlan: 'Subscribe to deviceorientationabsolute/deviceorientation after any iOS permission gate.',
  },
  {
    id: 'speech-recognition',
    label: 'Speech recognition',
    activation: 'gesture',
    actionLabel: 'Test captions',
    testPlan: 'Start SpeechRecognition/webkitSpeechRecognition and stream interim captions.',
  },
  {
    id: 'speech-synthesis',
    label: 'Speech synthesis',
    activation: 'gesture',
    actionLabel: 'Test speaker',
    testPlan: 'Speak a short confirmation with speechSynthesis.speak.',
  },
  {
    id: 'barcode-detector',
    label: 'Barcode / QR detector',
    activation: 'passive',
    testPlan: 'Check BarcodeDetector availability and supported barcode formats.',
  },
  {
    id: 'clipboard',
    label: 'Clipboard copy',
    activation: 'gesture',
    actionLabel: 'Test copy',
    testPlan: 'Try navigator.clipboard.writeText for generated connector URLs.',
  },
];

export function normalizeMode(rawMode) {
  const value = String(rawMode ?? '').trim().toLowerCase();
  if (!value) return 'launcher';
  const alias = MODE_ALIASES.get(value) ?? value;
  return APP_MODES.some((mode) => mode.id === alias) ? alias : 'launcher';
}

export function buildConnectorUrl(baseHref, mode, params = {}) {
  const url = new URL(baseHref);
  url.search = '';
  url.hash = '';
  url.searchParams.set('mode', normalizeMode(mode));
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

export function sanitizeCardText(value, maxLength = 120) {
  const normalized = String(value ?? '')
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

function toBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const base64 = typeof btoa === 'function'
    ? btoa(binary)
    : Buffer.from(binary, 'binary').toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value) {
  const base64 = String(value).replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  const binary = typeof atob === 'function'
    ? atob(padded)
    : Buffer.from(padded, 'base64').toString('binary');
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function textEncode(value) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(value);
  return Buffer.from(value, 'utf8');
}

function textDecode(bytes) {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
  return Buffer.from(bytes).toString('utf8');
}

export function normalizeCards(cards) {
  if (!Array.isArray(cards)) return [];
  return cards.slice(0, 6).map((card) => ({
    eyebrow: sanitizeCardText(card?.eyebrow, 28),
    title: sanitizeCardText(card?.title, 44),
    body: sanitizeCardText(card?.body, 160),
  })).filter((card) => card.title || card.body);
}

export function encodeSharedCards(cards) {
  const normalized = normalizeCards(cards);
  const json = JSON.stringify(normalized);
  return toBase64Url(textEncode(json));
}

const MAX_CARD_PAYLOAD_CHARS = 5000;

export function decodeSharedCards(payload) {
  if (!payload) return [];
  const encoded = String(payload);
  if (encoded.length > MAX_CARD_PAYLOAD_CHARS) return [];
  try {
    const json = textDecode(fromBase64Url(encoded));
    return normalizeCards(JSON.parse(json));
  } catch {
    return [];
  }
}

export function defaultCards() {
  return [
    {
      eyebrow: 'GLASSES SECOND',
      title: 'Connector test deck',
      body: 'If you can read this on the display, GitHub Pages + Web Apps connector loading works.',
    },
    {
      eyebrow: 'NEXT',
      title: 'Run capability probe',
      body: 'Open the probe link to discover which camera, mic, location, orientation, speech, and QR APIs Meta exposes.',
    },
  ];
}

export function degreesToCompass(degrees) {
  if (!Number.isFinite(degrees)) return '—';
  const labels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const index = Math.round((((degrees % 360) + 360) % 360) / 45) % labels.length;
  return labels[index];
}

export function distanceMeters(a, b) {
  if (!a || !b) return null;
  const toRad = (deg) => deg * Math.PI / 180;
  const earth = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * earth * Math.asin(Math.sqrt(h));
}

export function bearingDegrees(a, b) {
  if (!a || !b) return null;
  const toRad = (deg) => deg * Math.PI / 180;
  const toDeg = (rad) => rad * 180 / Math.PI;
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLon = toRad(b.lng - a.lng);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}
