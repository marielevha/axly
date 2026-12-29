/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // Axly theme tokens — mapped to CSS variables so the light/dark
        // switch is a single class change on <html>.
        page: 'var(--axly-bg)',
        panel: 'var(--axly-surface)',
        raised: 'var(--axly-elevated)',
        ink: 'var(--axly-text)',
        subtle: 'var(--axly-muted)',
        line: 'var(--axly-border)',
        brand: 'rgb(var(--axly-brand-rgb) / <alpha-value>)',
        brandink: 'var(--axly-brand-strong)',
        peach: '#FED7AA',
        night: '#012D48',
        deep: '#001E30',
        ok: '#2ECC71',
        warn: '#F4C430',
        bad: '#EF5350',
      },
      fontFamily: {
        display: ['Space Grotesk', 'system-ui', 'sans-serif'],
        body: ['DM Sans', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 40px rgba(235, 103, 57, 0.18)',
        'glow-sm': '0 0 18px rgba(235, 103, 57, 0.22)',
        chunky: '0 4px 0 0 var(--axly-btn-shadow)',
        'chunky-sm': '0 3px 0 0 var(--axly-btn-shadow)',
        soft: '0 8px 24px rgba(1, 45, 72, 0.08)',
      },
    },
  },
  plugins: [],
};
