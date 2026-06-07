import {
  APP_MODES,
  bearingDegrees,
  buildConnectorUrl,
  capabilityDefinitions,
  decodeSharedCards,
  defaultCards,
  degreesToCompass,
  distanceMeters,
  encodeSharedCards,
  normalizeMode,
  sanitizeCardText,
} from './app-core.js';

const state = {
  mode: normalizeMode(new URLSearchParams(location.search).get('mode')),
  logs: [],
  streams: [],
  position: null,
  target: null,
  heading: null,
  voiceRecognition: null,
  orientationHandler: null,
};

const app = document.querySelector('#app');
const supports = {
  mediaDevices: Boolean(navigator.mediaDevices?.getUserMedia),
  geolocation: Boolean(navigator.geolocation),
  orientation: 'DeviceOrientationEvent' in window,
  speechRecognition: Boolean(window.SpeechRecognition || window.webkitSpeechRecognition),
  speechSynthesis: Boolean(window.speechSynthesis),
  barcode: 'BarcodeDetector' in window,
  clipboard: Boolean(navigator.clipboard?.writeText),
};

function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value === undefined || value === null) continue;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else el.setAttribute(key, String(value));
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === undefined || child === null) continue;
    el.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return el;
}

function iconFor(ok) {
  return ok ? '✓' : '·';
}

function currentBaseUrl() {
  return `${location.origin}${location.pathname}`;
}

function appUrl(mode, params = {}) {
  return buildConnectorUrl(currentBaseUrl(), mode, params);
}

function addLog(message, tone = 'info') {
  state.logs.unshift({ message, tone, at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) });
  state.logs = state.logs.slice(0, 6);
  renderLog();
}

function removeOrientationListeners() {
  if (!state.orientationHandler) return;
  window.removeEventListener('deviceorientationabsolute', state.orientationHandler);
  window.removeEventListener('deviceorientation', state.orientationHandler);
  state.orientationHandler = null;
}

function cleanup({ keepOrientation = false } = {}) {
  for (const stream of state.streams) stream.getTracks().forEach((track) => track.stop());
  state.streams = [];
  if (!keepOrientation) removeOrientationListeners();
  if (state.voiceRecognition) {
    try { state.voiceRecognition.stop(); } catch {}
    state.voiceRecognition = null;
  }
}

function shell(title, subtitle, body, options = {}) {
  cleanup({ keepOrientation: Boolean(options.keepOrientation) });
  app.replaceChildren(
    h('main', { class: 'stage', 'data-mode': state.mode }, [
      h('header', { class: 'topbar' }, [
        h('a', { class: 'home-link', href: '?mode=launcher', text: 'GS' }),
        h('div', { class: 'title-stack' }, [
          h('p', { class: 'kicker', text: 'Meta Ray-Ban Display Web Apps' }),
          h('h1', { text: title }),
        ]),
        h('span', { class: 'mode-pill', text: state.mode }),
      ]),
      h('section', { class: 'subtitle', text: subtitle }),
      body,
      h('section', { class: 'log panel compact', id: 'log' }),
    ]),
  );
  renderLog();
}

function renderLog() {
  const log = document.querySelector('#log');
  if (!log) return;
  log.replaceChildren(
    h('p', { class: 'panel-label', text: 'Live notes' }),
    ...(state.logs.length ? state.logs.map((entry) => h('p', { class: `log-line ${entry.tone}`, text: `${entry.at} · ${entry.message}` })) : [h('p', { class: 'muted', text: 'No events yet.' })]),
  );
}

function renderLauncher() {
  shell(
    'Glasses Second',
    'A static, no-backend connector lab based on your glasses-lab flow. Paste these HTTPS links into Meta AI → Devices → Display Glasses → App connections → Web apps.',
    h('section', { class: 'grid' }, APP_MODES.filter((mode) => mode.id !== 'launcher').map((mode) =>
      h('a', { class: 'app-card', href: mode.href }, [
        h('span', { class: 'app-icon', text: mode.id.slice(0, 2).toUpperCase() }),
        h('strong', { text: mode.label }),
        h('span', { text: mode.summary }),
      ]),
    )),
  );
}

