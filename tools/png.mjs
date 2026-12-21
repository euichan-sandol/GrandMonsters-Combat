import { deflateSync } from 'node:zlib';
const table = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = buf => { let c = 0xffffffff; for (const b of buf) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const all = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length); all.copy(out, 4); out.writeUInt32BE(crc(all), data.length + 8); return out;
}
// Deterministic RGBA8 PNG encoder. rgba is a Uint8Array of w*h*4 bytes.
export function encodePng(w, h, rgba) {
  const stride = w * 4 + 1, raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * stride + 1);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// Minimal PNG decoder: 8-bit RGBA / RGB / palette (non-interlaced). Returns { w, h, rgba, hadAlpha }.
import { inflateSync } from 'node:zlib';
export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw Error('not a PNG');
  let o = 8, w = 0, h = 0, depth = 0, type = 0, interlace = 0, plte = null, trns = null; const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), name = buf.toString('latin1', o + 4, o + 8), d = buf.subarray(o + 8, o + 8 + len);
    if (name === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; interlace = d[12]; }
    else if (name === 'PLTE') plte = d; else if (name === 'tRNS') trns = d; else if (name === 'IDAT') idat.push(d);
    o += len + 12;
  }
  if (depth !== 8 || interlace || ![2, 3, 6].includes(type)) throw Error(`unsupported PNG (depth ${depth}, type ${type}, interlace ${interlace}); use 8-bit RGBA/RGB/palette`);
  const bpp = type === 6 ? 4 : type === 2 ? 3 : 1, stride = w * bpp, raw = inflateSync(Buffer.concat(idat)), px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[y * stride + x - bpp] : 0, b = y ? px[(y - 1) * stride + x] : 0, c = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[y * stride + x] = v & 255;
    }
  }
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    if (type === 6) for (let k = 0; k < 4; k++) rgba[i * 4 + k] = px[i * 4 + k];
    else if (type === 2) { for (let k = 0; k < 3; k++) rgba[i * 4 + k] = px[i * 3 + k]; rgba[i * 4 + 3] = 255; }
    else { const p = px[i]; for (let k = 0; k < 3; k++) rgba[i * 4 + k] = plte[p * 3 + k]; rgba[i * 4 + 3] = trns && p < trns.length ? trns[p] : 255; }
  }
  return { w, h, rgba, hadAlpha: type === 6 || (type === 3 && !!trns) };
}
