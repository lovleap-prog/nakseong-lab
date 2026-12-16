// 파일 도구의 메뉴 칸과 그 안의 할 일 목록.
//
// 칸(card) 하나에 할 일(act)이 여럿 있다. 예) 'PDF 편집' 칸 → 합치기 · 쪽 고르기 · 나누기 …
// act.kinds: 받는 파일 종류(util.js 의 kindOf 글자들). '*' 는 아무 파일.
// act.status: ready(지금 됨) · soon(웹에서 곧 됨, 2단계) · pc(PC 도우미가 있어야 됨)
// act.helper: PC 도우미 첫 판(0.1)이 하는 일. 도우미가 연결되면 바로 ready 로 바뀐다(statusOf).
//             helper 가 없는 pc 할 일은 도우미 다음 판에서 붙인다.
// act.opts: 화면에 그릴 선택 칸. run 은 ops.js 의 RUN[act.id].
// 칸의 hue 한 가지로 타일 바탕(옅게)과 아이콘(진하게)을 함께 낸다. 아이콘은 icons.js (Phosphor).
import { ICON } from './icons.js';
import { HELPER } from './helper.js';

const PAGE = { key: 'page', label: '쪽 크기', type: 'select', def: 'a4auto', choices: [
  ['a4auto', 'A4 (가로 그림은 A4를 눕혀서)'], ['a4', 'A4 세로'], ['image', '그림 크기 그대로'],
] };
const RANGE = (hint = '비우면 모든 쪽') => ({ key: 'range', label: '쪽 범위', type: 'text', placeholder: '예) 1-3, 5', hint });
const NAME = (hint) => ({ key: 'name', label: '새 파일 이름', type: 'text', placeholder: '비우면 알아서 붙여요', hint });