const capabilityActions = {
  camera: () => testCamera(false),
  microphone: testMicrophone,
  geolocation: () => testLocation(false),
  deviceorientation: testOrientation,
  'speech-recognition': () => testSpeechRecognition(false),
  'speech-synthesis': testSpeechSynthesis,
  clipboard: testClipboard,
};

function statusCard(definition, status = 'untested', detail = definition.testPlan) {
  const ok = status === 'ok';
  const warn = status === 'warn';
  const children = [
    h('div', { class: 'status-head' }, [
      h('span', { class: 'status-dot', text: ok ? '✓' : warn ? '!' : '·' }),
      h('strong', { text: definition.label }),
      h('small', { text: definition.activation }),
    ]),
    h('p', { text: detail }),
  ];
  const action = capabilityActions[definition.id];
  if (definition.actionLabel && action) {
    children.push(h('button', { class: 'probe-button', onclick: action, text: definition.actionLabel }));
  }
  return h('article', { class: `status-card ${ok ? 'ok' : warn ? 'warn' : ''}`, id: `cap-${definition.id}` }, children);
}

function updateCapability(id, status, detail) {
  const def = capabilityDefinitions.find((cap) => cap.id === id);
  const old = document.querySelector(`#cap-${id}`);
  if (!def || !old) return;
  old.replaceWith(statusCard(def, status, detail));
}

async function renderCapabilities() {
  const passiveRows = [
    `viewport ${window.innerWidth}×${window.innerHeight}, DPR ${window.devicePixelRatio}`,
    `screen ${screen.width}×${screen.height}, UA ${navigator.userAgent.slice(0, 84)}`,
    `visualViewport ${window.visualViewport ? `${Math.round(window.visualViewport.width)}×${Math.round(window.visualViewport.height)}` : 'not exposed'}`,
  ];
  shell(
    'Capability Probe',
    'Tap each probe on the glasses. This tells us what the connector webview actually exposes before we build deeper integrations.',
    h('section', { class: 'panel stack' }, [
      h('p', { class: 'panel-label', text: 'Passive readout' }),
      ...passiveRows.map((row) => h('p', { class: 'mono', text: row })),
      h('p', { class: 'muted', text: 'Use the individual Test buttons in each row. Connector webviews often consume one user gesture per permission prompt, so separate taps give cleaner results.' }),
      h('div', { class: 'button-row' }, [
        h('a', { class: 'ghost-button', href: '?mode=camera', text: 'Open camera app' }),
        h('a', { class: 'ghost-button', href: '?mode=voice', text: 'Open voice app' }),
        h('a', { class: 'ghost-button', href: '?mode=wayfinder', text: 'Open wayfinder' }),
      ]),
      h('section', { class: 'cap-grid' }, capabilityDefinitions.map((definition) => statusCard(definition))),
    ]),
  );
  updateCapability('viewport', 'ok', passiveRows.join(' · '));
  await testBarcodeSupport();
  addLog('Passive capability checks loaded. Tap each row to run permission probes.', 'ok');
}

async function testBarcodeSupport() {
  if (!supports.barcode) {
    updateCapability('barcode-detector', 'warn', 'BarcodeDetector unavailable; use captured stills/manual scan fallback.');
    return [];
  }
  try {
    const formats = typeof BarcodeDetector.getSupportedFormats === 'function'
      ? await BarcodeDetector.getSupportedFormats()
      : [];
    const detail = formats.length
      ? `BarcodeDetector exists. Supported: ${formats.join(', ')}`
      : 'BarcodeDetector exists, but this browser did not report supported formats.';
    updateCapability('barcode-detector', 'ok', detail);
    return formats;
  } catch (error) {
    updateCapability('barcode-detector', 'warn', `BarcodeDetector format check failed: ${error.name || error.message}`);
    return [];
  }
}

async function testCamera(attachPreview = false) {
  if (!supports.mediaDevices) {
    updateCapability('camera', 'warn', 'navigator.mediaDevices.getUserMedia is not available.');
    return null;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    state.streams.push(stream);
    const track = stream.getVideoTracks()[0];
    updateCapability('camera', 'ok', `Granted: ${track?.label || 'video track'} (${track?.readyState || 'unknown'})`);
    addLog('Camera permission granted.', 'ok');
    if (!attachPreview) stream.getTracks().forEach((track) => track.stop());
    return stream;
  } catch (error) {
    updateCapability('camera', 'warn', `Camera failed: ${error.name || error.message}`);
    addLog(`Camera failed: ${error.name || error.message}`, 'warn');
    return null;
  }
}

