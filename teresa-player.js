(() => {
  'use strict';
  const root = document.getElementById('listen');
  const el = id => root.querySelector('#' + id);
  const play = el('play'), seek = el('position'), volume = el('effects');
  const total = 2204.3779583333335, width = 24, count = 92;
  const api = 'https://ka-teresa-audio.joe3583.workers.dev/teresa/';
  let context, background, ticket, previous = 100, generation = 0;
  let position = 0, running = false, seeking = false, origin = null, queued = 0;
  const nodes = new Set(), cache = new Map();
  const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  const status = message => { el('status').textContent = message; };
  const now = () => origin === null ? position : Math.max(position, Math.min(queued, context.currentTime - origin));
  function display(t) {
    if (seeking) return;
    seek.value = t;
    el('elapsed').textContent = clock(t);
    seek.setAttribute('aria-valuetext', clock(t) + ' of 36:44');
  }
  function mix(value) {
    volume.value = value;
    const level = Number(volume.value);
    if (level > 0) previous = level;
    el('percent').textContent = level + '%';
    volume.setAttribute('aria-valuetext', level + '%');
    el('mute').textContent = level ? 'Narration only' : 'Restore effects';
    if (background) background.gain.setTargetAtTime(level / 100, context.currentTime, .012);
    try { localStorage.setItem('ka.teresa.fx.v1', String(level)); } catch {}
  }
  let initial = 100;
  try {
    const saved = localStorage.getItem('ka.teresa.fx.v1');
    if (saved !== null && Number(saved) >= 0 && Number(saved) <= 150) initial = Number(saved);
  } catch {}
  mix(initial);
  volume.oninput = () => mix(volume.value);
  el('mute').onclick = () => mix(+volume.value ? 0 : previous);
  el('original').onclick = () => mix(100);
  const post = async (path, body) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(api + path, {method:'POST', body, signal:controller.signal, credentials:'omit'});
      if (!response.ok) throw new Error('Audio unavailable');
      return path === 'start' ? await response.json() : await response.arrayBuffer();
    } finally { clearTimeout(timeout); }
  };
  async function decode(i) {
    let bytes;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (!ticket || ticket.expires < Date.now()/1000 + 30) ticket = await post('start');
        bytes = await post('part/' + i, ticket.ticket);
        break;
      } catch (e) {
        ticket = null;
        if (attempt) throw e;
      }
    }
    const split = 4 + new DataView(bytes).getUint32(0, true);
    return Promise.all([bytes.slice(4, split), bytes.slice(split)].map(b => context.decodeAudioData(b)));
  }
  function load(i) {
    if (!cache.has(i)) {
      for (const key of cache.keys()) if (Math.abs(key - i) > 2) cache.delete(key);
      const pending = decode(i).catch(e => { if (cache.get(i) === pending) cache.delete(i); throw e; });
      cache.set(i, pending);
    }
    return cache.get(i);
  }
  function stop(t = now(), message = '') {
    generation++;
    running = false;
    position = Math.min(total, Math.max(0,t));
    origin = null;
    for (const node of nodes) { node.onended = null; node.stop(); node.disconnect(); }
    nodes.clear();
    play.textContent = position >= total ? 'Replay' : 'Play';
    status(message);
    display(position);
  }
  // Schedule both stems on a single clock. Each interior segment has 240 ms
  // of extra audio on each side to keep compression artifacts outside the cut.
  async function schedule(i, id) {
    try {
      const tracks = await load(i);
      if (id !== generation) return;
      const at = Math.max(position, i * width), end = Math.min(total, (i+1)*width);
      const offset = (i ? .24 : 0) + at - i * width;
      if (origin === null || origin + at < context.currentTime + .005) origin = context.currentTime + .045 - at;
      queued = end;
      status('');
      tracks.forEach((buffer, channel) => {
        const node = context.createBufferSource();
        node.buffer = buffer;
        node.connect(channel ? background : context.destination);
        nodes.add(node);
        node.onended = () => {
          node.disconnect();
          nodes.delete(node);
          if (id !== generation || channel) return;
          if (i === count-1) stop(total, 'End of Part One');
          else if (queued <= end) status('Buffering…');
          if (i+2 < count) schedule(i+2, id);
        };
        node.start(origin + at, offset, end - at);
      });
      if (at === position && i+1 < count) schedule(i+1, id);
    } catch {
      if (id === generation) stop(now(), 'Unable to load. Tap Play to retry.');
    }
  }
  async function start() {
    if (position >= total) position = 0;
    const id = ++generation;
    running = true;
    play.textContent = 'Pause';
    status('Loading…');
    try {
      if (!context) {
        context = new (window.AudioContext || window.webkitAudioContext)();
        background = context.createGain();
        background.gain.value = +volume.value / 100;
        background.connect(context.destination);
      }
      await context.resume();
      if (id === generation) schedule(Math.floor(position / width), id);
    } catch { if (id === generation) stop(position, 'Audio unavailable in this browser.'); }
  }
  function jump(t) {
    const resume = running;
    seeking = false;
    stop(t);
    if (resume && position < total) start();
  }
  play.onclick = () => running ? stop() : start();
  el('earlier').onclick = () => jump(now() - 15);
  el('later').onclick = () => jump(now() + 15);
  seek.oninput = () => { seeking = true; el('elapsed').textContent = clock(+seek.value); seek.setAttribute('aria-valuetext', clock(+seek.value)); };
  seek.onchange = () => jump(+seek.value);
  seek.onpointercancel = () => { seeking = false; display(now()); };
  seek.onblur = () => { if (seeking) jump(+seek.value); };
  window.addEventListener('pagehide', () => stop());
  setInterval(() => { if (running) display(now()); }, 250);
  display(0);
})();
