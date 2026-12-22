import { describe, expect, it } from "vitest";
import { getMobileOs } from "./mobile-os";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const IPAD_MOBILE =
  "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
/** 아이패드가 컴퓨터용 사이트를 요청할 때(기본값)와 Mac Safari의 브라우저 정보는 같다. */
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const KAKAOTALK_IPHONE = `${IPHONE} KAKAOTALK 10.8.0`;
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

describe("getMobileOs", () => {
  it("아이폰과 휴대폰용 사이트를 요청한 아이패드는 iOS다", () => {
    expect(getMobileOs({ userAgent: IPHONE, maxTouchPoints: 5 })).toBe("ios");
    expect(getMobileOs({ userAgent: IPAD_MOBILE, maxTouchPoints: 5 })).toBe(
      "ios",
    );
  });

  it("Mac으로 보여도 터치 화면이면 아이패드라 iOS다", () => {
    expect(getMobileOs({ userAgent: MAC, maxTouchPoints: 5 })).toBe("ios");
  });

  it("터치 화면이 없는 Mac은 컴퓨터다", () => {
    expect(getMobileOs({ userAgent: MAC, maxTouchPoints: 0 })).toBeNull();
  });

  it("안드로이드 휴대폰은 안드로이드다", () => {
    expect(getMobileOs({ userAgent: ANDROID, maxTouchPoints: 5 })).toBe(
      "android",
    );
  });

  it("앱 안 브라우저도 운영체제로 가린다", () => {
    expect(
      getMobileOs({ userAgent: KAKAOTALK_IPHONE, maxTouchPoints: 5 }),
    ).toBe("ios");
  });

  it("터치 화면이 있어도 Windows는 컴퓨터다", () => {
    expect(getMobileOs({ userAgent: WINDOWS, maxTouchPoints: 10 })).toBeNull();
  });
});
