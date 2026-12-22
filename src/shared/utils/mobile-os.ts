export type MobileOs = "ios" | "android";

/**
 * 휴대폰과 태블릿의 운영체제를 브라우저 정보로 가린다. 컴퓨터면 null이다.
 *
 * 아이패드는 iPadOS 13부터 기본으로 컴퓨터용 사이트를 요청해 브라우저 정보가 Mac과 같다.
 * Mac에는 터치 화면이 없으므로, Mac으로 보이는데 동시에 누를 수 있는 손가락이 둘 이상이면 아이패드로 본다.
 */
export function getMobileOs({
  userAgent,
  maxTouchPoints,
}: {
  userAgent: string;
  maxTouchPoints: number;
}): MobileOs | null {
  if (/Android/i.test(userAgent)) return "android";
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios";
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return "ios";
  return null;
}
