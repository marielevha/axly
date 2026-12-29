import type { CSSProperties } from 'react';
type RGB = [number, number, number];
const rgb = (hex: string): RGB => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const hex = (color: RGB) => '#' + color.map(value => Math.round(value).toString(16).padStart(2, '0')).join('');
const mix = (color: RGB, target: RGB, amount: number): RGB => color.map((value, i) => Math.round(value * (1 - amount) + target[i] * amount)) as RGB;
const luminance = (color: RGB) => color.map(value => { const c = value / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }).reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
export function colorContrast(first: string, second: string): number {
  const a = luminance(rgb(first)), b = luminance(rgb(second));
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}
function readableColor(accent: RGB, dark: boolean): RGB {
  const backgrounds = dark ? ['#001E30', '#103C55', '#16465E'] : ['#FFFFFF', '#FDF4E5', '#F9EFDB'];
  for (let step = 0; step <= 100; step++) {
    const candidate = mix(accent, dark ? [255, 255, 255] : [0, 0, 0], step / 100);
    if (backgrounds.every(bg => colorContrast(hex(candidate), bg) >= 4.5)) return candidate;
  }
  return dark ? [255, 255, 255] : [0, 0, 0];
}
/** Scoped CSS properties only: never mutate html, localStorage or the Community palette. */
export function workspaceThemeStyle(value: string): CSSProperties {
  const accent = /^#[a-f0-9]{6}$/i.test(value) ? value.toUpperCase() : '#EB6739';
  const color = rgb(accent), light = readableColor(color, false), dark = readableColor(color, true);
  return {
    '--workspace-accent': accent,
    '--workspace-on-accent': colorContrast(accent, '#FFFFFF') >= colorContrast(accent, '#000000') ? '#FFFFFF' : '#000000',
    '--workspace-readable-light': hex(light), '--workspace-readable-dark': hex(dark),
    '--workspace-rgb-light': light.join(' '), '--workspace-rgb-dark': dark.join(' '),
    '--axly-btn-shadow': hex(mix(color, [0, 0, 0], .28)),
    '--axly-hero-a': `rgba(${color.join(',')},.16)`, '--axly-hero-b': `rgba(${color.join(',')},.09)`,
  } as CSSProperties;
}