async function testMicrophone() {
  if (!supports.mediaDevices) {
    updateCapability('microphone', 'warn', 'navigator.mediaDevices.getUserMedia is not available.');
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    const track = stream.getAudioTracks()[0];
    updateCapability('microphone', 'ok', `Granted: ${track?.label || 'audio track'} (${track?.readyState || 'unknown'})`);
    stream.getTracks().forEach((track) => track.stop());
    addLog('Microphone permission granted.', 'ok');
  } catch (error) {
    updateCapability('microphone', 'warn', `Microphone failed: ${error.name || error.message}`);
    addLog(`Microphone failed: ${error.name || error.message}`, 'warn');
  }
}

function testLocation(keepWatching = false) {
  if (!supports.geolocation) {
    updateCapability('geolocation', 'warn', 'navigator.geolocation is not available.');
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (position) => {
      state.position = { lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy };
      updateCapability('geolocation', 'ok', `${position.coords.latitude.toFixed(5)}, ${position.coords.longitude.toFixed(5)} · ±${Math.round(position.coords.accuracy)}m`);
      addLog('Location permission granted.', 'ok');
      if (keepWatching) renderWayfinder();
    },
    (error) => {
      updateCapability('geolocation', 'warn', `Location failed: ${error.message}`);
      addLog(`Location failed: ${error.message}`, 'warn');
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
  );
}

async function testOrientation() {
  try {
    const OrientationEvent = window.DeviceOrientationEvent;
    if (!OrientationEvent) {
      updateCapability('deviceorientation', 'warn', 'DeviceOrientationEvent unavailable.');
      return;
    }
    if (typeof OrientationEvent.requestPermission === 'function') {
      const result = await OrientationEvent.requestPermission();
      if (result !== 'granted') throw new Error(`permission ${result}`);
    }
    const handler = (event) => {
      const heading = event.webkitCompassHeading ?? event.alpha;
      if (Number.isFinite(heading)) state.heading = heading;
      updateCapability('deviceorientation', 'ok', `Heading ${Math.round(state.heading ?? 0)}° ${degreesToCompass(state.heading)}`);
      window.removeEventListener('deviceorientationabsolute', handler);
      window.removeEventListener('deviceorientation', handler);
    };
    window.addEventListener('deviceorientationabsolute', handler, { once: true });
    window.addEventListener('deviceorientation', handler, { once: true });
    updateCapability('deviceorientation', supports.orientation ? 'ok' : 'warn', supports.orientation ? 'Listening for heading sample… move your head/phone.' : 'DeviceOrientationEvent unavailable.');
    addLog('Orientation probe armed.', 'ok');
  } catch (error) {
    updateCapability('deviceorientation', 'warn', `Orientation failed: ${error.message}`);
    addLog(`Orientation failed: ${error.message}`, 'warn');
  }
}

function testSpeechRecognition(continuous = false, onResult = null) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    updateCapability('speech-recognition', 'warn', 'SpeechRecognition/webkitSpeechRecognition unavailable.');
    return null;
  }
  if (state.voiceRecognition) {
    try { state.voiceRecognition.stop(); } catch {}
    state.voiceRecognition = null;
  }
  const recognition = new Recognition();
  recognition.lang = 'en-US';
  recognition.interimResults = true;
  recognition.continuous = continuous;
  recognition.onresult = (event) => {
    const transcript = Array.from(event.results).map((result) => result[0]?.transcript || '').join(' ').trim();
    updateCapability('speech-recognition', 'ok', transcript || 'Recognition started.');
    if (onResult) onResult(transcript);
  };
  recognition.onerror = (event) => {
    updateCapability('speech-recognition', 'warn', `Speech recognition error: ${event.error}`);
    addLog(`Speech recognition error: ${event.error}`, 'warn');
  };
  recognition.onend = () => addLog('Speech recognition stopped.', 'info');
  try {
    recognition.start();
    state.voiceRecognition = recognition;
    updateCapability('speech-recognition', 'ok', 'Speech recognition started. Speak a short phrase.');
    addLog('Speech recognition started.', 'ok');
  } catch (error) {
    updateCapability('speech-recognition', 'warn', `Speech recognition failed to start: ${error.name || error.message}`);
    addLog(`Speech recognition failed to start: ${error.name || error.message}`, 'warn');
    return null;
  }
  return recognition;
}

