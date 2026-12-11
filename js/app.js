import { chain, pool, reward, ago } from './chain.js';
import { buildTemplate, rawHeader } from './template.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = matchMedia('(max-width: 760px)').matches || matchMedia('(pointer: coarse)').matches;
const fmt = (n, d = 0) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const lead = (h) => h.match(/^0*/)[0].length;
const zeroHex = (h) => { const m = lead(h); return `<span class="z">${h.slice(0, m)}</span>${h.slice(m)}`; };
const esc = (s) => String(s).replace(/[<>&"]/g, '');
const TWO32 = 2 ** 32;
const PRICE_PH_DAY = 21.5;   // $/PH/s/day: hashprice $20.34 (hashrateindex, 2026-12-11) + ~5% marketplace premium
const BTC_USD_FALLBACK = 46850;

// Known-good block for the self-test: block 979,655 (AntPool, 2026-12-11).
const SELFTEST = { height: 979655, id: '00000000000000000000576d7150bfc3223f85e1d90d0373e0fcb3a2b0b96167', version: 537485312, previousblockhash: '0000000000000000000089c2a7ef3eade903fecbd5a1c4878e966534796a250f', merkle_root: 'aa253d5f246f13dcee9ab7a1bcdbc79687fd776a465b3a5511abdd41830ac0ac', timestamp: 1796971438, bits: 386003107, nonce: 963665460 };
const FALLBACK_TIP = { ...SELFTEST, difficulty: 145088938867954.3, tx_count: 8987, extras: { pool: { name: 'AntPool' }, reward: 312922565, totalFees: 422565 } };

// ---------------- worker
const worker = new Worker(new URL('./miner.worker.js', import.meta.url), { type: 'module' });
let wstat = { hashes: 0, rate: 0, best: { z: -1 } }, gen = 0, tpl = null;
const listeners = new Set();
worker.onmessage = (e) => { for (const f of listeners) f(e.data); };

// ---------------- terminal
const boot = $('#tBoot');
function line(html, cls = '') { const p = document.createElement('p'); p.className = cls; p.innerHTML = html; boot.appendChild(p); return p; }

function selfTest() {
  const b = SELFTEST, span = mobile ? 90000 : 200000;
  line(`<span class="pr">$</span> selftest --block ${b.height}`);
  const work = line(`  hashing nonce ${fmt(b.nonce - span + 2000)}…`, 'cur');
  return new Promise((res) => {
    const stop = setTimeout(() => finish(false), 4000);
    let lastPaint = 0;
    function finish(ok, m) {
      listeners.delete(on); clearTimeout(stop); work.classList.remove('cur');
      work.innerHTML = ok ? `  nonce ${fmt(m.nonce)} → ${zeroHex(m.hash.slice(0, 30))}…` : '  self-test skipped';
      if (ok) line(`  <span class="ok">✓ matches block #${fmt(b.height)}. The miner is real.</span>`);
      line(`<span class="pr">$</span> mine --tip live --template coinbase-only`, 'cur');
      setTimeout(res, ok ? 450 : 0);
    }
    function on(m) {
      if (m.type !== 'selftest') return;
      const now = performance.now();
      if (bits) bits.push(m.hash);
      if (now - lastPaint > 60) { work.innerHTML = `  ${zeroHex(m.hash.slice(0, 34))}… <span class="pr">${Math.round((m.done / span) * 100)}%</span>`; lastPaint = now; }
      if (m.found) finish(m.hash === b.id, m);
    }
    listeners.add(on);
    worker.postMessage({ type: 'selftest', header: rawHeader(b).buffer, start: b.nonce - span + 2000, count: span });
  });
}

let need = 20;
const dist = $('#dist');
function buildDist(n) { need = n; $('#pbDist').innerHTML = '<i></i>'.repeat(n); dist.innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i === n - 1 ? 'goal' : ''}"></i>`).join(''); paintDist(Math.max(0, lead(wstat.best.hash || 'f')), false); $('#cN').textContent = n; }
let distLit = 0;
function paintDist(z, animate = true) {
  [...$('#pbDist').children].forEach((c, i) => c.classList.toggle('on', i < z));
  [...dist.children].forEach((c, i) => { const on = i < z; c.classList.toggle('on', on); if (on && i >= distLit && animate) { c.classList.remove('new'); void c.offsetWidth; c.classList.add('new'); } });
  distLit = z;
}

function refreshTemplate(resetBest) {
  const tip = chain.blocks[0]; if (!tip) return;
  tpl = buildTemplate({ height: tip.height + 1, prev: tip.id, bits: tip.bits, time: Math.floor(Date.now() / 1000) });
  gen++;
  worker.postMessage({ type: 'header', header: tpl.header.slice().buffer, gen, resetBest });
  $('#tHeight').textContent = fmt(tpl.height); $('#pbH').textContent = '#' + fmt(tpl.height); $('#tBits').textContent = tip.bits.toString(16);
  $('#tPrev').innerHTML = zeroHex(tpl.prev); $('#tMerkle').textContent = tpl.merkle; $('#tTarget').innerHTML = zeroHex(tpl.targetHex);
  if (tpl.need !== need) { buildDist(tpl.need); if (rail) rail.setNeed(tpl.need); }
  if (resetBest) { wstat.best = { z: -1 }; distLit = 0; paintDist(0, false); }
}

// streaming hashes: queue real samples, drain smoothly
const stream = $('#tStream'), queue = [];
function drain() {
  if (queue.length && !document.hidden) {
    const [n, h] = queue.shift();
    const li = document.createElement('li'); if (lead(h) >= 3) li.className = 'hit';
    li.innerHTML = `<span>${fmt(n)}</span><span>${zeroHex(h)}</span>`;
    stream.appendChild(li); while (stream.children.length > 11) stream.firstElementChild.remove();
    if (bits) bits.push(h);
  }
  setTimeout(drain, reduce ? 600 : 70);
}

function fmtHash(hs) { const u = [['EH/s', 1e18], ['PH/s', 1e15], ['TH/s', 1e12], ['GH/s', 1e9], ['MH/s', 1e6], ['kH/s', 1e3]]; for (const [n, v] of u) if (hs >= v) return (hs / v).toFixed(2) + ' ' + n; return Math.round(hs) + ' H/s'; }
function fmtDiff(d) { const u = [['T', 1e12], ['G', 1e9], ['M', 1e6], ['K', 1e3]]; for (const [n, v] of u) if (d >= v) return (d / v).toFixed(2) + ' ' + n; return d.toFixed(0); }
function fmtBig(n) { const u = [['quintillion', 1e18], ['quadrillion', 1e15], ['trillion', 1e12], ['billion', 1e9], ['million', 1e6]]; for (const [w, v] of u) if (n >= v) return (n / v >= 100 ? fmt(n / v) : (n / v).toFixed(1).replace(/\.0$/, '')) + ' ' + w; return fmt(Math.round(n)); }
function fmtUsd(n) { return n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? '$' + Math.round(n / 1e3) + 'K' : '$' + fmt(n, n < 100 ? 2 : 0); }

let streaming = false;
listeners.add((m) => {
  if (m.type !== 'stat') return;
  const improved = m.best.hash && m.best.hash !== wstat.best.hash;
  wstat = m;
  if (streaming) for (const h of m.samples) queue.push(h);
  while (queue.length > 30) queue.shift();
  $('#tRate').textContent = fmtHash(m.rate); $('#pbRate').textContent = fmtHash(m.rate);
  $('#tDrawn').textContent = fmtBig(m.hashes) + ' tickets drawn';
  if (m.best.hash) {
    const z = lead(m.best.hash);
    $('#tBest').innerHTML = zeroHex(m.best.hash); $('#tBestN').textContent = `${z} / ${need} zeros`; $('#pbBest').textContent = `best ${z} / ${need} zeros`;
    if (improved) { paintDist(z); }
    const gap = Math.max(1, need - z);
    const years = m.rate > 0 ? D32() / m.rate / 31557600 : 0;
    $('#tGap').innerHTML = `<b>${gap} zeros short.</b> Each one is 16× rarer. At this speed: ~${fmtBig(years)} years.`;
  }
});

// ---------------- hash-bit background: every dot is a bit your browser just hashed
let bits = null;
function initBits() {
  const cv = $('#bits'); const ctx = cv.getContext('2d');
  const P = mobile ? 7 : 6; let cols = 0, rows = 0, grid = [], dpr = 1;
  function size() { dpr = Math.min(devicePixelRatio, 2); cv.width = cv.clientWidth * dpr; cv.height = cv.clientHeight * dpr; cols = Math.ceil(cv.clientWidth / P); rows = Math.ceil(cv.clientHeight / P); grid = []; }
  size(); addEventListener('resize', size);
  let pending = [];
  function toBits(h) { let s = ''; for (const c of h) s += parseInt(c, 16).toString(2).padStart(4, '0'); return s; }
  let visible = true, off = 0;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(cv);
  function paint() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cv.clientWidth, cv.clientHeight);
    const sz = P <= 6 ? 1.6 : 2;
    for (let r = 0; r < grid.length; r++) {
      const row = grid[r]; const y = (rows - grid.length + r) * P - off;
      const age = (grid.length - r) / rows;
      for (let c = 0; c < cols; c++) {
        const bit = row.b[c % 256];
        if (c < row.z) { ctx.fillStyle = `rgba(243,167,59,${0.55 - age * 0.4})`; ctx.fillRect(c * P, y, sz + 0.6, sz + 0.6); }
        else if (bit === '1') { ctx.fillStyle = `rgba(236,233,224,${0.16 - age * 0.1})`; ctx.fillRect(c * P, y, sz, sz); }
      }
    }
  }
  function tick() {
    requestAnimationFrame(tick);
    if (!visible || document.hidden) return;
    if (pending.length) {
      const fast = pending.length > 8 || grid.length < rows * 0.6;
      off += reduce || fast ? P : 1.2;
      let n = fast ? Math.min(pending.length, 3) : 0;
      if (off >= P) { off = 0; n = Math.max(n, 1); }
      while (n-- > 0 && pending.length) { const h = pending.shift(); const b = toBits(h); grid.push({ b, z: b.indexOf('1') }); while (grid.length > rows + 1) grid.shift(); }
    }
    paint();
  }
  // seed with random-looking rows from the self-test so it isn't empty on load
  tick();
  bits = { push(h) { if (pending.length < 160) pending.push(h); } };
}

