// 파일 도구 탭 ('바꿈') — 파일을 끌어 놓고, 할 일을 고르고, 결과를 받는다.
//
// 모든 일은 이 브라우저 안에서만 한다. 학교 서버(Firebase)에도 어디에도 올리지 않는다.
//
// 앱은 자료가 바뀔 때마다 화면 전체를 새로 그린다(main.js). 그래서 고른 파일·진행 상황·결과는
// 이 모듈의 S 에 두고, 그리기는 S 를 보고 매번 새로 한다. 진행 막대만은 다시 그리지 않고
// 그 자리의 글과 너비만 바꾼다(한 쪽 그릴 때마다 화면 전체를 새로 그리면 깜빡인다).
import { h, openModal, toast, download, copyText } from '../lib/dom.js';
import { zip } from '../lib/zip.js';
import { CARDS, BY_ID, STATUS, STATUS_HELP, actFits, cardFits, statusOf } from '../tools/catalog.js';
import { HELPER, HELPER_DOWNLOAD, checkHelper } from '../tools/helper.js';
import { RUN } from '../tools/ops.js';
import { kindOf, KIND_LABEL, fmtSize, todayStamp, baseOf, extOf } from '../tools/util.js';
import { loadMenu, saveMenu, resetMenu } from '../tools/prefs.js';
import { ICON } from '../tools/icons.js';

const S = {
  files: [],          // [{ id, file, kind }]
  card: null,         // 고른 칸 id
  act: null,          // 고른 할 일 id
  opts: {},           // act id → { key: value }
  running: false,
  prog: { text: '', frac: 0 },
  result: null,       // { title, outputs, text, note }
  error: '',
  over: false,        // 파일을 끌고 들어와 있는 중
};
let seq = 0;
let CTX = null;
const refresh = () => CTX && CTX.refresh();

// 아이콘은 Phosphor duotone(256 격자). 칸마다 hue 한 가지로 타일과 아이콘 색을 함께 낸다(CSS 의 --hue).
const svg = (paths, cls = '') => h('span', { class: `ft-ico ${cls}`, 'aria-hidden': 'true',
  html: `<svg viewBox="0 0 256 256" fill="currentColor">${paths}</svg>` });
const tile = (c, small) => h('span', { class: `ft-tile${small ? ' sm' : ''}`, style: { '--hue': c.hue } }, svg(c.icon));

const kindsNow = () => [...new Set(S.files.map((f) => f.kind))];
const kindsText = (ks) => (ks === '*' ? '아무 파일' : [...new Set([...ks].map((k) => KIND_LABEL[k]))].join('·'));

function addFiles(list) {
  const arr = [...(list || [])].filter((f) => f && f.size !== undefined);
  if (!arr.length) return;
  for (const file of arr) S.files.push({ id: ++seq, file, kind: kindOf(file) });
  S.result = null; S.error = '';
  fixChoice();
  refresh();
}

/** 파일이 바뀌면 고른 칸·할 일이 여전히 맞는지 보고, 안 맞으면 맞는 것으로 옮긴다. */
function fixChoice() {
  const ks = kindsNow(); const n = S.files.length;
  const card = S.card && BY_ID[S.card];
  if (card) {
    const cur = card.acts.find((a) => a.id === S.act);
    if (!cur || (n && !actFits(cur, ks, n))) S.act = bestAct(card, ks, n).id;
  }
}

