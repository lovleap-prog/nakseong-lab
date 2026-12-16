// 파일 도구의 실제 일. 모두 이 컴퓨터(브라우저) 안에서만 한다. 어디에도 올리지 않는다.
//
// 모든 함수의 모양: run(files, opts, prog) → { outputs: [{name, blob}], text?, note? }
//   files: File[]  opts: 화면에서 고른 값  prog(글, 0~1): 진행 표시
import {
  kindOf, extOf, baseOf, safeName, pad, todayStamp, parseRange,
  loadBitmap, drawScaled, canvasBlob, MIME, fitToBytes, readText, fmtSize,
} from './util.js';
import { openPdf, loadPdfLib, loadPdfDoc } from './vendor.js';
import { zip, unzip } from '../lib/zip.js';
import { readHwpx } from '../lib/hwpx-read.js';
import { readXlsx } from '../lib/xlsx-read.js';
import { unzipNamed } from './unzipx.js';
import { optimizeJpeg } from './jpegopt.js';
import { helperConvert, convertEach } from './helper.js';

const MM = 72 / 25.4;               // 1mm 를 PDF 단위(pt)로
const A4 = [595.28, 841.89];

const bytesOf = async (f) => new Uint8Array(await f.arrayBuffer());
const pdfBlob = (bytes) => new Blob([bytes], { type: 'application/pdf' });
const each = async (files, prog, fn) => {
  const out = [];
  for (let i = 0; i < files.length; i++) {
    prog(`${files[i].name} (${i + 1}/${files.length})`, i / files.length);
    out.push(...await fn(files[i], i));
  }
  return out;
};

// ── 그림 → PDF ────────────────────────────────────────

/** 그림 한 장을 PDF 쪽으로. 사진은 회전 정보를 따르려고 늘 캔버스를 거친다. */
async function addImagePage(doc, file, opts) {
  const bmp = await loadBitmap(file);
  const isPng = extOf(file.name) === 'png';
  const c = drawScaled(bmp, 3000, 1, !isPng);
  bmp.close?.();
  const blob = await canvasBlob(c, isPng ? 'image/png' : 'image/jpeg', 0.9);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const img = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  const iw = c.width; const ih = c.height;

  if (opts.page === 'image') {
    // 그림 크기 그대로: 150dpi 로 보고 쪽 크기를 정한다.
    const w = iw * 72 / 150; const hgt = ih * 72 / 150;
    doc.addPage([w, hgt]).drawImage(img, { x: 0, y: 0, width: w, height: hgt });
    return;
  }
  // A4 에 맞추기. 가로로 긴 그림은 A4 를 눕힌다.
  const land = opts.page === 'a4auto' && iw > ih;
  const [pw, ph] = land ? [A4[1], A4[0]] : A4;
  const m = 10 * MM;
  const k = Math.min((pw - 2 * m) / iw, (ph - 2 * m) / ih);
  const w = iw * k; const hgt = ih * k;
  doc.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - hgt) / 2, width: w, height: hgt });
}

export async function img2pdf(files, opts, prog) {
  const { PDFDocument } = await loadPdfLib();
  if (opts.join === 'each') {
    const outputs = await each(files, prog, async (f) => {
      const doc = await PDFDocument.create();
      await addImagePage(doc, f, opts);
      return [{ name: `${baseOf(f.name)}.pdf`, blob: pdfBlob(await doc.save()) }];
    });
    return { outputs };
  }
  const doc = await PDFDocument.create();
  for (let i = 0; i < files.length; i++) {
    prog(`${files[i].name} (${i + 1}/${files.length})`, i / files.length);
    await addImagePage(doc, files[i], opts);
  }
  const name = opts.name ? `${safeName(opts.name)}.pdf` : `${baseOf(files[0].name)}${files.length > 1 ? `_외${files.length - 1}장` : ''}.pdf`;
  return { outputs: [{ name, blob: pdfBlob(await doc.save()) }] };
}

// ── PDF → 그림 ────────────────────────────────────────