function testSpeechSynthesis() {
  if (!supports.speechSynthesis) {
    updateCapability('speech-synthesis', 'warn', 'speechSynthesis unavailable.');
    addLog('speechSynthesis unavailable.', 'warn');
    return;
  }
  try {
    const utterance = new SpeechSynthesisUtterance('Glasses Second speaker test');
    utterance.rate = 1.02;
    utterance.onend = () => updateCapability('speech-synthesis', 'ok', 'Speech synthesis played and ended.');
    utterance.onerror = (event) => updateCapability('speech-synthesis', 'warn', `Speech synthesis error: ${event.error || 'unknown'}`);
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
    updateCapability('speech-synthesis', 'ok', 'Speech synthesis requested. Listen for the confirmation.');
    addLog('Speech synthesis requested.', 'ok');
  } catch (error) {
    updateCapability('speech-synthesis', 'warn', `Speech synthesis failed: ${error.name || error.message}`);
    addLog(`Speech synthesis failed: ${error.name || error.message}`, 'warn');
  }
}

async function testClipboard() {
  if (!supports.clipboard) {
    updateCapability('clipboard', 'warn', 'navigator.clipboard.writeText unavailable.');
    return;
  }
  try {
    await navigator.clipboard.writeText(appUrl('capabilities'));
    updateCapability('clipboard', 'ok', 'Copied this capability URL to clipboard.');
    addLog('Clipboard copy succeeded.', 'ok');
  } catch (error) {
    updateCapability('clipboard', 'warn', `Clipboard failed: ${error.name || error.message}`);
    addLog(`Clipboard failed: ${error.name || error.message}`, 'warn');
  }
}

function renderCamera() {
  const video = h('video', { class: 'camera-feed', playsinline: true, muted: true, autoplay: true });
  const canvas = h('canvas', { class: 'snapshot', width: 320, height: 240 });
  const result = h('p', { class: 'mono', text: 'Camera idle.' });
  shell(
    'Camera / QR Lens',
    'Tests whether the connector can see a camera feed. BarcodeDetector scans are native-browser only, so this doubles as a compatibility probe.',
    h('section', { class: 'panel stack' }, [
      video,
      canvas,
      result,
      h('div', { class: 'button-row' }, [
        h('button', { class: 'primary', onclick: startCameraPreview, text: 'Start camera' }),
        h('button', { onclick: () => captureFrame(video, canvas, result), text: 'Capture still' }),
        h('button', { onclick: () => scanFrame(canvas, result), text: 'Scan QR/barcode' }),
      ]),
    ]),
  );
}

async function startCameraPreview() {
  const stream = await testCamera(true);
  const video = document.querySelector('.camera-feed');
  if (stream && video) {
    video.srcObject = stream;
    await video.play().catch(() => {});
    addLog('Camera preview attached.', 'ok');
  }
}

function captureFrame(video, canvas, result) {
  if (!video?.videoWidth) {
    result.textContent = 'No video frame yet — tap Start camera first.';
    return;
  }
  const ctx = canvas.getContext('2d');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  result.textContent = `Captured ${canvas.width}×${canvas.height}.`;
  addLog('Captured still frame.', 'ok');
}

async function scanFrame(canvas, result) {
  if (!supports.barcode) {
    result.textContent = 'BarcodeDetector is not available in this webview.';
    addLog('BarcodeDetector unavailable.', 'warn');
    return;
  }
  try {
    const supported = typeof BarcodeDetector.getSupportedFormats === 'function'
      ? await BarcodeDetector.getSupportedFormats()
      : ['qr_code', 'aztec', 'code_128', 'ean_13'];
    const preferred = ['qr_code', 'aztec', 'code_128', 'ean_13'].filter((format) => supported.includes(format));
    if (!preferred.length) {
      result.textContent = `BarcodeDetector is available, but none of the preferred formats are supported. Supported: ${supported.join(', ') || 'none reported'}`;
      addLog('No preferred barcode formats supported.', 'warn');
      return;
    }
    const detector = new BarcodeDetector({ formats: preferred });
    const codes = await detector.detect(canvas);
    result.textContent = codes.length ? codes.map((code) => `${code.format}: ${code.rawValue}`).join(' · ') : 'No code detected in the current still.';
    addLog(`Barcode scan complete: ${codes.length} result(s).`, codes.length ? 'ok' : 'info');
  } catch (error) {
    result.textContent = `Barcode scan failed: ${error.name || error.message}`;
    addLog(`Barcode scan failed: ${error.name || error.message}`, 'warn');
  }
}

