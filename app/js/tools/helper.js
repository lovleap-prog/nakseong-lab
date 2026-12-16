// PC 도우미('바꿈 PC 도우미')와 이야기하기.
//
// 도우미는 선생님 PC 안에서만 열리는 통로(127.0.0.1:41731)로 기다린다. 이 앱이 거기에 파일을 넘기면
// 도우미가 PC의 한글로 바꿔 돌려준다. 파일은 PC 밖으로 나가지 않는다.
//
// 처음 연결할 때 크롬이 "이 사이트가 이 기기의 다른 앱에 접근" 을 허용할지 묻는다. 그래서 도우미를
// 깔았다고 선생님이 말하기 전(=[연결하기] 를 누르기 전)에는 먼저 말을 걸지 않는다. 한 번 연결되면
// 기억해 두고, 다음부터는 파일 도구를 열 때 조용히 확인한다.
import { extOf, baseOf } from './util.js';

const BASE = 'http://127.0.0.1:41731';
const KEY = 'lab.helper.known';

export const HELPER_DOWNLOAD = 'https://github.com/lovleap-prog/nakseong-lab/releases/latest/download/bakkum-helper-setup.exe';

/** state: idle(아직 안 물어봄) · checking · on · off */
export const HELPER = {
  state: 'idle',
  info: null,
  known: (() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })(),
};

/** 도우미가 켜져 있는지 본다. quiet: 이미 연결해 본 적 있을 때의 조용한 확인(짧게 기다림). */
export async function checkHelper({ quiet = false } = {}) {
  HELPER.state = 'checking';
  try {
    // 처음엔 크롬이 허락을 묻는 동안 기다려야 하므로 넉넉히 기다린다.
    const r = await fetch(`${BASE}/ping`, { signal: AbortSignal.timeout(quiet ? 2500 : 60000), cache: 'no-store' });
    const j = await r.json();
    if (j.app !== 'bakkum-helper') throw new Error('not helper');
    HELPER.state = 'on';
    HELPER.info = j;
    HELPER.known = true;
    try { localStorage.setItem(KEY, '1'); } catch { /* 사생활 보호 모드 */ }
  } catch {
    HELPER.state = 'off';
    HELPER.info = null;
  }
  return HELPER.state === 'on';
}

/** 도우미에게 파일 하나를 넘겨 to(hwp·hwpx·pdf) 로 바꿔 받는다. */
export async function helperConvert(file, to) {
  const from = extOf(file.name);
  let r;
  try {
    r = await fetch(`${BASE}/hwp/convert?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {
      method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream' }, cache: 'no-store',
    });
  } catch {
    HELPER.state = 'off';
    throw new Error('PC 도우미와 연결이 끊겼어요. 화면 오른쪽 아래 알림 영역에 도우미가 켜져 있는지 확인해 주세요.');
  }
  if (!r.ok) {
    let msg = '';
    try { msg = (await r.json()).error; } catch { /* 글이 아님 */ }
    throw new Error(`${file.name}: ${msg || 'PC 도우미가 바꾸지 못했어요.'}`);
  }
  return r.blob();
}

/** 여러 파일을 차례로 바꾼다(한글은 한 번에 하나씩). */
export async function convertEach(files, to, prog, accept) {
  const outputs = [];
  for (const [i, f] of files.entries()) {
    if (!accept.includes(extOf(f.name))) throw new Error(`${f.name}: ${accept.join('·')} 파일만 바꿀 수 있어요.`);
    prog(`${f.name} — 한글이 바꾸는 중 (${i + 1}/${files.length})`, i / files.length);
    const blob = await helperConvert(f, to);
    outputs.push({ name: `${baseOf(f.name)}.${to}`, blob, from: f.size });
  }
  prog('다 됐어요', 1);
  return outputs;
}