async function renderPage(pdf, n, dpi, white = true) {
  const page = await pdf.getPage(n + 1);
  const vp = page.getViewport({ scale: dpi / 72 });
  // 캔버스가 너무 크면 브라우저가 빈 그림을 준다. 긴 변 8000 을 넘지 않게 한다.
  const k = Math.min(1, 8000 / Math.max(vp.width, vp.height));
  const v = k < 1 ? page.getViewport({ scale: (dpi / 72) * k }) : vp;
  const c = document.createElement('canvas');
  c.width = Math.ceil(v.width); c.height = Math.ceil(v.height);
  const g = c.getContext('2d');
  if (white) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
  await page.render({ canvasContext: g, viewport: v }).promise;
  const size = page.getViewport({ scale: 1 });
  page.cleanup();
  return { canvas: c, w: size.width, h: size.height };
}

export async function pdf2img(files, opts, prog) {
  const dpi = Number(opts.dpi) || 150;
  const type = MIME[opts.fmt] || MIME.png;
  const outputs = [];
  for (const [fi, f] of files.entries()) {
    const pdf = await openPdf(await bytesOf(f));
    const pages = parseRange(opts.range, pdf.numPages);
    for (const [i, n] of pages.entries()) {
      prog(`${f.name} ${n + 1}쪽 (${i + 1}/${pages.length})`, (fi + i / pages.length) / files.length);
      const { canvas } = await renderPage(pdf, n, dpi);
      const blob = await canvasBlob(canvas, type, 0.9);
      outputs.push({ name: `${baseOf(f.name)}_${pad(n + 1)}.${opts.fmt || 'png'}`, blob });
    }
    await pdf.destroy();
  }
  return { outputs };
}

// ── 그림 형식 · 용량 ──────────────────────────────────

export async function imgfmt(files, opts, prog) {
  const fmt = opts.fmt || 'jpg';
  const outputs = await each(files, prog, async (f) => {
    const bmp = await loadBitmap(f);
    const c = drawScaled(bmp, 0, 1, fmt === 'jpg');
    bmp.close?.();
    const blob = await canvasBlob(c, MIME[fmt], 0.92);
    return [{ name: `${baseOf(f.name)}.${fmt}`, blob, from: f.size }];
  });
  return { outputs };
}

export async function imgshrink(files, opts, prog) {
  const maxSide = Number(opts.side) || 0;
  const keepPng = opts.fmt === 'keep';
  const target = Number(String(opts.target || '').replace(/[^\d.]/g, '')) * 1024 * 1024 || 0;
  const prefix = safeName(opts.rename || '').replace(/^파일$/, '');
  const outputs = await each(files, prog, async (f, i) => {
    const bmp = await loadBitmap(f);
    const src = extOf(f.name);
    const fmt = opts.fmt === 'webp' ? 'webp' : (keepPng && src === 'png' ? 'png' : 'jpg');
    const resized = !!maxSide && Math.max(bmp.width, bmp.height) > maxSide;
    let blob;
    if (target && fmt !== 'png') {
      blob = await fitToBytes(bmp, target, MIME[fmt], maxSide);
    } else {
      const c = drawScaled(bmp, maxSide, 1, fmt === 'jpg');
      blob = await canvasBlob(c, MIME[fmt], Number(opts.q) || 0.8);
    }
    bmp.close?.();
    const name = prefix
      ? `${prefix}_${pad(i + 1)}.${fmt}`
      : `${baseOf(f.name)}${opts.suffix === 'none' ? '' : '_줄임'}.${fmt}`;
    // 줄였더니 오히려 커졌으면(작은 로고, 이미 잘 줄인 사진) 원본을 그대로 준다.
    // 크기를 줄여야 하는 그림이었다면 커졌어도 줄인 것을 준다(긴 변을 맞춰 달라고 했으니).
    if (blob.size >= f.size && !resized) {
      const keepName = prefix ? `${prefix}_${pad(i + 1)}.${src}` : f.name;
      return [{ name: keepName, blob: f, from: f.size, same: true }];
    }
    return [{ name, blob, from: f.size }];
  });
  const same = outputs.filter((o) => o.same).length;
  return { outputs, note: same ? `${same}장은 이미 충분히 작아서 그대로 두었어요.` : '' };
}

// ── PDF 용량 줄이기 (쪽을 그림으로 다시 그린다) ──────

