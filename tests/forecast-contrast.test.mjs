import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../src/ui/operations-forecast.css', import.meta.url), 'utf8');

function paintToken(selector, property) {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const declarations = rules
    .filter(([, selectors]) => selectors.split(',').some(item => item.trim() === selector))
    .map(([, , body]) => body).join(';');
  const declaration = declarations.split(';').map(item => item.trim().split(/\s*:\s*/))
    .findLast(([key]) => key === property);
  const token = declaration?.[1].match(/^var\(--op-([a-z-]+)\)$/);
  assert.ok(token, `${selector} · ${property}`);
  return token[1];
}

// Relative luminance of an opaque sRGB palette color.
function luminance(color) {
  assert.match(color, /^#[\da-f]{6}$/i);
  const [r, g, b] = color.slice(1).match(/../g).map(pair => {
    const channel = Number.parseInt(pair, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test('생산 전망의 기본·야간 캠퍼스 팔레트에서 표와 설명의 작은 글자 대비가 4.5:1 이상이다', () => {
  const body = paintToken('.op-forecast', 'color');
  const paper = paintToken('.op-forecast', 'background');
  const cells = [
    [body, paper],
    [paintToken('.op-forecast h3', 'color'), paper],
    [paintToken('.op-note', 'color'), paper],
    [paintToken('.op-arrival strong', 'color'), paper],
    [paintToken('.op-table-wrap thead th', 'color'), paintToken('.op-table-wrap thead th', 'background')],
    [body, paintToken('.op-table-wrap td[data-field=stock]', 'background')],
  ];
  const themes = [
    ['기본', /:root\s*\{([^{}]+)\}/],
    ['야간 캠퍼스', /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*\.camp-dashboard\s*\{([^{}]+)\}/],
  ];
  for (const [name, selector] of themes) {
    const block = css.match(selector)?.[1];
    assert.ok(block, name);
    const palette = Object.fromEntries([...block.matchAll(/--op-([a-z-]+)\s*:\s*(#[\da-f]{6})\b/gi)]
      .map(([, token, color]) => [token, color]));
    for (const [ink, surface] of cells) {
      const a = luminance(palette[ink]), b = luminance(palette[surface]);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      assert.ok(ratio >= 4.5, `${name} ${ink}/${surface} ${ratio.toFixed(2)}:1`);
    }
  }
});
