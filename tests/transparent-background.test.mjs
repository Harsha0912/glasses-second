import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function cssBlock(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
  const match = css.match(new RegExp(`${escaped}\\s*{([^}]*)}`, 'm'));
  return match?.[1] ?? '';
}

test('page chrome is transparent for display connector compositing', () => {
  assert.match(css, /--bg:\s*transparent;/, 'root background token should be transparent');
  assert.match(cssBlock('html, body, #app'), /background:\s*transparent;/, 'root elements should not paint an opaque backdrop');
  const body = cssBlock('body');
  assert.match(body, /background:\s*transparent;/, 'body should use a transparent background');
  assert.doesNotMatch(body, /linear-gradient|radial-gradient|#05070d|#111827/, 'body should not paint dark gradients behind the display UI');
  assert.match(html, /<meta name="theme-color" content="transparent" \/>/, 'browser chrome theme should request transparency');
});
