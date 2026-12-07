# MoneyCheck 웹

아이폰 MoneyCheck 앱과 같은 가계부를 브라우저에서 쓰는 웹 앱이에요. Vite + React + TypeScript로 만들었고, 데이터는 Supabase에 저장돼요.
Supabase·Google 로그인·Vercel까지 처음부터 설정하는 방법은 [../SETUP.md](../SETUP.md)를 보세요.

## 실행 방법

```bash
npm install
npm run dev        # http://localhost:5173
```

- **데모 모드**: 주소 끝에 `?demo=1`을 붙이면(예: `http://localhost:5173/?demo=1`) 로그인 없이 예시 데이터로 열려요. 데이터는 메모리에만 있어서 새로고침하면 처음으로 돌아가요.
- Supabase 값이 없으면 로그인 화면에 "서버 설정이 필요해요" 안내가 나와요.

## 환경 변수

`.env.example`을 `.env.local`로 복사해서 채워 주세요.

| 이름 | 값 |
|---|---|
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Supabase 공개 키(Publishable 또는 anon). 비밀 키(service_role)는 넣지 마세요. |

## 테스트와 빌드

```bash
npm test           # Vitest 단위 테스트
npm run lint       # ESLint
npm run build      # 타입 검사 + dist/ 빌드
npm run preview    # 빌드 결과 미리 보기
npm run shots      # (선택) Playwright로 데모 화면 스크린샷
node scripts/make-icons.mjs   # (선택) public/ 앱 아이콘 다시 만들기
```

## 폴더 구조

```
web/
  public/            앱 아이콘, manifest.webmanifest(홈 화면에 추가)
  scripts/           스크린샷·아이콘 생성 스크립트
  src/
    domain/          계산·날짜·반복·백업 등 순수 로직(아이폰과 같은 규칙)
    data/            상태 저장소(zustand), Supabase 연동, 실시간·캐시
    components/      달력, 대시보드, 칩 같은 공용 화면 조각
    screens/         메인, 내역 입력, 목록, 그래프, 검색, 설정 화면
    sheets/          시트(모달) 라우터
    ocr/             영수증 OCR
    styles/          테마 색 변수
```

동기화 규칙은 [../docs/SYNC_CONTRACT.md](../docs/SYNC_CONTRACT.md)에 있어요.

## Vercel 배포

1. Vercel에서 이 저장소를 가져오고 **Root Directory를 `web`** 으로 지정해요. (Framework: Vite, Build: `npm run build`, Output: `dist`)
2. Environment Variables에 위의 두 값을 넣어요.
3. 배포 주소를 Supabase의 Redirect URL 허용 목록에 추가해요.

`vercel.json`에 SPA 경로 처리와 보안 헤더, `/assets` 캐시 설정이 들어 있어요. 자세한 순서는 [../SETUP.md](../SETUP.md) 8장을 보세요.
