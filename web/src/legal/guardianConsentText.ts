// Text of the guardian consent screen for a child (만 14세 미만) account (docs/CHILD_CONSENT_PLAN.md §3-5),
// and of the public /guardian-confirm page. Bump GUARDIAN_CONSENT_VERSION when the meaning changes.
export const GUARDIAN_CONSENT_VERSION = 1

export const GUARDIAN_CONSENT_TITLE = '자녀 계정 만들기'

export const GUARDIAN_CONSENT_INTRO =
  '만 14세 미만 자녀가 MoneyCheck를 쓰려면 법정대리인(보호자)의 동의가 필요해요. 아래 내용을 읽고 동의해 주세요.'

export interface GuardianConsentSection {
  heading: string
  bullets: string[]
}

export const GUARDIAN_CONSENT_SECTIONS: readonly GuardianConsentSection[] = [
  {
    heading: '수집·이용 목적',
    bullets: ['자녀가 보호자의 가족 가계부에 참여해 내역을 보고 적을 수 있게 하기 위해서예요.', '보호자의 동의를 확인하고 기록하기 위해서예요.'],
  },
  {
    heading: '수집하는 항목',
    bullets: [
      '자녀: 이메일 주소와 이름(자녀가 로그인한 Google·Apple 계정에서 받아요), 태어난 해와 달, 자녀가 적은 가계부 내용',
      '보호자: 동의한 시각과 동의 내용, 확인 메일을 보낸 기록(가린 이메일 주소)',
    ],
  },
  {
    heading: '보유 기간',
    bullets: [
      '자녀 계정을 지우거나 동의를 철회할 때까지 보관하고, 그때 자녀의 계정과 로그인 정보를 바로 지워요.',
      '자녀가 적은 내역은 가족 가계부의 일부라 가계부에 남아요. 가계부의 마지막 구성원이 나가면 함께 지워져요.',
      '동의하고 철회한 기록(시각, 자녀가 태어난 해와 달)은 동의를 확인한 증거로 남겨 둬요. 자녀의 이메일과 이름은 남기지 않아요.',
    ],
  },
]

export const GUARDIAN_CONSENT_REFUSAL = '동의하지 않을 수 있어요. 동의하지 않으면 자녀는 MoneyCheck에 가입할 수 없어요.'

export const GUARDIAN_BIRTH_LABEL = '자녀가 태어난 해와 달'

export const GUARDIAN_CHECK_IS_GUARDIAN = '본인은 이 아동의 법정대리인입니다'
export const GUARDIAN_CHECK_PRIVACY = '자녀의 개인정보 수집·이용에 동의합니다'
export const GUARDIAN_CHECK_AI = '자녀의 영수증 사진을 AI(Anthropic, 미국)로 보내는 것에 동의합니다'
export const GUARDIAN_REQUIRED_TAG = '(필수)'
export const GUARDIAN_OPTIONAL_TAG = '(선택)'
export const GUARDIAN_AI_NOTE = '동의하지 않아도 자녀는 사진을 기기 안에서 읽어 쓸 수 있어요. 나중에 자녀 계정 화면에서 바꿀 수 있어요.'

export const GUARDIAN_CONSENT_SUBMIT = '동의하고 확인 메일 받기'
export const GUARDIAN_CONSENT_EMAIL_NOTE = '동의를 마치려면 보호자 계정 이메일로 보내는 확인 메일의 링크를 눌러야 해요.'

// /guardian-confirm
export const GUARDIAN_CONFIRM_TITLE = '자녀 계정 동의 확인'
export const GUARDIAN_CONFIRM_EXPLAIN = [
  'MoneyCheck에서 만 14세 미만 자녀의 계정을 만들기 위해 보호자 동의를 확인하는 페이지예요.',
  '설정에서 자녀 계정 동의를 요청한 보호자라면 아래 버튼을 눌러 주세요. 확인하면 자녀에게 알려 줄 초대 코드가 만들어져요.',
  '요청한 적이 없다면 버튼을 누르지 말고 이 페이지를 닫아 주세요.',
] as const
export const GUARDIAN_CONFIRM_BUTTON = '동의 확인'
export const GUARDIAN_CONFIRM_SUCCESS = '동의가 확인됐어요. 설정의 자녀 계정에서 초대 코드를 자녀에게 알려 주세요.'
/** The same link pressed again after the consent was confirmed (server answers already:true). */
export const GUARDIAN_CONFIRM_ALREADY = '이미 동의가 확인됐어요. 설정의 자녀 계정에서 초대 코드를 확인해 주세요.'
export const GUARDIAN_CONFIRM_INVALID = '이미 확인했거나 맞지 않는 링크예요. 설정의 자녀 계정에서 상태를 확인해 주세요.'
export const GUARDIAN_CONFIRM_EXPIRED = '확인 링크가 만료됐어요. 설정의 자녀 계정에서 확인 메일을 다시 보내 주세요.'
export const GUARDIAN_CONFIRM_RATE_LIMITED = '잠시 뒤에 다시 시도해 주세요.'
export const GUARDIAN_CONFIRM_FAILED = '지금은 확인할 수 없어요. 잠시 후 다시 시도해 주세요.'
