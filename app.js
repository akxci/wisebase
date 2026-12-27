'use strict';

// bpm and start place the tab on the recording. start is where bar 1 falls,
// in seconds; it is negative when the recording begins partway through bar 1.
const SONGS = [
  { id: 'communion', title: 'Communion', bpm: 125, start: -0.94 },
  { id: 'done-enough', title: 'Done Enough', bpm: 125, start: -0.87 },
  { id: 'glass-house', title: 'Glass House', bpm: 127, start: -1.22 },
  { id: 'his-imperial-majesty', title: 'His Imperial Majesty', bpm: 138, start: -0.6 },
  { id: 'main-line', title: 'Main Line', bpm: 116, start: -1.3 },
  { id: 'natural', title: 'Natural', bpm: 120, start: -1.26 },
  { id: 'new-direction', title: 'New Direction', bpm: 124, start: -1.37 },
  { id: 'wake-up-and-rise', title: 'Wake Up And Rise', bpm: 168, start: -0.18 },
];
const PAUSE = 'M6 4h4v16H6zM14 4h4v16h-4z';
const PLAY = 'M7 4v16l13-8z';

const $ = (id) => document.getElementById(id);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const players = {};
for (const version of ['full', 'drums', 'bass']) {
  const audio = new Audio();
  audio.preload = 'metadata';
  audio.preservesPitch = true;
  players[version] = audio;
}

let song = SONGS[0];
let version = 'full';
let part = 'bass';     // which tab is showing, 'bass' or 'guitar'
let speed = 1;
let playing = false;
let position = 0;      // seconds; the truth while a file is still loading
let cells = [];        // one per bar shown on the page
let current = null;    // cell under the playhead
let loop = null;       // { first, last } cells
let picking = null;    // null, 'first' or 'last' while choosing a loop
let dragging = false;

const tabText = () => (part === 'guitar' ? window.CHORDS : window.TABS)[song.id];
const audio = () => players[version];
const barLength = () => 240 / song.bpm;
const barTime = (bar) => Math.max(0, song.start + (bar - 1) * barLength());
const barAt = (time) => (time - song.start) / barLength() + 1;
const songLength = () => (Number.isFinite(audio().duration) ? audio().duration : 0);

// ---- Tab ----

// A cell covers `span` bars from `bar`. A repeated pattern is `every` bars
// long and played `times` times, so its cells light up on every pass. The
// pattern can run over several lines of the tab, all sharing one `repeat`.
function parseTab(text) {
  const found = [];
  const lines = text.split('\n');
  let repeat = { every: 0, times: 1, end: 0 };
  for (let i = 0; i < lines.length; i++) {
    const heading = /^\[\d+:\d+\] bars? (\d+)(\??)(?:-(\d+))?(.*)/.exec(lines[i]);
    if (!heading) continue;
    const bar = Number(heading[1]);
    const marked = /play these (\d+) bars x(\d+)/.exec(lines[i]);
    if (marked) repeat = { every: Number(marked[1]), times: Number(marked[2]), end: bar + Number(marked[1]) };
    else if (bar >= repeat.end) repeat = { every: 0, times: 1, end: 0 };
    const silent = /: (no \w+)/.exec(lines[i]);
    if (silent) {
      const end = Number(heading[3] || bar);
      found.push({ bar, span: end - bar + 1, repeat, rest: silent[1] });
      continue;
    }
    // Guitar tabs have a line of chord names above the count.
    const top = /^ +1 /.test(lines[i + 1]) ? i + 1 : i + 2;
    const names = top > i + 1 ? lines[i + 1] : '';
    const count = lines[top];
    const strings = [];
    for (let k = top + 1; /^\w \|/.test(lines[k] || ''); k++) strings.push(lines[k]);
    const parts = strings.map((s) => s.slice(3).replace(/\|\s*$/, '').split('|'));
    let column = 3;
    parts[0].forEach((part, n) => {
      const unsure = n === 0 ? heading[2] === '?' : /& bar \d+\?/.test(heading[4]);
      found.push({
        bar: bar + n, span: 1, repeat, unsure,
        width: part.length,
        count: count.slice(column, column + part.length),
        chords: names && names.slice(column, column + part.length).padEnd(part.length),
        strings: parts.map((p, s) => strings[s][0] + '|' + p[n]),
      });
      column += part.length + 1;
    });
  }
  return found;
}

