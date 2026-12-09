# 개인정보처리방침·이용약관 작성 메모

> **법률 자문이 아닙니다. 공개 전 전문가 검토가 필요합니다.** 이 메모와 웹의 `/privacy`, `/terms` 초안은 2026-12-08에 코드와 공개 자료를 바탕으로 작성했습니다.
> 페이지 본문에는 이 경고를 넣지 않고 이 파일에만 남깁니다.

## 1. 확인한 기준 (2026-12-08 웹 확인)

| 기준 | 내용 | 출처 |
|---|---|---|
| 처리방침 기재 항목(법 제30조, 시행령 제31조) | 처리 목적, 처리 항목, 보유·이용 기간, 파기 절차·방법, 제3자 제공, 처리 위탁, 국외 이전, 안전성 확보조치, 자동 수집 장치, 정보주체 권리·행사 방법, 개인정보 보호책임자, 권익침해 구제 방법, 처리방침 변경 | [개인정보위 처리방침 작성지침 안내](https://pipc.go.kr/np/default/page.do?mCode=D060040010), [작성지침 목차 해설](https://www.daeryunlaw.com/newsletter/news/151) |
| 작성지침 2025년 개정 | 현행화·사례 추가, 기재가 어려운 경우 유형별 기재 예외 허용 | [대륜 뉴스레터](https://www.daeryunlaw.com/newsletter/news/151), [국민일보](https://www.kukinews.com/article/view/kuk202504210125) |
| 작성지침 2026년 개정(생성형 AI) | 이용자 입력 데이터의 AI 학습 활용 여부와 거부 절차 안내, 수탁자 변경이 잦으면 유형화 기재 허용 | [뉴시스 2026-04-24](https://mobile.newsis.com/view/NISX20260424_0003604909), [바이라인네트워크](https://byline.network/2026/04/24-580/) |
| 국외 이전(법 제28조의8) | 이전 항목, 국가·시기·방법, 이전받는 자 명칭·연락처, 이용 목적·보유 기간, 이전 거부 방법·절차·효과를 처리방침에 공개(시행령 제31조 제1항). 근거: 별도 동의 또는 계약 이행에 필요한 처리위탁·보관 등 | [개인정보 포털 국외이전 안내](https://www.privacy.go.kr/front/contents/cntntsView.do?contsNo=367), [법령 개정 이력](https://www.law.go.kr/lsRvsDocListP.do?lsId=011357) |
| 2027-03-09 시행 개정법 | AI 기술 개발 특례 신설(법률 제21910호). 국외 이전 조항 변경은 확인 안 됨 → 시행 전 재확인 | [법률신문](https://www.lawtimes.co.kr/news/articleViewAmp.html?idxno=226126) |
| Apple 제3자 AI 공유 | 지침 5.1.2(i): 제3자 AI를 포함해 개인정보를 공유할 때 명확히 알리고 명시적 허락 필요 | [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) |
| Apple 계정 삭제 | 앱 안에서 계정 삭제 시작 가능해야 함(5.1.1(v)). Sign in with Apple 사용 시 삭제할 때 REST API로 토큰 해지. 토큰이 없어도 삭제 요청은 이행해야 함 | [TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple), [Revoke tokens](https://developer.apple.com/documentation/signinwithapplerestapi/revoke-tokens) |
| Anthropic API 데이터 | 상업 약관상 고객 데이터로 모델 학습 안 함, API 데이터 기본 30일 보관 | [Commercial Terms](https://www.anthropic.com/legal/commercial-terms), [데이터 보관](https://docs.claude.com/en/docs/claude-code/data-usage) |
| Supabase Apple 로그인 | 웹은 Services ID, 네이티브 iOS는 ID 토큰 + nonce. 둘 다 쓰면 Client IDs 맨 앞에 Services ID | [Supabase Sign in with Apple](https://supabase.com/docs/guides/auth/social-login/auth-apple) |

## 2. 결정 사항 (DECISIONS.md Q23~Q26)
- 운영자·개인정보 보호책임자: 황주석(개인 운영)
- 문의 이메일: 아직 미정(2026-12-09 결정) — 공개 페이지에는 '연락처 준비 중'으로 표시. **외부 홍보(검은망고 등록 등) 전에 반드시 채움**
- 탈퇴: 본인 계정만 삭제, 가계부 내역은 남은 가족에게 유지(작성자 ID는 남지만 계정이 삭제되어 식별 불가), 마지막 1명이면 가계부 전체 삭제
- AI 사용량 기록: 탈퇴 시 사용자·가계부 연결을 끊고 비용 집계용으로만 보관

## 3. 공개 전 확인할 것
- [ ] 문의 이메일 채우기(`web/src/legal/operator.ts`의 contactEmail) — 외부 홍보 전 필수
- [ ] 사업자등록 후 상호·사업자등록번호 추가(유료화 시 전자상거래법 표시 의무)
- [ ] 국외 이전 근거(계약 이행을 위한 처리위탁·보관 vs 별도 동의) 전문가 확인
- [ ] 개인정보위 최신 작성지침(2026년 개정본) 원문과 대조
- [x] 시행일: 배포일 2026-12-09(배포일이 바뀌면 operator.ts의 effectiveDate도 고침)
- [x] Supabase 프로젝트 지역: 사용자 확인 결과 **Tokyo(ap-northeast-1)** → 처리방침 4번 표·문단을 일본(도쿄) 보관, 국외(일본·미국) 이전으로 수정(2026-12-09)
- [ ] Vercel 서버 함수 실행 지역 확인(처리방침 4번 표는 "미국 등"으로 적음)
- [x] 만 14세 미만 법정대리인 동의 절차: **구현함(2026-12-08 밤, DB 0005, 배포 전).** 방법은 앱 안 동의(보호자 계정, 만 14세 이상 확인 + 가계부 구성원) + 보호자 계정 이메일의 확인 링크. 링크를 눌러야 자녀 초대 코드가 나오고 자녀가 가입함(5장). 확인 방법의 적법성은 아래 5장 전문가 검토 항목에 남김
- [ ] 보호자 확인 메일 발송(Resend) 도메인 인증. 전에는 확인 메일이 "발송 대기"로 남고 자녀는 가입할 수 없음(`SETUP.md` 13-7)
- [ ] 각 위탁 업체의 개인정보 문의 연락처를 처리방침 링크와 대조

> **갱신(2026-12-08 밤):** 만 14세 미만 절차에 맞춰 이용약관 제3조(만 14세 미만 회원은 법정대리인 동의로 약관·처리방침에 동의한 것으로 봄)와 제6조(만 14세 미만 회원: 보호자 동의·확인 링크·자녀 초대 코드, 만 14세가 된 뒤 전환), 처리방침 8번(만 14세 미만 아동과 법정대리인)과 12번(어린이를 위한 쉬운 안내)을 고쳤습니다. 함께 처리방침 1번(연령 확인·법정대리인 동의 기록 항목), 4번(Resend 위탁·국외 이전), 7번(법정대리인의 권리 행사), 약관 제4조·제7조·제11조에도 관련 문장이 들어 있습니다.

## 4. 본문 위치
- 처리방침: `web/src/legal/privacy.ts` → https://mnck.vercel.app/privacy
- 이용약관: `web/src/legal/terms.ts` → https://mnck.vercel.app/terms
- 운영자 정보: `web/src/legal/operator.ts`
- AI 동의 문구: `web/src/legal/consentText.ts`(웹), iOS는 `OCRImportView.swift`에 같은 문구. 뜻이 바뀌면 `AI_CONSENT_VERSION`을 올려 다시 동의받음
- 법정대리인 동의 문구와 `/guardian-confirm` 페이지 문구: `web/src/legal/guardianConsentText.ts`. 뜻이 바뀌면 `GUARDIAN_CONSENT_VERSION`을 올림

## 5. 만 14세 미만 아동 (2026-12-08 밤 확인)

| 기준 | 내용 | 출처 |
|---|---|---|
| 법 제22조의2 ① | 만 14세 미만 아동의 개인정보를 동의로 처리할 때는 법정대리인의 동의를 받고, 법정대리인이 동의했는지 확인해야 함 | [국가법령정보센터 시행령 개정 이력](https://www.law.go.kr/lsRvsDocListP.do?lsId=011468), [datalaw 해설](https://datalaw.kr/posts/under-14-signup-consent/) |
| 법 제22조의2 ②, 시행령 제17조의2 ② | 법정대리인 동의를 받는 데 필요한 최소 정보(법정대리인의 성명·연락처)는 법정대리인 동의 없이 아동에게서 직접 받을 수 있음 | [lbox 시행령 제17조의2](https://lbox.kr/statute/%EA%B0%9C%EC%9D%B8%EC%A0%95%EB%B3%B4%EB%B3%B4%ED%98%B8%EB%B2%95%EC%8B%9C%ED%96%89%EB%A0%B9/%EB%B3%B8%EB%AC%B8%20%3E%20%EC%A0%9C4%EC%9E%A5%20%3E%20%EC%A0%9C17%EC%A1%B0%EC%9D%982) |
| 시행령 제17조의2 ① 확인 방법 | ① 동의 내용을 게재한 사이트에 동의 표시 + 확인 사실을 법정대리인 휴대전화 문자로 통지 ② 사이트 동의 + 카드 정보 ③ 사이트 동의 + 휴대전화 본인인증 ④ 서면 동의서 ⑤ 동의 내용을 담은 전자우편 발송 + 동의 의사가 담긴 회신 전자우편 수신 ⑥ 전화 등 이에 준하는 방법. 판본마다 문언 차이가 있음(2025-02-25, 2026-11-10 시행 표기) → 현행 조문 재확인 필요 | 같은 출처, [개인정보 포털 안내](https://www.privacy.go.kr/front/contents/cntntsView.do?contsNo=373) |
| 법 제22조의2 ③ | 아동에게 처리 사실을 알릴 때는 이해하기 쉬운 양식과 명확하고 알기 쉬운 언어 사용 | 같은 출처 |

**MoneyCheck 구현 방식(야간 임시 결정):** 법정대리인이 자기 계정(만 14세 이상 확인)으로 로그인해 앱에서 동의 내용을 보고 동의 표시 → 법정대리인 계정 이메일로 동의 내용과 **확인 링크**를 보냄 → 링크를 눌러야 동의가 완료되고 자녀 계정이 열림. ⑤(회신 전자우편)에 준하는 방식으로 봄.

- [ ] **전문가 검토 필요:** 이메일 확인 링크 방식이 시행령의 '이에 준하는 방법'에 해당하는지. 필요하면 휴대폰 문자 인증(③)으로 보강.
- [ ] 이메일 발송 서비스 설정 전에는 통지·확인 메일이 "발송 대기"로 남고 자녀 계정은 열리지 않음.