// ---------------- 3D moment
let rail = null, rigBestHash = null, railShown = false;
function digitsOf(hash) { const out = []; for (let i = 0; i < need && i < hash.length; i++) { out.push(hash[i]); if (hash[i] !== '0') break; } return out; }
async function initRail() {
  try {
    await Promise.race([document.fonts.load('700 62px "JetBrains Mono"'), new Promise((r) => setTimeout(r, 1200))]);
    const { createRail } = await import('./rail3d.js');
    rail = createRail($('#rail'), { mobile }); rail.setNeed(need);
    if (reduce && rigBestHash) { railShown = true; rail.setDigits(digitsOf(rigBestHash)); rail.renderOnce(); }
    else if (ScrollTrigger.isInViewport($('#close'), 0.2) && rigBestHash) { railShown = true; rail.start(); rail.setDigits(digitsOf(rigBestHash), { delay: 0.2 }); }
  } catch (e) { $('#close').classList.add('no-gl'); }
}

// ---------------- odds
const D = () => (chain.blocks[0] ? chain.blocks[0].difficulty : 145088938867954.3);
const D32 = () => D() * TWO32;
const pDays = (ph, days) => 1 - Math.exp(-(ph * 1e15 * 86400 * days) / D32());
const pDay = (ph) => pDays(ph, 1);
const oneIn = (p) => (1 / p >= 100 ? fmt(Math.round(1 / p)) : (1 / p).toFixed(1));
const btcUsd = () => chain.price || BTC_USD_FALLBACK;
const daysToXmas = () => Math.max(0, (Date.UTC(2026, 11, 25) - Date.now()) / 864e5);
const pct = (p) => (p >= 0.01 ? (p * 100).toFixed(1) + '%' : '1 in ' + oneIn(p));

