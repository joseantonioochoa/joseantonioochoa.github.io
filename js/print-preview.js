(function () {
  const dialog = document.querySelector('.preview');
  const links = Array.from(document.querySelectorAll('.print-open'));
  if (!dialog || !links.length || typeof dialog.showModal !== 'function') return;

  const sheets = Array.from(dialog.querySelectorAll('.preview-sheet'));
  const sheetBox = dialog.querySelector('.preview-sheets');
  const count = dialog.querySelector('.preview-count');
  const caption = dialog.querySelector('.preview-caption');
  const closeButton = dialog.querySelector('.preview-close');
  const previous = dialog.querySelector('.preview-previous');
  const next = dialog.querySelector('.preview-next');
  const labels = links.map((link) => link.querySelector('.print-label').textContent);
  const sheetRatio = sheets[0].getAttribute('width') / sheets[0].getAttribute('height');
  let current = 0;
  let opener = null;
  let pressedOnScrim = false;

  dialog.style.setProperty('--preview-sheet-ratio', String(sheetRatio));

  function isScrim(target) {
    return target === dialog || target === sheetBox;
  }

  function warm(index) {
    const sheet = sheets[index];
    if (sheet && sheet.loading === 'lazy') sheet.loading = 'eager';
  }

  function show(index) {
    current = Math.max(0, Math.min(sheets.length - 1, index));
    warm(current - 1);
    warm(current + 1);
    sheets.forEach((sheet, sheetIndex) => {
      sheet.hidden = sheetIndex !== current;
    });
    count.textContent = (current + 1) + ' / ' + sheets.length;
    caption.textContent = labels[current];
    previous.setAttribute('aria-disabled', String(current === 0));
    next.setAttribute('aria-disabled', String(current === sheets.length - 1));
    sheetBox.scrollTop = 0;
  }

  function turnIntoButton(link, index) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = link.className;
    button.setAttribute('aria-haspopup', 'dialog');
    button.append(...link.childNodes);
    link.replaceWith(button);
    button.addEventListener('pointerenter', () => warm(index), { once: true });
    button.addEventListener('focus', () => warm(index), { once: true });
    button.addEventListener('click', () => {
      opener = button;
      show(index);
      dialog.showModal();
    });
  }

  links.forEach(turnIntoButton);

  previous.addEventListener('click', () => show(current - 1));
  next.addEventListener('click', () => show(current + 1));
  closeButton.addEventListener('click', () => dialog.close());

  dialog.addEventListener('pointerdown', (event) => {
    pressedOnScrim = isScrim(event.target);
  });

  dialog.addEventListener('click', (event) => {
    if (pressedOnScrim && isScrim(event.target)) dialog.close();
    pressedOnScrim = false;
  });

  document.addEventListener('keydown', (event) => {
    if (!dialog.open) return;
    if (event.key === 'ArrowLeft') show(current - 1);
    if (event.key === 'ArrowRight') show(current + 1);
  });

  dialog.addEventListener('close', () => {
    if (opener) opener.focus();
  });
})();
