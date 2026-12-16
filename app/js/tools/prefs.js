// 파일 도구 메뉴 칸의 차례와 켜고 끄기. 이 컴퓨터(브라우저)에만 남는다.
import { CARDS } from './catalog.js';

const KEY = 'lab.tools.menu';

export function loadMenu() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { saved = {}; }
  const ids = CARDS.map((c) => c.id);
  // 저장된 차례에서 없어진 칸은 빼고, 새로 생긴 칸은 뒤에 붙인다.
  const order = (Array.isArray(saved.order) ? saved.order : []).filter((id) => ids.includes(id));
  for (const id of ids) if (!order.includes(id)) order.push(id);
  return { order, off: saved.off && typeof saved.off === 'object' ? saved.off : {} };
}

export function saveMenu(m) {
  try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* 저장 불가: 이번만 적용 */ }
}

export function resetMenu() {
  try { localStorage.removeItem(KEY); } catch { /* 무시 */ }
}
