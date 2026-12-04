(function () {
  const contact = document.querySelector('.rail-contact');
  const footer = document.querySelector('.site-footer');
  if (!contact || !footer || !('IntersectionObserver' in window)) return;

  new IntersectionObserver((entries) => {
    contact.classList.toggle('is-behind-footer', entries[0].isIntersecting);
  }).observe(footer);
})();

(function () {
  const nav = document.querySelector('.rail-nav');
  if (!nav) return;

  const links = Array.from(nav.querySelectorAll('.rail-link'));
  const blocks = links
    .map((link) => document.getElementById(link.hash.slice(1)))
    .filter(Boolean);

  const index = nav.querySelector('.index');
  const name = nav.querySelector('.index-name');

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  if (index) {
    const button = index.querySelector('summary');

    links.forEach((link) => {
      link.addEventListener('click', () => {
        index.open = false;
      });
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && index.open) {
        index.open = false;
        button.focus();
      }
    });
  }

  if (!blocks.length || !('IntersectionObserver' in window)) return;

  let currentId = '';

  function findCurrent() {
    const line = window.innerHeight * 0.41;
    let current = blocks[0];
    blocks.forEach((block) => {
      if (block.getBoundingClientRect().top <= line) current = block;
    });
    const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    return atEnd ? blocks[blocks.length - 1] : current;
  }

  function update() {
    const block = findCurrent();
    if (block.id === currentId) return;
    currentId = block.id;

    links.forEach((link) => {
      if (link.hash === '#' + currentId) {
        link.setAttribute('aria-current', 'true');
        showInRow(link);
        if (name) name.textContent = link.querySelector('.rail-label').textContent;
      } else {
        link.removeAttribute('aria-current');
      }
    });
  }

  function showInRow(link) {
    if (nav.scrollWidth <= nav.clientWidth) return;
    const row = nav.getBoundingClientRect();
    const box = link.getBoundingClientRect();
    if (box.left >= row.left && box.right <= row.right) return;
    const edge = parseFloat(getComputedStyle(nav.querySelector('.rail-list')).paddingLeft);
    nav.scrollBy({
      left: box.left - row.left - edge,
      behavior: reduceMotion.matches ? 'auto' : 'smooth',
    });
  }

  nav.addEventListener('focusin', (event) => {
    const link = event.target.closest('.rail-link');
    if (link && link.matches(':focus-visible')) showInRow(link);
  });

  const lineWatcher = new IntersectionObserver(update, { rootMargin: '-40% 0px -59% 0px' });
  blocks.forEach((block) => lineWatcher.observe(block));

  const footer = document.querySelector('footer');
  if (footer) new IntersectionObserver(update, { threshold: 1 }).observe(footer);

  let checkQueued = false;
  window.addEventListener('scroll', () => {
    if (checkQueued) return;
    checkQueued = true;
    requestAnimationFrame(() => {
      checkQueued = false;
      update();
    });
  }, { passive: true });

  update();
})();
