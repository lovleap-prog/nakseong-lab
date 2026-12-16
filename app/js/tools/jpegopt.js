// JPEG 무손실 줄이기 — 화질(픽셀)을 한 점도 바꾸지 않는다.
//
// 1) 사진 속 덧붙은 정보를 뺀다: 촬영 정보(EXIF)·미리보기 작은 그림·위치(GPS)·XMP·주석,
//    그리고 그림 끝(EOI) 뒤에 휴대폰이 덧붙이는 데이터. 화면에 그려지는 것과 상관없는 것들이다.
//    색 정보(ICC)·JFIF·Adobe 머리는 남기고, 회전 값은 아주 작은 EXIF 로 다시 붙인다.
// 2) 허프만 표 다시 짜기(기본 JPEG 만): 카메라·휴대폰은 대개 '표준 표'로 저장하는데,
//    그 그림에 맞는 표로 다시 짜면 같은 내용을 더 짧게 적을 수 있다(jpegtran -optimize 와 같은 일).
//    DCT 계수는 한 개도 바꾸지 않는다. 다시 짠 결과를 처음부터 읽어 계수열이 원본과 똑같은지
//    확인하고, 하나라도 다르면 표 다시 짜기는 버리고 (1)만 한다.
//
// 진행형(progressive)·산술 부호·12비트 JPEG 은 (1)만 한다. 읽을 수 없는 파일이면 null.

const SOF_BASE = new Set([0xc0, 0xc1]);
const SOF_ANY = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

const ascii = (u8, at, s) => { for (let i = 0; i < s.length; i++) if (u8[at + i] !== s.charCodeAt(i)) return false; return true; };

/** 마커 단위로 쪼갠다. 엔트로피 데이터(스캔)는 SOS 조각의 scan 에 담는다. */
function parse(u8) {
  if (u8.length < 4 || u8[0] !== 0xff || u8[1] !== 0xd8) return null;
  const segs = [];
  let p = 2;
  while (p < u8.length) {
    if (u8[p] !== 0xff) return null;
    while (u8[p] === 0xff && u8[p + 1] === 0xff) p++;     // 채움 바이트
    const m = u8[p + 1];
    if (m === 0xd9) return { segs, end: p + 2 };            // EOI. 뒤에 붙은 것은 버린다
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { p += 2; continue; }
    if (p + 4 > u8.length) return null;
    const len = (u8[p + 2] << 8) | u8[p + 3];
    if (len < 2 || p + 2 + len > u8.length) return null;
    const seg = { m, body: u8.subarray(p + 4, p + 2 + len) };
    p += 2 + len;
    if (m === 0xda) {
      const s = p;
      while (p < u8.length) {
        if (u8[p] === 0xff) {
          const n = u8[p + 1];
          if (n === 0x00 || (n >= 0xd0 && n <= 0xd7)) { p += 2; continue; }
          break;
        }
        p++;
      }
      seg.scan = u8.subarray(s, p);
    }
    segs.push(seg);
  }
  return { segs, end: u8.length };                         // EOI 가 없어도 읽은 데까지
}

/** 남길 APP 조각인가. 색에 영향을 주는 것만 남긴다. */
function keepApp(seg, state) {
  const { m, body } = seg;
  if (m === 0xe0 && ascii(body, 0, 'JFIF\0')) { if (state.jfif) return false; state.jfif = true; return true; }
  if (m === 0xe2 && ascii(body, 0, 'ICC_PROFILE\0')) return true;
  if (m === 0xee && ascii(body, 0, 'Adobe')) return true;
  return false;
}

