import {prepareEdition, renderBlock, sampleRate} from './teresa-cadence.mjs';
(() => {
  'use strict';
  const root = document.getElementById('listen');
  const el = id => root.querySelector('#' + id);
  const play = el('play'), seek = el('position'), volume = el('effects');
  let edition, editionRequest, decoder, nextBlock = 0, pumping = 0;
  const total = Number(seek.max);
  function loadEdition() {
    if (!editionRequest) {
      editionRequest = authorized('pacing-v3').then(async sections => {
        const result = prepareEdition(sections);
        const layer = sections[0].foley;
        if (layer) {
          const bytes = Uint8Array.from(atob(layer.audio), ch => ch.charCodeAt(0));
          const audio = await decoder.decodeAudioData(bytes.buffer);
          result.foley = {samples:audio.getChannelData(0), clips:layer.clips, events:layer.events};
        }
        return result;
      }).catch(error => { editionRequest = null; throw error; });
    }
    return editionRequest;
  }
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
    seek.setAttribute('aria-valuetext', clock(t) + ' of 28:35');
  }
  function mix(value) {
    volume.value = value;
    const level = Number(volume.value);
    if (level > 0) previous = level;
    el('percent').textContent = level + '%';
    volume.setAttribute('aria-valuetext', level + '%');
    el('mute').textContent = level ? 'Narration only' : 'Restore background';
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
      return path.startsWith('part/') ? await response.arrayBuffer() : await response.json();
    } finally { clearTimeout(timeout); }
  };
  async function authorized(path) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (!ticket || ticket.expires < Date.now()/1000 + 30) ticket = await post('start');
        return await post(path, ticket.ticket);
      } catch (error) {
        ticket = null;
        if (attempt) throw error;
      }
    }
  }
  async function decode(i) {
    const bytes = await authorized('part/' + i);
    const split = 4 + new DataView(bytes).getUint32(0, true);
    return Promise.all([bytes.slice(4, split), bytes.slice(split)].map(b => decoder.decodeAudioData(b)));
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
  // Mix only into the background buffer so the same control governs every effect.
  function addSceneSounds(buffer, blockTime, layer) {
    if (!layer) return;
    const blockStart = Math.round(blockTime * sampleRate);
    for (const [time, name, level, pan] of layer.events) {
      const [clipTime, duration] = layer.clips[name];
      const offset = Math.round(time * sampleRate) - blockStart;
      const first = Math.max(0, offset);
      const last = Math.min(buffer.length, offset + Math.round(duration * sampleRate));
      if (last <= first) continue;
      const clipStart = Math.round(clipTime * sampleRate);
      for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
        const data = buffer.getChannelData(channel);
        const gain = level * (buffer.numberOfChannels === 1 ? 1 : Math.sqrt(1 + (channel ? pan : -pan)));
        for (let i = first; i < last; i++) {
          data[i] += layer.samples[clipStart + i - offset] * gain;
        }
      }
    }
  }
  async function pump(id) {
    if (!edition || !running || id !== generation || pumping === id) return;
    pumping = id;
    try {
      while (id === generation && nextBlock < edition.blocks.length && queued - now() < 20) {
        const index = nextBlock;
        const block = edition.blocks[index];
        const tracks = await renderBlock(block, load, context);
        addSceneSounds(tracks[1], block.time, edition.foley);
        if (id !== generation) return;
        const at = Math.max(position, block.time);
        const end = block.time + block.frames / sampleRate;
        if (origin === null || origin + at < context.currentTime) {
          origin = context.currentTime + .05 - at;
        }
        queued = end;
        nextBlock++;
        status('');
        tracks.forEach((buffer, stem) => {
          const node = context.createBufferSource();
          node.buffer = buffer;
          node.connect(stem ? background : context.destination);
          nodes.add(node);
          node.onended = () => {
            node.disconnect(); nodes.delete(node);
            if (id !== generation || stem) return;
            if (index + 1 === edition.blocks.length) stop(total, 'End of Part One');
            else if (queued <= end) status('Buffering…');
          };
          node.start(origin + at, at - block.time, end - at);
        });
      }
    } catch {
      if (id === generation) stop(now(), 'Unable to load. Tap Play to retry.');
    } finally {
      if (pumping === id) pumping = 0;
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
        decoder = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 1, sampleRate);
        background = context.createGain();
        background.gain.value = +volume.value / 100;
        background.connect(context.destination);
      }
      await context.resume();
      edition = await loadEdition();
      if (id !== generation) return;
      nextBlock = edition.blocks.findIndex(b => position < b.time + b.frames / sampleRate);
      if (nextBlock < 0) { stop(total); return; }
      queued = position;
      pump(id);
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
  setInterval(() => {
    if (running) { display(now()); if (origin !== null) pump(generation); }
  }, 200);
  display(0);
})();
