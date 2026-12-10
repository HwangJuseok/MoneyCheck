// Copy and figures of the landing page (docs/EDITORIAL_REDESIGN_PLAN.md §3-3). Every claim follows README.md §3,
// src/legal/privacy.ts and src/legal/support.ts. The numbers in LANDING_NUMBERS are checked against the code by
// landingContent.test.ts; AI usage limits are not written here (they change) — the copy links to 도움말 instead.

import { LEGAL_PATHS } from '../../legal/route'
import calendarFigure from '../../assets/landing/calendar.png'
import desktopFigure from '../../assets/landing/desktop.png'
import familyFigure from '../../assets/landing/family.png'
import groupsFigure from '../../assets/landing/groups.png'
import importFigure from '../../assets/landing/import.png'

export const LANDING_NUMBERS = {
  /** Photos per receipt import (OcrImport.logic.ts MAX_IMAGES). */
  ocrMaxImages: 5,
  /** Family invite code length (create_invite_code in supabase/migrations; Onboarding.tsx CODE_LENGTH). */
  inviteCodeLength: 8,
  /** Days a family invite code stays valid (create_invite_code: interval '7 days'). */
  inviteValidDays: 7,
} as const

export interface LandingLink {
  label: string
  href: string
}

/** Text with inline links. */
export type RichText = readonly (string | LandingLink)[]

export interface LandingFigure {
  src: string
  /** File name in src/assets/landing (landingContent.test.ts checks width / height against it). */
  file: string
  width: number
  height: number
  alt: string
  caption: string
}

export interface LandingFeature {
  id: string
  number: string
  label: string
  title: string
  body: string
  items?: readonly string[]
  note?: RichText
  figure: LandingFigure
}

const N = LANDING_NUMBERS

export const HELP_LINK: LandingLink = { label: '도움말', href: LEGAL_PATHS.support }
export const TERMS_LINK: LandingLink = { label: '이용약관', href: LEGAL_PATHS.terms }
export const PRIVACY_LINK: LandingLink = { label: '개인정보처리방침', href: LEGAL_PATHS.privacy }

export const HERO = {
  eyebrow: '가계부 · 웹과 아이폰',
  title: '달력에 적는 우리 집 가계부',
  lead: '수입과 지출을 달력에 적어 두면 한 달이 한눈에 보여요. 혼자 써도 좋고, 가족과 같은 가계부를 함께 써도 좋아요. 아이폰 앱과도 자동으로 맞춰져요.',
} as const

export const START = {
  title: '시작하기',
  lead: '로그인하기 전에 나이를 먼저 확인해요.',
} as const

export const MODES = [
  {
    title: '혼자 쓸 때',
    body: '영수증 사진으로 빠르게 적고, 달력으로 이번 달 흐름을 봐요. 예산 막대로 남은 돈을 확인해요.',
  },
  {
    title: '가족과 쓸 때',
    body: '초대 코드로 같은 가계부를 쓰고, 그룹으로 지출을 나눠 봐요. 누가 적어도 모두의 화면에 반영돼요.',
  },
] as const

const DEMO = '(데모 데이터)'

