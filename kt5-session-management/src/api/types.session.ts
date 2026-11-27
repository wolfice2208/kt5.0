/** Детализация события об истёкшей сессии. */
export interface SessionExpiredDetail {
  /** Человекочитаемая причина (например, «Refresh-токен отсутствует»). */
  reason: string;
  /** Момент события, мс. */
  at: number;
}
