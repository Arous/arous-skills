module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: 'var(--brand-primary)',
        surface: 'var(--surface-card)',
      },
      borderRadius: {
        card: 'var(--radius-md)',
      },
    },
  },
};
