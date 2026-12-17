/** Mirrors frontend/tailwind.config.js. Every colour is a CSS variable ("R G B"), set per theme at the top of the app
 *  (src/lib/theme.tsx: light, dark, and the adaptive time-of-day palettes). Defaults (light) are in src/global.css. */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        brand: {
          orange: v('brand-orange'),
          'orange-dark': v('brand-orange-dark'),
          green: v('brand-green'),
          'green-dark': v('brand-green-dark'),
          // Army green: the readable, darker partner of the olive. Text, icons and small marks for
          // "done and trustworthy" states; olive stays as the light tint behind it. Never a CTA.
          army: v('brand-army'),
        },
        gold: v('gold'),
        ink: v('ink'),
        canvas: v('canvas'),
        'canvas-deep': v('canvas-deep'),
        chalk: v('chalk'),
        surface: v('surface'),
        'surface-2': v('surface-2'),
        sunken: v('sunken'),
        'sunken-2': v('sunken-2'),
        line: v('line'),
        'line-strong': v('line-strong'),
        muted: v('muted'),
        faint: v('faint'),
        danger: v('danger'),
      },
      borderRadius: {
        '2xl': '16px',
        shop: '20px',
        'shop-lg': '24px',
      },
    },
  },
  // RN picks a font file per weight, so the weight utilities choose the family
  // (the web's DM Sans body + Bricolage Grotesque display) instead of a weight.
  corePlugins: { fontWeight: false },
  plugins: [
    require('tailwindcss/plugin')(({ addUtilities }) => {
      addUtilities({
        '.font-body': { fontFamily: 'DMSans_400Regular' },
        '.font-normal': { fontFamily: 'DMSans_400Regular' },
        '.font-medium': { fontFamily: 'DMSans_500Medium' },
        '.font-semibold': { fontFamily: 'DMSans_600SemiBold' },
        '.font-bold': { fontFamily: 'DMSans_700Bold' },
        '.font-extrabold': { fontFamily: 'BricolageGrotesque_800ExtraBold' },
        '.font-display': { fontFamily: 'BricolageGrotesque_700Bold' },
      });
    }),
  ],
};