export const CARDS = [
  {
    id: 'pdf', name: 'PDF로', sub: '문서·그림을 PDF로', hue: '#e5484d', icon: ICON.pdf,
    acts: [
      { id: 'img2pdf', label: '그림을 PDF로', kinds: 'i', status: 'ready', opts: [
        { key: 'join', label: '만드는 방법', type: 'select', def: 'one', choices: [['one', '모두 한 PDF로 (고른 차례대로)'], ['each', '그림마다 따로']] },
        PAGE, NAME(),
      ] },
      { id: 'hwp2pdf', label: '한글(hwp·hwpx)을 PDF로', kinds: 'hg', status: 'pc', helper: true,
        note: 'PC 도우미가 이 PC의 한글로 PDF를 만들어요. 한글에서 인쇄한 것과 똑같이 나와요.' },
      { id: 'office2pdf', label: '워드·엑셀을 PDF로', kinds: 'wx', status: 'pc' },
    ],
  },
  {
    id: 'img', name: '그림으로', sub: '쪽마다 그림 파일', hue: '#3e63dd', icon: ICON.img,
    acts: [
      { id: 'pdf2img', label: 'PDF 쪽마다 그림으로', kinds: 'p', status: 'ready', opts: [
        { key: 'fmt', label: '형식', type: 'select', def: 'png', choices: [['png', 'PNG (글자가 또렷)'], ['jpg', 'JPG (용량이 작음)']] },
        { key: 'dpi', label: '선명도', type: 'select', def: '150', choices: [['100', '보통 (화면·메신저용)'], ['150', '선명 (알림장·게시용)'], ['300', '아주 선명 (인쇄용, 느림)']] },
        RANGE(),
      ] },
      { id: 'doc2img', label: '한글·워드 문서를 그림으로', kinds: 'hgw', status: 'pc' },
    ],
  },
  {
    id: 'conv', name: '형식 바꾸기', sub: '워드·엑셀·PNG…', hue: '#8e4ec6', icon: ICON.conv,
    acts: [
      { id: 'imgfmt', label: '그림 형식 바꾸기', kinds: 'i', status: 'ready', opts: [
        { key: 'fmt', label: '바꿀 형식', type: 'select', def: 'jpg', choices: [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']] },
      ] },
      { id: 'xlsx2csv', label: '엑셀(.xlsx)을 CSV로', kinds: 'x', status: 'ready', note: '첫 번째 시트만 바꿔요.' },
      { id: 'hwp2hwpx', label: 'hwp를 hwpx로 (여러 개 한꺼번에)', kinds: 'g', status: 'pc', helper: true,
        note: 'PC 도우미가 이 PC의 한글로 열어 hwpx 로 저장해요. 서식이 그대로예요.' },
      { id: 'hwpx2hwp', label: 'hwpx를 hwp로 (여러 개 한꺼번에)', kinds: 'h', status: 'pc', helper: true,
        note: 'hwp 만 받는 곳에 낼 때 써요. PC 도우미가 이 PC의 한글로 바꿔요.' },
      { id: 'pdf2doc', label: 'PDF를 한글·워드로', kinds: 'p', status: 'pc' },
    ],
  },
  {
    id: 'shrink', name: '용량 줄이기', sub: '그림·PDF·문서', hue: '#12a594', icon: ICON.shrink,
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
      { id: 'hwpxshrink', label: '한글(hwpx) 용량 줄이기', kinds: 'h', status: 'ready',
        note: '사진 화질은 한 점도 떨어뜨리지 않고 줄여요. 글·표·서식도 그대로예요. 사진 속 촬영 정보(위치 등)는 지워요. 휴대폰 사진이 많이 든 문서는 10~40% 정도, BMP 그림이 든 문서는 훨씬 많이 줄어요.' },
      { id: 'hwpshrink', label: '한글(hwp) 용량 줄이기', kinds: 'g', status: 'pc', helper: true,
        note: 'PC 도우미가 한글로 hwpx 로 연 뒤, 사진을 화질 그대로 줄이고 다시 hwp 로 저장해요.' },
    ],
  },
  {
    id: 'ocr', name: '글자 뽑기', sub: '그림·PDF·문서', hue: '#d18e00', icon: ICON.ocr,
    acts: [
      { id: 'extract', label: 'PDF·한글·엑셀에서 글자 뽑기', kinds: 'phxt', status: 'ready',
        note: 'hwp(옛 한글)는 아직 못 읽어요. 한글에서 hwpx로 저장해 주세요.' },
      { id: 'imgocr', label: '그림·스캔 속 글자 읽기 (OCR)', kinds: 'ip', status: 'soon' },
    ],
  },
  {
    id: 'photo', name: '사진 손질', sub: '가리기·자르기·보정', hue: '#f76b15', icon: ICON.photo,
    acts: [
      { id: 'photoedit', label: '자르기·돌리기·밝기', kinds: 'i', status: 'soon' },
      { id: 'blurface', label: '얼굴·이름 가리기 (개인정보)', kinds: 'i', status: 'soon' },
    ],
  },
  {
    id: 'pdfe', name: 'PDF 편집', sub: '쪽·암호·워터마크', hue: '#d6409f', icon: ICON.pdfe,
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
    id: 'av', name: '영상·소리', sub: '변환·편집·줄이기', hue: '#0d74ce', icon: ICON.av,
    acts: [
      { id: 'avconv', label: '영상·소리 바꾸기·자르기·줄이기', kinds: 'v', status: 'soon',
        note: '웹에서도 되지만 느려요. 큰 영상은 PC 도우미가 훨씬 빨라요.' },
    ],
  },
  {
    id: 'screen', name: '화면 캡처·녹화', sub: '화면을 그림·영상으로', hue: '#6e56cf', icon: ICON.screen,
    acts: [{ id: 'capture', label: '화면 캡처·녹화', kinds: '', status: 'pc' }],
  },
  {
    id: 'arc', name: '압축', sub: '묶기·풀기', hue: '#46a758', icon: ICON.arc,
    acts: [
      { id: 'pack', label: '하나로 묶기 (zip)', kinds: '*', status: 'ready', opts: [NAME()] },
      { id: 'unpack', label: 'zip 풀기', kinds: 'a', status: 'ready', note: '한글 이름이 깨진 zip도 바로 풀어요.' },
      { id: 'unpack2', label: '알집·7z·rar 풀기', kinds: 'r', status: 'soon' },
    ],
  },
  {
    id: 'ai', name: 'AI로', sub: '요약·번역·문제', hue: '#0894b3', icon: ICON.ai,
    acts: [
      { id: 'aisum', label: '요약·번역(가정통신문 다국어)·문제 만들기', kinds: 'phgxti', status: 'soon',
        note: 'AI 연결 설정을 먼저 만들어요. 기본은 「쓰지 않음」이라 문서를 밖으로 보내지 않아요.' },
    ],
  },
];

export const STATUS = {
  ready: '',
  soon: '준비 중 · 2단계',
  pc: 'PC 도우미 필요',
  pclater: 'PC 도우미 · 다음 판',
};

export const STATUS_HELP = {
  soon: '웹에서 할 수 있지만 아직 만들지 않았어요. 2단계에서 붙여요.',
  pc: '웹 브라우저만으로는 할 수 없어요. PC에 까는 「바꿈 PC 도우미」가 이 PC의 한글로 바꿔요.',
  pclater: '웹 브라우저만으로는 할 수 없어요. 「바꿈 PC 도우미」 다음 판에서 붙여요.',
};

/** 지금 이 할 일의 상태. 도우미가 연결되면 도우미가 하는 일은 바로 된다. */
export function statusOf(act) {
  if (act.status !== 'pc') return act.status;
  if (!act.helper) return 'pclater';
  return HELPER.state === 'on' ? 'ready' : 'pc';
}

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
