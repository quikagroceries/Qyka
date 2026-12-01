// The app's colours per look, as "R G B" (what Tailwind's rgb(var(--x) / alpha) needs). Light is today's Qyka; dark is
// "the market at night" (warm brown-charcoal, cream text, peach lantern light: never plain black); morning and evening
// are the adaptive mode's softer and warmer daytime looks. Keep every key in all four, and light in step with global.css.

export type Token =
  | 'brand-orange' | 'brand-orange-dark' | 'brand-green' | 'brand-green-dark' | 'brand-army' | 'gold'
  | 'ink' | 'canvas' | 'canvas-deep' | 'chalk' | 'surface' | 'surface-2' | 'sunken' | 'sunken-2'
  | 'line' | 'line-strong' | 'muted' | 'faint' | 'danger';
export type Palette = Record<Token, [number, number, number]>;

export const LIGHT: Palette = {
  'brand-orange': [238, 154, 90], 'brand-orange-dark': [217, 112, 47], 'brand-green': [168, 173, 92], 'brand-green-dark': [143, 148, 72],
  'brand-army': [79, 91, 46], gold: [246, 196, 160],
  ink: [26, 26, 26], canvas: [240, 236, 224], 'canvas-deep': [229, 222, 205], chalk: [244, 240, 230],
  surface: [255, 255, 255], 'surface-2': [253, 250, 245], sunken: [240, 238, 235], 'sunken-2': [247, 245, 242],
  line: [238, 238, 232], 'line-strong': [224, 221, 211], muted: [74, 74, 74], faint: [155, 155, 155], danger: [179, 38, 30],
};

export const DARK: Palette = {
  'brand-orange': [238, 154, 90], 'brand-orange-dark': [245, 176, 122], 'brand-green': [168, 173, 92], 'brand-green-dark': [196, 201, 128],
  'brand-army': [190, 202, 136], gold: [246, 196, 160],
  ink: [244, 237, 225], canvas: [24, 20, 17], 'canvas-deep': [18, 15, 12], chalk: [30, 25, 21],
  surface: [37, 31, 26], 'surface-2': [43, 36, 30], sunken: [50, 42, 35], 'sunken-2': [44, 37, 31],
  line: [60, 51, 43], 'line-strong': [78, 67, 56], muted: [200, 189, 174], faint: [146, 135, 121], danger: [242, 139, 130],
};

// Morning: fresher and a touch brighter than the day, softer peach.
export const MORNING: Palette = {
  ...LIGHT,
  canvas: [246, 242, 232], 'canvas-deep': [236, 230, 214], chalk: [249, 246, 238], sunken: [243, 241, 236], 'sunken-2': [249, 247, 243],
  'brand-orange': [242, 166, 108],
};

// Evening: golden, like the market at closing time; deeper peach.
export const EVENING: Palette = {
  ...LIGHT,
  canvas: [241, 226, 204], 'canvas-deep': [231, 212, 184], chalk: [244, 232, 214], 'surface-2': [252, 245, 235],
  sunken: [238, 227, 211], 'sunken-2': [245, 237, 226], line: [234, 222, 204], 'line-strong': [222, 205, 182],
  'brand-orange': [232, 138, 72], 'brand-orange-dark': [201, 96, 36],
};

export const TOKENS = Object.keys(LIGHT) as Token[];
export const triplet = (c: [number, number, number]) => `${c[0]} ${c[1]} ${c[2]}`;
export const hex = (c: [number, number, number]) => '#' + c.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase();