function renderVs() {
  const bl = chain.blocks.slice(0, 8), avg = bl.length ? bl.reduce((s, b) => s + reward(b), 0) / bl.length : 3.16;
  const hr = chain.hashrate ? chain.hashrate.currentHashrate : 9.6e20;
  const drip = 144 * avg * btcUsd() * 1e15 / hr;
  $('#vsDrip').textContent = '$' + drip.toFixed(2);
  $('#vsUsd').textContent = '≈ ' + fmtUsd(3.125 * btcUsd());
  const pb = $('#vsPoolBars'), sb = $('#vsSoloBars');
  if (!pb.children.length) {
    pb.innerHTML = '<i></i>'.repeat(30); pb.dataset.cap = '30 days pooled: paid every day';
    sb.innerHTML = Array.from({ length: 30 }, (_, i) => i === 23 ? '<i class="hit"></i>' : '<i></i>').join(''); sb.dataset.cap = '30 days solo: most likely all zeros · dashed = the day it hits';
  }
}

function renderOdds() {
  $('#oddsPH').textContent = oneIn(pDay(1));
  $$('.ld-o').forEach((e) => { e.innerHTML = `1 in ${oneIn(pDay(+e.dataset.ph))}<small>a day</small>`; });
  $$('.ld-c').forEach((e) => { const ph = +e.dataset.cost; e.textContent = `${fmtUsd(ph * PRICE_PH_DAY)} a day · ${(pDays(ph, daysToXmas()) * 100).toFixed(ph < 10 ? 2 : 1)}% by Dec 25`; });
  $('#hitUsd').textContent = '≈ ' + fmtUsd(3.125 * btcUsd());
  const tip = chain.blocks[0];
  if (tip) { $('#sTip').textContent = '#' + fmt(tip.height); $('#sDiff').textContent = (tip.difficulty / 1e12).toFixed(2) + ' T'; }
  if (chain.hashrate) $('#sHr').textContent = fmt(chain.hashrate.currentHashrate / 1e18) + ' EH/s';
  renderVs();
  calc();
}
const volFromSlider = (v) => Math.round(Math.pow(10, 3 + (v / 100) * 4) / 1000) * 1000; // $1K .. $10M
function calc() {
  const vol = volFromSlider(+$('#sVol').value), fee = +$('#sFee').value / 1e4;
  const fees = vol * fee, ph = fees / PRICE_PH_DAY;
  $('#vVol').textContent = fmtUsd(vol); $('#vFee').textContent = (fee * 100).toFixed(2) + '%'; $('#vPrice').textContent = '$' + PRICE_PH_DAY.toFixed(2);
  $('#oFees').textContent = fmtUsd(fees);
  $('#oPH').textContent = ph >= 1000 ? (ph / 1000).toFixed(2) + ' EH/s' : ph.toFixed(ph < 10 ? 2 : 1) + ' PH/s';
  $('#oDay').textContent = ph > 0 ? pct(pDay(ph)) : '—';
  $('#oXmas').textContent = ph > 0 ? pct(pDays(ph, daysToXmas())) : '—';
  const days = ph > 0 ? D32() / (ph * 1e15 * 86400) : Infinity;
  $('#oWait').textContent = !isFinite(days) ? '—' : days > 730 ? Math.round(days / 365) + ' years' : days > 60 ? Math.round(days / 30.4) + ' months' : Math.round(days) + ' days';
}

