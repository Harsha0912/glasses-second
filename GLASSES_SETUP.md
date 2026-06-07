# Glasses Setup — Glasses Second

## Add the web app

In the Meta AI app:

`Devices → Display Glasses settings → App connections → Web apps → Add a web app`

Paste the published Launchpad URL:

```text
https://harsha0912.github.io/glasses-second/
```

## Direct test links

```text
Capability Probe: https://harsha0912.github.io/glasses-second/?mode=capabilities
Camera / QR Lens: https://harsha0912.github.io/glasses-second/?mode=camera
Voice Cards:      https://harsha0912.github.io/glasses-second/?mode=voice
Wayfinder HUD:    https://harsha0912.github.io/glasses-second/?mode=wayfinder
Card Deck:        https://harsha0912.github.io/glasses-second/?mode=cards
```

## What to report back while testing

For each app, note:

- Does the page open on the display?
- Does it fit in the viewport, or is anything clipped?
- Which permission prompts appear?
- Which probes pass/fail?
- Does tapping buttons work reliably?
- Does the app close/reopen with fresh state?

## Best first run

1. Launch **Capability Probe**.
2. Tap each individual capability row's **Test** button.
3. Screenshot or read out the pass/fail rows.
4. Then test only the apps whose underlying capability passed.