function drawTab() {
  cells = parseTab(tabText());
  $('tab').replaceChildren(...cells.map((cell) => {
    const el = document.createElement('div');
    el.className = cell.rest ? 'bar rest' : 'bar';
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    cell.label = document.createElement('b');
    el.append(cell.label);
    if (cell.rest) {
      cell.name = cell.span > 1 ? `Bars ${cell.bar}–${cell.bar + cell.span - 1}: ${cell.rest}` : `Bar ${cell.bar}: ${cell.rest}`;
    } else {
      cell.name = `Bar ${cell.bar}`;
      if (cell.repeat.times > 1) cell.name += `, played ${cell.repeat.times} times`;
      if (cell.unsure) cell.name += ' (check by ear)';
      const pre = document.createElement('pre');
      const count = document.createElement('span');
      count.className = 'count';
      count.textContent = '  ' + cell.count + '\n';
      if (cell.chords) {
        const chords = document.createElement('span');
        chords.className = 'chords';
        chords.textContent = `  ${cell.chords}\n`;
        pre.append(chords);
      }
      pre.append(count, cell.strings.join('\n'));
      el.append(pre);
      cell.pre = pre;
    }
    cell.label.textContent = cell.name;
    el.addEventListener('click', () => pickBar(cell));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') pickBar(cell);
    });
    cell.el = el;
    return el;
  }));
  current = null;
}

// ---- Chord shapes ----

// The guitar tab lists each chord as "Bbm  x 1 3 3 2 1", low string first.
function drawShapes() {
  const shapes = part === 'guitar' ? [...tabText().matchAll(/^  (\S+) +((?:(?:x|\d+) ){5}(?:x|\d+))$/gm)] : [];
  $('shapes').replaceChildren(...shapes.map(([, name, frets]) => shapeDiagram(name, frets.split(' '))));
  $('shapes').hidden = !shapes.length;
}