// ---------------- live chain
function blockHTML(b, fresh) {
  return `<li class="blk${fresh ? ' fresh' : ''}">
    <p class="blk-h">${fmt(b.height)}</p>
    <p class="blk-pool">${esc(pool(b))}<span data-t="${b.timestamp}">${ago(b.timestamp)}</span></p>
    <p class="blk-hash">${zeroHex(b.id)}</p>
    <p class="blk-m"><span><b>${lead(b.id)}</b> zeros</span><span><b>${reward(b).toFixed(4)}</b> BTC</span><span><b>${fmt(b.tx_count)}</b> txs</span></p>
  </li>`;
}
function renderChain() { $('#blocks').innerHTML = chain.blocks.slice(0, 8).map((b) => blockHTML(b)).join(''); renderNext(); renderEpoch(); $('#src').textContent = chain.source(); }
function renderNext() {
  const tip = chain.blocks[0]; if (!tip) return;
  $('#nxH').textContent = fmt(tip.height + 1);
  const s = Math.max(0, Date.now() / 1000 - tip.timestamp);
  $('#nxSince').textContent = `${Math.floor(s / 60)}m ${String(Math.floor(s % 60)).padStart(2, '0')}s`;
  if (chain.mempool) $('#nxMp').textContent = `${fmt(chain.mempool.count)} txs`;
  if (chain.fees) $('#nxFee').textContent = `${chain.fees.fastestFee} sat/vB`;
  if (chain.hashrate) $('#nxHr').textContent = fmt(chain.hashrate.currentHashrate / 1e18) + ' EH/s';
  $('#nxDiff').textContent = (tip.difficulty / 1e12).toFixed(2) + ' T';
  $$('.blk-pool [data-t]').forEach((e) => (e.textContent = ago(+e.dataset.t)));
}
function renderEpoch() {
  const d = chain.diff; if (!d) return;
  const g = $('#epGrid'); if (!g.children.length) g.innerHTML = '<i></i>'.repeat(2016);
  const done = 2016 - d.remainingBlocks;
  [...g.children].forEach((c, i) => { c.className = i < done ? 'f' : i === done ? 't' : ''; });
  $('#epLeft').textContent = fmt(d.remainingBlocks);
  $('#epChg').textContent = (d.difficultyChange >= 0 ? '+' : '') + d.difficultyChange.toFixed(2) + '% est.';
}
function onNewBlock(b) {
  const list = $('#blocks'); list.insertAdjacentHTML('afterbegin', blockHTML(b, true)); while (list.children.length > 8) list.lastElementChild.remove();
  renderNext(); renderEpoch(); renderOdds();
  refreshTemplate(true);
  line(`<span class="ok">● new tip #${fmt(b.height)} by ${esc(pool(b))}. Template rebuilt for #${fmt(b.height + 1)}.</span>`);
  while (boot.children.length > 4) boot.firstElementChild.remove();
  const t = $('#term'); t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash');
  toast(`<b>#${fmt(b.height)}</b> won by ${esc(pool(b))}. Your ticket moved to #${fmt(b.height + 1)}.`);
  xmas();
}

