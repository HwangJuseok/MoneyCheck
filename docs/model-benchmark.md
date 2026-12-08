# AI 영수증 인식 모델 비교 (실측)

- 실행: 2026-12-08T07:51:41.708Z
- 모델: claude-opus-5-5, claude-sonnet-5-5, claude-haiku-5-5 · 반복 2회 · effort medium · max_tokens 16000 · 환율 1330원/USD
- 사진: 합성 6장 + 실제 5장 (긴 변 1600px JPEG 0.82로 줄여서 전송, 앱과 같은 방식)
- 프롬프트·스키마·호출 코드는 서버(api/_lib/ocrCore.ts)와 같음. 카테고리는 웹 앱 기본 목록.
- 채점: 금액으로 짝을 지음. 정답에 수입/지출이 있으면 맞아야 정답(금액 칸에 포함). 가맹점은 허용 표기 중 가장 비슷한 것이 0.8 이상이면 정답.
- 정답이 여러 개 허용된 사진(expectedAny)은 가장 잘 맞는 정답으로 채점. 빈 정답 []은 아무것도 안 뽑았을 때만 정답.
- 정확도 분모는 모든 호출의 정답 내역 수(실패한 호출은 전부 틀린 것으로 셈). "완전 일치(내역)" = 금액·유형·날짜·가맹점 모두 맞음, "사진 완전 일치" = 그 사진의 내역이 모두 맞고 과다 추출 없음.

## 요약

| 모델 | 성공률 | 금액(+유형) | 날짜 | 가맹점(≥0.8) | 완전 일치(내역) | 사진 완전 일치 | 과다 추출 | 반복 일치 | 응답 p50 / 최대 |
|---|---|---|---|---|---|---|---|---|---|
| claude-opus-5-5 | 100.0% (22/22) | 100.0% | 100.0% | 100.0% | 100.0% | 22/22 | 0 | 11/11 | 2.9s / 4.8s |
| claude-sonnet-5-5 | 100.0% (22/22) | 90.5% | 90.5% | 90.5% | 90.5% | 18/22 | 0 | 11/11 | 1.7s / 2.8s |
| claude-haiku-5-5 | 100.0% (22/22) | 90.2% | 90.2% | 90.2% | 90.2% | 18/22 | 0 | 10/11 | 2.0s / 4.2s |

## 사진 종류별 정확도와 비용 (사진 1장 기준)

| 모델 | 종류 | 호출 | 금액(+유형) | 날짜 | 가맹점 | 사진 완전 일치 | 과다 | 비용 평균 / 최대 |
|---|---|---|---|---|---|---|---|---|
| claude-opus-5-5 | bank_app | 2 | 100.0% | 100.0% | 100.0% | 2/2 | 0 | ₩16.22 / ₩16.22 |
| claude-opus-5-5 | card_app | 10 | 100.0% | 100.0% | 100.0% | 10/10 | 0 | ₩15.77 / ₩19.68 |
| claude-opus-5-5 | price_tag | 4 | 100.0% | 100.0% | 100.0% | 4/4 | 0 | ₩21.04 / ₩21.76 |
| claude-opus-5-5 | receipt | 6 | 100.0% | 100.0% | 100.0% | 6/6 | 0 | ₩18.46 / ₩25.97 |
| claude-sonnet-5-5 | bank_app | 2 | 100.0% | 100.0% | 100.0% | 2/2 | 0 | ₩8.11 / ₩8.11 |
| claude-sonnet-5-5 | card_app | 10 | 100.0% | 100.0% | 100.0% | 10/10 | 0 | ₩7.06 / ₩9.36 |
| claude-sonnet-5-5 | price_tag | 4 | 0.0% | 0.0% | 0.0% | 0/4 | 0 | ₩6.72 / ₩6.72 |
| claude-sonnet-5-5 | receipt | 6 | 100.0% | 100.0% | 100.0% | 6/6 | 0 | ₩8.71 / ₩13.01 |
| claude-haiku-5-5 | bank_app | 2 | 100.0% | 100.0% | 100.0% | 2/2 | 0 | ₩0.61 / ₩0.63 |
| claude-haiku-5-5 | card_app | 10 | 100.0% | 100.0% | 100.0% | 10/10 | 0 | ₩0.58 / ₩0.70 |
| claude-haiku-5-5 | price_tag | 4 | 0.0% | 0.0% | 0.0% | 0/4 | 0 | ₩0.42 / ₩0.43 |
| claude-haiku-5-5 | receipt | 6 | 100.0% | 100.0% | 100.0% | 6/6 | 0 | ₩0.46 / ₩0.65 |