function shapeDiagram(name, frets) {
  const played = frets.map((f) => (f === 'x' ? null : Number(f)));
  const low = Math.min(...played.filter((f) => f !== null));
  const x = (string) => 14 + string * 13;
  const y = (fret) => 24 + (fret - low) * 16;
  const lines = [];
  for (let n = 0; n < 6; n++) lines.push(`M${x(n)} 16V80`);
  for (let n = 0; n < 5; n++) lines.push(`M${x(0)} ${16 + n * 16}H${x(5)}`);
  const first = played.indexOf(low);
  const dots = played.map((f, n) => (f === null
    ? `<text x="${x(n)}" y="11" text-anchor="middle">×</text>`
    : f > low ? `<circle cx="${x(n)}" cy="${y(f)}" r="5"/>` : '')).join('');
  const figure = document.createElement('figure');
  const caption = document.createElement('figcaption');
  caption.textContent = name;
  figure.append(caption);
  figure.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 106 84" role="img" aria-label="Frets, low string first: ${frets.join(' ')}">
    <path d="${lines.join('')}"/><rect x="${x(first) - 5}" y="${y(low) - 5}" width="${x(5) - x(first) + 10}" height="10" rx="5"/>${dots}
    <text x="86" y="${y(low) + 4}">fr ${low}</text></svg>`);
  return figure;
}

// Which pass of a cell the bar number falls in, or -1.
function passOf(cell, bar) {
  const { every, times } = cell.repeat;
  const pass = times > 1 ? Math.floor((bar - cell.bar) / every) : 0;
  if (pass < 0 || pass >= times) return -1;
  const into = bar - cell.bar - pass * every;
  return into >= 0 && into < cell.span ? pass : -1;
}

const head = document.createElement('i');
head.className = 'head';

function showPosition() {
  const bar = barAt(position);
  const cell = cells.find((c) => passOf(c, bar) >= 0) || null;
  if (cell !== current) {
    if (current) {
      current.el.classList.remove('on');
      current.label.textContent = current.name;
    }
    head.remove();
    if (cell) {
      cell.el.classList.add('on');
      if (cell.pre) cell.pre.append(head);
      keepInView(cell.el);
    }
    current = cell;
  }
  if (cell && cell.repeat.times > 1) {
    const text = `${cell.name}, now ${passOf(cell, bar) + 1} of ${cell.repeat.times}`;
    if (cell.label.textContent !== text) cell.label.textContent = text;
  }
  if (cell && cell.pre) head.style.left = `${2 + (bar - Math.floor(bar)) * cell.width}ch`;
  if (!dragging) $('seek').value = position;
  $('now').textContent = clock(position);
}

function keepInView(el) {
  const main = document.querySelector('main');
  const view = main.getBoundingClientRect();
  const box = el.getBoundingClientRect();
  if (box.top >= view.top + 8 && box.bottom <= view.top + view.height * 0.65) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  main.scrollBy({ top: box.top - view.top - view.height * 0.2, behavior: calm ? 'auto' : 'smooth' });
}

// ---- Loop ----

const loopStart = () => barTime(loop.first.bar);
function loopEnd() {
  const { first, last } = loop;
  // Inside one repeated pattern a single pass is enough.
  const passes = first.repeat === last.repeat ? 1 : last.repeat.times;
  return barTime(last.bar + (passes - 1) * last.repeat.every + last.span);
}

function showLoop() {
  $('loop').setAttribute('aria-pressed', String(Boolean(loop || picking)));
  const message = { first: 'Tap the first bar to loop.', last: 'Now tap the last bar.' }[picking];
  showMessage(message || '');
  for (const cell of cells) {
    cell.el.classList.toggle('inloop', Boolean(loop) && cell.bar >= loop.first.bar && cell.bar <= loop.last.bar);
  }
}

function toggleLoop() {
  picking = picking || loop ? null : 'first';
  loop = null;
  showLoop();
}

function pickBar(cell) {
  if (picking === 'first') {
    loop = { first: cell, last: cell };
    picking = 'last';
    showLoop();
    return;
  }
  if (picking === 'last') {
    const pair = [loop.first, cell].sort((a, b) => a.bar - b.bar);
    loop = { first: pair[0], last: pair[1] };
    picking = null;
    showLoop();
    seek(loopStart());
    play();
    return;
  }
  seek(barTime(cell.bar));
}

// ---- Playback ----

function showMessage(text) {
  $('message').textContent = text;
  $('message').hidden = !text;
}

function load() {
  const a = audio();
  const src = `audio/${version}/${song.id}.m4a`;
  if (a.getAttribute('src') !== src) {
    a.src = src;
    a.load();
  }
  a.playbackRate = a.defaultPlaybackRate = speed;
  if (a.readyState > 0) ready();
}

function ready() {
  const a = audio();
  if (Math.abs(a.currentTime - position) > 0.02) a.currentTime = position;
  $('seek').max = songLength();
  $('length').textContent = clock(songLength());
}

function seek(time) {
  position = Math.max(0, songLength() ? Math.min(time, songLength() - 0.05) : time);
  if (audio().readyState > 0) audio().currentTime = position;
  showPosition();
}

function play() {
  playing = true;
  showPlaying();
  audio().play().catch((error) => {
    if (error.name === 'AbortError') return; // another song or version took over
    playing = false;
    showPlaying();
  });
}

function pause() {
  playing = false;
  audio().pause();
  showPlaying();
}

function showPlaying() {
  $('icon').setAttribute('d', playing ? PAUSE : PLAY);
  $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
}

function setVersion(next) {
  if (next !== version) {
    if (audio().readyState > 0) position = audio().currentTime;
    audio().pause();
    version = next;
    load();
    if (playing) play();
  }
  for (const b of document.querySelectorAll('[data-version]')) {
    b.setAttribute('aria-pressed', String(b.dataset.version === version));
  }
  remember();
}

function setSpeed(next) {
  speed = Math.min(1.25, Math.max(0.5, Math.round(next * 20) / 20));
  audio().playbackRate = audio().defaultPlaybackRate = speed;
  $('speed').textContent = `${Math.round(speed * 100)}%`;
}

function showPart() {
  loop = picking = null;
  drawTab();
  drawShapes();
  showLoop();
  const facts = part === 'guitar' ? /^(Rhythm|Same notes as the bass tab|Check by ear): .*/gm : /^Main notes: .*/gm;
  $('info').textContent = `${song.bpm} BPM · ${tabText().match(facts).join('\n')}`;
  $('tab').setAttribute('aria-label', part === 'guitar' ? 'Guitar chords' : 'Bass tab');
  for (const b of document.querySelectorAll('[data-part]')) {
    b.setAttribute('aria-pressed', String(b.dataset.part === part));
  }
}

// The address ends in #guitar in the guitar view, so that view can be shared.
function setPart(next) {
  if (next === part) return;
  part = next;
  history.replaceState(null, '', part === 'guitar' ? '#guitar' : location.pathname + location.search);
  showPart();
  showPosition();
  remember();
}

function setSong(next) {
  pause();
  song = next;
  position = 0;
  showPart();
  $('title').textContent = song.title;
  for (const b of $('songs').children) {
    if (b.dataset.song === song.id) {
      b.setAttribute('aria-current', 'true');
      b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else b.removeAttribute('aria-current');
  }
  document.querySelector('main').scrollTop = 0;
  load();
  showPosition();
  remember();
}

function moveBars(n) {
  // Going back early in a bar goes to the one before it.
  const bar = barAt(position);
  seek(barTime(n > 0 ? Math.floor(bar) + 1 : Math.floor(bar - 0.3)));
}

function remember() {
  try { localStorage.setItem('bass-practice', JSON.stringify({ song: song.id, version, part })); } catch { /* storage is off */ }
}

function frame() {
  const a = audio();
  if (playing && a.readyState > 0 && !a.seeking && !dragging) {
    position = a.currentTime;
    if (loop && !picking && position >= Math.min(loopEnd(), songLength() - 0.05)) seek(loopStart());
    showPosition();
  }
  requestAnimationFrame(frame);
}

// ---- Wiring ----

for (const a of Object.values(players)) {
  a.addEventListener('loadedmetadata', () => { if (a === audio()) ready(); });
  a.addEventListener('ended', () => {
    if (a !== audio()) return;
    if (loop && !picking) { seek(loopStart()); play(); } else { pause(); seek(0); }
  });
  a.addEventListener('pause', () => { // paused from outside, such as a headset
    if (a === audio() && playing && !a.ended && a.readyState > 2) { playing = false; showPlaying(); }
  });
  a.addEventListener('error', () => {
    if (a !== audio()) return;
    playing = false;
    showPlaying();
    showMessage('This recording didn’t load. Check that the audio folder sits next to the page.');
  });
}

for (const s of SONGS) {
  const b = document.createElement('button');
  b.textContent = s.title;
  b.dataset.song = s.id;
  b.addEventListener('click', () => { if (s !== song) setSong(s); });
  $('songs').append(b);
}
for (const b of document.querySelectorAll('[data-version]')) {
  b.addEventListener('click', () => setVersion(b.dataset.version));
}
for (const b of document.querySelectorAll('[data-part]')) {
  b.addEventListener('click', () => setPart(b.dataset.part));
}
window.addEventListener('hashchange', () => setPart(location.hash === '#guitar' ? 'guitar' : 'bass'));
const togglePlay = () => (playing ? pause() : play());
$('play').addEventListener('click', togglePlay);
$('back').addEventListener('click', () => moveBars(-1));
$('next').addEventListener('click', () => moveBars(1));
$('slower').addEventListener('click', () => setSpeed(speed - 0.05));
$('faster').addEventListener('click', () => setSpeed(speed + 0.05));
$('loop').addEventListener('click', toggleLoop);
$('seek').addEventListener('input', () => { dragging = true; $('now').textContent = clock(Number($('seek').value)); });
$('seek').addEventListener('change', () => { dragging = false; seek(Number($('seek').value)); });

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const keys = {
    ' ': togglePlay,
    ArrowLeft: () => moveBars(-1), ArrowRight: () => moveBars(1),
    ArrowUp: () => setSpeed(speed + 0.05), ArrowDown: () => setSpeed(speed - 0.05),
    1: () => setVersion('full'), 2: () => setVersion('drums'), 3: () => setVersion('bass'),
    b: () => setPart('bass'), g: () => setPart('guitar'),
    l: toggleLoop, L: toggleLoop,
  };
  if (!keys[e.key]) return;
  e.preventDefault();
  keys[e.key]();
});

let saved = {};
try { saved = JSON.parse(localStorage.getItem('bass-practice')) || {}; } catch { /* storage is off */ }
if (location.hash === '#guitar' || saved.part === 'guitar') part = 'guitar';
setSong(SONGS.find((s) => s.id === saved.song) || SONGS[0]);
setVersion(players[saved.version] ? saved.version : 'full');
requestAnimationFrame(frame);
