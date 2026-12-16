// 파일 도구가 쓰는 바깥 라이브러리를 '처음 쓸 때' 한 번만 불러온다.
// 첫 화면을 무겁게 하지 않으려고 미리 부르지 않는다. 자세한 사정은 app/vendor/README.md.

const here = (p) => new URL(p, import.meta.url).href;
const PDFJS = here('../../vendor/pdfjs/');
const PDFLIB = here('../../vendor/pdf-lib/pdf-lib.esm.min.js');

let pdfjsP = null;
let pdflibP = null;

/** pdf.js (window.pdfjsLib). 스크립트 태그로 넣는 UMD 빌드다. */
export function loadPdfjs() {
  if (pdfjsP) return pdfjsP;
  pdfjsP = new Promise((resolve, reject) => {
    if (window.pdfjsLib) { setup(window.pdfjsLib); resolve(window.pdfjsLib); return; }
    const s = document.createElement('script');
    s.src = PDFJS + 'pdf.min.js';
    s.onload = () => {
      const lib = window.pdfjsLib;
      if (!lib) { reject(new Error('PDF 도구를 불러오지 못했어요.')); return; }
      setup(lib);
      resolve(lib);
    };
    s.onerror = () => reject(new Error('PDF 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 보세요.'));
    document.head.appendChild(s);
  }).catch((e) => { pdfjsP = null; throw e; });
  return pdfjsP;
}

function setup(lib) {
  lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
}

/**
 * PDF 를 연다. 암호 걸린 PDF 는 알아듣게 알려 준다.
 * isEvalSupported: false — 3.x 판의 글꼴 약점(CVE-2024-4367)을 막는다. 빼지 말 것.
 */
export async function openPdf(bytes) {
  const lib = await loadPdfjs();
  const task = lib.getDocument({
    data: bytes,
    cMapUrl: PDFJS + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: PDFJS + 'standard_fonts/',
    isEvalSupported: false,
  });
  try {
    return await task.promise;
  } catch (e) {
    if (e && e.name === 'PasswordException') throw new Error('암호가 걸린 PDF는 열 수 없어요. 암호를 푼 뒤 다시 올려 주세요.');
    if (e && e.name === 'InvalidPDFException') throw new Error('PDF 파일이 망가졌거나 PDF가 아니에요.');
    throw e;
  }
}

/** pdf-lib (ESM). */
export function loadPdfLib() {
  if (!pdflibP) {
    pdflibP = import(PDFLIB).catch((e) => {
      pdflibP = null;
      console.error(e);
      throw new Error('PDF 편집 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 보세요.');
    });
  }
  return pdflibP;
}

/** pdf-lib 으로 PDF 를 연다. 암호 걸린 것은 막는다(억지로 열면 빈 쪽이 나온다). */
export async function loadPdfDoc(bytes) {
  const { PDFDocument } = await loadPdfLib();
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    if (/encrypt/i.test(String(e && e.message))) throw new Error('암호가 걸린 PDF는 고칠 수 없어요. 암호를 푼 뒤 다시 올려 주세요.');
    throw new Error('PDF를 열지 못했어요. 파일이 망가졌을 수 있어요.');
  }
}