export async function pdfshrink(files, opts, prog) {
  const { PDFDocument } = await loadPdfLib();
  const dpi = Number(opts.dpi) || 120;
  const q = Number(opts.q) || 0.7;
  const notes = [];
  const outputs = [];
  for (const [fi, f] of files.entries()) {
    const pdf = await openPdf(await bytesOf(f));
    const doc = await PDFDocument.create();
    for (let n = 0; n < pdf.numPages; n++) {
      prog(`${f.name} ${n + 1}/${pdf.numPages}쪽`, (fi + n / pdf.numPages) / files.length);
      const { canvas, w, h } = await renderPage(pdf, n, dpi);
      const jpg = new Uint8Array(await (await canvasBlob(canvas, 'image/jpeg', q)).arrayBuffer());
      const img = await doc.embedJpg(jpg);
      doc.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
    }
    await pdf.destroy();
    const blob = pdfBlob(await doc.save());
    if (blob.size >= f.size) {
      notes.push(`${f.name}: 이미 작아서 더 줄지 않았어요. 원본을 그대로 쓰세요.`);
      continue;
    }
    outputs.push({ name: `${baseOf(f.name)}_줄임.pdf`, blob, from: f.size });
  }
  return { outputs, note: notes.join('\n') };
}

// ── 표 ───────────────────────────────────────────────

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function xlsx2csv(files, opts, prog) {
  const outputs = await each(files, prog, async (f) => {
    if (extOf(f.name) !== 'xlsx') throw new Error(`${f.name}: .xlsx 만 바꿀 수 있어요. 엑셀에서 [다른 이름으로 저장 → Excel 통합 문서] 로 저장해 주세요.`);
    const rows = await readXlsx(f);
    const csv = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
    // 엑셀이 한글을 바로 읽도록 앞에 BOM 을 붙인다.
    return [{ name: `${baseOf(f.name)}.csv`, blob: new Blob(['﻿', csv], { type: 'text/csv' }) }];
  });
  return { outputs };
}

// ── 글자 뽑기 ─────────────────────────────────────────

async function pdfText(f) {
  const pdf = await openPdf(await bytesOf(f));
  const parts = [];
  let empty = 0;
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const tc = await page.getTextContent();
    let line = '';
    const lines = [];
    for (const it of tc.items) {
      line += it.str || '';
      if (it.hasEOL) { lines.push(line); line = ''; }
    }
    if (line) lines.push(line);
    const text = lines.join('\n').replace(/[ \t]+\n/g, '\n').trim();
    if (!text) empty++;
    parts.push(`── ${n}쪽 ──\n${text}`);
    page.cleanup();
  }
  const total = pdf.numPages;
  await pdf.destroy();
  const scanned = empty === total;
  return { text: parts.join('\n\n'), scanned };
}

export async function extract(files, opts, prog) {
  const chunks = [];
  const notes = [];
  for (const [i, f] of files.entries()) {
    prog(`${f.name} (${i + 1}/${files.length})`, i / files.length);
    const k = kindOf(f);
    let text = '';
    if (k === 'p') {
      const r = await pdfText(f);
      text = r.text;
      if (r.scanned) notes.push(`${f.name}: 글자가 없는 PDF(스캔한 그림)예요. 그림 속 글자 읽기(OCR)는 2단계에서 붙여요.`);
    } else if (k === 'h') {
      const r = await readHwpx(f);
      text = r.paragraphs.join('\n');
      if (r.tables.length) {
        text += '\n\n' + r.tables.map((t, ti) => `── 표 ${ti + 1} ──\n` + t.map((row) => row.join('\t')).join('\n')).join('\n\n');
      }
    } else if (k === 'x') {
      if (extOf(f.name) === 'csv') text = await readText(f);
      else if (extOf(f.name) === 'xlsx') text = (await readXlsx(f)).map((r) => r.join('\t')).join('\n');
      else throw new Error(`${f.name}: 옛 엑셀(.xls)은 읽지 못해요. .xlsx 로 저장해 주세요.`);
    } else if (k === 't') {
      text = await readText(f);
    } else {
      throw new Error(`${f.name}: 이 파일에서는 아직 글자를 뽑지 못해요.`);
    }
    chunks.push(files.length > 1 ? `■ ${f.name}\n\n${text}` : text);
  }
  const text = chunks.join('\n\n\n').trim();
  const name = files.length === 1 ? `${baseOf(files[0].name)}_글자.txt` : `글자뽑기_${todayStamp()}.txt`;
  return {
    text,
    outputs: text ? [{ name, blob: new Blob(['﻿', text.replace(/\n/g, '\r\n')], { type: 'text/plain' }) }] : [],
    note: notes.join('\n'),
  };
}

// ── PDF 편집 ──────────────────────────────────────────