## 토큰과 총 비용

| 모델 | 입력 토큰 평균 | 출력 토큰 평균 | 캐시 읽기 / 쓰기 평균 | 최대 출력 토큰 | 실제 응답 모델 | 총 비용 |
|---|---|---|---|---|---|---|
| claude-opus-5-5 | 1958 | 235 | 1453 / 69 | 411 | claude-opus-5-5 | ₩385.08 |
| claude-sonnet-5-5 | 1958 | 144 | 1453 / 69 | 311 | claude-sonnet-5-5 | ₩165.97 |
| claude-haiku-5-5 | 1958 | 342 | 1453 / 69 | 660 | claude-haiku-5-5 | ₩11.41 |

## 영수증 규칙

품목별 정확도는 측정하지 않음(N/A): 스키마가 영수증 한 장을 내역 1건으로 합치기 때문. 대신 "영수증 = 내역 1건" 규칙을 지켰는지와 합계 금액이 맞았는지를 봄(종류 receipt만).

| 모델 | 성공한 영수증 호출 | 내역 1건 규칙 지킴 | 합계 금액 일치 |
|---|---|---|---|
| claude-opus-5-5 | 6 | 6 | 6 |
| claude-sonnet-5-5 | 6 | 6 | 6 |
| claude-haiku-5-5 | 6 | 6 | 6 |

## 사진별 결과

실제 사진은 번호(real-N)와 점수만 적음(파일 이름·가맹점·내용 없음).

