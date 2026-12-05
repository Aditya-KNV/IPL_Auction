import { useEffect } from 'react';
import { calm, textOn } from '../utils/teamColors';

// The paper colours of each theme; keep in step with the tokens in index.css.
const THEMES = {
  light: {
    paper: { obsidian: [233, 231, 225], surface: [242, 240, 235], 'surface-2': [226, 223, 216], 'surface-3': [214, 210, 202] },
    tint: 0.09, towards: [0, 0, 0], contrast: 4.8,
  },
  dark: {
    paper: { obsidian: [24, 24, 23], surface: [32, 32, 30], 'surface-2': [38, 38, 35], 'surface-3': [52, 52, 48] },
    tint: 0.1, towards: [255, 255, 255], contrast: 6,
  },
};

const rgbOf = (hex) => {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  return match && [0, 2, 4].map((i) => parseInt(match[1].slice(i, i + 2), 16));
};
const mix = (a, b, share) => a.map((v, i) => Math.round(v * (1 - share) + b[i] * share));
const luminance = (rgb) => rgb
  .map((v) => v / 255)
  .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// The CSS that repaints the site in one team's colour, for both themes.
export const teamThemeCss = (colour) => {
  const team = rgbOf(colour);
  if (!team) return '';
  const bar = calm(colour);
  return Object.entries(THEMES).map(([name, theme]) => {
    const paper = Object.entries(theme.paper).map(([key, base]) => [key, mix(base, team, theme.tint)]);
    const background = paper[0][1];
    // The accent is used for text as well as buttons, so deepen (or, in the dark
    // theme, lighten) the team colour until it reads on the background.
    let accent = team;
    for (let share = 0.05; contrast(accent, background) < theme.contrast && share <= 1; share += 0.05) {
      accent = mix(team, theme.towards, share);
    }
    const tokens = [...paper, ['neon', accent], ['neon-dim', accent]]
      .map(([key, value]) => `--${key}: ${value.join(' ')};`);
    return `:root[data-theme="${name}"][data-team-theme] { ${tokens.join(' ')} --team: ${bar}; --team-ink: ${textOn(bar)}; }`;
  }).join('\n');
};

// Paints the site in the colour of the chosen team while this is mounted.
export const useTeamTheme = (colour) => {
  useEffect(() => {
    const css = teamThemeCss(colour);
    if (!css) return undefined;
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    document.documentElement.setAttribute('data-team-theme', '');
    return () => {
      style.remove();
      document.documentElement.removeAttribute('data-team-theme');
    };
  }, [colour]);
};