export async function merge(files, opts, prog) {
  const { PDFDocument } = await loadPdfLib();
  const out = await PDFDocument.create();
  for (const [i, f] of files.entries()) {
    prog(`${f.name} (${i + 1}/${files.length})`, i / files.length);
    if (kindOf(f) === 'i') { await addImagePage(out, f, { page: 'a4auto' }); continue; }
    const src = await loadPdfDoc(await bytesOf(f));
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  const name = opts.name ? `${safeName(opts.name)}.pdf` : `${baseOf(files[0].name)}_합침.pdf`;
  return { outputs: [{ name, blob: pdfBlob(await out.save()) }] };
}

export async function pick(files, opts, prog) {
  const { PDFDocument } = await loadPdfLib();
  const outputs = await each(files, prog, async (f) => {
    if (!String(opts.range || '').trim()) throw new Error('남기거나 뺄 쪽을 적어 주세요. 예) 1-3, 5');
    const src = await loadPdfDoc(await bytesOf(f));
    const n = src.getPageCount();
    const chosen = new Set(parseRange(opts.range, n));
    const keep = [...Array(n).keys()].filter((i) => (opts.mode === 'drop' ? !chosen.has(i) : chosen.has(i)));
    if (!keep.length) throw new Error(`${f.name}: 남는 쪽이 없어요.`);
    const out = await PDFDocument.create();
    (await out.copyPages(src, keep)).forEach((p) => out.addPage(p));
    return [{ name: `${baseOf(f.name)}_${opts.mode === 'drop' ? '뺌' : '고름'}.pdf`, blob: pdfBlob(await out.save()) }];
  });
  return { outputs };
}

export async function split(files, opts, prog) {
  const { PDFDocument } = await loadPdfLib();
  const per = Math.max(1, Number(opts.per) || 1);
  const outputs = await each(files, prog, async (f) => {
    const src = await loadPdfDoc(await bytesOf(f));
    const n = src.getPageCount();
    const res = [];
    for (let a = 0; a < n; a += per) {
      const idx = [...Array(Math.min(per, n - a)).keys()].map((k) => a + k);
      const out = await PDFDocument.create();
      (await out.copyPages(src, idx)).forEach((p) => out.addPage(p));
      const label = per === 1 ? pad(a + 1) : `${pad(a + 1)}-${pad(idx[idx.length - 1] + 1)}`;
      res.push({ name: `${baseOf(f.name)}_${label}.pdf`, blob: pdfBlob(await out.save()) });
    }
    return res;
  });
  return { outputs };
}

export async function rotate(files, opts, prog) {
  const { degrees } = await loadPdfLib();
  const by = Number(opts.angle) || 90;
  const outputs = await each(files, prog, async (f) => {
    const doc = await loadPdfDoc(await bytesOf(f));
    const pages = doc.getPages();
    for (const i of parseRange(opts.range, pages.length)) {
      const p = pages[i];
      p.setRotation(degrees((p.getRotation().angle + by) % 360));
    }
    return [{ name: `${baseOf(f.name)}_돌림.pdf`, blob: pdfBlob(await doc.save()) }];
  });
  return { outputs };
}

/**
 * 워터마크. pdf-lib 기본 글꼴에는 한글이 없어서, 글자를 캔버스에 그림으로 그려 얹는다.
 * 그래서 한글 글꼴 파일(수 MB)을 따로 싣지 않아도 된다.
 */
async function textStamp(text, color) {
  const px = 160;
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = `700 ${px}px "Pretendard", "Malgun Gothic", "맑은 고딕", "Apple SD Gothic Neo", sans-serif`;
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 40;
  c.width = w; c.height = Math.ceil(px * 1.4);
  g.font = font;
  g.fillStyle = color;
  g.textBaseline = 'middle';
  g.fillText(text, 20, c.height / 2);
  return { bytes: new Uint8Array(await (await canvasBlob(c, 'image/png')).arrayBuffer()), w: c.width, h: c.height };
}

export async function watermark(files, opts, prog) {
  const { degrees } = await loadPdfLib();
  const text = String(opts.text || '').trim();
  if (!text) throw new Error('워터마크 글자를 적어 주세요.');
  const stamp = await textStamp(text, opts.color || '#888888');
  const op = Number(opts.opacity) || 0.2;
  const outputs = await each(files, prog, async (f) => {
    const doc = await loadPdfDoc(await bytesOf(f));
    const img = await doc.embedPng(stamp.bytes);
    for (const p of doc.getPages()) {
      const { width: pw, height: ph } = p.getSize();
      const diag = opts.dir !== 'flat';
      // 쪽 너비의 70% 쯤 차지하게 키운다.
      const k = (Math.min(pw, ph) * (diag ? 0.9 : 0.7)) / stamp.w;
      const w = stamp.w * k; const h = stamp.h * k;
      const th = diag ? Math.atan2(ph, pw) : 0;
      // pdf-lib 은 그림의 왼쪽 아래 모서리를 축으로 돌린다. 돌린 뒤에도 가운데에 오게 맞춘다.
      const cx = pw / 2; const cy = ph / 2;
      const x = cx - (w / 2) * Math.cos(th) + (h / 2) * Math.sin(th);
      const y = cy - (w / 2) * Math.sin(th) - (h / 2) * Math.cos(th);
      p.drawImage(img, { x, y, width: w, height: h, rotate: degrees((th * 180) / Math.PI), opacity: op });
    }
    return [{ name: `${baseOf(f.name)}_워터마크.pdf`, blob: pdfBlob(await doc.save()) }];
  });
  return { outputs };
}

// ── 압축 ─────────────────────────────────────────────

// 이미 압축된 형식은 다시 누르지 않고 담기만 한다. 시간만 들고 줄지 않는다.
const PACKED = /^(jpe?g|png|gif|webp|heic|pdf|zip|7z|rar|alz|egg|gz|mp4|mov|mkv|webm|mp3|m4a|aac|hwpx|docx|xlsx|pptx)$/;

export async function pack(files, opts, prog) {
  const entries = [];
  const seen = new Map();
  for (const [i, f] of files.entries()) {
    prog(`${f.name} (${i + 1}/${files.length})`, i / files.length);
    // 같은 이름이 둘이면 (2) 를 붙인다. zip 안에서 하나가 다른 하나를 덮는다.
    let name = f.name;
    const c = seen.get(name) || 0;
    seen.set(name, c + 1);
    if (c) name = `${baseOf(f.name)} (${c + 1})${extOf(f.name) ? '.' + extOf(f.name) : ''}`;
    entries.push({ name, data: await bytesOf(f), store: PACKED.test(extOf(f.name)) });
  }
  prog('묶는 중', 0.95);
  const blob = await zip(entries);
  const name = opts.name ? `${safeName(opts.name)}.zip`
    : `${baseOf(files[0].name)}${files.length > 1 ? `_외${files.length - 1}개` : ''}.zip`;
  return { outputs: [{ name, blob, from: files.reduce((s, f) => s + f.size, 0) }] };
}

export async function unpack(files, opts, prog) {
  const outputs = [];
  for (const f of files) {
    const list = await unzipNamed(await f.arrayBuffer(), (k, n) => prog(`${f.name} 푸는 중 ${k}/${n}`, k / n));
    for (const e of list) {
      // 폴더 경로는 받을 때 이름 앞에 남긴다 (예: 사진/1.jpg → 사진_1.jpg). 폴더에 저장할 때는 폴더를 만든다.
      outputs.push({ name: e.name.split(/[\\/]/).pop(), path: e.name, blob: new Blob([e.data]) });
    }
  }
  return { outputs, note: outputs.length ? '' : '빈 zip이에요.' };
}

// ── 한글(hwpx) 용량 줄이기 ────────────────────────────
//
// hwpx 는 zip 안에 글(XML)과 그림(BinData/*)이 따로 들어 있다. 글·표·서식 XML 은 한 바이트도
// 건드리지 않고, 그림만 **화질(픽셀)이 한 점도 바뀌지 않는** 방법으로 다시 저장한다.
// - JPG: 덧붙은 촬영 정보를 빼고 허프만 표를 다시 짠다(jpegopt.js). 계수가 같은지 스스로 확인한다.
// - BMP·PNG: 불투명한 그림만 PNG 로 다시 저장하고, 다시 열어 픽셀이 모두 같을 때만 쓴다.
//   BMP 는 이름이 .png 로 바뀌므로 그림 목록(content.hpf)과 본문 XML 의 경로·형식도 고친다.
// - 작아지지 않으면 원래 그림을 그대로 둔다. 그림의 크기·자르기 값(XML)은 그대로다.

const IMG_TYPE = { jpg: 'image/jpg', png: 'image/png' };
const RAW = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };

