import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';

const dvhFallback = {
  postcssPlugin: 'dvh-vh-fallback',
  Declaration(decl) {
    if (!decl.value.includes('dvh')) return;
    const fallbackVal = decl.value.replace(/(\d*\.?\d+)dvh\b/g, '$1vh');
    const prev = decl.prev();
    if (!prev || prev.type !== 'decl' || prev.prop !== decl.prop || prev.value !== fallbackVal) {
      decl.cloneBefore({ value: fallbackVal });
    }
  },
};

export default {
  plugins: [tailwindcss(), autoprefixer(), dvhFallback],
};
