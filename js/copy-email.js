(function () {
  const SHOW_FOR_MS = 3000;

  document.querySelectorAll('.copy-email').forEach((link) => {
    const tooltip = link.parentElement.querySelector('.tooltip');
    const address = link.href.replace('mailto:', '');
    let timer;

    link.addEventListener('click', (event) => {
      if (!navigator.clipboard || !tooltip) return;

      event.preventDefault();

      navigator.clipboard.writeText(address).then(
        () => {
          tooltip.textContent = tooltip.dataset.message;
          clearTimeout(timer);
          timer = setTimeout(() => {
            tooltip.textContent = '';
          }, SHOW_FOR_MS);
        },
        () => {
          window.location.href = link.href;
        }
      );
    });
  });
})();