function renderVoice() {
  const initialText = new URLSearchParams(location.search).get('prompt') || 'Tap Start captions, speak, or type a manual note.';
  const transcript = h('p', { class: 'transcript', text: initialText });
  const cardTranscript = h('p', { class: 'transcript', text: initialText });
  const input = h('textarea', { class: 'manual-input', rows: '3', placeholder: 'Type a card for the display…' });
  const setTranscript = (text) => {
    const next = sanitizeCardText(text, 180);
    if (!next) return;
    transcript.textContent = next;
    cardTranscript.textContent = next;
  };
  shell(
    'Voice Cards',
    'Tests speech APIs and gives you a manual fallback card flow if the glasses connector does not expose mic/STT.',
    h('section', { class: 'panel stack' }, [
      transcript,
      input,
      h('div', { class: 'button-row' }, [
        h('button', { class: 'primary', onclick: () => testSpeechRecognition(true, setTranscript), text: 'Start captions' }),
        h('button', { onclick: () => speak(transcript.textContent), text: 'Speak text' }),
        h('button', { onclick: () => { setTranscript(input.value); addLog('Manual card updated.', 'ok'); }, text: 'Use typed note' }),
      ]),
      h('div', { class: 'hud-card voice-card' }, [
        h('span', { class: 'eyebrow', text: 'LIVE CAPTION' }),
        h('strong', { text: 'Glance-sized transcript' }),
        cardTranscript,
      ]),
    ]),
  );
}

function speak(text) {
  if (!supports.speechSynthesis) {
    addLog('speechSynthesis unavailable.', 'warn');
    return;
  }
  const utterance = new SpeechSynthesisUtterance(sanitizeCardText(text || 'Glasses Second voice test', 160));
  utterance.rate = 1.02;
  utterance.pitch = 1;
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
  addLog('Speech synthesis requested.', 'ok');
}

function renderWayfinder({ keepOrientation = false } = {}) {
  const pos = state.position;
  const target = state.target;
  const bearing = pos && target ? bearingDegrees(pos, target) : null;
  const distance = pos && target ? distanceMeters(pos, target) : null;
  const relative = Number.isFinite(bearing) && Number.isFinite(state.heading) ? (bearing - state.heading + 360) % 360 : null;
  const arrowStyle = relative === null ? '' : `transform: rotate(${relative}deg)`;
  shell(
    'Wayfinder HUD',
    'A no-backend navigation experiment: location, orientation, target bearing, and display-sized cards.',
    h('section', { class: 'panel wayfinder' }, [
      h('div', { class: 'compass' }, [
        h('div', { class: 'arrow', style: arrowStyle, text: '▲' }),
        h('strong', { text: state.heading === null ? '—°' : `${Math.round(state.heading)}°` }),
        h('span', { text: degreesToCompass(state.heading) }),
      ]),
      h('div', { class: 'nav-cards' }, [
        h('div', { class: 'hud-card' }, [h('span', { class: 'eyebrow', text: 'YOU' }), h('strong', { text: pos ? `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}` : 'Location not set' }), h('p', { text: pos ? `±${Math.round(pos.accuracy || 0)}m accuracy` : 'Tap locate to request geolocation.' })]),
        h('div', { class: 'hud-card' }, [h('span', { class: 'eyebrow', text: 'TARGET' }), h('strong', { text: distance === null ? 'No target' : `${Math.round(distance)} m` }), h('p', { text: bearing === null ? 'Set a lat/lng target below.' : `Bearing ${Math.round(bearing)}° ${degreesToCompass(bearing)}` })]),
      ]),
      h('div', { class: 'target-form' }, [
        h('input', { id: 'lat', inputmode: 'decimal', placeholder: 'target lat' }),
        h('input', { id: 'lng', inputmode: 'decimal', placeholder: 'target lng' }),
      ]),
      h('div', { class: 'button-row' }, [
        h('button', { class: 'primary', onclick: () => testLocation(true), text: 'Locate me' }),
        h('button', { onclick: armContinuousOrientation, text: 'Start compass' }),
        h('button', { onclick: setTargetFromInputs, text: 'Set target' }),
      ]),
    ]),
    { keepOrientation },
  );
}