/** 색 보정 정보나 16비트가 없는 평범한 PNG 인가. 그런 PNG 만 다시 저장해도 똑같이 보인다. */
function plainPng(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 33 || dv.getUint32(0) !== 0x89504e47) return false;
  if (u8[24] > 8) return false;                               // 16비트
  for (let p = 8; p + 8 <= u8.length;) {
    const len = dv.getUint32(p);
    const type = String.fromCharCode(u8[p + 4], u8[p + 5], u8[p + 6], u8[p + 7]);
    if (/^(iCCP|gAMA|cHRM|sBIT|acTL)$/.test(type)) return false;
    if (type === 'IEND') return true;
    p += 12 + len;
  }
  return false;
}

async function pixelsOf(blob) {
  const bmp = await createImageBitmap(blob, RAW);
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  bmp.close?.();
  return { c, d: g.getImageData(0, 0, c.width, c.height).data };
}

/** BMP·PNG 를 무손실 PNG 로. 불투명하고, 다시 열었을 때 픽셀이 모두 같을 때만 돌려준다. */
async function losslessPng(bytes) {
  let a;
  try { a = await pixelsOf(new Blob([bytes])); } catch { return null; }
  for (let i = 3; i < a.d.length; i += 4) if (a.d[i] !== 255) return null;   // 투명한 곳이 있으면 그대로
  const out = new Uint8Array(await (await canvasBlob(a.c, 'image/png')).arrayBuffer());
  if (out.length >= bytes.length) return null;
  const b = await pixelsOf(new Blob([out]));
  if (b.d.length !== a.d.length) return null;
  for (let i = 0; i < a.d.length; i++) if (a.d[i] !== b.d[i]) return null;
  return out;
}

