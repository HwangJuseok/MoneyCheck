// Text of the receipt-AI consent sheet (web). iOS keeps the same wording in OCRImportView / settings.
// Bump AI_CONSENT_VERSION when the meaning changes so users are asked again.
export const AI_CONSENT_VERSION = 1

export const AI_CONSENT_TITLE = 'AI로 영수증을 읽을까요?'

export const AI_CONSENT_POINTS: readonly string[] = [
  '고른 사진과 분류 목록, 오늘 날짜를 Anthropic(미국)의 Claude AI로 보내 내역을 읽어요.',
  'Anthropic은 이 데이터를 AI 학습에 쓰지 않고, 안전 점검을 위해 최대 30일 보관한 뒤 지워요.',
  'MoneyCheck 서버는 사진을 저장하지 않아요. 사용량(시각·장수·비용)만 기록해요.',
  '동의하지 않아도 사진은 이 기기 안에서 읽을 수 있어요. 설정에서 언제든 바꿀 수 있어요.',
]

export const AI_CONSENT_AGREE = '동의하고 AI로 읽기'
export const AI_CONSENT_DECLINE = '기기 안에서만 읽기'
