// Documentation page: highlight code blocks and the section currently in view.

import { highlightCodeBlocks } from './highlight.js';

highlightCodeBlocks(document);

const toc = document.getElementById('docsToc');
const links = toc ? Array.from(toc.querySelectorAll('a[href^="#"]')) : [];
const sections = links
  .map((link) => document.getElementById(link.getAttribute('href').slice(1)))
  .filter(Boolean);

if (sections.length > 0) {
  let ticking = false;

  const updateActive = () => {
    ticking = false;
    const marker = window.scrollY + Math.min(window.innerHeight * 0.28, 180);
    let current = sections[0];
    for (const section of sections) {
      const top = section.getBoundingClientRect().top + window.scrollY;
      if (top <= marker) current = section;
    }
    const atBottom =
      window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    if (atBottom) current = sections[sections.length - 1];

    for (const link of links) {
      const on = link.getAttribute('href') === `#${current.id}`;
      link.classList.toggle('active', on);
      if (on) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  };

  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(updateActive);
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  window.addEventListener('hashchange', onScroll);
  updateActive();
}
