import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        base:           'var(--color-base)',
        card:           'var(--color-card)',
        elevated:       'var(--color-elevated)',
        'accent-cyan':  'var(--color-accent-cyan)',
        'accent-gold':  'var(--color-accent-gold)',
        'accent-green': 'var(--color-accent-green)',
        'accent-purple':'var(--color-accent-purple)',
        'accent-red':   'var(--color-accent-red)',
        'text-primary': 'var(--color-text-primary)',
        'text-secondary':'var(--color-text-secondary)',
        'text-muted':   'var(--color-text-muted)',
      },
      borderRadius: {
        sm:   'var(--radius-sm)',
        md:   'var(--radius-md)',
        lg:   'var(--radius-lg)',
        card: 'var(--radius-card)',
        full: 'var(--radius-full)',
      },
      fontFamily: {
        display: ['Montserrat', 'sans-serif'],
        body:    ['Inter', 'sans-serif'],
      },
      spacing: {
        '1':  'var(--space-1)',
        '2':  'var(--space-2)',
        '3':  'var(--space-3)',
        '4':  'var(--space-4)',
        '6':  'var(--space-6)',
        '8':  'var(--space-8)',
        '12': 'var(--space-12)',
        '16': 'var(--space-16)',
      },
    },
  },
  plugins: [],
};

export default config;
