'use strict';
const searchArea = document.querySelector('.guide-search');
const input = document.querySelector('#guide-search');
const results = document.querySelector('#guide-results');
const groups = [...document.querySelectorAll('[data-guide-group]')];
const entries = [...document.querySelectorAll('[data-guide-entry]')];
const normalize = text => text.normalize('NFKC').toLowerCase().replace(/[+\s]+/g, ' ').trim();
const indexed = entries.map(element => ({ element, text: normalize(`${element.closest('[data-guide-group]').dataset.searchContext} ${element.textContent}`) }));
function filterGuide() {
  const query = normalize(input.value);
  let count = 0;
  for (const { element, text } of indexed) {
    element.hidden = query !== '' && !text.includes(query);
    if (!element.hidden) count++;
  }
  for (const group of groups) group.hidden = ![...group.querySelectorAll('[data-guide-entry]')].some(entry => !entry.hidden);
  results.textContent = query ? `${count} matching ${count === 1 ? 'topic or shortcut' : 'topics and shortcuts'}` : `${entries.length} topics and shortcuts. Search or browse the guide below.`;
  document.querySelector('#guide-empty').hidden = count !== 0;
}
searchArea.hidden = false;
input.addEventListener('input', filterGuide);
input.addEventListener('keydown', event => {
  if (event.key === 'Escape') { input.value = ''; filterGuide(); }
});
for (const link of document.querySelectorAll('.guide-sidebar a[href^="#"]')) {
  link.addEventListener('click', () => { input.value = ''; filterGuide(); });
}
filterGuide();
if ('IntersectionObserver' in window) {
  const links = [...document.querySelectorAll('.guide-sidebar nav a')];
  const observer = new IntersectionObserver(changes => {
    for (const change of changes) {
      if (!change.isIntersecting) continue;
      for (const link of links) {
        if (link.hash === `#${change.target.id}`) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      }
    }
  }, { rootMargin: '-10% 0px -60% 0px' });
  groups.forEach(group => observer.observe(group));
}
