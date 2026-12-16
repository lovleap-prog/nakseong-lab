// 파일 도구의 메뉴 칸과 그 안의 할 일 목록.
//
// 칸(card) 하나에 할 일(act)이 여럿 있다. 예) 'PDF 편집' 칸 → 합치기 · 쪽 고르기 · 나누기 …
// act.kinds: 받는 파일 종류(util.js 의 kindOf 글자들). '*' 는 아무 파일.
// act.status: ready(지금 됨) · soon(웹에서 곧 됨, 2단계) · pc(PC 도우미가 있어야 됨, 3단계)
// act.opts: 화면에 그릴 선택 칸. run 은 ops.js 의 RUN[act.id].

const PAGE = { key: 'page', label: '쪽 크기', type: 'select', def: 'a4auto', choices: [
  ['a4auto', 'A4 (가로 그림은 A4를 눕혀서)'], ['a4', 'A4 세로'], ['image', '그림 크기 그대로'],
] };
const RANGE = (hint = '비우면 모든 쪽') => ({ key: 'range', label: '쪽 범위', type: 'text', placeholder: '예) 1-3, 5', hint });
const NAME = (hint) => ({ key: 'name', label: '새 파일 이름', type: 'text', placeholder: '비우면 알아서 붙여요', hint });

export const CARDS = [
  {
    id: 'pdf', name: 'PDF로', sub: '문서·그림을 PDF로', bg: '#fde4e1', fg: '#c0392b',
    icon: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    acts: [
      { id: 'img2pdf', label: '그림을 PDF로', kinds: 'i', status: 'ready', opts: [
        { key: 'join', label: '만드는 방법', type: 'select', def: 'one', choices: [['one', '모두 한 PDF로 (고른 차례대로)'], ['each', '그림마다 따로']] },
        PAGE, NAME(),
      ] },
      { id: 'doc2pdf', label: '한글·워드·엑셀을 PDF로', kinds: 'hwx', status: 'pc' },
    ],
  },
  {
    id: 'img', name: '그림으로', sub: '쪽마다 그림 파일', bg: '#e3ecfd', fg: '#2563eb',
    icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
    acts: [
      { id: 'pdf2img', label: 'PDF 쪽마다 그림으로', kinds: 'p', status: 'ready', opts: [
        { key: 'fmt', label: '형식', type: 'select', def: 'png', choices: [['png', 'PNG (글자가 또렷)'], ['jpg', 'JPG (용량이 작음)']] },
        { key: 'dpi', label: '선명도', type: 'select', def: '150', choices: [['100', '보통 (화면·메신저용)'], ['150', '선명 (알림장·게시용)'], ['300', '아주 선명 (인쇄용, 느림)']] },
        RANGE(),
      ] },
      { id: 'doc2img', label: '한글·워드 문서를 그림으로', kinds: 'hw', status: 'pc' },
    ],
  },
  {
    id: 'conv', name: '형식 바꾸기', sub: '워드·엑셀·PNG…', bg: '#efe7fd', fg: '#7c3aed',
    icon: '<path d="M4 8h15l-4-4M20 16H5l4 4"/>',
    acts: [
      { id: 'imgfmt', label: '그림 형식 바꾸기', kinds: 'i', status: 'ready', opts: [
        { key: 'fmt', label: '바꿀 형식', type: 'select', def: 'jpg', choices: [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']] },
      ] },
      { id: 'xlsx2csv', label: '엑셀(.xlsx)을 CSV로', kinds: 'x', status: 'ready', note: '첫 번째 시트만 바꿔요.' },
      { id: 'pdf2doc', label: 'PDF를 한글·워드로', kinds: 'p', status: 'pc' },
    ],
  },
  {
    id: 'shrink', name: '용량 줄이기', sub: '그림·PDF·문서', bg: '#ddf5ea', fg: '#15803d',
    icon: '<path d="M4 4l6 6M10 5v5H5M20 20l-6-6M14 19v-5h5"/>',
    acts: [
      { id: 'imgshrink', label: '그림 용량 줄이기', kinds: 'i', status: 'ready', opts: [
        { key: 'side', label: '긴 변 크기', type: 'select', def: '1920', choices: [
          ['0', '그대로'], ['2560', '2560 (크게)'], ['1920', '1920 (홈페이지·게시)'], ['1280', '1280 (메신저)'], ['1024', '1024'], ['800', '800 (아주 작게)'],
        ] },
        { key: 'q', label: '화질', type: 'select', def: '0.8', choices: [['0.9', '높게'], ['0.8', '보통'], ['0.65', '작게']] },
        { key: 'target', label: '한 장 최대 용량 (MB)', type: 'text', placeholder: '예) 2', hint: '적으면 이 용량 밑으로 맞춰요. 비우면 위 화질대로.' },
        { key: 'fmt', label: '형식', type: 'select', def: 'jpg', choices: [['jpg', 'JPG로'], ['keep', 'PNG는 PNG로 두기'], ['webp', 'WebP로']] },
        { key: 'rename', label: '이름 한꺼번에 바꾸기', type: 'text', placeholder: '예) 2026-12-16_운동회', hint: '적으면 「적은 이름_001」 처럼 번호를 붙여요.' },
      ] },
      { id: 'pdfshrink', label: 'PDF 용량 줄이기', kinds: 'p', status: 'ready',
        note: '쪽을 그림으로 다시 그려서 줄여요. 줄인 PDF에서는 글자를 고르거나 찾을 수 없어요.', opts: [
          { key: 'dpi', label: '선명도', type: 'select', def: '120', choices: [['96', '작게 (화면용)'], ['120', '보통'], ['150', '선명 (인쇄해도 괜찮음)']] },
          { key: 'q', label: '화질', type: 'select', def: '0.7', choices: [['0.8', '높게'], ['0.7', '보통'], ['0.55', '작게']] },
        ] },
      { id: 'docshrink', label: '한글·워드 속 사진 줄이기', kinds: 'hw', status: 'soon' },
    ],
  },
  {
    id: 'ocr', name: '글자 뽑기', sub: '그림·PDF·문서', bg: '#fdf5d3', fg: '#a16207',
    icon: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9h6M12 9v7"/>',
    acts: [
      { id: 'extract', label: 'PDF·한글·엑셀에서 글자 뽑기', kinds: 'phxt', status: 'ready',
        note: 'hwp(옛 한글)는 아직 못 읽어요. 한글에서 hwpx로 저장해 주세요.' },
      { id: 'imgocr', label: '그림·스캔 속 글자 읽기 (OCR)', kinds: 'ip', status: 'soon' },
    ],
  },
  {
    id: 'photo', name: '사진 손질', sub: '가리기·자르기·보정', bg: '#fdeadb', fg: '#c2410c',
    icon: '<path d="M4 20 15 9M17 3v3M20 7h-3M14 4l1 1M20 10l-1-1"/><path d="m13 7 4 4"/>',
    acts: [
      { id: 'photoedit', label: '자르기·돌리기·밝기', kinds: 'i', status: 'soon' },
      { id: 'blurface', label: '얼굴·이름 가리기 (개인정보)', kinds: 'i', status: 'soon' },
    ],
  },
  {
    id: 'pdfe', name: 'PDF 편집', sub: '쪽·암호·워터마크', bg: '#fde4ee', fg: '#be185d',
    icon: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h2"/>',
    acts: [
      { id: 'merge', label: '여러 PDF 합치기', kinds: 'pi', min: 2, status: 'ready',
        note: '아래 파일 목록의 차례대로 합쳐요. 그림도 한 쪽으로 넣어요.', opts: [NAME()] },
      { id: 'pick', label: '쪽 고르기·빼기', kinds: 'p', status: 'ready', opts: [
        { key: 'mode', label: '어떻게', type: 'select', def: 'keep', choices: [['keep', '적은 쪽만 남기기'], ['drop', '적은 쪽 빼기']] },
        RANGE('예) 1-3, 5 처럼 적어요'),
      ] },
      { id: 'split', label: '나누기', kinds: 'p', status: 'ready', opts: [
        { key: 'per', label: '몇 쪽씩', type: 'select', def: '1', choices: [['1', '한 쪽씩'], ['2', '2쪽씩'], ['4', '4쪽씩'], ['10', '10쪽씩']] },
      ] },
      { id: 'rotate', label: '쪽 돌리기', kinds: 'p', status: 'ready', opts: [
        { key: 'angle', label: '방향', type: 'select', def: '90', choices: [['90', '오른쪽으로 90°'], ['270', '왼쪽으로 90°'], ['180', '거꾸로 180°']] },
        RANGE(),
      ] },
      { id: 'watermark', label: '워터마크 넣기', kinds: 'p', status: 'ready', opts: [
        { key: 'text', label: '넣을 글자', type: 'text', def: '복사 금지', placeholder: '예) 복사 금지' },
        { key: 'dir', label: '방향', type: 'select', def: 'diag', choices: [['diag', '비스듬히'], ['flat', '가로로']] },
        { key: 'opacity', label: '진하기', type: 'select', def: '0.2', choices: [['0.12', '아주 옅게'], ['0.2', '옅게'], ['0.35', '보통']] },
        { key: 'color', label: '색', type: 'select', def: '#888888', choices: [['#888888', '회색'], ['#c62828', '빨강'], ['#1f5eff', '파랑']] },
      ] },
      { id: 'lock', label: '암호 걸기', kinds: 'p', status: 'soon' },
      { id: 'perstudent', label: '학생별로 나누기 (명렬표로 이름 붙이기)', kinds: 'p', status: 'soon' },
    ],
  },
  {
    id: 'av', name: '영상·소리', sub: '변환·편집·줄이기', bg: '#daf3ef', fg: '#0f766e',
    icon: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
    acts: [
      { id: 'avconv', label: '영상·소리 바꾸기·자르기·줄이기', kinds: 'v', status: 'soon',
        note: '웹에서도 되지만 느려요. 큰 영상은 PC 도우미가 훨씬 빨라요.' },
    ],
  },
  {
    id: 'screen', name: '화면 캡처·녹화', sub: '화면을 그림·영상으로', bg: '#e5e8fd', fg: '#4338ca',
    icon: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/><circle cx="12" cy="10" r="2"/>',
    acts: [{ id: 'capture', label: '화면 캡처·녹화', kinds: '', status: 'pc' }],
  },
  {
    id: 'arc', name: '압축', sub: '묶기·풀기', bg: '#ebf5dc', fg: '#4d7c0f',
    icon: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>',
    acts: [
      { id: 'pack', label: '하나로 묶기 (zip)', kinds: '*', status: 'ready', opts: [NAME()] },
      { id: 'unpack', label: 'zip 풀기', kinds: 'a', status: 'ready', note: '한글 이름이 깨진 zip도 바로 풀어요.' },
      { id: 'unpack2', label: '알집·7z·rar 풀기', kinds: 'r', status: 'soon' },
    ],
  },
  {
    id: 'ai', name: 'AI로', sub: '요약·번역·문제', bg: '#dcf2f8', fg: '#0e7490',
    icon: '<path d="M11 3l1.8 5.2L18 10l-5.2 1.8L11 17l-1.8-5.2L4 10l5.2-1.8zM19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8z"/>',
    acts: [
      { id: 'aisum', label: '요약·번역(가정통신문 다국어)·문제 만들기', kinds: 'phxti', status: 'soon',
        note: 'AI 연결 설정을 먼저 만들어요. 기본은 「쓰지 않음」이라 문서를 밖으로 보내지 않아요.' },
    ],
  },
];

export const STATUS = {
  ready: '',
  soon: '준비 중 · 2단계',
  pc: 'PC 도우미 필요 · 3단계',
};

export const STATUS_HELP = {
  soon: '웹에서 할 수 있지만 아직 만들지 않았어요. 2단계에서 붙여요.',
  pc: '웹 브라우저만으로는 할 수 없어요. PC에 까는 「바꿈 도우미」가 있어야 해요 (3단계).',
};

export const BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c]));

/** 고른 파일들에 이 할 일을 쓸 수 있나 */
export function actFits(act, kinds, count) {
  if (!count) return false;
  if (act.min && count < act.min) return false;
  if (act.kinds === '*') return true;
  if (!act.kinds) return false;
  return kinds.every((k) => act.kinds.includes(k));
}

/** 이 칸이 고른 파일들에 맞나. 파일이 없으면 모든 칸을 보여 준다. */
export function cardFits(card, kinds, count) {
  if (!count) return true;
  return card.acts.some((a) => a.kinds !== '*' && actFits(a, kinds, count))
    // '묶기' 만 맞는 칸(압축)은 파일이 여럿일 때만 앞에 세운다.
    || (card.id === 'arc' && count > 1);
}