// ---------------- the rig (simulated, seeded per UTC day)
const rig = { vol: 0, rate: 0.003, ph: 0, best: 0 };
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = mulberry(Math.floor(Date.now() / 864e5) * 7919);
rig.vol = 318000 + rnd() * 190000;
function rigHash() {
  const z = Math.floor((32 + Math.log2(rig.best)) / 4), hx = '0123456789abcdef';
  return '0'.repeat(z) + hx[1 + Math.floor(rnd() * 15)] + Array.from({ length: 63 - z }, () => hx[Math.floor(rnd() * 16)]).join('');
}
function rigTick(first) {
  const now = new Date(); const secs = now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + now.getUTCSeconds();
  const daily = rig.vol * rig.rate; rig.ph = daily / PRICE_PH_DAY;
  const H = rig.ph * 1e15, n = first ? H * Math.max(600, secs) : H;
  // best share difficulty after n hashes: n / (2^32 · Exp(1)) — the real distribution
  const draw = n / (TWO32 * -Math.log(1 - (first ? 0.35 + rnd() * 0.5 : Math.random())));
  if (draw > rig.best) {
    rig.best = draw; rigBestHash = rigHash();
    const z = lead(rigBestHash);
    $('#cZ').textContent = z; $('#cHash').innerHTML = zeroHex(rigBestHash);
    $('#cLede').textContent = `The rig's best share today: difficulty ${fmtDiff(rig.best)} against the ${fmtDiff(D())} a block needs. Every empty cup is a zero still missing, each one 16 times rarer.`;
    if (rail && railShown) rail.setDigits(digitsOf(rigBestHash), { stagger: 0.05 });
  }
  $('#rgHash').textContent = rig.ph.toFixed(1) + ' PH/s';
  $('#rgOrder').innerHTML = `Braiins Hashpower → Braiins Solo<br>next top-up in ${59 - now.getUTCMinutes()} min`;
  $('#rgBest').textContent = fmtDiff(rig.best);
  $('#rgBestS').innerHTML = `needs ${fmtDiff(D())}<br>${fmt(Math.round(D() / rig.best))}× short`;
  $('#rgFees').textContent = fmtUsd(daily * (secs / 86400));
  $('#rgFeesS').innerHTML = `${fmtUsd(rig.vol)} volume today<br>${(rig.rate * 100).toFixed(2)}% creator fee`;
  $('#rgOdds').textContent = '1 in ' + oneIn(pDay(rig.ph));
  $('#rgOddsS').innerHTML = `${(pDays(rig.ph, daysToXmas()) * 100).toFixed(1)}% by Christmas<br>at this volume`;
}
const W1 = '7xKq dP2v 9fRm BvL3 Hq8w 3nTc Zr4p Gm7s Ky2d Wd9x Pp5n Ae6t Jx1h Ru8k Cc4m'.split(' ');
function feedRow(isNew) {
  const usd = Math.round(Math.exp(Math.log(40) + Math.random() * 4.2) * 100) / 100;
  const phh = (usd * rig.rate) / (PRICE_PH_DAY / 24);
  const i = Math.floor(Math.random() * W1.length), j = Math.floor(Math.random() * 9);
  return `<li class="${isNew ? 'new' : ''}"><img src="assets/flow/pfp${j}.webp" alt="" width="26" height="26" loading="lazy"><span class="fd-a">${W1[i]}…${W1[(i + 5) % W1.length].toLowerCase()} bought ${fmtUsd(usd)}</span><span class="fd-v">+${phh.toFixed(2)} PH·h</span></li>`;
}
function initFeed() {
  const f = $('#feed'); f.innerHTML = Array.from({ length: 7 }, () => feedRow(false)).join('');
  const loop = () => { if (!document.hidden) { f.insertAdjacentHTML('afterbegin', feedRow(true)); while (f.children.length > 7) f.lastElementChild.remove(); } setTimeout(loop, 1800 + Math.random() * 3200); };
  setTimeout(loop, 2500);
}

