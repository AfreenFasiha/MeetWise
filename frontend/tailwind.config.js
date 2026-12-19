/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Official Coffee Brand Palette
        espresso: '#211C18',
        mocha: '#3A3028',
        roasted: '#604633',
        burnt: {
          DEFAULT: '#C66A3D',
          dark: '#AD572E',
          soft: '#F9ECE4',
        },
        caramel: {
          DEFAULT: '#E1A06B',
          soft: '#FBF1E6',
        },
        taupe: {
          DEFAULT: '#B7A99A',
          dark: '#7A6C5F',
        },

        // Semantic aliases mapped strictly to the coffee palette
        canvas: '#F5EFE5',
        surface: '#FFFFFF',
        limestone: '#F5EFE5',
        pumice: '#F5EFE5',
        obsidian: '#211C18',
        chalk: '#FFFFFF',
        ember: '#C66A3D',
        sulfur: '#E1A06B',
        cream: {
          50: '#FAF6F0',
          100: '#F5EFE5',
          200: '#EBE1D3',
          300: '#B7A99A',
        },
        ink: {
          DEFAULT: '#211C18',
          muted: '#3A3028',
          subtle: '#7A6C5F',
        },
        line: '#DFD5C8',
        sage: {
          DEFAULT: '#604633',
          light: '#F0E7DC',
        },
        amberink: {
          DEFAULT: '#C66A3D',
          light: '#F9ECE4',
        },
        rust: {
          DEFAULT: '#8C3B27',
          light: '#F8EAE6',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        serif: ['Instrument Serif', 'Newsreader', 'Georgia', 'serif'],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(33, 28, 24, 0.04), 0 6px 20px rgba(33, 28, 24, 0.04)',
        modal: '0 24px 64px rgba(33, 28, 24, 0.24)',
      },
    },
  },
  plugins: [],
};