| 모델 | 사진 | 종류 | 회차 | 결과 | 금액 | 날짜 | 가맹점 | 과다 | 완전 일치 | 비용 | 시간 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| claude-opus-5-5 | receipt-cafe | receipt | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩25.97 | 2.8s |
| claude-sonnet-5-5 | receipt-cafe | receipt | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩13.01 | 2.6s |
| claude-haiku-5-5 | receipt-cafe | receipt | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩0.65 | 1.0s |
| claude-opus-5-5 | card-list-dark | card_app | 1 | 성공 | 3/3 | 3/3 | 3/3 | 0 | O | ₩16.45 | 3.0s |
| claude-opus-5-5 | bank-income | bank_app | 1 | 성공 | 3/3 | 3/3 | 3/3 | 0 | O | ₩16.22 | 3.1s |
| claude-opus-5-5 | card-list-light | card_app | 1 | 성공 | 4/4 | 4/4 | 4/4 | 0 | O | ₩18.72 | 3.3s |
| claude-opus-5-5 | receipt-photo | receipt | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩15.72 | 2.0s |
| claude-opus-5-5 | real-1 | card_app | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩11.41 | 1.7s |
| claude-opus-5-5 | card-list-1x | card_app | 1 | 성공 | 4/4 | 4/4 | 4/4 | 0 | O | ₩12.69 | 2.9s |
| claude-opus-5-5 | real-3 | price_tag | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩19.42 | 3.4s |
| claude-opus-5-5 | real-2 | card_app | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩19.68 | 3.8s |
| claude-opus-5-5 | real-4 | price_tag | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩21.76 | 4.4s |
| claude-opus-5-5 | receipt-cafe | receipt | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩16.26 | 2.0s |
| claude-opus-5-5 | real-5 | receipt | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩19.21 | 3.3s |
| claude-opus-5-5 | card-list-light | card_app | 2 | 성공 | 4/4 | 4/4 | 4/4 | 0 | O | ₩18.72 | 2.7s |
| claude-opus-5-5 | card-list-dark | card_app | 2 | 성공 | 3/3 | 3/3 | 3/3 | 0 | O | ₩16.45 | 2.9s |
| claude-opus-5-5 | bank-income | bank_app | 2 | 성공 | 3/3 | 3/3 | 3/3 | 0 | O | ₩16.22 | 2.7s |
| claude-opus-5-5 | receipt-photo | receipt | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩15.72 | 2.1s |
| claude-opus-5-5 | real-1 | card_app | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩11.41 | 1.8s |
| claude-opus-5-5 | card-list-1x | card_app | 2 | 성공 | 4/4 | 4/4 | 4/4 | 0 | O | ₩12.69 | 3.2s |
| claude-opus-5-5 | real-2 | card_app | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩19.47 | 4.8s |
| claude-opus-5-5 | real-3 | price_tag | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩21.55 | 4.1s |
| claude-opus-5-5 | real-4 | price_tag | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩21.44 | 4.2s |
| claude-opus-5-5 | real-5 | receipt | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩17.90 | 2.1s |
| claude-sonnet-5-5 | card-list-light | card_app | 1 | 성공 | 4/4 | 4/4 | 4/4 | 0 | O | ₩9.36 | 2.8s |
| claude-sonnet-5-5 | card-list-dark | card_app | 1 | 성공 | 3/3 | 3/3 | 3/3 | 0 | O | ₩8.23 | 2.8s |
| claude-sonnet-5-5 | bank-income | bank_app | 1 | 성공 | 3/3 | 3/3 | 3/3 | 0 | O | ₩8.11 | 2.1s |
| claude-sonnet-5-5 | receipt-photo | receipt | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩7.86 | 1.1s |
| claude-sonnet-5-5 | real-2 | card_app | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩5.67 | 1.5s |
| claude-sonnet-5-5 | real-1 | card_app | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩5.71 | 1.7s |
| claude-sonnet-5-5 | real-4 | price_tag | 1 | 성공 | 0/1 | 0/1 | 0/1 | 0 | X | ₩6.72 | 0.8s |
| claude-sonnet-5-5 | card-list-1x | card_app | 1 | 성공 | 4/4 | 4/4 | 4/4 | 0 | O | ₩6.35 | 2.8s |
| claude-sonnet-5-5 | real-3 | price_tag | 1 | 성공 | 0/1 | 0/1 | 0/1 | 0 | X | ₩6.72 | 1.7s |
| claude-sonnet-5-5 | real-5 | receipt | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩7.67 | 1.7s |
| claude-sonnet-5-5 | receipt-cafe | receipt | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩8.16 | 2.0s |
| claude-sonnet-5-5 | card-list-light | card_app | 2 | 성공 | 4/4 | 4/4 | 4/4 | 0 | O | ₩9.36 | 2.1s |
| claude-sonnet-5-5 | receipt-photo | receipt | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩7.86 | 1.1s |
| claude-sonnet-5-5 | bank-income | bank_app | 2 | 성공 | 3/3 | 3/3 | 3/3 | 0 | O | ₩8.11 | 2.0s |
| claude-sonnet-5-5 | card-list-dark | card_app | 2 | 성공 | 3/3 | 3/3 | 3/3 | 0 | O | ₩8.23 | 2.4s |
| claude-sonnet-5-5 | real-1 | card_app | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩5.71 | 1.6s |
| claude-sonnet-5-5 | real-2 | card_app | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩5.67 | 1.7s |
| claude-sonnet-5-5 | card-list-1x | card_app | 2 | 성공 | 4/4 | 4/4 | 4/4 | 0 | O | ₩6.35 | 2.1s |
| claude-sonnet-5-5 | real-4 | price_tag | 2 | 성공 | 0/1 | 0/1 | 0/1 | 0 | X | ₩6.72 | 1.0s |
| claude-sonnet-5-5 | real-3 | price_tag | 2 | 성공 | 0/1 | 0/1 | 0/1 | 0 | X | ₩6.72 | 1.9s |
| claude-sonnet-5-5 | real-5 | receipt | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩7.67 | 1.7s |
| claude-haiku-5-5 | card-list-light | card_app | 1 | 성공 | 4/4 | 4/4 | 4/4 | 0 | O | ₩0.67 | 3.3s |
| claude-haiku-5-5 | card-list-dark | card_app | 1 | 성공 | 3/3 | 3/3 | 3/3 | 0 | O | ₩0.54 | 2.8s |
| claude-haiku-5-5 | bank-income | bank_app | 1 | 성공 | 3/3 | 3/3 | 3/3 | 0 | O | ₩0.63 | 3.4s |
| claude-haiku-5-5 | receipt-photo | receipt | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩0.47 | 2.8s |
| claude-haiku-5-5 | card-list-1x | card_app | 1 | 성공 | 4/4 | 4/4 | 4/4 | 0 | O | ₩0.52 | 2.7s |
| claude-haiku-5-5 | real-1 | card_app | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩0.59 | 3.2s |
| claude-haiku-5-5 | real-3 | price_tag | 1 | 성공 | 0/1 | 0/1 | 0/1 | 0 | X | ₩0.43 | 1.3s |
| claude-haiku-5-5 | real-5 | receipt | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩0.40 | 1.0s |
| claude-haiku-5-5 | real-4 | price_tag | 1 | 성공 | 0/1 | 0/1 | 0/1 | 0 | X | ₩0.40 | 1.4s |
| claude-haiku-5-5 | receipt-cafe | receipt | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩0.42 | 1.0s |
| claude-haiku-5-5 | real-2 | card_app | 1 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩0.67 | 4.2s |
| claude-haiku-5-5 | card-list-dark | card_app | 2 | 성공 | 3/3 | 3/3 | 3/3 | 0 | O | ₩0.54 | 2.0s |
| claude-haiku-5-5 | card-list-light | card_app | 2 | 성공 | 4/4 | 4/4 | 4/4 | 0 | O | ₩0.70 | 2.8s |
| claude-haiku-5-5 | receipt-photo | receipt | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩0.40 | 0.9s |
| claude-haiku-5-5 | bank-income | bank_app | 2 | 성공 | 3/3 | 3/3 | 3/3 | 0 | O | ₩0.59 | 2.3s |
| claude-haiku-5-5 | card-list-1x | card_app | 2 | 성공 | 4/4 | 4/4 | 4/4 | 0 | O | ₩0.50 | 2.6s |
| claude-haiku-5-5 | real-1 | card_app | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩0.48 | 2.0s |
| claude-haiku-5-5 | real-2 | card_app | 2 | 성공 | 0/0 | 0/0 | 0/0 | 0 | O | ₩0.57 | 3.0s |
| claude-haiku-5-5 | real-3 | price_tag | 2 | 성공 | 0/1 | 0/1 | 0/1 | 0 | X | ₩0.41 | 1.2s |
| claude-haiku-5-5 | real-4 | price_tag | 2 | 성공 | 0/1 | 0/1 | 0/1 | 0 | X | ₩0.43 | 1.9s |
| claude-haiku-5-5 | real-5 | receipt | 2 | 성공 | 1/1 | 1/1 | 1/1 | 0 | O | ₩0.40 | 1.1s |

