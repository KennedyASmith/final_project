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

// Manual carousel: no timer, scroll interception, or automatic motion.
const carousel = document.querySelector('.theme-carousel');
if (carousel) {
  const cards = [...carousel.querySelectorAll('[data-carousel-card]')];
  const dots = [...carousel.querySelectorAll('[data-carousel-dot]')];
  let current = 0;
  function show(index, announce = true) {
    current = (index + cards.length) % cards.length;
    cards.forEach((card, i) => {
      let offset = (i - current + cards.length) % cards.length;
      if (offset > cards.length / 2) offset -= cards.length;
      card.style.setProperty('--offset', offset);
      card.style.setProperty('--scale', offset === 0 ? '1' : '.88');
      card.classList.toggle('is-current', offset === 0);
      card.classList.toggle('is-offstage', Math.abs(offset) > 1);
      card.setAttribute('aria-hidden', String(offset !== 0));
      card.querySelector('a').tabIndex = offset === 0 ? 0 : -1;
      dots[i].setAttribute('aria-pressed', String(i === current));
    });
    if (announce) carousel.querySelector('[data-carousel-status]').textContent = `Appearance ${current + 1} of ${cards.length}`;
  }
  carousel.querySelector('[data-carousel-prev]').addEventListener('click', () => show(current - 1));
  carousel.querySelector('[data-carousel-next]').addEventListener('click', () => show(current + 1));
  dots.forEach((dot, i) => dot.addEventListener('click', () => show(i)));
  carousel.addEventListener('keydown', event => {
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    show(event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1 : current + (event.key === 'ArrowDown' ? 1 : -1));
  });
  show(0, false);
}
