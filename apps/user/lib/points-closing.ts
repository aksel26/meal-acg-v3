import { getToday } from "utils";

// 2026년 사용분 마감. 마감일(KST 0시)부터 직원은 2026년 내역을 등록·수정·삭제할 수 없다.
// 마감 뒤 예외는 P&C팀이 admin 사용내역 검토에서 처리한다.
const CLOSED_FROM = "2027-01-04";
const FIRST_OPEN_USED_AT = "2027-01-01";

export const POINTS_CLOSED_MESSAGE =
  "2026년 내역은 마감됐어요. P&C팀에 문의해 주세요.";

/** usedAt, today: "YYYY-MM-DD" */
export function isPointsClosed(usedAt: string, today = getToday()): boolean {
  return today >= CLOSED_FROM && usedAt < FIRST_OPEN_USED_AT;
}
