(function () {
  const ledger = document.querySelector('.ai-ledger-rows');
  if (!ledger) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('IntersectionObserver' in window)) return;

  const drawLine = 0.8;
  const rows = Array.from(ledger.children);
  const lastPart = ledger.querySelector('.ai-ledger-loop path:last-of-type') || ledger;

  function markerCenter(row) {
    const marker = row.querySelector('.ai-ledger-marker').getBoundingClientRect();
    return marker.top + marker.height / 2;
  }

  function shareTheLineAmongRows() {
    const lineTop = markerCenter(rows[0]);
    const lineLength = Math.max(markerCenter(rows[rows.length - 1]) - lineTop, 1);
    rows.forEach((row, index) => {
      const box = row.getBoundingClientRect();
      const pieceTop = index === 0 ? lineTop : box.top;
      const pieceBottom = index === rows.length - 1 ? markerCenter(row) : box.bottom;
      row.style.setProperty('--ai-piece-start', ((pieceTop - lineTop) / lineLength).toFixed(4));
      row.style.setProperty('--ai-piece-share', Math.max((pieceBottom - pieceTop) / lineLength, 0.0001).toFixed(4));
    });
  }

  function settle() {
    ledger.classList.remove('ai-line-drawing');
    rows.forEach((row) => row.removeAttribute('style'));
  }

  function draw() {
    watcher.disconnect();
    shareTheLineAmongRows();
    ledger.addEventListener('animationend', function finish(event) {
      if (event.target !== lastPart) return;
      ledger.removeEventListener('animationend', finish);
      settle();
    });
    ledger.classList.replace('ai-line-waiting', 'ai-line-drawing');
  }

  const watcher = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) draw();
  }, { rootMargin: '0px 0px -' + Math.round((1 - drawLine) * 100) + '% 0px' });

  if (rows.length < 2 || ledger.getBoundingClientRect().top < window.innerHeight * drawLine) return;
  ledger.classList.add('ai-line-waiting');
  watcher.observe(ledger);
})();
