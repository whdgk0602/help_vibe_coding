export type AnalyzeErrorKind = 'not-zip' | 'too-large' | 'too-many' | 'unsafe-path' | 'encrypted' | 'unsupported'

/** 올린 ZIP을 점검할 수 없는 이유 */
export class AnalyzeError extends Error {
  constructor(readonly kind: AnalyzeErrorKind) {
    super(kind)
  }
}
