# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users

가족 단위로 생활비를 관리하는 한국어 사용자. 휴대폰을 한 손으로 들고 하루에도 여러 번 짧게 열어 방금 쓴 돈을 적고, 이번 달 남은 예산을 확인한다. 웹은 집 PC·태블릿에서 내역을 정리할 때 쓴다. (2026-12-12 사용자 확인)

## Product Purpose

달력 위에서 수입·지출을 기록하고 그룹·분류별로 모아 보는 가계부. 성공 기준: 기록이 몇 초 안에 끝나고, 이번 달 상태(수입·지출·합계·예산)를 첫 화면에서 바로 읽는다.

## Positioning

달력이 첫 화면인 가족 공용 가계부. 웹(mnck.vercel.app)과 iPhone/iPad 앱이 같은 가계부로 동기화된다.

## Operating Context

달력에서 날짜 선택 → 그날 내역 확인·추가. 영수증·카드 내역 사진 인식, 반복 내역, 그룹별 예산, 초대 코드 가족 공유, 백업·복원.

## Capabilities and Constraints

- 표면: React/Vite 웹(`web/`, 데모 `?demo=1`), SwiftUI iOS 앱(`MoneyCheck/`, iOS 26.2, iPhone + iPad). Android 없음.
- 용어 고정: 수입 / 지출 / 고정 지출, 그룹, 분류(결제수단), 카테고리, 월간 합계 / 연간 합계.
- 사용자 설정: 테마 5종(System, Light, Dark, Pink, BlackPink), 글꼴 20종(글자·숫자 모두에 적용: 주아(기본, 앱에 포함), 처음 고를 때 내려받는 무료 글꼴 Pretendard·개구·고운돋움·도현·감자꽃·나눔펜·하이멜로디·해바라기·베이글, 시스템 폰트, 명조체(고운바탕, 처음 고를 때 내려받기), 둥근 고딕, 고정폭 폰트, 얇은 캡션, 직접 만든 동글·뚱글·말랑·쓱싹·콩알), 달력 시작 요일, 연간 합계 표시.
- 분류·카테고리 24색 팔레트와 기본 카테고리 색은 두 플랫폼 공용 데이터(동기화 계약)라 바꾸지 않는다.

## Brand Commitments

- 이름 MoneyCheck, 문구는 한국어 해요체.
- 따뜻한 베이지 종이 바탕(#F7F2E6)이 정체성. 앱 아이콘은 파란 바탕 + 금색 동전 + 체크.
- 방향(2026-12-12 사용자 결정): "따뜻한 종이·장부 느낌 다듬기", 밝은·어두운 테마 모두 1급. 강조색은 만년필 청색 #2B4FA0.

## Evidence on Hand

데모 데이터 `web/src/data/demo.ts`, 스토어 스크린샷 절차 `docs/store-screenshots.md`. 후기·수치 같은 주장 자료는 없다(지어내지 않는다).

## Product Principles

1. 기록이 먼저다: 입력 경로를 꾸밈이 가리지 않는다.
2. 숫자가 주인공이다: 금액은 항상 정렬되고 한눈에 비교된다.
3. 두 플랫폼은 같은 가계부다: 색·용어·위계가 같고 조작은 각 플랫폼 방식이다.
4. 사용자가 고른 테마·글꼴을 존중한다.

## Accessibility & Inclusion

WCAG AA 대비, 키보드 포커스 표시, 움직임 줄이기, iOS Dynamic Type·VoiceOver 라벨 유지.