## 추천

**결정(2026-12-08, 사용자 선택): 기본 모델 `claude-haiku-5-5` 단독.** 설정은 `web/api/_lib/aiConfig.ts`의 `DEFAULT_AI_CONFIG.model` 한 곳이고, Vercel 환경 변수 `CLAUDE_OCR_MODEL`로 바꿀 수 있습니다.

| 안 | 장당 비용(실측 평균) | 영수증·카드 앱·은행 앱 (18건) | 가격표 (4건) | 비고 |
|---|---|---|---|---|
| **Haiku 5.5 단독 (채택)** | **약 0.5원** | 전부 정답 | 못 읽음(빈 결과) | Opus보다 약 35배 저렴 |
| Haiku → 실패·빈 결과 시 Opus 재시도 | 대부분 약 0.5원, 재시도 사진만 약 22원 | 전부 정답 | Opus가 읽음 | `escalation` 설정 구조만 있음. 쓰려면 재시도 구현과 0003에 시도 번호 인자 추가 필요 |
| Opus 5.5 | 약 17.5원 | 전부 정답 | 전부 정답 | 이전 기본값 |
| Sonnet 5.5 | 약 7.3원 | 전부 정답 | 못 읽음 | Haiku보다 비싸고 정확도는 같아 추천하지 않음 |

판단 근거와 주의:
- 가계부에 실제로 올라오는 사진(영수증, 카드·은행 앱 캡처)에서는 세 모델의 정확도가 같았습니다. 차이는 영수증이 아닌 **가격표**에서만 났습니다. Sonnet과 Haiku는 가격표를 "거래 내역이 아님"으로 보고 빈 결과를 돌려줬고, 이는 프롬프트 규칙("개별 거래만")에 맞는 동작이기도 합니다. Haiku에서 가격표는 "인식하지 못했어요"로 끝나므로 직접 입력해야 합니다.
- 표본이 11장(합성 6 + 실제 5) × 2회로 작습니다. 큰 차이(가격표)만 신뢰할 수 있고, 90%대와 100%의 차이를 일반화하기는 어렵습니다. 운영을 시작하면 `ai_usage` 기록과 사용자 수정 빈도를 보고 다시 판단합니다.
- 프롬프트 캐시가 실제로 걸립니다(호출당 캐시 읽기 약 1,450 토큰). 시스템 프롬프트를 바꾸면 비용이 조금 달라질 수 있습니다.
- 출력 토큰은 최대 660이었습니다. `maxTokens` 16000은 그대로 둡니다(Haiku 최악 예약 비용이 장당 약 11.7원이라 부담이 작음).
- 실측 총비용: Opus 약 385원 + Sonnet 약 166원 + Haiku 약 11원 = **약 562원**.
