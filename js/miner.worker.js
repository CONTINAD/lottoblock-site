// Real SHA-256d mining loop over an 80-byte header, with midstate. Duty-capped so laptops stay quiet.
import { compress, IV } from './sha.js';

let mid = null, tail = null, nonce = 0, running = false, hashes = 0, best = { z: -1 }, duty = 0.5, gen = 0;
const W = new Int32Array(64), h1 = new Int32Array(8), h2 = new Int32Array(8), W2 = new Int32Array(64);
const bswap = (x) => ((x & 0xff) << 24) | ((x & 0xff00) << 8) | ((x >>> 8) & 0xff00) | (x >>> 24);
let samples = [];

function setHeader(hdr, start) {
  const dv = new DataView(hdr.buffer, hdr.byteOffset, 80);
  for (let i = 0; i < 16; i++) W[i] = dv.getInt32(i * 4);
  mid = new Int32Array(8); compress(IV, W, mid);
  tail = [dv.getInt32(64), dv.getInt32(68), dv.getInt32(72)];
  nonce = (start ?? Math.random() * 2 ** 32) >>> 0;
}

function hexOf(h) { // display order = reversed bytes of digest
  let s = '';
  for (let i = 7; i >= 0; i--) s += (bswap(h[i]) >>> 0).toString(16).padStart(8, '0');
  return s;
}

function lz(h) { let z = 0; for (let i = 7; i >= 0; i--) { const w = bswap(h[i]); if (w === 0) { z += 32; continue; } return z + Math.clz32(w); } return 256; }

function burst(n) {
  for (let k = 0; k < n; k++) {
    W.fill(0, 16);
    W[0] = tail[0]; W[1] = tail[1]; W[2] = tail[2]; W[3] = bswap(nonce);
    W[4] = 0x80000000; for (let i = 5; i < 15; i++) W[i] = 0; W[15] = 640;
    compress(mid, W, h1);
    for (let i = 0; i < 8; i++) W2[i] = h1[i];
    W2[8] = 0x80000000; for (let i = 9; i < 15; i++) W2[i] = 0; W2[15] = 256;
    compress(IV, W2, h2);
    const top = bswap(h2[7]);
    if ((top >>> 16) === 0 || k === 0) { // cheap pre-filter: 16+ zero bits, or one sample per burst
      const z = lz(h2);
      if (z > best.z) best = { z, hash: hexOf(h2), nonce: nonce >>> 0, gen };
      if (k === 0) samples.push([nonce >>> 0, hexOf(h2)]);
    }
    nonce = (nonce + 1) >>> 0; hashes++;
  }
}

let t0 = performance.now(), lastReport = t0, rate = 0, lastHashes = 0;
function loop() {
  if (!running) return;
  const start = performance.now();
  while (performance.now() - start < 40) burst(2048);
  const now = performance.now();
  if (now - lastReport > 250) {
    rate = rate ? rate * 0.6 + 0.4 * ((hashes - lastHashes) / ((now - lastReport) / 1000)) : (hashes - lastHashes) / ((now - lastReport) / 1000);
    postMessage({ type: 'stat', hashes, rate, best, nonce: nonce >>> 0, samples: samples.slice(-6) });
    samples = []; lastHashes = hashes; lastReport = now;
  }
  setTimeout(loop, 40 * (1 - duty) / duty);
}

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'header') { setHeader(new Uint8Array(m.header), m.start); gen = m.gen; if (m.resetBest) best = { z: -1 }; }
  if (m.type === 'run') { duty = m.duty ?? duty; if (!running) { running = true; lastReport = performance.now(); loop(); } }
  if (m.type === 'pause') running = false;
  if (m.type === 'selftest') selftest(new Uint8Array(m.header), m.start >>> 0, m.count);
};

// Re-mine a known block from a nonce shortly before its real one, streaming what we see.
function selftest(hdr, start, count) {
  setHeader(hdr, start);
  let done = 0;
  const step = () => {
    const end = Math.min(count, done + 3000);
    let last = null;
    for (; done < end; done++) {
      W[0] = tail[0]; W[1] = tail[1]; W[2] = tail[2]; W[3] = bswap(nonce);
      W[4] = 0x80000000; for (let i = 5; i < 15; i++) W[i] = 0; W[15] = 640;
      compress(mid, W, h1);
      for (let i = 0; i < 8; i++) W2[i] = h1[i];
      W2[8] = 0x80000000; for (let i = 9; i < 15; i++) W2[i] = 0; W2[15] = 256;
      compress(IV, W2, h2);
      if (lz(h2) >= 64) { postMessage({ type: 'selftest', hash: hexOf(h2), nonce: nonce >>> 0, done, found: true }); return; }
      nonce = (nonce + 1) >>> 0; last = 1;
    }
    postMessage({ type: 'selftest', hash: hexOf(h2), done, found: done >= count });
    if (done < count && last) setTimeout(step, 14);
  };
  step();
}
