// 파일 도구 공통 — 파일 종류, 이름, 크기, 그림 읽고 쓰기, 쪽 범위.

/**
 * 파일 종류 한 글자.
 * i 그림 · p PDF · h 한글(hwpx) · g 옛 한글(hwp) · w 그 밖의 문서(워드·파워포인트) · x 표(엑셀·csv)
 * t 글(txt) · v 영상·소리 · a zip · r 그 밖의 압축(7z·알집…) · o 모름
 */
export function kindOf(file) {
  const n = (file.name || '').toLowerCase();
  const t = file.type || '';
  const ext = n.includes('.') ? n.slice(n.lastIndexOf('.') + 1) : '';
  if (/^(jpe?g|png|gif|webp|bmp|heic|heif|avif|tiff?)$/.test(ext) || t.startsWith('image/')) return 'i';
  if (ext === 'pdf' || t === 'application/pdf') return 'p';
  if (ext === 'hwpx') return 'h';
  if (ext === 'hwp') return 'g';
  if (/^(docx?|pptx?|odt|rtf|show|cell)$/.test(ext)) return 'w';
  if (/^(xlsx|xls|csv)$/.test(ext)) return 'x';
  if (ext === 'txt' || t === 'text/plain') return 't';
  if (/^(mp4|mov|avi|mkv|wmv|webm|mp3|wav|m4a|aac|ogg|flac)$/.test(ext) || t.startsWith('video/') || t.startsWith('audio/')) return 'v';
  if (ext === 'zip') return 'a';
  if (/^(7z|rar|alz|egg|tar|gz|tgz|bz2)$/.test(ext)) return 'r';
  return 'o';
}

export const KIND_LABEL = {
  i: '그림', p: 'PDF', h: '한글', g: '한글', w: '문서', x: '표', t: '글', v: '영상·소리', a: '압축', r: '압축', o: '파일',
};

export const extOf = (name) => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '');
export const baseOf = (name) => (name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name);

/** 윈도우 파일 이름에 못 쓰는 글자를 걷어낸다. */
export function safeName(s) {
  return String(s).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 150) || '파일';
}

export function fmtSize(n) {
  if (!Number.isFinite(n)) return '';
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)}KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)}MB`;
}

export const pad = (n, w = 3) => String(n).padStart(w, '0');

/** 오늘 날짜 2026-12-16 (현지 시각 기준). */
export function todayStamp() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`;
}

/**
 * '1-3, 5, 8-' 같은 쪽 범위를 0부터 세는 번호 배열로. 비면 전체.
 * 틀린 글자가 있으면 알아듣게 알려 준다.
 */
export function parseRange(text, count) {
  const s = String(text || '').replace(/\s+/g, '').replace(/[~∼]/g, '-');
  if (!s) return [...Array(count).keys()];
  const out = new Set();
  for (const part of s.split(/[,，]/)) {
    if (!part) continue;
    const m = part.match(/^(\d*)-(\d*)$/) || part.match(/^(\d+)$/);
    if (!m) throw new Error(`쪽 범위 '${part}' 를 알아듣지 못했어요. 예) 1-3, 5`);
    let a; let b;
    if (m.length === 2) { a = b = Number(m[1]); } else { a = m[1] ? Number(m[1]) : 1; b = m[2] ? Number(m[2]) : count; }
    if (a < 1 || b < a) throw new Error(`쪽 범위 '${part}' 가 맞지 않아요.`);
    for (let i = a; i <= Math.min(b, count); i++) out.add(i - 1);
  }
  if (!out.size) throw new Error(`이 파일은 ${count}쪽까지 있어요. 쪽 범위를 다시 적어 주세요.`);
  return [...out].sort((x, y) => x - y);
}

// ── 그림 ─────────────────────────────────────────────

/** 그림 파일 → ImageBitmap. 사진의 회전 정보(EXIF)를 따른다. */
export async function loadBitmap(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // createImageBitmap 이 못 여는 형식은 <img> 로 한 번 더 해 본다.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return await createImageBitmap(img);
    } catch {
      const e = extOf(file.name);
      if (e === 'heic' || e === 'heif') {
        throw new Error(`${file.name}: 아이폰 사진(HEIC)은 아직 열 수 없어요. 아이폰 [설정 → 카메라 → 포맷 → 높은 호환성] 으로 찍으면 JPG로 저장돼요.`);
      }
      throw new Error(`${file.name}: 그림을 열지 못했어요.`);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/** 긴 변을 maxSide 이하로 줄여 캔버스에 그린다. 0 이면 원래 크기. */
export function drawScaled(src, maxSide = 0, scale = 1, white = false) {
  const w0 = src.width; const h0 = src.height;
  let k = scale;
  if (maxSide && Math.max(w0, h0) * k > maxSide) k = maxSide / Math.max(w0, h0);
  const w = Math.max(1, Math.round(w0 * k)); const h = Math.max(1, Math.round(h0 * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  // JPG 는 투명이 없다. 투명한 PNG 를 그대로 바꾸면 바탕이 검게 나온다.
  if (white) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  return c;
}

export function canvasBlob(canvas, type = 'image/jpeg', quality = 0.85) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('그림을 만들지 못했어요. 그림이 너무 클 수 있어요.'))), type, quality);
  });
}

export const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/** 캔버스를 '목표 용량 이하' 가 될 때까지 화질 → 크기 순으로 줄여 본다. */
export async function fitToBytes(src, target, type = 'image/jpeg', maxSide = 0) {
  let side = maxSide || Math.max(src.width, src.height);
  for (let round = 0; round < 8; round++) {
    const c = drawScaled(src, side, 1, type === 'image/jpeg');
    let lo = 0.4; let hi = 0.92; let best = null;
    for (let i = 0; i < 6; i++) {
      const q = (lo + hi) / 2;
      const b = await canvasBlob(c, type, q);
      if (b.size <= target) { best = b; lo = q; } else hi = q;
    }
    if (!best) { const b = await canvasBlob(c, type, 0.4); if (b.size <= target) best = b; }
    if (best) return best;
    side = Math.round(side * 0.8);
    if (side < 320) break;
  }
  const c = drawScaled(src, 320, 1, type === 'image/jpeg');
  return canvasBlob(c, type, 0.4);
}

/** 글(CSV·TXT)을 읽는다. 엑셀이 만든 CSV 는 EUC-KR 인 경우가 많다. */
export async function readText(file) {
  const buf = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('euc-kr').decode(buf);
  }
}