async function armContinuousOrientation() {
  try {
    const OrientationEvent = window.DeviceOrientationEvent;
    if (!OrientationEvent) throw new Error('DeviceOrientationEvent unavailable');
    if (typeof OrientationEvent.requestPermission === 'function') {
      const result = await OrientationEvent.requestPermission();
      if (result !== 'granted') throw new Error(`permission ${result}`);
    }
    removeOrientationListeners();
    const handler = (event) => {
      const heading = event.webkitCompassHeading ?? event.alpha;
      if (Number.isFinite(heading)) {
        state.heading = heading;
        renderWayfinder({ keepOrientation: true });
      }
    };
    state.orientationHandler = handler;
    window.addEventListener('deviceorientationabsolute', state.orientationHandler);
    window.addEventListener('deviceorientation', state.orientationHandler);
    addLog('Compass listener armed.', 'ok');
  } catch (error) {
    addLog(`Compass failed: ${error.message}`, 'warn');
  }
}

function setTargetFromInputs() {
  const lat = Number.parseFloat(document.querySelector('#lat')?.value);
  const lng = Number.parseFloat(document.querySelector('#lng')?.value);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    addLog('Enter numeric target latitude and longitude.', 'warn');
    return;
  }
  state.target = { lat, lng };
  addLog('Target set.', 'ok');
  renderWayfinder();
}

function renderCards() {
  const params = new URLSearchParams(location.search);
  const cards = decodeSharedCards(params.get('cards'));
  const deck = cards.length ? cards : defaultCards();
  const title = h('input', { placeholder: 'title', value: 'Look up' });
  const body = h('textarea', { rows: '3', placeholder: 'body' });
  const generated = h('textarea', { class: 'url-box', rows: '3', readonly: true });
  const list = h('div', { class: 'card-deck' }, deck.map(renderHudCard));
  shell(
    'Shareable Card Deck',
    'Build a display URL that carries its own cards in the query string. Useful for one-link connector tests with no backend.',
    h('section', { class: 'panel stack' }, [
      list,
      h('div', { class: 'target-form' }, [title, body]),
      h('div', { class: 'button-row' }, [
        h('button', { class: 'primary', onclick: () => {
          const payload = encodeSharedCards([{ eyebrow: 'PUSHED CARD', title: title.value, body: body.value || 'Generated from the card builder.' }]);
          generated.value = appUrl('cards', { cards: payload });
          addLog('Generated encoded card link.', 'ok');
        }, text: 'Generate card URL' }),
        h('button', { onclick: async () => {
          if (!generated.value) return addLog('Generate a URL first.', 'warn');
          try { await navigator.clipboard.writeText(generated.value); addLog('Copied generated URL.', 'ok'); }
          catch { addLog('Clipboard unavailable; select and copy manually.', 'warn'); }
        }, text: 'Copy' }),
      ]),
      generated,
    ]),
  );
}

function renderHudCard(card) {
  return h('article', { class: 'hud-card' }, [
    h('span', { class: 'eyebrow', text: card.eyebrow || 'CARD' }),
    h('strong', { text: card.title }),
    h('p', { text: card.body }),
  ]);
}

function route() {
  const params = new URLSearchParams(location.search);
  state.mode = normalizeMode(params.get('mode'));
  if (state.mode === 'capabilities') return renderCapabilities();
  if (state.mode === 'camera') return renderCamera();
  if (state.mode === 'voice') return renderVoice();
  if (state.mode === 'wayfinder') return renderWayfinder();
  if (state.mode === 'cards') return renderCards();
  return renderLauncher();
}

window.addEventListener('pagehide', cleanup);
route();
