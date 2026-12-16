// zip 풀기 — 파일 이름의 글자판까지 맞춘다.
//
// lib/zip.js 의 unzip() 은 hwpx·xlsx 를 읽으려고 만든 것이라 이름을 늘 UTF-8 로 읽는다.
// 그런데 윈도우 탐색기·알집·반디집이 만든 zip 은 한글 이름을 EUC-KR(CP949) 로 적는 일이
// 많아서, 그대로 풀면 '�����.hwp' 처럼 깨진다. 이름 표시(플래그 0x0800)가 없으면
// UTF-8 로 읽어 보고 안 되면 EUC-KR 로 읽는다.
import { inflateRaw } from '../lib/zip.js';

const SIG_EOCD = 0x06054b50;
const SIG_CEN = 0x02014b50;
const SIG_LOC = 0x04034b50;

const utf8 = new TextDecoder('utf-8', { fatal: true });
const euckr = new TextDecoder('euc-kr');

function decodeName(bytes, flags) {
  if (flags & 0x0800) return new TextDecoder('utf-8').decode(bytes);
  try { return utf8.decode(bytes); } catch { return euckr.decode(bytes); }
}

/** ArrayBuffer → [{ name, data: Uint8Array }] (폴더 항목은 뺀다) */
export async function unzipNamed(buffer, onEach) {
  const u8 = new Uint8Array(buffer);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22, min = Math.max(0, u8.length - 65557); i >= min; i--) {
    if (dv.getUint32(i, true) === SIG_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('zip 파일이 아니거나 망가졌어요.');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  if (count === 0xffff || p === 0xffffffff) throw new Error('너무 큰 zip(4GB 넘음)은 아직 풀 수 없어요.');

  const out = [];
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== SIG_CEN) break;
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const compSize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const cmtLen = dv.getUint16(p + 32, true);
    const locOff = dv.getUint32(p + 42, true);
    const name = decodeName(u8.subarray(p + 46, p + 46 + nameLen), flags);
    p += 46 + nameLen + extraLen + cmtLen;
    if (name.endsWith('/') || name.endsWith('\\')) continue;
    if (flags & 0x1) throw new Error('암호가 걸린 zip은 아직 풀 수 없어요.');
    if (dv.getUint32(locOff, true) !== SIG_LOC) continue;
    const start = locOff + 30 + dv.getUint16(locOff + 26, true) + dv.getUint16(locOff + 28, true);
    const raw = u8.subarray(start, start + compSize);
    let data;
    if (method === 0) data = raw.slice();
    else if (method === 8) data = await inflateRaw(raw);
    else throw new Error(`${name}: 이 압축 방식(${method})은 아직 풀 수 없어요.`);
    out.push({ name, data });
    if (onEach) onEach(out.length, count);
  }
  return out;
}
