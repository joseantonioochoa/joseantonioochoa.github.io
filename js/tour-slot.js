(function () {
  const tour = document.querySelector('.tour');
  if (!tour) return;

  const data = JSON.parse(tour.querySelector('.tour-data-source').textContent);
  const stops = data.stops.map((stop, index) => ({
    ...stop,
    end: index + 1 < data.stops.length ? data.stops[index + 1].start : data.duration,
    polygon: stop.path ? polygonFromPath(stop.path) : null,
  }));
  const floorLabels = new Map(data.floors.map((floor) => [floor.id, floor.label]));
  const firstFloor = data.floors[0].id;
  const videoPlan = data.videoPlan;
  const bounds = boundsOf(stops.filter((stop) => stop.polygon).flatMap((stop) => stop.polygon));

  const tablist = tour.querySelector('.tour-switch');
  const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
  const panel = tour.querySelector('.tour-panel');
  const stage = tour.querySelector('.tour-stage');
  const frame = tour.querySelector('.tour-frame');
  const embedSlot = tour.querySelector('.tour-embed');
  const posterPlay = tour.querySelector('.tour-play-poster');
  const startPlay = tour.querySelector('.tour-play-start');
  const controls = tour.querySelector('.tour-controls');
  const toggle = tour.querySelector('.tour-toggle');
  const progress = tour.querySelector('.tour-progress');
  const bar = tour.querySelector('.tour-bar');
  const barTip = tour.querySelector('.tour-bar-tip');
  const timeText = tour.querySelector('.tour-time');
  const chapter = tour.querySelector('.tour-chapter');
  const fullscreenButton = tour.querySelector('.tour-fullscreen');
  const card = tour.querySelector('.tour-plan');
  const floorSwitches = Array.from(tour.querySelectorAll('.tour-floors'));
  const drawing = tour.querySelector('.tour-drawing');
  const roomTip = tour.querySelector('.tour-room-tip');
  const roomTag = tour.querySelector('.tour-tag-room');
  const readoutName = tour.querySelector('.tour-readout-name');
  const readoutDetail = tour.querySelector('.tour-readout-detail');
  const videoName = tour.querySelector('#tour-video-name').textContent;

  const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
  const YOUTUBE_API = 'https://www.youtube.com/iframe_api';
  const YOUTUBE_HOST = 'https://www.youtube-nocookie.com';
  const TICK_MS = 250;
  const SEEK_SETTLE_MS = 700;
  const NAME_LINE_HEIGHT = 1.2;
  const tabSteps = { ArrowLeft: -1, ArrowRight: 1 };
  const sliderSteps = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 };
  const textMeasure = document.createElement('canvas').getContext('2d');

  let player = null;
  let playerStates = null;
  let playerRequested = false;
  let playerReady = false;
  let wantsPlay = false;
  let shownTime = 0;
  let currentStop = null;
  let shownFloor = firstFloor;
  let drawScale = 0;
  let ticker = 0;
  let ignorePlayerUntil = 0;
  let dragging = false;
  let touchOpen = false;
  let swallowClick = false;
  let floorPinned = false;

  function polygonFromPath(path) {
    const numbers = path.match(/-?\d+(?:\.\d+)?/g).map(Number);
    const points = [];
    for (let i = 0; i < numbers.length; i += 2) points.push([numbers[i], numbers[i + 1]]);
    return points;
  }

  function boundsOf(points) {
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function formatTime(seconds) {
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  }

  function cssPixels(name) {
    return parseFloat(getComputedStyle(tour).getPropertyValue(name));
  }

  function stopAt(time) {
    return stops.findLast((stop) => stop.start <= time) || stops[0];
  }

  function shareOf(stop, time) {
    return clamp((time - stop.start) / (stop.end - stop.start), 0, 1);
  }

  function lowerFirst(text) {
    return text.charAt(0).toLowerCase() + text.slice(1);
  }

  function stopText(stop) {
    return [stop.label, stop.area].filter(Boolean).join(' · ');
  }

  function roomButtonName(stop) {
    const parts = [stop.label, floorLabels.get(stop.floor).toLowerCase()];
    if (stop.area) parts.push(lowerFirst(stop.area));
    return `${parts.join(', ')}. Jump to ${formatTime(stop.start)}.`;
  }

  function roomTipText(stop) {
    return [stop.label, formatTime(stop.start), stop.area].filter(Boolean).join(' · ');
  }

  function svgElement(name, attributes) {
    const element = document.createElementNS(SVG_NAMESPACE, name);
    Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
    return element;
  }

  const unitWidth = videoPlan.width / data.plan.width;
  const unitHeight = videoPlan.height / data.plan.height;
  Object.entries({
    '--tour-plan-left': videoPlan.left + bounds.left * unitWidth,
    '--tour-plan-top': videoPlan.top + bounds.top * unitHeight,
    '--tour-plan-width': bounds.width * unitWidth,
    '--tour-plan-height': bounds.height * unitHeight,
  }).forEach(([name, value]) => frame.style.setProperty(name, String(value)));

  const floorPlans = new Map();
  const roomViews = new Map();

  data.floors.forEach((floor) => {
    const plan = svgElement('svg', {
      class: 'tour-floor-plan',
      viewBox: `${bounds.left} ${bounds.top} ${bounds.width} ${bounds.height}`,
      role: 'group',
      'aria-label': floor.label,
    });
    if (floor.below) plan.append(svgElement('path', { class: 'tour-floor-below', d: floor.below, 'aria-hidden': 'true' }));
    stops.filter((stop) => stop.floor === floor.id).forEach((stop) => {
      const room = svgElement('g', { class: 'tour-room', role: 'button', tabindex: '0', 'aria-label': roomButtonName(stop) });
      if (stop.outdoor) room.classList.add('tour-room-outdoor', 'on-sunken');
      const shape = svgElement('path', { class: 'tour-room-shape', d: stop.path });
      const [x, y] = stop.labelAt;
      const name = svgElement('text', { class: 'tour-room-name', 'text-anchor': 'middle', x, y });
      room.append(shape, name);
      plan.append(room);
      roomViews.set(stop.id, { stop, room, shape, name });
      listenToRoom(stop, room);
    });
    const ring = svgElement('path', { class: 'tour-room-ring', hidden: '' });
    plan.append(ring);
    floorPlans.set(floor.id, { plan, ring });
    drawing.append(plan);
  });

  const exampleView = roomViews.get(roomTag.dataset.room);
  const roomMark = svgElement('path', { class: 'tour-room-mark', 'data-part': 'room' });
  if (exampleView) {
    exampleView.room.setAttribute('data-marked', '');
    floorPlans.get(exampleView.stop.floor).ring.before(roomMark);
  }

  const floorButtons = floorSwitches.flatMap((floorSwitch) => {
    floorSwitch.hidden = data.floors.length < 2;
    return data.floors.map((floor) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tour-segment label';
      button.textContent = floor.label;
      button.dataset.floor = floor.id;
      button.addEventListener('click', () => {
        floorPinned = true;
        showFloor(floor.id);
      });
      floorSwitch.append(button);
      return button;
    });
  });

  const segments = stops.map((stop) => {
    const segment = document.createElement('span');
    segment.className = 'tour-bar-segment';
    segment.style.flexGrow = String(stop.end - stop.start);
    segment.append(Object.assign(document.createElement('span'), { className: 'tour-bar-played' }));
    bar.append(segment);
    return segment;
  });

  function showTime(time, fromReader) {
    shownTime = time;
    paintBar(time);
    timeText.textContent = formatTime(time);
    const stop = stopAt(time);
    const stopChanged = stop !== currentStop;
    if (stopChanged) showStop(stop);
    if (fromReader || stopChanged || document.activeElement !== progress) showSliderValue();
    updatePlan();
  }

  function showSliderValue() {
    progress.setAttribute('aria-valuenow', String(Math.floor(shownTime)));
    progress.setAttribute('aria-valuetext', `${formatTime(shownTime)} ${currentStop.label}`);
  }

  function paintBar(time) {
    segments.forEach((segment, index) => {
      segment.firstChild.style.transform = `scaleX(${shareOf(stops[index], time)})`;
    });
  }

  function showStop(stop) {
    if (currentStop && roomViews.has(currentStop.id)) roomViews.get(currentStop.id).room.removeAttribute('aria-current');
    currentStop = stop;
    if (roomViews.has(stop.id)) roomViews.get(stop.id).room.setAttribute('aria-current', 'true');
    readoutName.textContent = stop.label;
    readoutDetail.textContent = stop.floor ? [floorLabels.get(stop.floor), stop.area].filter(Boolean).join(' · ') : '';
    chapter.textContent = stopText(stop);
    floorPinned = false;
    if (stop.floor) showFloor(stop.floor);
  }

  function floorOnScreen() {
    const lastRoom = stops.findLast((stop) => stop.floor && stop.start <= currentStop.start);
    return lastRoom ? lastRoom.floor : firstFloor;
  }

  function showFloor(floorId) {
    shownFloor = floorId;
    floorPlans.forEach(({ plan }, id) => plan.toggleAttribute('hidden', id !== floorId));
    floorButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.floor === floorId)));
    hideRoomTip();
    placeRoomTag();
    updatePlan();
  }

  function setState(state) {
    tour.dataset.state = state;
    updatePlan();
  }

  function stageShowsPlan() {
    if (tour.dataset.view !== 'tour') return false;
    if (tour.dataset.state === 'idle') return true;
    return playerReady && shownTime >= videoPlan.start && shownTime < videoPlan.end;
  }

  function updatePlan() {
    const keepShown = touchOpen || floorPinned || !stageShowsPlan();
    tour.toggleAttribute('data-plan', keepShown);
  }

  function closeTouchPlan() {
    if (!touchOpen) return;
    touchOpen = false;
    updatePlan();
  }

  card.addEventListener('pointerdown', (event) => {
    swallowClick = event.pointerType !== 'mouse' && Number(getComputedStyle(card).opacity) < 1;
    if (!swallowClick) return;
    touchOpen = true;
    updatePlan();
  });
  card.addEventListener('click', (event) => {
    if (!swallowClick) return;
    swallowClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  document.addEventListener('pointerdown', (event) => {
    if (!card.contains(event.target)) closeTouchPlan();
  });
  window.addEventListener('blur', () => {
    if (player && document.activeElement === player.getIframe()) closeTouchPlan();
  });

  function fitPlan() {
    const box = floorPlans.get(shownFloor).plan.getBoundingClientRect();
    if (!box.width || !box.height) return;
    drawScale = Math.min(box.width / bounds.width, box.height / bounds.height);
    const fontPixels = cssPixels('--tour-room-name-size');
    const nameStyle = getComputedStyle(roomViews.values().next().value.name);
    textMeasure.font = `${nameStyle.fontWeight} ${fontPixels}px ${nameStyle.fontFamily}`;
    floorPlans.forEach(({ plan }) => { plan.style.fontSize = `${fontPixels / drawScale}px`; });
    const halfLine = (fontPixels * NAME_LINE_HEIGHT) / drawScale / 2;
    const air = (cssPixels('--space-2xs') + cssPixels('--border-thin') / 2) / drawScale;
    roomViews.forEach((view) => writeName(view, halfLine + air, air));
    roomViews.forEach(({ stop, room }) => { if (room.matches(':focus-visible')) showRing(stop); });
    placeRoomMark();
    placeRoomTag();
  }

  function writeName({ stop, name }, halfHeight, air) {
    const [x, y] = stop.labelAt;
    const fits = (text) => {
      const halfWidth = textMeasure.measureText(text).width / drawScale / 2 + air;
      return boxInPolygon({ left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight }, stop.polygon);
    };
    name.textContent = [stop.label, stop.short].find((text) => text && fits(text)) || '';
  }

  function pointInPolygon([x, y], polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [xi, yi] = polygon[i];
      const [xj, yj] = polygon[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function boxInPolygon(box, polygon) {
    const corners = [[box.left, box.top], [box.right, box.top], [box.right, box.bottom], [box.left, box.bottom]];
    const cornerOutside = corners.some((corner) => !pointInPolygon(corner, polygon));
    const vertexInside = polygon.some(([x, y]) => x > box.left && x < box.right && y > box.top && y < box.bottom);
    return !cornerOutside && !vertexInside;
  }

  function insetPolygon(polygon, distance) {
    const turn = Math.sign(polygon.reduce((sum, [x, y], i) => {
      const [nextX, nextY] = polygon[(i + 1) % polygon.length];
      return sum + x * nextY - nextX * y;
    }, 0));
    const inwardNormal = ([x1, y1], [x2, y2]) => {
      const length = Math.hypot(x2 - x1, y2 - y1);
      return [(-(y2 - y1) / length) * turn, ((x2 - x1) / length) * turn];
    };
    return polygon.map((point, i) => {
      const before = inwardNormal(polygon[(i + polygon.length - 1) % polygon.length], point);
      const after = inwardNormal(point, polygon[(i + 1) % polygon.length]);
      return [point[0] + distance * (before[0] + after[0]), point[1] + distance * (before[1] + after[1])];
    });
  }

  function ringPath(stop, plan, ring) {
    const inset = (parseFloat(getComputedStyle(ring).strokeWidth) + cssPixels('--border-thin')) / 2 / drawScale;
    const round = getComputedStyle(plan).clipPath === 'none' ? 0 : cssPixels('--radius-m') / drawScale - inset;
    const edgesX = [bounds.left, bounds.left + bounds.width];
    const edgesY = [bounds.top, bounds.top + bounds.height];
    const points = insetPolygon(stop.polygon, inset);
    const direction = ([x1, y1], [x2, y2]) => {
      const length = Math.hypot(x2 - x1, y2 - y1);
      return [(x2 - x1) / length, (y2 - y1) / length];
    };
    const parts = points.map(([x, y], i) => {
      const [cornerX, cornerY] = stop.polygon[i];
      if (round <= 0 || !edgesX.includes(cornerX) || !edgesY.includes(cornerY)) return `${x} ${y}`;
      const [inX, inY] = direction(points[(i + points.length - 1) % points.length], [x, y]);
      const [outX, outY] = direction([x, y], points[(i + 1) % points.length]);
      const sweep = inX * outY - inY * outX > 0 ? 1 : 0;
      return `${x - round * inX} ${y - round * inY} A${round} ${round} 0 0 ${sweep} ${x + round * outX} ${y + round * outY}`;
    });
    return `M${parts.join(' L')} Z`;
  }

  function showRing(stop) {
    const { plan, ring } = floorPlans.get(stop.floor);
    ring.setAttribute('d', ringPath(stop, plan, ring));
    ring.removeAttribute('hidden');
  }

  function placeRoomMark() {
    if (!exampleView) return;
    const thickness = cssPixels('--border-thick') / drawScale;
    const points = insetPolygon(exampleView.stop.polygon, 2 * thickness);
    roomMark.setAttribute('d', `M${points.map(([x, y]) => `${x} ${y}`).join(' L')} Z`);
    roomMark.setAttribute('stroke-width', thickness);
    roomMark.setAttribute('stroke-dasharray', `${3 * thickness} ${3 * thickness}`);
  }

  function placeRoomTag() {
    if (!exampleView) return;
    const shapeBox = exampleView.shape.getBoundingClientRect();
    if (!shapeBox.height) return;
    const cardBox = card.getBoundingClientRect();
    roomTag.style.setProperty('--tour-room-tag-y', `${shapeBox.top + shapeBox.height / 2 - cardBox.top}px`);
  }

  function labelPoint(stop) {
    const planBox = floorPlans.get(stop.floor).plan.getBoundingClientRect();
    const drawingBox = drawing.getBoundingClientRect();
    return {
      x: planBox.left - drawingBox.left + (planBox.width - bounds.width * drawScale) / 2 + (stop.labelAt[0] - bounds.left) * drawScale,
      y: planBox.top - drawingBox.top + (planBox.height - bounds.height * drawScale) / 2 + (stop.labelAt[1] - bounds.top) * drawScale,
    };
  }

  function showRoomTip(stop) {
    roomTip.textContent = roomTipText(stop);
    roomTip.hidden = false;
    const { x, y } = labelPoint(stop);
    const halfWidth = roomTip.offsetWidth / 2;
    const nameSize = cssPixels('--tour-room-name-size');
    const left = clamp(x, halfWidth, drawing.clientWidth - halfWidth);
    const above = y - nameSize - roomTip.offsetHeight;
    roomTip.style.setProperty('--tour-tip-x', `${left}px`);
    roomTip.style.setProperty('--tour-tip-y', `${above >= 0 ? above : y + nameSize}px`);
  }

  function hideRoomTip() {
    roomTip.hidden = true;
  }

  function listenToRoom(stop, room) {
    room.addEventListener('click', () => playFrom(stop.start));
    room.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      playFrom(stop.start);
    });
    room.addEventListener('pointerenter', () => showRoomTip(stop));
    room.addEventListener('pointerleave', () => {
      if (!room.matches(':focus-visible')) hideRoomTip();
    });
    room.addEventListener('focus', () => {
      showRoomTip(stop);
      if (room.matches(':focus-visible')) showRing(stop);
    });
    room.addEventListener('blur', () => {
      hideRoomTip();
      floorPlans.get(stop.floor).ring.setAttribute('hidden', '');
    });
  }

  function xForTime(time) {
    const stop = stopAt(time);
    const box = segments[stops.indexOf(stop)].getBoundingClientRect();
    return box.left + box.width * shareOf(stop, time);
  }

  function timeForX(clientX) {
    const boxes = segments.map((segment) => segment.getBoundingClientRect());
    const index = boxes.findIndex((box, i) => i === boxes.length - 1 || clientX < boxes[i + 1].left);
    const stop = stops[index];
    return stop.start + (stop.end - stop.start) * clamp((clientX - boxes[index].left) / boxes[index].width, 0, 1);
  }

  function showBarTip(time, clientX) {
    barTip.textContent = `${formatTime(time)} ${stopText(stopAt(time))}`;
    barTip.hidden = false;
    const halfWidth = barTip.offsetWidth / 2;
    const controlsBox = controls.getBoundingClientRect();
    const x = clamp(clientX, controlsBox.left + halfWidth, controlsBox.right - halfWidth);
    barTip.style.setProperty('--tour-tip-x', `${x - progress.getBoundingClientRect().left}px`);
    const underIndex = stops.indexOf(stopAt(time));
    segments.forEach((segment, index) => segment.toggleAttribute('data-under', index === underIndex));
  }

  function hideBarTip() {
    barTip.hidden = true;
    segments.forEach((segment) => segment.removeAttribute('data-under'));
  }

  function previewBar(clientX) {
    const time = timeForX(clientX);
    showBarTip(time, clientX);
    if (dragging) paintBar(time);
  }

  function endDrag() {
    dragging = false;
    progress.removeAttribute('data-active');
  }

  function sliderTarget(key) {
    if (key === 'Home') return 0;
    if (key === 'End') return stops[stops.length - 1].start;
    return key in sliderSteps ? clamp(shownTime + sliderSteps[key], 0, data.duration) : null;
  }

  progress.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    dragging = true;
    progress.setAttribute('data-active', '');
    progress.setPointerCapture(event.pointerId);
    previewBar(event.clientX);
  });
  progress.addEventListener('pointermove', (event) => {
    if (dragging || event.pointerType === 'mouse') previewBar(event.clientX);
  });
  progress.addEventListener('pointerup', (event) => {
    if (!dragging) return;
    const time = timeForX(event.clientX);
    endDrag();
    seekFromBar(time);
    if (event.pointerType !== 'mouse') hideBarTip();
  });
  progress.addEventListener('pointercancel', () => {
    if (!dragging) return;
    endDrag();
    paintBar(shownTime);
    hideBarTip();
  });
  progress.addEventListener('pointerleave', () => {
    if (!dragging && !progress.matches(':focus-visible')) hideBarTip();
  });
  progress.addEventListener('focus', () => {
    showSliderValue();
    if (progress.matches(':focus-visible')) showBarTip(shownTime, xForTime(shownTime));
  });
  progress.addEventListener('blur', hideBarTip);
  progress.addEventListener('keydown', (event) => {
    const time = sliderTarget(event.key);
    if (time === null) return;
    event.preventDefault();
    seekFromBar(time);
    showBarTip(time, xForTime(time));
  });

  function seekFromBar(time) {
    if (tour.dataset.state === 'idle') playFrom(time);
    else seek(time);
  }

  function seek(time) {
    showTime(time, true);
    if (!playerReady) return;
    player.seekTo(time, true);
    ignorePlayerUntil = performance.now() + SEEK_SETTLE_MS;
  }

  function playFrom(time) {
    if (tour.dataset.state === 'idle') setState('paused');
    seek(time);
    resume();
  }

  function resume() {
    wantsPlay = true;
    if (playerReady) player.playVideo();
    else requestPlayer();
  }

  function pause() {
    wantsPlay = false;
    if (playerReady) player.pauseVideo();
  }

  function returnToStart() {
    wantsPlay = false;
    setState('idle');
    showTime(0, true);
    showFloor(firstFloor);
  }

  function loadYouTubeApi() {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = YOUTUBE_API;
      script.addEventListener('load', () => window.YT.ready(() => resolve(window.YT)));
      script.addEventListener('error', reject);
      document.head.append(script);
    });
  }

  function requestPlayer() {
    if (playerRequested) return;
    playerRequested = true;
    loadYouTubeApi().then((YT) => {
      playerStates = YT.PlayerState;
      player = new YT.Player(embedSlot, {
        host: YOUTUBE_HOST,
        videoId: data.video,
        width: '100%',
        height: '100%',
        playerVars: { controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, playsinline: 1, rel: 0, start: Math.floor(shownTime) },
        events: { onReady: handlePlayerReady, onStateChange: handlePlayerState },
      });
    }, () => {
      playerRequested = false;
      returnToStart();
    });
  }

  function labelFrame() {
    const iframe = player.getIframe();
    iframe.title = videoName;
    iframe.tabIndex = -1;
  }

  function handlePlayerReady() {
    playerReady = true;
    labelFrame();
    tour.dataset.player = 'ready';
    player.seekTo(shownTime, true);
    ignorePlayerUntil = performance.now() + SEEK_SETTLE_MS;
    if (wantsPlay) player.playVideo();
    updatePlan();
  }

  function handlePlayerState(event) {
    if (event.data === playerStates.PLAYING) {
      setState('playing');
      if (!ticker) ticker = setInterval(followPlayer, TICK_MS);
    } else if (event.data === playerStates.PAUSED && tour.dataset.state !== 'idle') {
      setState('paused');
      followPlayer();
    } else if (event.data === playerStates.ENDED) {
      returnToStart();
    }
    if (event.data !== playerStates.PLAYING) {
      clearInterval(ticker);
      ticker = 0;
    }
  }

  function followPlayer() {
    if (dragging || performance.now() < ignorePlayerUntil) return;
    showTime(player.getCurrentTime());
    if (progress.matches(':focus-visible') && !progress.matches(':hover')) showBarTip(shownTime, xForTime(shownTime));
  }

  function startTour(event) {
    event.preventDefault();
    playFrom(data.playStart);
    toggle.focus();
  }

  startPlay.addEventListener('click', startTour);
  posterPlay.setAttribute('role', 'button');
  posterPlay.addEventListener('click', startTour);
  posterPlay.addEventListener('keydown', (event) => {
    if (event.key === ' ') startTour(event);
  });

  toggle.addEventListener('click', () => {
    if (tour.dataset.state === 'idle') playFrom(data.playStart);
    else if (tour.dataset.state === 'playing') pause();
    else resume();
  });

  function titleFullscreenButton() {
    const label = document.fullscreenElement ? '.tour-fullscreen-exit' : '.tour-fullscreen-enter';
    fullscreenButton.title = fullscreenButton.querySelector(label).textContent;
  }

  if (document.fullscreenEnabled) {
    fullscreenButton.hidden = false;
    titleFullscreenButton();
    stage.addEventListener('fullscreenchange', titleFullscreenButton);
    fullscreenButton.addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else stage.requestFullscreen().catch(() => {});
    });
  }

  stage.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || document.fullscreenElement !== stage) return;
    const targets = Array.from(stage.querySelectorAll('button, [href], [tabindex="0"]'))
      .filter((element) => element.getClientRects().length && !element.closest('[inert]'));
    const edge = event.shiftKey ? targets[0] : targets[targets.length - 1];
    if (document.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? targets[targets.length - 1] : targets[0]).focus();
  });

  function selectTab(chosenTab) {
    tabs.forEach((tab) => {
      const isChosen = tab === chosenTab;
      tab.setAttribute('aria-selected', String(isChosen));
      tab.tabIndex = isChosen ? 0 : -1;
    });
    panel.setAttribute('aria-labelledby', chosenTab.id);

    const view = chosenTab.dataset.view;
    if (tour.dataset.view === view) return;
    tour.dataset.view = view;
    tour.dispatchEvent(new CustomEvent('tour:viewchange', { bubbles: true, detail: { view } }));
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (event) => {
      const step = tabSteps[event.key];
      if (!step) return;
      event.preventDefault();
      const nextTab = tabs[(index + step + tabs.length) % tabs.length];
      selectTab(nextTab);
      nextTab.focus();
    });
  });

  tour.addEventListener('tour:viewchange', (event) => {
    const built = event.detail.view === 'built';
    drawing.inert = built;
    floorPinned = false;
    hideRoomTip();
    if (built) {
      pause();
      if (exampleView) showFloor(exampleView.stop.floor);
    } else {
      showFloor(floorOnScreen());
    }
  });

  progress.setAttribute('aria-valuemin', '0');
  progress.setAttribute('aria-valuemax', String(Math.floor(data.duration)));
  tour.dataset.state = 'idle';
  showTime(0, true);
  showFloor(firstFloor);
  tour.dataset.view = 'tour';
  updatePlan();
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', tabs[0].id);
  tablist.hidden = false;
  new ResizeObserver(fitPlan).observe(drawing);
  document.fonts.ready.then(fitPlan);
})();
