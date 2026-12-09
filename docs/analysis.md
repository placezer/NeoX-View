# NeoX View 착수 분석 (2026-12-09)

## 1. 애니뷰 (참고만)

자료: `E:\Claude_Code\NeoX View\AnyView` (사용설명서 2010-06, 볼랜드 C++ 빌더 소스, exe).

| 프로그램 | 역할 | NeoX 대응 |
|---|---|---|
| Project.exe | 작업 폴더 선택, 편집/실행 시작 | NeoX View 파일 열기 |
| Workshop.exe (`워크샵프로그램`) | 단선도 작화 편집기 + 태그·스케줄·보고서·통신포트 대화상자(DLL) | NeoX View **작화·태그** 모드 |
| Searcher.exe | 통신 (128포트, 쿼리 `R 1 4 0 0 18` 형식) | NeoX NetHub |
| Proc.exe | 연산·저장, DO/AO 쓰기 받음 | NeoX Process |
| View.exe (`뷰프로그램`) | 실행: 단선도, 태그 목록, 트렌드, 경보, 스케줄, 보고서 | NeoX View **실행** 모드 (+Report) |

※ 전달받은 메모는 "뷰→Edit, 워크샵→View"였지만 소스상 워크샵이 편집기, 뷰가 런타임입니다. 두 프로그램은 그리기 코드(`D_*.cpp`)를 같이 씁니다.

### 편집기 기능 (기능만 가져옴)
- 객체: 선, 베지어 곡선, 사각, 원, 글씨, 그림. 노드 편집, 결합/분리, 그룹, 레이어 순서, 그라데이션·해칭·펜 스타일, 회전·기울이기·비틀기
- 정렬 8가지(좌·우·상·하·가로/세로 가운데·가로/세로 간격), 격자, Ctrl+끌기 격자 맞춤, 화살표 1mm 이동, 되돌리기
- **오브젝트 변환**: 닫힌 도형 → 라벨 / 태그(실시간 값) / 페이지 모듈(화면 이동 버튼). DI는 ON/OFF 색
- `OBJINFO`(192바이트): 글꼴·정렬, `Tag[64]` 이름, `TagKind`(ai=0 ao=1 di=2 do=3 dg=4), `TagIdx`, `OnColor/OffColor`
- 파일: `image\*.dat`(바이너리 연결 리스트), `start.dat` = 시작 화면

### 태그·통신
- 태그 종류 AI·AO·DI·DO·DG(DO 그룹). `Parsing.Tag`(CSV 한 줄 = 태그 하나), `Index.Tag`(이름 목록)
- 형식: None/Word/HiByte/LoByte/Int/Long(4B 부호)/Float/Dword, 표시 형식 `#0.00`, 스왑 1234/3412/2143/4321
- → 인수인계 미결 "Long 크기"는 애니뷰 매뉴얼 기준 **4바이트 부호 정수**

### 런타임 연결 방식
- 공유 메모리 `[TMemory × MAXPORT][double × MAXTAG]`, 값은 **`Parsing.Tag` 줄 번호**로 찾음
- 쓰기: `PostMessage(FindWindow("TProcForm"), WM_USER+1649, 태그번호, 값×100)`
- 약점: 줄 번호 의존(태그 순서 바뀌면 화면이 틀림), 품질 정보 없음(통신 끊김이 화면에 안 보임), 확인 없는 쓰기, 1024×768 고정

## 2. NetHub 연결 (실제 인터페이스)

- 윈도우 공유 메모리가 아니라 **메모리 서버 TCP 127.0.0.1:7400, JSON 한 줄씩** (규약 v1)
- 포트마다 word·dword·float·double·int64·string 메모리, 값마다 품질(init/good/bad/stale/deviceerror/null)
- `subscribe`(period_ms ≥ 50, 최대 2000개) → 바뀔 때만 알림. `write_device`는 `allow_write = true`일 때만
- NetHub 문서: "태그는 여기 없습니다(나중에 Editor가 메모리 위에 만듭니다)" → NeoX View 태그 = 포트·메모리·번지 + 가공

## 3. 오픈소스·디자인 조사

- FUXA (MIT, Angular+SVG): 편집기와 런타임 분리, SVG 작화 → 구조 참고 (코드 사용 안 함)
- High Performance HMI (ISA-101): 회색 바탕, 색은 이상 상태에만, 색만으로 구분하지 않음(기호+글)
- 캔버스 라이브러리(Konva·Fabric) 대신 SVG 직접: 화면 내보내기·접근성·선명도, 의존성 최소

## 4. 결정

- 한 프로그램에 작화·태그·실행 모드. 파일은 JSON(`*.neoxv.json`), 태그는 id로 연결(줄 번호 의존 없음)
- 품질을 화면에 항상 표시(점선 + `?` + 글), 끊겨도 0으로 덮지 않음
- 쓰기: 실행 화면에서 사람이 누를 때만, 차단기·중요 출력은 확인 창, 쓰기 기록
- 차단기 색: 한국 전력 관례(투입 = 빨강 채움, 개방 = 초록 테두리) + "투입/개방" 글

## 5. 다음 후보

- 트렌드·이력 (Process DB 생기면), Report 연결
- ~~심볼 라이브러리~~ (0.2에서 13종), 그룹/사용자 심볼 저장, 그림 넣기, 회전 핸들
- ~~애니뷰 `Parsing.Tag` 가져오기~~ (0.2), DG(DO 묶음), NetHub 포트 목록(`ports`)으로 태그 등록 돕기
- MCP 도구(실시간 값·경보 조회), 화면 잠금·운전자 권한
