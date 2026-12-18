/**
 * Each theme is a set of CSS variables applied to the app root.
 * Add a theme here (and to THEMES in server/index.js) to make it selectable.
 */
const base = {
  '--font': "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  '--heading-font': 'var(--font)',
  '--card-radius': '4px',
};

export const THEMES = {
  classic: {
    label: 'Classic',
    description: 'Light and clean, like the original',
    vars: {
      ...base,
      '--bg': '#f1f0ec', '--dot': '#dcdad3', '--card': '#ffffff', '--text': '#2c2c2c', '--muted': '#8a8a8a',
      '--line': '#b9b7b0', '--male': '#8fb8e0', '--female': '#eaa0bd',
      '--male-strong': '#3f83c6', '--female-strong': '#cf4f84',
      '--surface': '#ffffff', '--surface-2': '#f7f6f3', '--border': '#e4e2dc',
      '--accent': '#3f83c6', '--accent-text': '#ffffff', '--placeholder': '#b5b5b5', '--deceased-card': '#e8e7e2', '--deceased-badge': '#1f1f1f', '--deceased-badge-text': '#ffffff',
    },
  },
  midnight: {
    label: 'Midnight',
    description: 'Dark mode for late-night research',
    vars: {
      ...base,
      '--bg': '#14161b', '--dot': '#23262d', '--card': '#21242b', '--text': '#ebecef', '--muted': '#9aa0aa',
      '--line': '#4b505b', '--male': '#5b9bd5', '--female': '#e27aa6',
      '--male-strong': '#7fb3e6', '--female-strong': '#f093b9',
      '--surface': '#1b1e24', '--surface-2': '#262a32', '--border': '#30343d',
      '--accent': '#7fb3e6', '--accent-text': '#0f1216', '--placeholder': '#4a4f59', '--deceased-card': '#16181d', '--deceased-badge': '#e6e7ea', '--deceased-badge-text': '#14161b',
    },
  },
  heritage: {
    label: 'Heritage',
    description: 'Parchment tones and serif type',
    vars: {
      ...base,
      '--font': "Georgia, 'Iowan Old Style', 'Palatino Linotype', serif",
      '--card-radius': '2px',
      '--bg': '#ede3cc', '--dot': '#ddd0b2', '--card': '#fbf6e9', '--text': '#3a2e20', '--muted': '#8b7a60',
      '--line': '#a8946e', '--male': '#7d9bb5', '--female': '#c48a86',
      '--male-strong': '#55779a', '--female-strong': '#a65f5a',
      '--surface': '#f7f0dd', '--surface-2': '#efe5cd', '--border': '#d9cba9',
      '--accent': '#7a5a32', '--accent-text': '#fbf6e9', '--placeholder': '#b9a985', '--deceased-card': '#e3d8bf', '--deceased-badge': '#2e2418', '--deceased-badge-text': '#fbf6e9',
    },
  },
  forest: {
    label: 'Forest',
    description: 'Soft greens, like an old oak',
    vars: {
      ...base,
      '--card-radius': '8px',
      '--bg': '#e5ede3', '--dot': '#d2ddd0', '--card': '#ffffff', '--text': '#1f2d24', '--muted': '#6f8173',
      '--line': '#93ab97', '--male': '#78a9c9', '--female': '#d993ad',
      '--male-strong': '#3f7ba3', '--female-strong': '#b85580',
      '--surface': '#fbfdfa', '--surface-2': '#eef4ec', '--border': '#d3dfd1',
      '--accent': '#3e7a55', '--accent-text': '#ffffff', '--placeholder': '#a7b7aa', '--deceased-card': '#dfe7dd', '--deceased-badge': '#1f2d24', '--deceased-badge-text': '#ffffff',
    },
  },
  ocean: {
    label: 'Ocean',
    description: 'Cool blues and rounded cards',
    vars: {
      ...base,
      '--card-radius': '12px',
      '--bg': '#e3eef4', '--dot': '#cfe0ea', '--card': '#ffffff', '--text': '#15303f', '--muted': '#6c8696',
      '--line': '#8fb0c2', '--male': '#5aa3d6', '--female': '#ef92b4',
      '--male-strong': '#1f78b4', '--female-strong': '#c94a7a',
      '--surface': '#f8fbfd', '--surface-2': '#eaf3f8', '--border': '#cfe0ea',
      '--accent': '#1f6f99', '--accent-text': '#ffffff', '--placeholder': '#9fb9c8', '--deceased-card': '#dde8ee', '--deceased-badge': '#15303f', '--deceased-badge-text': '#ffffff',
    },
  },
};

export const themeVars = (name) => (THEMES[name] || THEMES.classic).vars;
