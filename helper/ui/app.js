// 도우미 창. 상태를 보여 주고, 같이 켜기·끝내기를 맡는다.
const { invoke } = window.__TAURI__.core;
const $ = (id) => document.getElementById(id);

function row(id, cls, text) {
  $(id).querySelector('.dot').className = `dot ${cls}`;
  $(id).querySelector('small').textContent = text;
}

async function refresh() {
  try {
    const s = await invoke('status');
    $('ver').textContent = `v${s.version}`;
    if (s.server && 'Err' in s.server) row('row-server', 'bad', s.server.Err);
    else row('row-server', 'ok', '준비됐어요. 학교 앱에서 연결하면 돼요.');
    row('row-hwp', s.hwp ? 'ok' : 'warn', s.hwp
      ? '찾았어요. hwp ↔ hwpx, PDF로 바꿀 수 있어요.'
      : '찾지 못했어요. 한글(한컴오피스)이 깔려 있어야 바꿀 수 있어요.');
    $('auto').checked = !!s.autostart;
  } catch (e) {
    row('row-server', 'bad', String(e));
  }
}

$('auto').addEventListener('change', async (e) => {
  try { e.target.checked = await invoke('set_autostart', { on: e.target.checked }); } catch (err) { alert(err); refresh(); }
});
$('open').addEventListener('click', () => invoke('open_app'));
$('hide').addEventListener('click', () => invoke('hide'));
$('quit').addEventListener('click', () => {
  if (confirm('도우미를 끝낼까요? 끝내면 학교 앱에서 hwp 를 바꿀 수 없어요.')) invoke('quit');
});
window.addEventListener('focus', refresh);
refresh();