function xmas() {
  const target = Date.UTC(2026, 11, 25) / 1000, s = Math.max(0, target - Date.now() / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  $('#xmT').textContent = s > 0 ? `${d}d ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : 'today';
  const tip = chain.blocks[0];
  if (tip) $('#xmT').title = `≈ block #${fmt(tip.height + Math.ceil((target - tip.timestamp) / 600))}, Dec 25 00:00 UTC`;
}
function toast(html) { const t = $('#toast'); t.innerHTML = html; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 5200); }

// ---------------- motion
function initScroll() {
  gsap.registerPlugin(ScrollTrigger);
  if (!reduce && !mobile) {
    const lenis = new Lenis({ lerp: 0.1 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0);
    $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (ev) => { const id = a.getAttribute('href'); if (id.length > 1 && $(id)) { ev.preventDefault(); lenis.scrollTo(id === '#top' ? 0 : id, { duration: 1.3, offset: -10 }); } }));
  }
  const bar = $('#bar'); const sb = () => bar.classList.toggle('solid', scrollY > 40); addEventListener('scroll', sb, { passive: true }); sb();
  // the 3D moment: drop the balls when the section arrives, scrub the camera through it
  ScrollTrigger.create({
    trigger: '#close', start: 'top 70%', end: 'bottom top',
    onEnter: () => { if (rail) { rail.start(); if (!railShown && rigBestHash) { railShown = true; rail.setDigits(digitsOf(rigBestHash), { delay: 0.2 }); } } },
    onEnterBack: () => rail && rail.start(), onLeave: () => rail && rail.stop(), onLeaveBack: () => rail && rail.stop(),
  });
  ScrollTrigger.create({ trigger: '#close', start: 'top bottom', end: 'bottom top', onUpdate: (s) => rail && rail.setProgress(s.progress) });
  if (reduce) return;
  $$('.h-xl:not(#closeH)').forEach((h) => {
    const sp = SplitText.create(h, { type: 'lines', mask: 'lines' });
    gsap.from(sp.lines, { yPercent: 110, duration: 1.1, ease: 'power4.out', stagger: 0.08, scrollTrigger: { trigger: h, start: 'top 86%', once: true } });
  });
  gsap.from('.ladder .ld-o', { yPercent: 40, opacity: 0, duration: 0.9, ease: 'expo.out', stagger: 0.08, scrollTrigger: { trigger: '.ladder', start: 'top 82%', once: true } });
  ScrollTrigger.create({ trigger: '.vs-grid', start: 'top 78%', once: true, onEnter: () => {
    gsap.from('#vsPoolBars i', { scaleY: 0, transformOrigin: '50% 100%', duration: 0.5, ease: 'power2.out', stagger: 0.035 });
    gsap.from('#vsSoloBars i:not(.hit)', { scaleX: 0, duration: 0.4, ease: 'power2.out', stagger: 0.035 });
    gsap.from('#vsSoloBars i.hit', { scaleY: 0, transformOrigin: '50% 100%', duration: 1.1, ease: 'expo.out', delay: 1.25 });
  } });
  gsap.fromTo('#rigImg', { scale: 1.1 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '#rig', start: 'top bottom', end: 'bottom top', scrub: 0.6 } });
  gsap.fromTo('.foot-art img', { scale: 1.12 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.foot', start: 'top bottom', end: 'bottom bottom', scrub: 0.6 } });
}
function heroIn() {
  if (reduce) return;
  gsap.from('.hero .ln > .o-in', { yPercent: 112, duration: 1.15, ease: 'power4.out', stagger: 0.09, delay: 0.05 });
  gsap.from('.hero .eyebrow, .hero .lede, .hero .cta-row, .proofbar', { y: 18, opacity: 0, duration: 0.9, ease: 'expo.out', stagger: 0.06, delay: 0.3 });
  gsap.fromTo('#heroImg', { scale: 1.08 }, { scale: 1, duration: 2.2, ease: 'expo.out' });
  gsap.to('#heroImg', { yPercent: 8, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 0.5 } });
}

