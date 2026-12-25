// The looks a person can choose in Settings; the colours are in styles.css under [data-theme=...].
export const THEMES = [
  { id: 'dark', name: 'Black', bg: '#000000', light: false },
  { id: 'light', name: 'Light', bg: '#f6f6f3', light: true },
  { id: 'navy', name: 'Navy', bg: '#0d1326', light: false },
];
export const themeOf = state => THEMES.find(t => t.id === state?.settings?.theme) ?? THEMES[0];

// Course colours in Learn, by the course's place in the list, so neighbours never look alike.
const HUES = [32, 145, 216, 270, 342, 185, 52, 10];
export const listHue = i => HUES[Math.max(0, i) % HUES.length];
