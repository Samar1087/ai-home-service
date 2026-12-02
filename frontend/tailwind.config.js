/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#fff4ed',
          100: '#ffe5d5',
          200: '#ffc9a8',
          300: '#ffa574',
          400: '#ff7d45',
          500: '#f15a24',
          600: '#df4315',
          700: '#ba3212',
          800: '#942a17',
          900: '#782616',
          950: '#411009',
        },
        dark: {
          50: '#f6f6f7',
          100: '#e1e1e4',
          200: '#c2c3c9',
          300: '#9b9ca6',
          400: '#727482',
          500: '#565766',
          600: '#424350',
          700: '#30313c',
          800: '#1e1f26',
          900: '#121217',
          950: '#0a0a0d',
        }
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        display: ['Outfit', 'sans-serif'],
      }
    },
  },
  plugins: [],
}
