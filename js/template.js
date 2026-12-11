// Builds a real, valid Bitcoin block template on top of the live chain tip:
// a coinbase-only block (BIP34 height, 3.125 BTC subsidy) whose merkle root is the coinbase txid.
import { sha256, sha256d, toHex, fromHex, rev, textBytes, targetFromBits } from './sha.js';

const le32 = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0, true); return b; };
const le64 = (n) => { const b = new Uint8Array(8); const d = new DataView(b.buffer); d.setUint32(0, n % 2 ** 32, true); d.setUint32(4, Math.floor(n / 2 ** 32), true); return b; };
const cat = (...a) => { const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
const push = (b) => cat(Uint8Array.of(b.length), b);
function scriptNum(n) { const o = []; while (n > 0) { o.push(n & 255); n = Math.floor(n / 256); } if (o[o.length - 1] & 0x80) o.push(0); return Uint8Array.from(o); }

// Demo payout program: hash160 stand-in derived from a public phrase. Nobody holds a key for it.
export const PAYOUT_PROG = sha256(textBytes('LOTTO BLOCK demo payout')).slice(0, 20);
export const SUBSIDY = 312500000; // sats, epoch 4 (since block 840,000)

export function buildTemplate({ height, prev, bits, time, extranonce = 0 }) {
  const tag = textBytes('/LOTTO BLOCK/santa/');
  const scriptSig = cat(push(scriptNum(height)), push(tag), push(le64(extranonce)));
  const tx = cat(
    le32(2), Uint8Array.of(1), new Uint8Array(32), le32(0xffffffff),
    Uint8Array.of(scriptSig.length), scriptSig, le32(0xffffffff),
    Uint8Array.of(1), le64(SUBSIDY), Uint8Array.of(22, 0x00, 0x14), PAYOUT_PROG, le32(0));
  const txid = sha256d(tx);           // internal byte order
  const version = 0x20000000;
  const header = cat(le32(version), rev(fromHex(prev)), txid, le32(time), le32(bits), le32(0));
  const target = targetFromBits(bits);
  const zeroBits = 256 - target.toString(2).length;          // leading zero bits of the target
  return {
    height, prev, bits, time, version, header, target,
    merkle: toHex(rev(txid)), coinbase: toHex(tx), coinbaseLen: tx.length,
    targetHex: target.toString(16).padStart(64, '0'), zeroBits,
    need: Math.ceil((256 - Math.log2(Number(target))) / 4),  // hex zeros a winning hash shows
  };
}

// Hash a full header in the page (used to self-test against a real block).
export const headerHash = (hdr) => toHex(rev(sha256d(hdr)));
export function rawHeader(b) {
  return cat(le32(b.version), rev(fromHex(b.previousblockhash)), rev(fromHex(b.merkle_root)), le32(b.timestamp), le32(b.bits), le32(b.nonce));
}