function pickCard(id) {
  S.card = S.card === id ? null : id;
  const card = S.card && BY_ID[S.card];
  if (card) S.act = bestAct(card, kindsNow(), S.files.length).id;
  S.result = null; S.error = '';
  refresh();
  if (S.card) setTimeout(() => document.getElementById('ft-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 30);
}

/**
 * 칸을 열 때 먼저 고를 할 일: 파일에 맞고 지금 되는 것 → 파일에 맞는 것(언제 되는지 안내가 보이게)
 * → 지금 되는 것 → 첫 번째.
 */
function bestAct(card, ks, n) {
  const ok = (a) => statusOf(a) === 'ready';
  return card.acts.find((a) => ok(a) && actFits(a, ks, n))
    || (n ? card.acts.find((a) => actFits(a, ks, n)) : null)
    || card.acts.find(ok) || card.acts[0];
}

function optsFor(act) {
  if (!S.opts[act.id]) {
    S.opts[act.id] = Object.fromEntries((act.opts || []).map((o) => [o.key, o.def ?? '']));
  }
  return S.opts[act.id];
}

function setProg(text, frac) {
  S.prog = { text, frac };
  const el = document.getElementById('ft-prog');
  if (!el) return;
  el.querySelector('.ft-prog-text').textContent = text;
  el.querySelector('.ft-prog-bar i').style.width = `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%`;
}

async function run(card, act) {
  if (S.running) return;
  S.running = true; S.error = ''; S.result = null; S.prog = { text: '준비하는 중', frac: 0 };
  refresh();
  const t0 = performance.now();
  try {
    const res = await RUN[act.id](S.files.map((f) => f.file), { ...optsFor(act) }, setProg);
    S.result = { title: `${card.name} · ${act.label}`, shrink: card.id === 'shrink', ...res, secs: (performance.now() - t0) / 1000 };
  } catch (e) {
    // 쪽 범위를 잘못 적은 것 같은 '알려 줄 일' 이 대부분이라 경고로만 남긴다.
    console.warn(e);
    S.error = (e && e.message) || String(e);
  } finally {
    S.running = false;
    refresh();
    setTimeout(() => document.getElementById('ft-result')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 30);
  }
}

// ── 결과 받기 ─────────────────────────────────────────

async function downloadAll(outputs) {
  const entries = outputs.map((o) => ({ name: o.path || o.name, o }));
  const seen = new Map();
  const files = [];
  for (const e of entries) {
    let name = e.name;
    const c = seen.get(name) || 0;
    seen.set(name, c + 1);
    if (c) name = `${baseOf(name)} (${c + 1})${extOf(name) ? '.' + extOf(name) : ''}`;
    files.push({ name, data: new Uint8Array(await e.o.blob.arrayBuffer()), store: true });
  }
  download(`결과_${todayStamp()}.zip`, await zip(files));
}

/** 크롬·엣지는 폴더를 골라 한꺼번에 저장할 수 있다. 같은 이름이 있으면 (2) 를 붙인다. */
async function saveToFolder(outputs) {
  let dir;
  try { dir = await window.showDirectoryPicker({ mode: 'readwrite' }); } catch { return; }
  let n = 0;
  for (const o of outputs) {
    const parts = (o.path || o.name).split(/[\\/]/).filter((p) => p && p !== '.' && p !== '..');
    let d = dir;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
    const file = parts[parts.length - 1];
    let name = file; let k = 1;
    for (;;) {
      try { await d.getFileHandle(name); } catch { break; }
      k += 1; name = `${baseOf(file)} (${k})${extOf(file) ? '.' + extOf(file) : ''}`;
    }
    const fh = await d.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(o.blob); await w.close();
    n += 1;
  }
  toast(`${n}개를 '${dir.name}' 폴더에 저장했어요.`, 'ok');
}

// ── 메뉴 칸 고르기 ────────────────────────────────────

function openMenuSettings() {
  const body = h('div', { class: 'ft-menu-set' });
  const draw = () => {
    const m = loadMenu();
    body.replaceChildren(
      h('p', { class: 'muted' }, '끈 칸은 메뉴에 나오지 않아요. 화살표로 차례를 바꿀 수 있어요. 이 컴퓨터에만 저장돼요.'),
      h('ul', { class: 'ft-menu-list' }, ...m.order.map((id, i) => {
        const c = BY_ID[id];
        const on = !m.off[id];
        const move = (d) => {
          const j = i + d;
          [m.order[i], m.order[j]] = [m.order[j], m.order[i]];
          saveMenu(m); draw();
          body.querySelector(`[data-id="${id}"] .ft-mv[data-d="${d}"]:not(:disabled)`)?.focus();
        };
        return h('li', { class: on ? '' : 'off', dataset: { id } },
          tile(c),
          h('span', { class: 'ft-menu-txt' }, h('b', {}, c.name), h('span', {}, c.sub)),
          h('button', { class: 'ft-mv', dataset: { d: '-1' }, disabled: i === 0, 'aria-label': `${c.name} 위로`, onClick: () => move(-1) }, '⌃'),
          h('button', { class: 'ft-mv', dataset: { d: '1' }, disabled: i === m.order.length - 1, 'aria-label': `${c.name} 아래로`, onClick: () => move(1) }, '⌄'),
          h('label', { class: 'ft-sw' },
            h('input', { type: 'checkbox', checked: on, 'aria-label': `${c.name} 켜기`,
              onChange: (e) => { if (e.target.checked) delete m.off[id]; else m.off[id] = true; saveMenu(m); draw(); } }),
            h('span', {})));
      })));
  };
  draw();
  openModal('메뉴 칸 고르기', body, [
    { label: '처음대로', onClick: () => { resetMenu(); draw(); } },
    { label: '다 됐어요', class: 'btn-primary', onClick: (close) => { close(); refresh(); } },
  ]);
}

// ── 그리기 ────────────────────────────────────────────

export function renderTools(ctx) {
  CTX = ctx;
  // 전에 연결해 본 도우미가 있으면 조용히 켜져 있는지 본다(처음엔 묻지 않는다 — helper.js).
  if (HELPER.known && HELPER.state === 'idle') checkHelper({ quiet: true }).then(() => { fixChoice(); refresh(); });
  const n = S.files.length;
  const ks = kindsNow();
  const menu = loadMenu();
  const cards = menu.order.map((id) => BY_ID[id]).filter((c) => c && !menu.off[c.id]);
  const shown = cards.filter((c) => cardFits(c, ks, n));
  const card = S.card && BY_ID[S.card];

  const root = h('div', {
    class: 'view ft',
    // 끌어 놓은 파일을 브라우저가 열어 버리지 않게 화면 어디에 놓아도 받는다.
    onDragover: (e) => {
      if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
      e.preventDefault();
      if (!S.over) { S.over = true; document.querySelector('.ft-drop')?.classList.add('over'); }
    },
    onDragleave: (e) => {
      if (e.relatedTarget && root.contains(e.relatedTarget)) return;
      S.over = false; document.querySelector('.ft-drop')?.classList.remove('over');
    },
    onDrop: (e) => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      S.over = false;
      addFiles(e.dataTransfer.files);
    },
  },
  head(),
  dropZone(n),
  n ? fileList() : null,
  h('section', { class: 'sec' },
    h('div', { class: 'sec-head' },
      h('h3', {}, n ? '이 파일로 할 수 있는 것' : '할 수 있는 것'),
      n && shown.length < cards.length ? h('span', { class: 'muted small' }, `맞지 않는 ${cards.length - shown.length}칸은 숨겼어요`) : null),
    shown.length
      ? h('div', { class: 'ft-cards' }, ...shown.map((c) => cardButton(c, ks, n)))
      : h('div', { class: 'empty' }, '이 파일에 맞는 칸이 없어요. [메뉴 칸 고르기] 에서 꺼 둔 칸을 켜 보세요.')),
  card ? panel(card, ks, n) : null,
  S.error || S.result ? resultBox() : null);
  return root;
}

function head() {
  return h('section', { class: 'sec ft-head' },
    h('div', {},
      h('h2', {}, '파일 도구'),
      h('p', { class: 'muted' },
        h('b', {}, '파일은 이 컴퓨터 안에서만 바꿔요.'),
        ' 학교 서버나 다른 곳으로 올리지 않아요. 원본도 그대로 두고 새 파일을 만들어요.')),
    h('div', { class: 'ft-head-side' },
      HELPER.known ? helperChip() : null,
      h('button', { class: 'btn', onClick: openMenuSettings }, '메뉴 칸 고르기')));
}

async function connectHelper() {
  const p = checkHelper();
  refresh();
  await p;
  fixChoice();
  refresh();
  if (HELPER.state === 'on') toast(HELPER.info?.hwp ? 'PC 도우미와 연결됐어요.' : 'PC 도우미와 연결됐어요. 그런데 이 PC에서 한글을 찾지 못했대요.');
}

function helperChip() {
  const st = HELPER.state;
  const text = st === 'on' ? (HELPER.info?.hwp ? 'PC 도우미 연결됨' : 'PC 도우미 · 한글 없음')
    : st === 'checking' ? 'PC 도우미 확인 중' : 'PC 도우미 꺼짐';
  return h('button', {
    class: `ft-hchip ${st === 'on' && !HELPER.info?.hwp ? 'warn' : st}`,
    title: st === 'on' ? `바꿈 PC 도우미 v${HELPER.info?.version || ''}` : '눌러서 다시 연결',
    disabled: st === 'checking' || st === 'on',
    onClick: connectHelper,
  }, h('i', { 'aria-hidden': 'true' }), text);
}

/** 도우미가 해야 하는 일을 골랐는데 아직 연결되지 않았을 때 */
function helperBox() {
  const st = HELPER.state;
  const [title, text] = st === 'checking'
    ? ['PC 도우미에 연결하는 중…', '크롬이 「이 기기의 다른 앱·기기에 접근」을 허용할지 물으면 [허용]을 눌러 주세요.']
    : st === 'off'
      ? ['PC 도우미를 찾지 못했어요', '도우미가 켜져 있는지 화면 오른쪽 아래 알림 영역(시계 옆)을 확인해 주세요. 처음이라면 먼저 받아서 깔아 주세요.']
      : ['이 일은 PC 도우미가 해요', '처음 한 번만 「바꿈 PC 도우미」를 받아 깔고 [연결하기]를 눌러 주세요. 한글(한컴오피스)이 깔린 Windows PC에서 돼요.'];
  return h('div', { class: `ft-helper ${st}` },
    h('div', {}, h('b', {}, title), h('span', { class: 'muted small' }, text)),
    h('div', { class: 'ft-helper-btns' },
      h('a', { class: 'btn', href: HELPER_DOWNLOAD, rel: 'noopener' }, 'PC 도우미 받기'),
      h('button', { class: 'btn btn-primary', disabled: st === 'checking', onClick: connectHelper },
        st === 'off' ? '다시 연결하기' : '설치했어요 · 연결하기')));
}

function dropZone(n) {
  const input = h('input', {
    type: 'file', multiple: true, class: 'ft-input',
    onChange: (e) => { addFiles(e.target.files); e.target.value = ''; },
  });
  return h('label', { class: `ft-drop${n ? ' small' : ''}${S.over ? ' over' : ''}` },
    input,
    svg(ICON.drop, 'big'),
    h('span', {},
      h('b', {}, n ? '파일 더 넣기' : '파일을 여기에 끌어 놓으세요'),
      h('span', { class: 'muted' }, n ? ' — 끌어 놓거나 눌러서 고르기' : '또는 눌러서 고르세요. 여러 개를 한꺼번에 넣어도 돼요.')));
}

function fileList() {
  const total = S.files.reduce((s, f) => s + f.file.size, 0);
  const move = (i, d) => {
    const j = i + d;
    [S.files[i], S.files[j]] = [S.files[j], S.files[i]];
    refresh();
  };
  return h('section', { class: 'sec' },
    h('div', { class: 'sec-head' },
      h('h3', {}, `고른 파일 ${S.files.length}개 · ${fmtSize(total)}`),
      h('button', { class: 'btn btn-sm', disabled: S.running, onClick: () => { S.files = []; S.result = null; S.error = ''; refresh(); } }, '모두 빼기')),
    h('ol', { class: 'ft-files' }, ...S.files.map((f, i) => h('li', {},
      h('span', { class: `ft-kind k-${f.kind}` }, KIND_LABEL[f.kind]),
      h('span', { class: 'ft-fname', title: f.file.name }, f.file.name),
      h('span', { class: 'muted small nowrap' }, fmtSize(f.file.size)),
      h('span', { class: 'ft-fbtns' },
        h('button', { class: 'icon-btn', title: '위로', 'aria-label': `${f.file.name} 위로`, disabled: i === 0 || S.running, onClick: () => move(i, -1) }, '↑'),
        h('button', { class: 'icon-btn', title: '아래로', 'aria-label': `${f.file.name} 아래로`, disabled: i === S.files.length - 1 || S.running, onClick: () => move(i, 1) }, '↓'),
        h('button', { class: 'icon-btn danger', title: '빼기', 'aria-label': `${f.file.name} 빼기`, disabled: S.running,
          onClick: () => { S.files.splice(i, 1); fixChoice(); refresh(); } }, '✕'))))),
    S.files.length > 1 ? h('p', { class: 'muted small' }, 'PDF로 묶거나 합칠 때는 이 차례대로 들어가요.') : null);
}

function cardButton(c, ks, n) {
  const fitting = c.acts.filter((a) => !n || actFits(a, ks, n));
  const ready = fitting.some((a) => statusOf(a) === 'ready');
  // 지금 안 되는 칸은 언제 되는지 붙인다. 웹에서 곧 되는 것이 하나라도 있으면 '준비 중'.
  const badge = ready ? '' : (fitting.some((a) => statusOf(a) === 'soon') ? '준비 중' : 'PC 도우미');
  return h('button', {
    class: `ft-card${S.card === c.id ? ' on' : ''}${ready ? '' : ' later'}`,
    'aria-pressed': String(S.card === c.id),
    onClick: () => pickCard(c.id),
  },
  tile(c),
  h('span', { class: 'ft-card-txt' }, h('b', {}, c.name), h('span', {}, c.sub),
    badge ? h('small', { class: 'ft-badge' }, badge) : null));
}

function panel(card, ks, n) {
  const act = card.acts.find((a) => a.id === S.act) || card.acts[0];
  const fits = actFits(act, ks, n);
  const opts = optsFor(act);

  const st = statusOf(act);
  let why = '';
  if (st !== 'ready') why = STATUS_HELP[st];
  else if (!n) why = `먼저 ${kindsText(act.kinds)} 파일을 넣어 주세요.`;
  else if (act.min && n < act.min) why = `파일이 ${act.min}개 이상 있어야 해요.`;
  else if (!fits) why = `${kindsText(act.kinds)} 파일만 할 수 있어요. 맞지 않는 파일을 빼 주세요.`;

  return h('section', { class: 'sec ft-panel', id: 'ft-panel' },
    h('div', { class: 'sec-head' },
      h('h3', { class: 'ft-panel-title' }, tile(card, true), card.name),
      h('button', { class: 'icon-btn', title: '닫기', onClick: () => pickCard(card.id) }, '✕')),
    h('div', { class: 'ft-acts', role: 'radiogroup', 'aria-label': `${card.name} 할 일` },
      ...card.acts.map((a) => {
        const ok = statusOf(a) === 'ready';
        return h('button', {
          class: `ft-act${a.id === act.id ? ' on' : ''}${ok ? '' : ' later'}`,
          role: 'radio', 'aria-checked': String(a.id === act.id),
          onClick: () => { S.act = a.id; S.result = null; S.error = ''; refresh(); },
        }, a.label, ok ? null : h('small', {}, STATUS[statusOf(a)]));
      })),
    act.note ? h('p', { class: 'note' }, act.note) : null,
    st === 'ready' && (act.opts || []).length
      ? h('div', { class: 'form-grid ft-opts' }, ...(act.opts || []).map((o) => optField(o, opts)))
      : null,
    st === 'pc' ? helperBox() : why ? h('p', { class: `ft-why${st !== 'ready' ? ' later' : ''}` }, why) : null,
    S.running
      ? h('div', { class: 'ft-prog', id: 'ft-prog', role: 'status' },
        h('span', { class: 'ft-prog-text' }, S.prog.text),
        h('span', { class: 'ft-prog-bar' }, h('i', { style: { width: `${Math.round(S.prog.frac * 100)}%` } })))
      : h('div', { class: 'ft-run-row' },
        h('button', {
          class: 'btn btn-primary ft-run', disabled: !!why,
          onClick: () => run(card, act),
        }, n > 1 ? `${n}개 ${act.label}` : act.label)));
}

function optField(o, opts) {
  const id = `ft-o-${o.key}`;
  const set = (v) => { opts[o.key] = v; };
  const input = o.type === 'select'
    ? h('select', { class: 'input', id, onChange: (e) => set(e.target.value) },
      ...o.choices.map(([v, l]) => h('option', { value: v, selected: String(opts[o.key]) === v }, l)))
    : h('input', { class: 'input', id, value: opts[o.key] ?? '', placeholder: o.placeholder || '', onInput: (e) => set(e.target.value) });
  return h('label', { class: 'field', for: id },
    h('span', { class: 'field-label' }, o.label), input,
    o.hint ? h('span', { class: 'field-hint' }, o.hint) : null);
}

function resultBox() {
  if (S.error && !S.result?.outputs?.length) {
    return h('section', { class: 'sec ft-result err', id: 'ft-result', role: 'alert' },
      h('h3', {}, '하지 못했어요'),
      h('p', {}, S.error));
  }
  const r = S.result;
  const outs = r.outputs || [];
  if (!outs.length && r.text === undefined) {
    // 실패는 아니다. 예) 이미 충분히 작은 PDF 를 줄이라고 했을 때.
    return h('section', { class: 'sec ft-result none', id: 'ft-result', role: 'status' },
      h('h3', {}, '바꿀 것이 없었어요'),
      h('p', { style: { whiteSpace: 'pre-line' } }, r.note || '만들어진 파일이 없어요.'));
  }
  const totalFrom = outs.reduce((s, o) => s + (o.from || 0), 0);
  const totalTo = outs.reduce((s, o) => s + o.blob.size, 0);
  const canFolder = typeof window.showDirectoryPicker === 'function';

  return h('section', { class: 'sec ft-result', id: 'ft-result' },
    h('div', { class: 'sec-head' },
      h('h3', {}, `다 됐어요 · ${r.title}`),
      h('span', { class: 'muted small' }, `${outs.length ? `${outs.length}개 · ` : ''}${r.secs.toFixed(1)}초`)),
    // 크기 줄이기일 때만 얼마나 줄었는지 보여 준다(형식 바꾸기의 크기 차이는 뜻이 없다).
    r.shrink && totalFrom && totalTo < totalFrom
      ? h('p', { class: 'ft-saved' }, `${fmtSize(totalFrom)} → ${fmtSize(totalTo)} `, h('b', {}, `${Math.round((1 - totalTo / totalFrom) * 100)}% 줄었어요`))
      : null,
    r.note ? h('p', { class: 'note', style: { whiteSpace: 'pre-line' } }, r.note) : null,
    r.text !== undefined ? textResult(r.text) : null,
    outs.length > 1 ? h('div', { class: 'ft-all' },
      canFolder ? h('button', { class: 'btn btn-primary', onClick: () => saveToFolder(outs).catch((e) => toast(e.message, 'warn')) }, '폴더 골라 모두 저장') : null,
      h('button', { class: `btn${canFolder ? '' : ' btn-primary'}`, onClick: () => downloadAll(outs).catch((e) => toast(e.message, 'warn')) }, '모두 zip 하나로 받기')) : null,
    outs.length ? h('ul', { class: 'ft-outs' }, ...outs.slice(0, 300).map((o) => h('li', {},
      h('span', { class: 'ft-fname', title: o.path || o.name }, o.path || o.name),
      h('span', { class: 'muted small nowrap' },
        o.from && !o.same ? `${fmtSize(o.from)} → ${fmtSize(o.blob.size)}` : fmtSize(o.blob.size)),
      h('button', { class: `btn btn-sm${outs.length === 1 ? ' btn-primary' : ''}`, onClick: () => download(o.name, o.blob) }, '받기')))) : null,
    outs.length > 300 ? h('p', { class: 'muted small' }, `나머지 ${outs.length - 300}개는 [모두 받기] 로 받으세요.`) : null);
}

function textResult(text) {
  if (!text) return h('div', { class: 'empty' }, '뽑을 글자가 없었어요.');
  return h('div', { class: 'ft-text' },
    h('textarea', { class: 'input', rows: 12, readonly: true, 'aria-label': '뽑은 글자' }, text),
    h('div', { class: 'row gap' },
      h('button', { class: 'btn btn-primary', onClick: async () => toast((await copyText(text)) ? '복사했어요.' : '복사하지 못했어요.', 'ok') }, '모두 복사'),
      h('span', { class: 'muted small' }, `${text.length.toLocaleString()}자`)));
}

export { CARDS };
