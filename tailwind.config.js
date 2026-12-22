import animate from 'tailwindcss-animate';

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: [
    './pages/**/*.{ts,tsx,vue}',
    './components/**/*.{ts,tsx,vue}',
    './app/**/*.{ts,tsx,vue}',
    './src/**/*.{ts,tsx,vue}',
  ],
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: {
        '2xl': '1400px',
      },
    },
    extend: {
      colors: {
        border: 'rgb(var(--tf-border) / <alpha-value>)',
        input: 'rgb(var(--tf-border) / <alpha-value>)',
        ring: 'rgb(var(--tf-primary) / <alpha-value>)',
        background: 'rgb(var(--tf-canvas) / <alpha-value>)',
        surface: 'rgb(var(--tf-surface) / <alpha-value>)',
        foreground: {
          DEFAULT: 'rgb(var(--tf-ink) / <alpha-value>)',
          soft: 'rgb(var(--tf-ink-soft) / <alpha-value>)',
        },
        'ink-subtle': 'rgb(var(--tf-ink-subtle) / <alpha-value>)',
        primary: {
          DEFAULT: 'rgb(var(--tf-primary) / <alpha-value>)',
          hover: 'rgb(var(--tf-primary-hover) / <alpha-value>)',
          foreground: '#FFFFFF',
        },
        secondary: {
          DEFAULT: 'rgb(var(--tf-secondary) / <alpha-value>)',
          foreground: 'rgb(var(--tf-ink) / <alpha-value>)',
        },
        highlight: 'rgb(var(--tf-highlight) / <alpha-value>)',
        info: {
          soft: 'rgb(var(--tf-info-bg) / <alpha-value>)',
          hover: 'rgb(var(--tf-info-hover) / <alpha-value>)',
          border: 'rgb(var(--tf-info-border) / <alpha-value>)',
          foreground: 'rgb(var(--tf-info-ink) / <alpha-value>)',
        },
        danger: {
          soft: 'rgb(var(--tf-danger-soft-bg) / <alpha-value>)',
          border: 'rgb(var(--tf-danger-soft-border) / <alpha-value>)',
          foreground: 'rgb(var(--tf-danger-soft-text) / <alpha-value>)',
        },
        warning: {
          soft: 'rgb(var(--tf-warning-bg) / <alpha-value>)',
          border: 'rgb(var(--tf-warning-border) / <alpha-value>)',
          foreground: 'rgb(var(--tf-warning-ink) / <alpha-value>)',
        },
        success: {
          soft: 'rgb(var(--tf-success-bg) / <alpha-value>)',
          border: 'rgb(var(--tf-success-border) / <alpha-value>)',
          foreground: 'rgb(var(--tf-success-ink) / <alpha-value>)',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'rgb(var(--tf-muted) / <alpha-value>)',
          foreground: 'rgb(var(--tf-ink-muted) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--tf-secondary) / <alpha-value>)',
          foreground: 'rgb(var(--tf-ink) / <alpha-value>)',
        },
        popover: {
          DEFAULT: 'rgb(var(--tf-card) / <alpha-value>)',
          foreground: 'rgb(var(--tf-ink) / <alpha-value>)',
        },
        card: {
          DEFAULT: 'rgb(var(--tf-card) / <alpha-value>)',
          foreground: 'rgb(var(--tf-ink) / <alpha-value>)',
        },
        sakura: {
          bg: 'rgb(var(--tf-canvas) / <alpha-value>)',
          surface: 'rgb(var(--tf-surface) / <alpha-value>)',
          card: 'rgb(var(--tf-card) / <alpha-value>)',
          border: 'rgb(var(--tf-border) / <alpha-value>)',
          slot: 'rgb(var(--tf-muted) / <alpha-value>)',
          primary: 'rgb(var(--tf-primary) / <alpha-value>)',
          accent: 'rgb(var(--tf-secondary) / <alpha-value>)',
          highlight: 'rgb(var(--tf-highlight) / <alpha-value>)',
          badge: '#A0D8E8',
          text: 'rgb(var(--tf-ink) / <alpha-value>)',
          sub: 'rgb(var(--tf-ink-muted) / <alpha-value>)',
        }
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      keyframes: {
        'accordion-down': {
          from: { height: 0 },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: 0 },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  plugins: [animate],
};
