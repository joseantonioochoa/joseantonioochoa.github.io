(function () {
  const root = document.documentElement;

  root.addEventListener('animationend', (event) => {
    if (event.target === root && event.animationName === 'opener-leave' && event.pseudoElement === '::before') root.classList.remove('opener');
  });

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  window.addEventListener('load', () => {
    requestAnimationFrame(() => root.classList.add('smooth-jumps'));
  }, { once: true });

  if (!('IntersectionObserver' in window)) return;

  const revealLine = 0.92;
  const waiting = new Set();

  function show(element, animated) {
    waiting.delete(element);
    watcher.unobserve(element);
    element.classList.remove('reveal-waiting');
    if (!animated) {
      element.classList.remove('reveal');
      return;
    }
    element.addEventListener('transitionend', function settle(event) {
      if (event.target !== element) return;
      element.classList.remove('reveal');
      element.removeEventListener('transitionend', settle);
    });
  }

  function showWhatTheReaderReached(entries) {
    entries.forEach((entry) => {
      if (entry.isIntersecting && waiting.has(entry.target)) show(entry.target, true);
    });
    waiting.forEach((element) => {
      if (element.getBoundingClientRect().bottom < 0) show(element, false);
    });
  }

  const watcher = new IntersectionObserver(showWhatTheReaderReached, {
    rootMargin: '0px 0px -' + Math.round((1 - revealLine) * 100) + '% 0px',
  });

  Array.from(document.querySelectorAll('main > .block, .closing-band'))
    .filter((block) => !block.querySelector('.tour'))
    .filter((block) => block.getBoundingClientRect().top > window.innerHeight)
    .forEach((block) => {
      block.classList.add('reveal', 'reveal-waiting');
      waiting.add(block);
      watcher.observe(block);
    });
})();
