// Live Bitcoin data from the free mempool.space API (no key). Falls back to the emzy mirror, then blockstream.
const HOSTS = ['https://mempool.space/api', 'https://mempool.emzy.de/api'];
let host = null;

async function get(path, ms = 3500) {
  const order = host ? [host, ...HOSTS.filter((h) => h !== host)] : HOSTS;
  for (const h of order) {
    try {
      const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
      const r = await fetch(h + path, { signal: c.signal }); clearTimeout(t);
      if (!r.ok) continue;
      host = h; return path.endsWith('height') ? +(await r.text()) : await r.json();
    } catch (e) { /* try next host */ }
  }
  throw new Error('chain offline');
}

export const chain = {
  blocks: [], diff: null, hashrate: null, fees: null, mempool: null, tip: 0, listeners: new Set(), ok: false,
  on(fn) { this.listeners.add(fn); },
  emit(kind) { for (const f of this.listeners) f(kind, this); },
  source() { return host ? host.replace('https://', '').replace('/api', '') : 'offline'; },

  async init() {
    const [blocks, diff, hr, fees, mp] = await Promise.allSettled([
      get('/v1/blocks'), get('/v1/difficulty-adjustment'), get('/v1/mining/hashrate/3d'), get('/v1/fees/recommended'), get('/mempool')]);
    if (blocks.status !== 'fulfilled') throw new Error('no blocks');
    this.blocks = blocks.value; this.tip = this.blocks[0].height;
    if (diff.status === 'fulfilled') this.diff = diff.value;
    if (hr.status === 'fulfilled') this.hashrate = hr.value;
    if (fees.status === 'fulfilled') this.fees = fees.value;
    if (mp.status === 'fulfilled') this.mempool = mp.value;
    this.ok = true; this.emit('init');
    this.poll();
  },

  async poll() {
    const tick = async () => {
      try {
        const h = await get('/blocks/tip/height');
        if (h > this.tip) {
          const blocks = await get('/v1/blocks');
          const fresh = blocks.filter((b) => b.height > this.tip).sort((a, b) => a.height - b.height);
          this.blocks = blocks; this.tip = blocks[0].height;
          const [diff, hr] = await Promise.allSettled([get('/v1/difficulty-adjustment'), get('/v1/mining/hashrate/3d')]);
          if (diff.status === 'fulfilled') this.diff = diff.value;
          if (hr.status === 'fulfilled') this.hashrate = hr.value;
          for (const b of fresh) this.emit({ block: b });
        }
        const [fees, mp] = await Promise.allSettled([get('/v1/fees/recommended'), get('/mempool')]);
        if (fees.status === 'fulfilled') this.fees = fees.value;
        if (mp.status === 'fulfilled') this.mempool = mp.value;
        this.emit('tick');
      } catch (e) { /* keep polling */ }
      setTimeout(tick, document.hidden ? 60000 : 15000);
    };
    setTimeout(tick, 15000);
  },
};

// helpers
export const pool = (b) => (b.extras && b.extras.pool && b.extras.pool.name) || 'Unknown';
export const reward = (b) => (b.extras ? b.extras.reward / 1e8 : 3.125);
export const ago = (t) => {
  const s = Math.max(0, Date.now() / 1000 - t);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  return Math.floor(s / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' min ago';
};
