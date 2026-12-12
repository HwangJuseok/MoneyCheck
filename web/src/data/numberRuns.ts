// Number runs of mixed text (iOS MCNumberedText.runs, includeUnits), used by components/NumberedText.tsx.
//
// Since 숫자 글꼴 was merged into 글꼴, number runs use the same face as the text (styles/themes.css --font-amount);
// NumberedText still marks them so they get tabular digits and the number-element styling in one place.

/** Hangul units kept with the number right before them ("12월", "3건", "31,750원"). */
export const NUMERAL_UNITS = '원년월일건만억'

/** A piece of mixed text: a number run or other text. */
export interface NumberRun {
  text: string
  isNumber: boolean
}

/**
 * Splits mixed text into number runs and the rest: a number run is ASCII digits and , . % + - / : (and U+2212
 * minus), plus any of 원 년 월 일 건 만 억 right after it. So "2026년 12월 12일 토요일" → "2026년" " " "12월" " " "12일"
 * " 토요일": the 일 of 토요일 stays text.
 */
export function numberRuns(text: string): NumberRun[] {
  const runs: NumberRun[] = []
  for (const character of text) {
    let isNumber = /[0-9,.%+\-/:−]/.test(character)
    if (!isNumber && NUMERAL_UNITS.includes(character) && runs.at(-1)?.isNumber === true) isNumber = true
    const last = runs.at(-1)
    if (last && last.isNumber === isNumber) last.text += character
    else runs.push({ text: character, isNumber })
  }
  return runs
}
