// Ink or white, whichever reads better on a team's colour.
export const textOn = (hex) => {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!match) return '#ffffff';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(match[1].slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.22 ? '#141414' : '#ffffff';
};

// A team's colour toned down for large blocks, so a full panel is easy on the eyes.
const GREY = [85, 83, 78];
export const calm = (hex) => {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!match) return hex;
  return `#${GREY.map((grey, i) => Math.round(parseInt(match[1].slice(i * 2, i * 2 + 2), 16) * 0.76 + grey * 0.24)
    .toString(16).padStart(2, '0')).join('')}`;
};
