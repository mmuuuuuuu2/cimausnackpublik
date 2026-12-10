import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        midnight: '#06141B',
        navy: '#11212D',
        slate2: '#253745',
        steel: '#4A5C6A',
        cool: '#9BA8AB',
        silver: '#CCD0CF',
        cream: '#FBF6EE',
        paper: '#F4EDE0',
        honey: { DEFAULT: '#E8912D', soft: '#FBE6C8', deep: '#9A5A0B' },
        ok: { DEFAULT: '#1F6B45', soft: '#DDF0E4' },
        warn: { DEFAULT: '#8A5300', soft: '#FFF0D2' },
        bad: { DEFAULT: '#A42B2B', soft: '#FBE1E1' },
      },
      fontFamily: { sans: ['"Hanken Grotesk Variable"', 'system-ui', 'sans-serif'] },
      borderRadius: { card: '14px', ctl: '10px' },
    },
  },
  plugins: [],
} satisfies Config
