import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#14181b',        // near-black neutral base
        paper: '#f3f0e9',      // warm paper
        surface: '#ffffff',
        accent: {
          DEFAULT: '#c9772f',  // confident burnt-orange accent
          600: '#b5661f',
        },
        pine: '#3f6b57',       // secondary green from brand
        muted: '#6b7280',
        line: '#e3ddd0',
      },
      fontFamily: {
        display: ['var(--font-display)', 'Georgia', 'serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      borderRadius: { xl2: '1.25rem' },
    },
  },
  plugins: [],
};
export default config;
