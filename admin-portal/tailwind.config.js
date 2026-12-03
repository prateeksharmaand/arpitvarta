/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        background: '#0D0D0D',
        surface: '#1A1A1A',
        'surface-light': '#222222',
        card: '#1E1E1E',
        brand: {
          DEFAULT: '#2F6FEB',
          light: '#3375F3',
          dark: '#1E4FBF',
        },
        gold: '#F59E0B', // accent
        secondary: '#4CA0F0',
        'text-primary': '#FFFFFF',
        'text-secondary': '#AAAAAA',
        'text-muted': '#666666',
        border: '#2A2A2A',
        divider: '#1F1F1F',
        error: '#E53935',
        success: '#43A047',
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
      },
      borderRadius: {
        xl: '12px',
        '2xl': '16px',
      },
    },
  },
  plugins: [],
};
