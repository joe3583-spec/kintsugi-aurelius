// Apply the approved edit to each stem with the same sample positions and overlap
// weights. The timing file contains edit decisions only. Audio is streamed by the player.
export const sampleRate = 48000;
const hop = 1024, splice = 864, sourceWidth = 24 * sampleRate, padding = .24 * sampleRate;
const blockFrames = 512 * hop;
const windowGain = Float32Array.from({length: 2 * hop}, (_, i) =>
  .5 * (1 - Math.cos(2 * Math.PI * i / (2 * hop - 1))));

export function prepareEdition(sections) {
  let length = 0;
  const blocks = [];
  for (const s of sections) {
    const bytes = Uint8Array.from(atob(s.grains), ch => ch.charCodeAt(0));
    const deltas = new DataView(bytes.buffer);
    let pos = 0;
    s.grains = Int32Array.from({length: bytes.length / 2}, (_, i) =>
      pos += deltas.getInt16(i * 2, true));
    let cursor = 0, skipped = 0;
    s.spans = [];
    for (const [cut, removed] of s.edits) {
      if (cut > cursor) s.spans.push({start:cursor, end:cut, offset:s.sourceStart + skipped});
      s.spans.push({start:cut, end:cut + splice, offset:s.sourceStart + skipped, removed});
      cursor = cut + splice;
      skipped += removed;
    }
    s.cutLength = s.sourceEnd - s.sourceStart - skipped;
    s.spans.push({start:cursor, end:s.cutLength, offset:s.sourceStart + skipped});
    for (let start = 0; start < s.frames; start += blockFrames) {
      const frames = Math.min(blockFrames, s.frames - start);
      blocks.push({s, start, frames, time:(length + start) / sampleRate});
    }
    length += s.frames;
  }
  return {blocks, duration:length / sampleRate};
}

// Work on a short block so a phone only needs a few source segments in memory.
export async function renderBlock(block, loadSource, audio) {
  const {s, start, frames} = block;
  const first = start / hop, last = Math.min(s.grains.length - 1, Math.floor((start + frames - 1) / hop));
  const used = s.grains.subarray(Math.max(0, first - 1), last + 1);
  const lo = Math.max(0, Math.min(first ? Infinity : s.first, ...used));
  const hi = Math.min(s.cutLength, Math.max(...used) + 2 * hop);
  const spans = s.spans.filter(span => span.start < hi && span.end > lo);
  const parts = new Map();
  function request(start, end) {
    for (let i = Math.floor(start / sourceWidth); i <= Math.floor((end - 1) / sourceWidth); i++) {
      if (!parts.has(i)) parts.set(i, loadSource(i));
    }
  }
  for (const span of spans) {
    const a = Math.max(lo, span.start) + span.offset, b = Math.min(hi, span.end) + span.offset;
    request(a,b);
    if (span.removed) request(a + span.removed,b + span.removed);
  }
  const chunks = new Map(await Promise.all(Array.from(parts, async ([i, p]) => [i, await p])));
  const firstPair = chunks.values().next().value;
  function copy(source, target, offset, count, stem, channel) {
    while (count > 0) {
      const i = Math.floor(source / sourceWidth);
      const buffer = chunks.get(i)[stem];
      const n = Math.min(count, (i + 1) * sourceWidth - source);
      const begin = source - i * sourceWidth + (i ? padding : 0);
      const samples = buffer.getChannelData(channel).subarray(begin, begin + n);
      if (samples.length !== n) throw new Error('Incomplete audio segment');
      target.set(samples, offset);
      source += n; offset += n; count -= n;
    }
  }
  return firstPair.map((track, stem) => {
    const output = audio.createBuffer(track.numberOfChannels, frames, sampleRate);
    for (let channel = 0; channel < track.numberOfChannels; channel++) {
      const cut = new Float32Array(hi - lo);
      for (const span of spans) {
        const a = Math.max(lo, span.start), b = Math.min(hi, span.end);
        copy(a + span.offset, cut, a - lo, b - a, stem, channel);
        if (span.removed) {
          const next = new Float32Array(b - a);
          copy(a + span.offset + span.removed, next, 0, next.length, stem, channel);
          for (let i = a; i < b; i++) {
            const w = (i - span.start) / (splice - 1);
            cut[i - lo] = (1 - w) * cut[i - lo] + w * next[i - a];
          }
        }
      }
      const dest = output.getChannelData(channel);
      for (let k = first; k <= last; k++) {
        const a = (k ? s.grains[k - 1] + hop : s.first) - lo;
        const b = s.grains[k] - lo, offset = k * hop - start;
        const n = Math.min(hop, frames - offset);
        for (let j = 0; j < n; j++) {
          dest[offset+j] = cut[a+j] * windowGain[hop+j] + cut[b+j] * windowGain[j];
        }
        if (k === s.grains.length - 1 && offset + n < frames) {
          dest.set(cut.subarray(b+n,b+frames-offset),offset+n);
        }
      }
    }
    return output;
  });
}