export const FEATURES: readonly LandingFeature[] = [
  {
    id: 'calendar',
    number: '01',
    label: '달력',
    title: '쓴 날에 적고, 한 달로 읽어요',
    body: '날짜 칸마다 그날의 수입과 지출 합계가 보여요. 날짜를 누르면 그날 내역이 펼쳐지고, 달력을 좌우로 밀면 달이 바뀌어요.',
    items: ['월급날 기준 또는 달력 한 달 기준 예산 기간', '계산기 자판', '반복 내역'],
    figure: {
      src: calendarFigure,
      file: 'calendar.png',
      width: 780,
      height: 1688,
      alt: '휴대폰 화면의 MoneyCheck 메인 화면. 위에 이번 달 수입·지출 합계와 예산 막대, 가운데에 날짜마다 금액이 적힌 12월 달력, 아래에 선택한 날짜의 내역 목록이 있다.',
      caption: `그림 1 — 달력과 선택한 날의 내역 ${DEMO}`,
    },
  },
  {
    id: 'receipt',
    number: '02',
    label: '영수증',
    title: '영수증은 사진으로 올려요',
    body: `영수증이나 카드 내역 캡처를 올리면 AI가 내역을 골라 입력 후보로 보여 줘요. 맞는지 확인하고 고친 뒤 저장하면 돼요. 한 번에 ${N.ocrMaxImages}장까지 올릴 수 있어요.`,
    note: [
      'AI 인식은 처음 쓸 때 동의를 받아요. 동의한 경우에만 사진을 Anthropic(미국)의 AI로 보내고, MoneyCheck 서버에는 사진을 저장하지 않아요. 동의하지 않으면 기기 안에서만 읽어요. 인식 결과는 틀릴 수 있고, 하루·한 달 사용량에 한도가 있어요(',
      HELP_LINK,
      ').',
    ],
    figure: {
      src: importFigure,
      file: 'import.png',
      width: 780,
      height: 1688,
      alt: `영수증 가져오기 화면. 사진 추가 칸과 "영수증 또는 카드 내역 사진을 최대 ${N.ocrMaxImages}장 선택해 주세요" 안내, 사진 선택 버튼이 있다.`,
      caption: `그림 2 — 영수증 가져오기 화면 ${DEMO}`,
    },
  },
  {
    id: 'family',
    number: '03',
    label: '가족',
    title: '가족과 같은 가계부를 함께 써요',
    body: '초대 코드를 보내면 가족이 같은 가계부에 들어와요. 누가 적든 모두의 화면에 반영되고, 아이폰 앱에서 적은 내역도 같은 가계부로 맞춰져요.',
    items: [`초대 코드 ${N.inviteCodeLength}자리·${N.inviteValidDays}일 유효`, '만 14세 미만 자녀는 보호자 동의를 거쳐 참여'],
    figure: {
      src: familyFigure,
      file: 'family.png',
      width: 780,
      height: 1688,
      alt: '설정의 계정 및 가족 공유 화면. 가계부 구성원으로 소유자와 가족 두 사람이 보이고, 그 아래에 가족 초대 코드가 있다.',
      caption: `그림 3 — 설정의 계정 및 가족 공유 ${DEMO}`,
    },
  },
  {
    id: 'groups',
    number: '04',
    label: '그룹·예산',
    title: '그룹으로 나눠 보고, 예산을 확인해요',
    body: '카드·현금·용돈처럼 분류를 만들고 그룹으로 묶으면, 탭 하나로 그 그룹의 달력과 합계만 볼 수 있어요. 그룹마다 월 예산을 정하면 쓴 비율과 남은 금액이 막대로 보여요.',
    figure: {
      src: groupsFigure,
      file: 'groups.png',
      width: 780,
      height: 624,
      alt: '메인 화면 위쪽. 생활비 그룹 탭을 고른 상태로, 생활비 그룹의 수입·지출 합계와 "생활비 예산 39% 사용 · 남은 금액 368,700원" 막대, 그 그룹의 분류 칩이 보인다.',
      caption: `그림 4 — 그룹 탭과 예산 막대 ${DEMO}`,
    },
  },
]

export const MORE = {
  title: '그 밖에',
  items: [
    { term: '그래프', detail: '주간·월간·연간 카테고리 비율' },
    { term: '검색', detail: '메모·기간·금액·카테고리·분류' },
    { term: '백업과 복원', detail: '아이폰 앱과 같은 형식' },
    { term: '테마와 글꼴', detail: '테마 5종·글꼴 5종' },
    { term: '홈 화면에 추가', detail: '앱 아이콘과 시작 화면으로 열어요' },
    { term: '넓은 화면', detail: '달력 옆에 목록과 그래프' },
  ],
  figure: {
    src: desktopFigure,
    file: 'desktop.png',
    width: 1440,
    height: 900,
    alt: '넓은 화면의 MoneyCheck. 왼쪽에 달력, 오른쪽 패널에 이번 달 지출의 카테고리별 도넛 그래프와 비율 목록이 있다.',
    caption: `그림 5 — 넓은 화면: 달력 옆의 그래프 ${DEMO}`,
  } satisfies LandingFigure,
} as const

export const PRIVACY = {
  eyebrow: '개인정보',
  title: '기록은 조심해서 다뤄요',
  items: ['광고·분석용 추적 도구 없음', '같은 가계부 구성원만 열람', 'AI 학습에 쓰지 않음', '설정에서 언제든 계정 삭제'],
  links: [PRIVACY_LINK, TERMS_LINK, HELP_LINK],
} as const

export const CLOSING = {
  title: '이번 달부터 달력에 적어 보세요',
  action: '시작하기',
} as const

export const FOOTER = {
  line: 'MoneyCheck — 달력으로 보는 우리 집 가계부',
  links: [TERMS_LINK, PRIVACY_LINK, HELP_LINK],
} as const
