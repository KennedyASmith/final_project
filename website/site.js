'use strict';
// Keep navigation context visible without changing native anchor or keyboard behavior.
const navigation = [...document.querySelectorAll('nav a[href^="#"]')];
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      for (const link of navigation) {
        if (link.hash === `#${entry.target.id}`) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      }
    }
  }, { rootMargin: '-15% 0px -55% 0px', threshold: 0 });
  for (const link of navigation) {
    const section = document.querySelector(link.hash);
    if (section) observer.observe(section);
  }
}

// This local illustration changes only its own palette, never app preferences.
const appearancePreview = document.querySelector('.appearance-example');
const themeButtons = [...document.querySelectorAll('[data-preview-theme]')];
for (const button of themeButtons) {
  button.addEventListener('click', () => {
    appearancePreview.dataset.sampleTheme = button.dataset.previewTheme;
    for (const choice of themeButtons) choice.setAttribute('aria-pressed', String(choice === button));
  });
}