/** EXIF 의 회전 값(1~8). 없으면 1. */
function orientationOf(segs) {
  for (const { m, body } of segs) {
    if (m !== 0xe1 || !ascii(body, 0, 'Exif\0\0') || body.length < 14) continue;
    const dv = new DataView(body.buffer, body.byteOffset + 6, body.length - 6);
    try {
      const le = dv.getUint16(0) === 0x4949;
      const ifd = dv.getUint32(4, le);
      const n = dv.getUint16(ifd, le);
      for (let i = 0; i < n; i++) {
        const e = ifd + 2 + i * 12;
        if (dv.getUint16(e, le) === 0x0112) { const o = dv.getUint16(e + 8, le); return o >= 1 && o <= 8 ? o : 1; }
      }
    } catch { /* 깨진 EXIF */ }
    return 1;
  }
  return 1;
}

function exifWithOrientation(o) {
  return new Uint8Array([
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00,             // 'Exif\0\0'
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // TIFF 머리(큰 끝), IFD0 은 8 에서
    0x00, 0x01,                                     // 항목 1개
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, o, 0x00, 0x00, // 0x0112 회전
    0x00, 0x00, 0x00, 0x00,                         // 다음 IFD 없음
  ]);
}

// ── 허프만 ─────────────────────────────────────────

function parseDht(body, tables) {
  let p = 0;
  while (p + 17 <= body.length) {
    const tc = body[p] >> 4; const th = body[p] & 15;
    if (tc > 1 || th > 3) return false;
    const counts = Array.from(body.subarray(p + 1, p + 17));
    const total = counts.reduce((a, b) => a + b, 0);
    if (p + 17 + total > body.length) return false;
    const symbols = Array.from(body.subarray(p + 17, p + 17 + total));
    tables[tc * 4 + th] = decoderOf(counts, symbols);
    p += 17 + total;
  }
  return p === body.length;
}

function decoderOf(counts, symbols) {
  const maxcode = new Int32Array(18).fill(-1); const valptr = new Int32Array(17); const mincode = new Int32Array(17);
  let code = 0; let k = 0;
  for (let l = 1; l <= 16; l++) {
    valptr[l] = k; mincode[l] = code;
    code += counts[l - 1]; k += counts[l - 1];
    maxcode[l] = counts[l - 1] ? code - 1 : -1;
    code <<= 1;
  }
  maxcode[17] = 0x7fffffff;
  return { maxcode, valptr, mincode, symbols };
}

/** 한 재시작 구간의 엔트로피 데이터(0xFF00 풀기 전)를 비트로 읽는다. 끝을 넘으면 1 을 채운다. */
class BitReader {
  constructor(u8, s, e) { this.u = u8; this.p = s; this.e = e; this.acc = 0; this.n = 0; }
  bit() {
    if (this.n === 0) {
      let b = 0xff;
      if (this.p < this.e) { b = this.u[this.p++]; if (b === 0xff) this.p++; }   // 0xFF 00
      this.acc = b; this.n = 8;
    }
    this.n--;
    return (this.acc >> this.n) & 1;
  }
  bits(k) { let v = 0; for (let i = 0; i < k; i++) v = (v << 1) | this.bit(); return v; }
  decode(t) {
    let code = this.bit(); let l = 1;
    while (code > t.maxcode[l]) { code = (code << 1) | this.bit(); l++; if (l > 16) throw new Error('bad code'); }
    return t.symbols[t.valptr[l] + code - t.mincode[l]];
  }
}

class Syms {
  constructor() { this.cap = 1 << 16; this.n = 0; this.t = new Uint8Array(this.cap); this.s = new Uint8Array(this.cap); this.b = new Uint16Array(this.cap); }
  push(t, s, b) {
    if (this.n === this.cap) {
      this.cap *= 2;
      const g = (A) => { const x = new A.constructor(this.cap); x.set(A); return x; };
      this.t = g(this.t); this.s = g(this.s); this.b = g(this.b);
    }
    this.t[this.n] = t; this.s[this.n] = s; this.b[this.n] = b; this.n++;
  }
}

