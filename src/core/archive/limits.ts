const MB = 1024 ** 2
/** file은 코드 한 개의 한도. SQL은 하나라도 빠지면 판정이 틀리므로 전체 한도만 적용한다. */
export const LIMITS = { compressed: 20 * MB, unpacked: 100 * MB, files: 5000, file: 2 * MB }
