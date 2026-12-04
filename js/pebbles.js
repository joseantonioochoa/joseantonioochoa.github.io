(function () {
  const pebbles = document.querySelector('.pebbles');
  if (!pebbles) return;

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('IntersectionObserver' in window)) return;

  const area = pebbles.parentElement;

  pebbles.classList.add('pebbles-waiting');

  const watcher = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting) {
      pebbles.classList.remove('pebbles-waiting');
      watcher.disconnect();
    }
  }, { threshold: 0.25 });

  watcher.observe(area);
})();