/** 스캔 데이터를 RST 마커로 나눈 구간들 [s,e). */
function intervalsOf(scan) {
  const out = []; let s = 0;
  for (let i = 0; i < scan.length - 1; i++) {
    if (scan[i] === 0xff && scan[i + 1] >= 0xd0 && scan[i + 1] <= 0xd7) { out.push([s, i]); s = i + 2; i++; }
  }
  out.push([s, scan.length]);
  return out;
}

/** 기본 JPEG 스캔 하나를 기호열로 읽는다. 구간마다 기호 수 경계도 돌려준다. */
function readScan(scan, plan, tables) {
  const syms = new Syms(); const bounds = [];
  const ivs = intervalsOf(scan);
  let mcu = 0;
  for (let iv = 0; iv < ivs.length && mcu < plan.mcus; iv++) {
    const r = new BitReader(scan, ivs[iv][0], ivs[iv][1]);
    const last = plan.ri ? Math.min(plan.mcus, mcu + plan.ri) : plan.mcus;
    for (; mcu < last; mcu++) {
      for (const c of plan.blocks) {
        const dc = tables[c.td]; const ac = tables[4 + c.ta];
        if (!dc || !ac) throw new Error('no table');
        const s = r.decode(dc);
        if (s > 15) throw new Error('bad dc');
        syms.push(c.td, s, r.bits(s));
        for (let k = 1; k < 64;) {
          const rs = r.decode(ac);
          const z = rs & 15;
          syms.push(4 + c.ta, rs, z ? r.bits(z) : 0);
          if (!z) { if (rs !== 0xf0) break; k += 16; } else k += (rs >> 4) + 1;
          if (k > 64) throw new Error('bad ac');
        }
      }
    }
    bounds.push(syms.n);
  }
  if (mcu < plan.mcus) throw new Error('short scan');
  return { syms, bounds };
}

/** 스캔 머리(SOS)와 프레임(SOF)에서 MCU 하나에 든 블록 차례와 MCU 수를 구한다. */
function planOf(sos, frame, ri) {
  const ns = sos[0];
  if (sos.length < 1 + ns * 2 + 3 || ns < 1) return null;
  const comps = [];
  for (let i = 0; i < ns; i++) {
    const fc = frame.comps.find((c) => c.id === sos[1 + i * 2]);
    if (!fc) return null;
    comps.push({ ...fc, td: sos[2 + i * 2] >> 4, ta: sos[2 + i * 2] & 15 });
  }
  if (sos[1 + ns * 2] !== 0 || sos[2 + ns * 2] !== 63 || sos[3 + ns * 2] !== 0) return null;
  if (comps.some((c) => c.td > 3 || c.ta > 3)) return null;
  const hmax = Math.max(...frame.comps.map((c) => c.h)); const vmax = Math.max(...frame.comps.map((c) => c.v));
  let mcus; const blocks = [];
  if (ns === 1) {
    const c = comps[0];
    const bw = Math.ceil(Math.ceil(frame.w * c.h / hmax) / 8); const bh = Math.ceil(Math.ceil(frame.h * c.v / vmax) / 8);
    mcus = bw * bh; blocks.push(c);
  } else {
    mcus = Math.ceil(frame.w / (8 * hmax)) * Math.ceil(frame.h / (8 * vmax));
    for (const c of comps) for (let i = 0; i < c.h * c.v; i++) blocks.push(c);
  }
  return { mcus, blocks, ri, keys: [...new Set(comps.flatMap((c) => [c.td, 4 + c.ta]))] };
}

