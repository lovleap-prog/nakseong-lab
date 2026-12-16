# 바깥 라이브러리 (파일 도구 전용)

이 앱은 원래 바깥 라이브러리를 쓰지 않는다(docs/ARCHITECTURE.md). 파이어베이스 SDK 처럼
**파일 도구만** 예외로 아래 둘을 쓴다. PDF 를 그리거나 고치는 일은 손으로 짜기엔 너무 커서다.

| 폴더 | 이름 · 판 | 쓰는 곳 | 라이선스 |
|---|---|---|---|
| `pdfjs/` | pdfjs-dist 3.11.174 (legacy 빌드) | PDF → 그림, PDF 글자 뽑기, PDF 용량 줄이기 | Apache-2.0 (`pdfjs/LICENSE`) |
| `pdf-lib/` | pdf-lib 1.17.1 (ESM 빌드) | 그림 → PDF, 합치기 · 나누기 · 돌리기 · 워터마크 | MIT (`pdf-lib/LICENSE.md`) |
| `phosphor/` | Phosphor Icons 2.1.1 (duotone) — 라이선스 전문만 둔다 | 파일 도구 메뉴 칸 아이콘. 그림은 `js/tools/icons.js` 안에 담았다 | MIT (`phosphor/LICENSE`) |

- CDN 에서 받지 않고 여기에 그대로 둔다. 학교 망에서 CDN 이 막혀도 돌아가야 하기 때문이다.
- 첫 화면에서는 불러오지 않는다. 파일 도구에서 PDF 일을 시킬 때 처음 한 번 불러온다
  (`js/tools/vendor.js`). 서비스워커가 그때 담아 두므로 그다음부터는 오프라인에서도 된다.
- pdf.js 는 `isEvalSupported: false` 로 연다. 3.x 판의 글꼴 처리 약점(CVE-2024-4367)을 막는 설정이다.
- `pdfjs/cmaps/` 는 한글 글꼴을 심지 않은 PDF 의 글자를 읽는 데 필요하다. 지우지 말 것.
