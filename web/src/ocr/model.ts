// Recognition data for Tesseract (LSTM). Files are downloaded once and kept in IndexedDB (./dataCache).

export interface ModelFile {
  lang: string
  /** Mirrors, tried in order. */
  urls: string[]
  /** Bytes as delivered to fetch() (after Content-Encoding is undone); used for progress. */
  bytes: number
}

export interface OcrModel {
  id: string
  label: string
  /** Float LSTM weights (need a core build with the float dot product). */
  float: boolean
  files: ModelFile[]
}

export type ModelId = 'best' | 'bestInt'

export const MODELS: Record<ModelId, OcrModel> = {
  /** tessdata_best 4.1.0: float LSTM models, the most accurate Tesseract data. ~28 MB (served brotli-compressed). */
  best: {
    id: 'tessdata_best-4.1.0',
    label: 'tessdata_best 4.1.0 (float LSTM)',
    float: true,
    files: ['kor', 'eng'].map((lang) => ({
      lang,
      urls: [
        `https://cdn.jsdelivr.net/gh/tesseract-ocr/tessdata_best@4.1.0/${lang}.traineddata`,
        `https://raw.githubusercontent.com/tesseract-ocr/tessdata_best/4.1.0/${lang}.traineddata`,
      ],
      bytes: lang === 'kor' ? 12_528_128 : 15_400_601,
    })),
  },
  /** tesseract.js default for LSTM: tessdata_best converted to int (gzip). ~4.5 MB. */
  bestInt: {
    id: 'tesseract.js-data-4.0.0_best_int',
    label: '@tesseract.js-data 4.0.0_best_int (int LSTM)',
    float: false,
    files: ['kor', 'eng'].map((lang) => ({
      lang,
      urls: [`https://cdn.jsdelivr.net/npm/@tesseract.js-data/${lang}@1.0.0/4.0.0_best_int/${lang}.traineddata.gz`],
      bytes: lang === 'kor' ? 1_572_336 : 2_952_873,
    })),
  },
}

export const DEFAULT_MODEL: ModelId = 'best'

export const cacheKey = (model: OcrModel, file: ModelFile) => `${model.id}/${file.lang}`