/** libjpeg 의 jpeg_gen_optimal_table 과 같은 방법. 길이 16 을 넘지 않고, 모두 1 인 부호는 쓰지 않는다. */
function optimalTable(freq0) {
  const freq = Float64Array.from(freq0); freq[256] = 1;
  const size = new Int32Array(257); const others = new Int32Array(257).fill(-1);
  for (;;) {
    let c1 = -1; let v = Infinity;
    for (let i = 0; i <= 256; i++) if (freq[i] && freq[i] <= v) { v = freq[i]; c1 = i; }
    let c2 = -1; v = Infinity;
    for (let i = 0; i <= 256; i++) if (freq[i] && freq[i] <= v && i !== c1) { v = freq[i]; c2 = i; }
    if (c2 < 0) break;
    freq[c1] += freq[c2]; freq[c2] = 0;
    size[c1]++; while (others[c1] >= 0) { c1 = others[c1]; size[c1]++; }
    others[c1] = c2;
    size[c2]++; while (others[c2] >= 0) { c2 = others[c2]; size[c2]++; }
  }
  const bits = new Int32Array(33);
  for (let i = 0; i <= 256; i++) if (size[i]) { if (size[i] > 32) throw new Error('code too long'); bits[size[i]]++; }
  for (let i = 32; i > 16; i--) {
    while (bits[i] > 0) {
      let j = i - 2; while (bits[j] === 0) j--;
      bits[i] -= 2; bits[i - 1]++; bits[j + 1] += 2; bits[j]--;
    }
  }
  let i = 16; while (bits[i] === 0) i--;
  bits[i]--;                                               // 자리 잡기용 기호 256 을 뺀다
  const symbols = [];
  for (let l = 1; l <= 32; l++) for (let j = 0; j < 256; j++) if (size[j] === l) symbols.push(j);
  return { counts: Array.from(bits.subarray(1, 17)), symbols };
}

function encoderOf(t) {
  const co = new Uint16Array(256); const si = new Uint8Array(256);
  let code = 0; let k = 0;
  for (let l = 1; l <= 16; l++) {
    for (let j = 0; j < t.counts[l - 1]; j++) { co[t.symbols[k]] = code++; si[t.symbols[k]] = l; k++; }
    code <<= 1;
  }
  return { co, si };
}

class ByteOut {
  constructor(cap = 1 << 16) { this.u = new Uint8Array(cap); this.n = 0; }
  byte(b) { if (this.n === this.u.length) { const x = new Uint8Array(this.u.length * 2); x.set(this.u); this.u = x; } this.u[this.n++] = b; }
  bytes(a) { for (const b of a) this.byte(b); }
  seg(m, body) { this.byte(0xff); this.byte(m); const L = body.length + 2; this.byte(L >> 8); this.byte(L & 255); this.bytes(body); }
  done() { return this.u.slice(0, this.n); }
}

function writeScan(out, { syms, bounds }, enc) {
  let acc = 0; let n = 0;
  const put = (v, k) => {
    for (let i = k - 1; i >= 0; i--) {
      acc = (acc << 1) | ((v >> i) & 1); n++;
      if (n === 8) { out.byte(acc); if (acc === 0xff) out.byte(0); acc = 0; n = 0; }
    }
  };
  let i = 0;
  for (let b = 0; b < bounds.length; b++) {
    for (; i < bounds[b]; i++) {
      const e = enc[syms.t[i]]; const s = syms.s[i];
      if (!e.si[s]) throw new Error('no code');
      put(e.co[s], e.si[s]);
      const z = syms.t[i] < 4 ? s : s & 15;
      if (z) put(syms.b[i], z);
    }
    if (n) put(0xff, 8 - n);                                // 1 로 채워 바이트 맞춤
    if (b < bounds.length - 1) { out.byte(0xff); out.byte(0xd0 + (b & 7)); }
  }
}

function sameSyms(a, b) {
  if (a.syms.n !== b.syms.n || a.bounds.length !== b.bounds.length) return false;
  for (let i = 0; i < a.bounds.length; i++) if (a.bounds[i] !== b.bounds[i]) return false;
  for (let i = 0; i < a.syms.n; i++) {
    if (a.syms.t[i] !== b.syms.t[i] || a.syms.s[i] !== b.syms.s[i] || a.syms.b[i] !== b.syms.b[i]) return false;
  }
  return true;
}

