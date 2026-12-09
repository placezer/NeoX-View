# NeoX View

NeoX 감시 프로그램. **Edit(태그 등록·작화)** 와 **View(실행)** 를 한 프로그램에 담았습니다.
NetHub가 장비에서 읽어 둔 통신 메모리를 메모리 서버(TCP 7400)로 받아, Edit에서 그린 화면 위에 실시간으로 보여 줍니다.

- Tauri 2 (Rust) + React 19 + TypeScript, 추가 UI 라이브러리 없음
- 작화는 SVG: 고해상도·대형 모니터에서 선명하고, 키보드 조작·접근성 처리가 쉬움
- 디자인 토큰은 NeoX NetHub와 같음 (어두운 화면 기본, 밝게 전환)

## 화면

| 모드 | 하는 일 |
|---|---|
| ✎ 작화 | 화면(페이지) 목록, 그리기 도구(사각형·원·선·글씨·값 표시·램프·차단기·막대·버튼·화면 이동), 속성 패널. 되돌리기, 복사·붙여넣기·복제, 정렬·간격 맞춤, 앞뒤 순서, 격자 맞춤, 확대·이동 |
| # 태그 | 태그 표(바로 고치기), 연속 등록, 일괄 변경, 복제, CSV(엑셀) 가져오기·내보내기, 검사(이름 중복·번지·식 오류), 가공식 시험 |
| ▶ 실행 | 화면 탭, NetHub 연결 또는 시뮬레이션, 값·품질 표시, 경보 목록, 버튼·차단기 쓰기(확인 창), 쓰기 기록, 태그 값 목록 |

단축키: `F5` 편집↔실행, `Ctrl+S` 저장, `Ctrl+O` 열기, `Ctrl+Z/Y` 되돌리기/다시, `Ctrl+C/X/V/D` 복사/잘라내기/붙여넣기/복제, `Delete` 지우기, 화살표(Shift = 10) 미세 이동, `Ctrl+]`/`Ctrl+[` 맨 앞/맨 뒤, `F` 화면 맞춤, 도구 `V R O L T 1~6`, `Ctrl+휠` 확대, `Space+끌기` 이동, `PageUp/PageDown` 실행 화면 넘기기.

## 데이터 모델 (`*.neoxv.json`)

- **태그** = NetHub 통신 메모리의 한 자리(`포트 · 메모리 종류(word/dword/float/double/int64/string) · 번지`, 접점은 `비트`) + 가공.
  - 종류: AI(수치 입력) · AO(수치 출력) · DI(접점 입력) · DO(접점 출력)
  - 가공: 원값 / 비례식(x1~x2 → y1~y2) / 계산식(`(x - 100) * 0.1`, `+ - * / ^ ( )`, `abs sqrt min max round`). 안전한 자체 해석기 (eval 안 씀)
  - AO 쓰기: 비례식은 자동 역산, 계산식은 역산식을 따로 입력
  - 경보: AI 상한·하한, DI "ON이면 경보"
  - 출력: 장치 주소·국번·쓰기 형식·"한 번 더 확인"
- **화면** = 페이지 목록, 페이지마다 SVG 아이템 목록. 시작 화면 지정.

## NetHub 연결

`src-tauri/src/hub.rs`가 NetHub 메모리 서버 규약 v1(`NeoX NetHub/NeoX/docs/nethub-memory-protocol.md`)으로 붙습니다.

1. `hello` → 태그가 쓰는 번지를 묶은 범위마다 `subscribe` (최대 2000개씩)
2. 값이나 품질이 바뀔 때만 오는 알림을 화면에 전달
3. 끊기면 마지막 값을 그대로 두고 "NetHub 끊김"으로 표시, 2초마다 다시 연결
4. 쓰기는 `write_device`. 사람이 실행 화면에서 누를 때만 보냄(중요 출력은 확인 창). NetHub의 `allow_write = true`가 필요

값 품질은 색만으로 구분하지 않습니다: 점선 테두리 + `?` + "통신 끊김/값 없음" 글.

## 개발

```
npm install
npm test                      # 가공식·CSV·범위·정렬 시험 (node)
npm run build                 # 형식 검사 + 화면 빌드
cd src-tauri && cargo test    # 메모리 서버 클라이언트 시험 (가짜 서버)
npx tauri dev                 # 개발 실행
npx tauri build               # 설치 파일 (src-tauri/target/release/bundle/nsis)
```

`tools/nethub-check`: 진짜 NetHub 허브 + 메모리 서버 + Modbus 시뮬레이터를 띄워 `hub.rs`를 끝까지 시험합니다.
이 PC의 폴더 배치(`E:\Claude_Code\NeoX NetHub\NeoX`)를 상대 경로로 씁니다.

```
cd tools/nethub-check && cargo run
```

Rust는 1.92 기준입니다. `tauri-plugin-dialog`는 1.94가 필요한 2.9를 피해 2.8에 맞췄습니다.

## 원칙

- 애니뷰는 기능·현장 요구만 참고하고 화면·코드는 따르지 않음
- 장치 쓰기는 사람이 누를 때만, 중요 출력은 확인 창
- GPL·AGPL 코드 없음 (의존성: tauri, react, tokio, serde — MIT/Apache)
