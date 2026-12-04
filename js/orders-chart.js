(function () {
  const charts = Array.from(document.querySelectorAll('.orders-chart'));
  if (!charts.length) return;

  const root = document.documentElement;
  const shownClass = 'orders-chart-shown';

  function show(chart) {
    chart.classList.add(shownClass);
  }

  function afterOpener(callback) {
    if (!root.classList.contains('opener')) {
      callback();
      return;
    }
    const openerWatcher = new MutationObserver(() => {
      if (root.classList.contains('opener')) return;
      openerWatcher.disconnect();
      callback();
    });
    openerWatcher.observe(root, { attributes: true, attributeFilter: ['class'] });
  }

  const motionAllowed = window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
  if (!motionAllowed || !('IntersectionObserver' in window)) {
    charts.forEach(show);
    return;
  }

  const halfInView = 0.5;
  const watcher = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      watcher.unobserve(entry.target);
      afterOpener(() => requestAnimationFrame(() => show(entry.target)));
    });
  }, { threshold: halfInView });

  charts.forEach((chart) => watcher.observe(chart));
})();