function frameOf(body) {
  const nf = body[5];
  const comps = [];
  for (let i = 0; i < nf; i++) comps.push({ id: body[6 + i * 3], h: body[7 + i * 3] >> 4, v: body[7 + i * 3] & 15 });
  return { p: body[0], h: (body[1] << 8) | body[2], w: (body[3] << 8) | body[4], comps };
}

/** 원본을 다시 짜서 돌려준다. huffman:false 면 덧붙은 정보만 뺀다. */
function rebuild(parsed, huffman) {
  const { segs } = parsed;
  const out = new ByteOut();
  out.byte(0xff); out.byte(0xd8);
  const st = {};
  const apps = segs.filter((s) => s.m >= 0xe0 && s.m <= 0xef && keepApp(s, st));
  const jfif = apps.filter((s) => s.m === 0xe0);
  for (const s of jfif) out.seg(s.m, s.body);
  const o = orientationOf(segs);
  if (o > 1) out.seg(0xe1, exifWithOrientation(o));
  for (const s of apps) if (s.m !== 0xe0) out.seg(s.m, s.body);

  let frame = null; let ri = 0; const tables = []; let optimized = 0;
  for (const s of segs) {
    if ((s.m >= 0xe0 && s.m <= 0xef) || s.m === 0xfe) continue;   // APP·주석
    if (SOF_ANY.has(s.m)) frame = { m: s.m, ...frameOf(s.body) };
    if (s.m === 0xdd) ri = (s.body[0] << 8) | s.body[1];
    if (s.m === 0xc4) {
      if (!parseDht(s.body, tables)) throw new Error('bad DHT');
      if (huffman) continue;                              // 스캔마다 새 표를 쓴다
    }
    if (s.m !== 0xda) { out.seg(s.m, s.body); continue; }
    if (!huffman) { out.seg(s.m, s.body); out.bytes(s.scan); continue; }

    const plan = frame && planOf(s.body, frame, ri);
    if (!plan) throw new Error('unsupported scan');
    const read = readScan(s.scan, plan, tables);
    const enc = []; const dht = [];
    for (const key of plan.keys.sort((a, b) => a - b)) {
      const freq = new Float64Array(257);
      for (let i = 0; i < read.syms.n; i++) if (read.syms.t[i] === key) freq[read.syms.s[i]]++;
      const t = optimalTable(freq);
      enc[key] = encoderOf(t);
      dht.push(((key >> 2) << 4) | (key & 3), ...t.counts, ...t.symbols);
    }
    out.seg(0xc4, Uint8Array.from(dht));
    out.seg(0xda, s.body);
    const at = out.n;
    writeScan(out, read, enc);

    // 다시 읽어 원본과 같은지 확인한다.
    const t2 = tables.slice();
    parseDht(Uint8Array.from(dht), t2);
    const back = readScan(out.u.subarray(at, out.n), plan, t2);
    if (!sameSyms(read, back)) throw new Error('mismatch');
    optimized++;
  }
  if (huffman && !optimized) throw new Error('no scan');
  out.byte(0xff); out.byte(0xd9);
  return out.done();
}

/**
 * @returns {{ bytes: Uint8Array, huffman: boolean } | null}
 *   bytes 는 픽셀이 원본과 똑같은 JPEG. 읽을 수 없는 JPEG 이면 null.
 */
export function optimizeJpeg(u8) {
  const parsed = parse(u8);
  if (!parsed) return null;
  const sof = parsed.segs.find((s) => SOF_ANY.has(s.m));
  if (!sof || !parsed.segs.some((s) => s.m === 0xda)) return null;
  const canHuff = SOF_BASE.has(sof.m) && sof.body[0] === 8;
  if (canHuff) {
    try { return { bytes: rebuild(parsed, true), huffman: true }; } catch { /* 아래로 */ }
  }
  try { return { bytes: rebuild(parsed, false), huffman: false }; } catch { return null; }
}
