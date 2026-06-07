# Glasses Second

Static Meta Ray-Ban Display web app connector lab, built as a lightweight second pass from the earlier `glasses-lab` repo.

The goal is fast on-device testing through:

`Meta AI app → Devices → Display Glasses → App connections → Web apps → Add a web app`

Unlike `glasses-lab`, this repo is intentionally **static/no backend/no API keys** so it can run directly from GitHub Pages and tell us what the glasses connector actually exposes.

## Apps

- **Connector Launchpad** — menu of all app URLs.
- **Capability Probe** — viewport, camera, microphone, geolocation, device orientation, speech recognition/synthesis, BarcodeDetector, clipboard.
- **Camera / QR Lens** — requests camera, captures stills, tries native QR/barcode scanning.
- **Voice Cards** — tries browser STT/TTS and provides a manual caption-card fallback.
- **Wayfinder HUD** — location + orientation compass with display-sized nav cards.
- **Shareable Card Deck** — encodes card payloads into a URL for one-link connector tests.

## Local test

```bash
npm test
python3 -m http.server 4173
# open http://127.0.0.1:4173/
```

No install step is required for tests; they use Node's built-in test runner.

## GitHub Pages

This site publishes from the repository root (`main:/`). The display links are query-string based so they work from a GitHub Pages subpath such as `/glasses-second/`.

Expected links after Pages is enabled:

```text
https://harsha0912.github.io/glasses-second/
https://harsha0912.github.io/glasses-second/?mode=capabilities
https://harsha0912.github.io/glasses-second/?mode=camera
https://harsha0912.github.io/glasses-second/?mode=voice
https://harsha0912.github.io/glasses-second/?mode=wayfinder
https://harsha0912.github.io/glasses-second/?mode=cards
```

## On-device test order

1. Add the Launchpad URL as a Web App connector.
2. Open **Capability Probe** and tap the individual test button for each capability row.
3. If camera passes, open **Camera / QR Lens** and test preview/capture/scan.
4. If microphone or speech recognition passes, open **Voice Cards**.
5. If location/orientation passes, open **Wayfinder HUD**.
6. Use **Shareable Card Deck** for generated one-off display card URLs.

## Reality check

The web app cannot force access to private Meta glasses APIs. It can only use standards-based browser APIs that the connector webview exposes. The capability probe exists so we can discover the real surface area on the glasses before building a native companion or backend bridge.
