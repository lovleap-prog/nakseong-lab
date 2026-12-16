# 바꿈 PC 도우미 (시험판)

학교 앱(웹)은 보안 때문에 PC에 깔린 프로그램을 움직일 수 없습니다. 이 도우미가 선생님 PC 안에서 기다리다가,
학교 앱 「파일 도구」가 넘긴 파일을 **이 PC의 한글**로 바꿔 돌려줍니다.

```
학교 앱(브라우저) ──파일──▶ 127.0.0.1:41731 (도우미) ──▶ 한글(자동화) ──▶ 바꾼 파일 ──▶ 학교 앱
```

- 화면 오른쪽 아래 알림 영역(시계 옆)에 삽니다. 창을 닫아도 꺼지지 않고 [끝내기] 로만 꺼집니다.
- 처음 설치해 켠 날부터 Windows 를 켤 때 같이 켜집니다(창에서 끌 수 있음).
- 관리자 권한 없이 내 계정에만 깔립니다(NSIS, currentUser).

## 하는 일 (0.1)

| 학교 앱 할 일 | 도우미 | 한글 |
|---|---|---|
| hwp를 hwpx로 | `POST /hwp/convert?from=hwp&to=hwpx` | 열기 → 다른 이름으로 저장(HWPX) |
| hwpx를 hwp로 | `…from=hwpx&to=hwp` | HWP |
| 한글(hwp·hwpx)을 PDF로 | `…&to=pdf` | PDF |
| 한글(hwp) 용량 줄이기 | hwp→hwpx, (앱이 사진을 화질 그대로 줄임), hwpx→hwp | |

`GET /ping` → `{"app":"bakkum-helper","version":"0.1.0","hwp":true}`

## 안전

- **학교 앱 주소에서 온 요청만 받습니다.** 브라우저가 붙여 보내는 Origin 을 보고
  `https://lovleap-prog.github.io`(와 개발용 `http://localhost:*`) 외에는 403 으로 막습니다.
- 이 PC 안(127.0.0.1)에서만 열립니다. 다른 컴퓨터에서는 닿지 않습니다.
- 받은 파일은 임시 폴더에 두었다가 바꾸자마자 지웁니다. 300MB 까지만 받습니다.
- 한글은 한 번에 하나씩만 돌리고, 3분 넘게 답이 없으면 끊습니다.
- 한글 자동화는 파워셸로 부르되 스크립트 파일이 아니라 `-EncodedCommand` 로 넘깁니다
  (학교 PC 의 스크립트 실행 정책에 막히지 않게).

## 아직 모르는 것 (실제 학교 PC 에서 확인할 것)

- 한글이 "파일에 접근하려 한다"는 **보안 확인 창**을 띄울 수 있습니다. [모두 허용] 을 누르면 됩니다.
  한컴의 보안 모듈(FilePathCheckerModule)을 깔아 두면 이 창이 뜨지 않습니다.
- 학교 PC 보안 설정(파워셸 제한 언어 모드, 백신)이 자동 실행을 막을 수 있습니다.
- 서명 없는 설치 파일이라 Windows·백신이 경고하거나 막을 수 있습니다. 널리 나눠 주려면 코드 서명이 필요합니다.

## 만들기

설치 파일은 `.github/workflows/helper.yml` 이 Windows 에서 만들어 릴리스 `helper-v버전` 에 올립니다.
손으로 만들려면 (Windows, Rust, Node 필요):

```
cd helper
npm install
npx tauri build --bundles nsis
```

- 화면(`ui/`)은 순수 HTML·JS. Tauri 2.
- 아이콘: `icon-source.png` (Phosphor Icons 'swap', MIT) → `npm run icon`
- 버전을 올릴 때는 `src-tauri/tauri.conf.json` 과 `src-tauri/Cargo.toml` 의 version 을 함께 고칩니다.