// ---------------- boot
(async function main() {
  buildDist(20);
  initBits();
  initScroll(); heroIn();
  renderOdds(); xmas(); setInterval(xmas, 1000);
  rigTick(true); setInterval(() => rigTick(false), 1000);
  initFeed();
  $('#sVol').addEventListener('input', calc); $('#sFee').addEventListener('input', calc);
  $('#copyCa').addEventListener('click', () => toast('No contract yet. $LOTTO isn\'t launched; this is a preview.'));
  const chainP = chain.init().catch(() => null);
  initRail();
  await selfTest();
  // start mining at once on the freshest tip we have; swap when the API lands
  if (!chain.ok) {
    // last snapshot shipped with the site, so nothing is blank while the live API answers
    try { const c = await (await fetch('js/cache.json')).json(); if (!chain.ok) { chain.blocks = c.blocks; chain.diff = c.diff; } } catch (e) { chain.blocks = [FALLBACK_TIP]; }
    if (!chain.blocks.length) chain.blocks = [FALLBACK_TIP];
    renderChain();
  }
  refreshTemplate(true); renderOdds(); streaming = true; drain();
  worker.postMessage({ type: 'run', duty: mobile ? 0.3 : 0.5 });
  document.addEventListener('visibilitychange', () => worker.postMessage({ type: document.hidden ? 'pause' : 'run' }));
  setInterval(() => tpl && refreshTemplate(false), 30000);
  await chainP;
  if (chain.ok) {
    fetch('https://' + chain.source() + '/api/v1/prices').then((r) => r.json()).then((p) => { chain.price = p.USD; renderOdds(); }).catch(() => {});
    renderChain(); renderOdds(); refreshTemplate(true);
    chain.on((kind) => { if (kind && kind.block) onNewBlock(kind.block); else if (kind === 'tick') renderNext(); });
  } else { renderChain(); }
  setInterval(renderNext, 1000);
  ScrollTrigger.refresh();
  window.__lb = { rail: () => rail, chain, wstat: () => wstat, tpl: () => tpl };
})();