/**
 * hwpx 한 개(바이트)를 줄인다. 줄일 것이 없으면 blob 은 null.
 * @returns {{ blob: Blob|null, done: number, kept: number }}
 */
async function shrinkHwpx(buf, label, onImg) {
  const map = await unzip(buf);
  if (!map.mimetype || !/hwp/i.test(new TextDecoder().decode(map.mimetype))) throw new Error(`${label}: 한글(hwpx) 문서가 아니에요.`);

  const names = Object.keys(map);
  const imgs = names.filter((n) => /^BinData\/[^/]+\.(jpe?g|png|bmp)$/i.test(n));
  const renamed = {};          // 옛 경로 → 새 경로
  let done = 0; let kept = 0;
  for (const [i, n] of imgs.entries()) {
    onImg(i, imgs.length);
    const bytes = map[n];
    const ext = extOf(n);
    let nb = null; let to = ext;
    if (ext === 'jpg' || ext === 'jpeg') {
      nb = optimizeJpeg(bytes)?.bytes || null;
      await new Promise((r) => setTimeout(r));                // 큰 사진 사이에 화면이 멈추지 않게
    } else if (ext === 'bmp' || plainPng(bytes)) {
      nb = await losslessPng(bytes);
      to = 'png';
    }
    if (!nb || nb.length >= bytes.length) { kept++; continue; }
    let name = to === ext ? n : n.replace(/\.[^.]+$/, `.${to}`);
    while (name !== n && map[name]) name = name.replace(/(\.[^.]+)$/, `_2$1`);
    delete map[n];
    map[name] = nb;
    if (name !== n) renamed[n] = name;
    done++;
  }
  if (!done) return { blob: null, done, kept };

  // 이름이 바뀐 그림은 목록(content.hpf)과 본문 XML 의 경로도 고친다. 형식(media-type)도 맞춘다.
  for (const [from, to] of Object.entries(renamed)) {
    for (const x of Object.keys(map)) {
      if (!/\.(xml|hpf)$/i.test(x)) continue;
      let t = new TextDecoder().decode(map[x]);
      if (!t.includes(from)) continue;
      t = t.split(from).join(to);
      if (/content\.hpf$/i.test(x)) {
        const esc = to.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
        t = t.replace(new RegExp('<[^>]*href="' + esc + '"[^>]*>'), (tag) =>
          tag.replace(/media-type="[^"]*"/, `media-type="${IMG_TYPE[extOf(to)]}"`));
      }
      map[x] = new TextEncoder().encode(t);
    }
  }
  // 원래 차례를 지키되 이름이 바뀐 것은 그 자리에 둔다. mimetype 은 맨 앞, 압축 없이(규칙).
  const order = names.map((n) => renamed[n] || n).filter((n, i, a) => map[n] && a.indexOf(n) === i);
  const entries = order.map((n) => ({ name: n, data: map[n], store: n === 'mimetype' }));
  entries.sort((a, b) => (b.name === 'mimetype') - (a.name === 'mimetype'));
  const blob = await zip(entries);
  return { blob: blob.size < buf.byteLength ? blob : null, done, kept };
}

const SHRINK_DONE = '사진 픽셀은 원본과 같아요. 사진에 붙어 있던 촬영 정보(찍은 곳 위치 등)는 지웠어요.';
const shrinkNote = (name, r) => `${name}: 그림 ${r.done}장을 화질 그대로 줄였어요${r.kept ? ` (더 줄지 않는 그림 ${r.kept}장은 원래대로)` : ''}.`;

export async function hwpxshrink(files, opts, prog) {
  const outputs = [];
  const notes = [];
  for (const [fi, f] of files.entries()) {
    if (extOf(f.name) !== 'hwpx') throw new Error(`${f.name}: hwpx 만 줄일 수 있어요. hwp 는 「한글(hwp) 용량 줄이기」를 써 주세요.`);
    const r = await shrinkHwpx(await f.arrayBuffer(), f.name,
      (i, n) => prog(`${f.name} 그림 ${i + 1}/${n}`, (fi + i / Math.max(1, n)) / files.length));
    if (!r.done) { notes.push(`${f.name}: 화질을 지키면서 더 줄일 수 있는 사진이 없었어요.`); continue; }
    if (!r.blob) { notes.push(`${f.name}: 이미 작아서 더 줄지 않았어요.`); continue; }
    outputs.push({ name: `${baseOf(f.name)}_줄임.hwpx`, blob: new Blob([r.blob], { type: 'application/hwp+zip' }), from: f.size });
    notes.push(shrinkNote(f.name, r));
  }
  if (outputs.length) notes.push(SHRINK_DONE);
  return { outputs, note: notes.join('\n') };
}

// ── PC 도우미(한글)로 하는 일 ─────────────────────────

export async function hwp2hwpx(files, opts, prog) {
  return { outputs: await convertEach(files, 'hwpx', prog, ['hwp']) };
}

export async function hwpx2hwp(files, opts, prog) {
  return { outputs: await convertEach(files, 'hwp', prog, ['hwpx']) };
}

export async function hwp2pdf(files, opts, prog) {
  return { outputs: await convertEach(files, 'pdf', prog, ['hwp', 'hwpx']) };
}

/** hwp → (도우미) hwpx → 화질 그대로 줄이기 → (도우미) hwp. */
export async function hwpshrink(files, opts, prog) {
  const outputs = [];
  const notes = [];
  for (const [fi, f] of files.entries()) {
    if (extOf(f.name) !== 'hwp') throw new Error(`${f.name}: hwp 파일만 줄일 수 있어요.`);
    const step = (t, k) => prog(`${f.name} — ${t}`, (fi + k) / files.length);
    step('한글이 hwpx 로 여는 중', 0);
    const hx = await helperConvert(f, 'hwpx');
    const r = await shrinkHwpx(await hx.arrayBuffer(), f.name, (i, n) => step(`그림 ${i + 1}/${n}`, 0.3 + 0.4 * (i / Math.max(1, n))));
    if (!r.done || !r.blob) { notes.push(`${f.name}: 화질을 지키면서 더 줄일 수 있는 사진이 없었어요.`); continue; }
    step('한글이 hwp 로 다시 저장하는 중', 0.75);
    const back = await helperConvert(new File([r.blob], `${baseOf(f.name)}.hwpx`), 'hwp');
    if (back.size >= f.size) { notes.push(`${f.name}: hwp 로 다시 저장하니 줄지 않았어요. 원본을 그대로 쓰세요.`); continue; }
    outputs.push({ name: `${baseOf(f.name)}_줄임.hwp`, blob: back, from: f.size });
    notes.push(shrinkNote(f.name, r));
  }
  if (outputs.length) notes.push(SHRINK_DONE);
  return { outputs, note: notes.join('\n') };
}

export const RUN = {
  hwpxshrink, hwp2hwpx, hwpx2hwp, hwp2pdf, hwpshrink,
  img2pdf, pdf2img, imgfmt, imgshrink, pdfshrink, xlsx2csv, extract,
  merge, pick, split, rotate, watermark, pack, unpack,
};

export { fmtSize };
