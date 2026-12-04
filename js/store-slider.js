(function () {
  const viewport = document.querySelector('.store-stills');
  if (!viewport) return;

  const stills = Array.from(viewport.querySelectorAll('.store-still'));
  const label = document.querySelector('.store-label');
  const count = document.querySelector('.store-count');
  const previous = document.querySelector('.store-previous');
  const next = document.querySelector('.store-next');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const slidingClass = 'store-stills-sliding';
  const settleDelay = 100;
  let current = 0;
  let aimed = 0;
  let settleTimer = 0;
  let slideFrame = 0;

  function token(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function milliseconds(time) {
    const amount = parseFloat(time);
    return time.endsWith('ms') ? amount : amount * 1000;
  }

  function cubicBezier(easing) {
    const [x1, y1, x2, y2] = (easing.match(/-?[\d.]+/g) || [0, 0, 1, 1]).map(Number);
    const along = (first, second, t) => 3 * first * t * (1 - t) ** 2 + 3 * second * t ** 2 * (1 - t) + t ** 3;
    return (x) => {
      let low = 0;
      let high = 1;
      for (let step = 0; step < 24; step += 1) {
        const middle = (low + high) / 2;
        if (along(x1, x2, middle) < x) low = middle;
        else high = middle;
      }
      return along(y1, y2, (low + high) / 2);
    };
  }

  function stopSliding() {
    cancelAnimationFrame(slideFrame);
    viewport.classList.remove(slidingClass);
  }

  function slideTo(left) {
    stopSliding();
    const start = viewport.scrollLeft;
    const duration = milliseconds(token('--motion-base'));
    if (reducedMotion.matches || !duration || start === left) {
      viewport.scrollLeft = left;
      return;
    }
    const ease = cubicBezier(token('--motion-ease'));
    const began = performance.now();
    viewport.classList.add(slidingClass);
    const frame = (now) => {
      const progress = Math.min(1, (now - began) / duration);
      viewport.scrollLeft = start + (left - start) * ease(progress);
      if (progress < 1) slideFrame = requestAnimationFrame(frame);
      else stopSliding();
    };
    slideFrame = requestAnimationFrame(frame);
  }

  function stopPositions() {
    const furthest = viewport.scrollWidth - viewport.clientWidth;
    return stills.map((still) => Math.min(still.offsetLeft - stills[0].offsetLeft, furthest));
  }

  function nearestStill() {
    const positions = stopPositions();
    const distance = (index) => Math.abs(positions[index] - viewport.scrollLeft);
    return positions.reduce((best, position, index) => (distance(index) < distance(best) ? index : best), 0);
  }

  function show(index) {
    current = index;
    aimed = index;
    label.textContent = stills[index].querySelector('.store-still-label').textContent;
    count.textContent = (index + 1) + ' / ' + stills.length;
    previous.setAttribute('aria-disabled', String(index === 0));
    next.setAttribute('aria-disabled', String(index === stills.length - 1));
  }

  function go(index) {
    aimed = Math.max(0, Math.min(stills.length - 1, index));
    slideTo(stopPositions()[aimed]);
  }

  function settle() {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      const index = nearestStill();
      aimed = index;
      if (index !== current) show(index);
    }, settleDelay);
  }

  previous.addEventListener('click', () => go(aimed - 1));
  next.addEventListener('click', () => go(aimed + 1));

  viewport.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      go(aimed - 1);
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      go(aimed + 1);
    }
  });

  viewport.addEventListener('scroll', settle, { passive: true });
  viewport.addEventListener('pointerdown', stopSliding);
  viewport.addEventListener('wheel', stopSliding, { passive: true });

  const lazyStills = Array.from(viewport.querySelectorAll('img[loading="lazy"]'));
  if (lazyStills.length && 'IntersectionObserver' in window) {
    const nearby = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      nearby.disconnect();
      lazyStills.forEach((image) => {
        image.loading = 'eager';
      });
    }, { rootMargin: '100% 0px' });
    nearby.observe(viewport);
  }

  if ('ResizeObserver' in window) {
    let viewportWidth = viewport.clientWidth;
    new ResizeObserver(() => {
      if (viewport.clientWidth === viewportWidth) return;
      viewportWidth = viewport.clientWidth;
      stopSliding();
      clearTimeout(settleTimer);
      aimed = current;
      viewport.scrollLeft = stopPositions()[current];
    }).observe(viewport);
  }

  const startIndex = nearestStill();
  if (startIndex !== 0) show(startIndex);
})();
