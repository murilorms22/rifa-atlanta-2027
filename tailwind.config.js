/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Barlow Condensed"', 'system-ui', 'sans-serif'],
      },
      colors: {
        atlanta: {
          950: '#040d07',
          900: '#08180e',
          800: '#0e2717',
          700: '#173b24',
          600: '#15803d',
          500: '#16a34a',
          400: '#22c55e',
          300: '#4ade80',
        },
      },
    },
  },
  plugins: [],
};
