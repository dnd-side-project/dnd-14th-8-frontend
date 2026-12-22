import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getNaverMapRouteHref,
  NAVER_MAP_APP_STORE_URL,
  startAppStoreFallback,
} from "./naver-map-route";

const FROM = { latitude: 37.4979, longitude: 127.0276, name: "강남역 2호선" };
const TO = { latitude: 37.5572, longitude: 126.9235, name: "홍대입구역" };

/** 2026-12-21 아이폰에서 연 시험 주소와 같은 값과 순서다. 출발 이름만 공백이 든 이름으로 바꿨다. */
const QUERY =
  "slat=37.4979&slng=127.0276&sname=%EA%B0%95%EB%82%A8%EC%97%AD%202%ED%98%B8%EC%84%A0&dlat=37.5572&dlng=126.9235&dname=%ED%99%8D%EB%8C%80%EC%9E%85%EA%B5%AC%EC%97%AD&appname=https%3A%2F%2Fmoyeorak.site";

describe("getNaverMapRouteHref", () => {
  it("아이폰은 앱 주소로 대중교통과 자동차 길찾기를 연다", () => {
    expect(
      getNaverMapRouteHref({ os: "ios", mode: "public", from: FROM, to: TO }),
    ).toBe(`nmap://route/public?${QUERY}`);
    expect(
      getNaverMapRouteHref({ os: "ios", mode: "car", from: FROM, to: TO }),
    ).toBe(`nmap://route/car?${QUERY}`);
  });

  it("안드로이드는 앱이 없으면 Play 스토어로 보내는 intent 주소로 연다", () => {
    expect(
      getNaverMapRouteHref({
        os: "android",
        mode: "public",
        from: FROM,
        to: TO,
      }),
    ).toBe(
      `intent://route/public?${QUERY}#Intent;scheme=nmap;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;end`,
    );
  });

  it("이름의 &, #, 공백이 다른 값이나 intent 끝을 깨지 않는다", () => {
    const href = getNaverMapRouteHref({
      os: "android",
      mode: "car",
      from: { ...FROM, name: "A&B #1 카페" },
      to: TO,
    });

    expect(href).toContain("sname=A%26B%20%231%20%EC%B9%B4%ED%8E%98&");
    expect(href.split("#")).toHaveLength(2);
  });
});

/** 페이지 숨김과 떠나기를 흉내 내는 문서와 창. 타이머는 vitest 가짜 타이머를 쓴다. */
function createPage() {
  const doc = new EventTarget() as EventTarget & {
    visibilityState: DocumentVisibilityState;
  };
  doc.visibilityState = "visible";
  const win = Object.assign(new EventTarget(), {
    setTimeout,
    clearTimeout,
    location: { href: "https://moyeorak.site/meetings/m1" },
  });
  return {
    doc,
    win,
    hide() {
      doc.visibilityState = "hidden";
      doc.dispatchEvent(new Event("visibilitychange"));
    },
    start(now?: () => number) {
      return startAppStoreFallback({
        doc: doc as unknown as Document,
        win: win as unknown as Window,
        now,
      });
    },
  };
}

describe("startAppStoreFallback", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("1.5초가 지나도 화면이 그대로면 앱스토어로 보낸다", () => {
    const page = createPage();
    page.start();

    vi.advanceTimersByTime(1499);
    expect(page.win.location.href).toBe("https://moyeorak.site/meetings/m1");

    vi.advanceTimersByTime(1);
    expect(page.win.location.href).toBe(NAVER_MAP_APP_STORE_URL);
  });

  it("앱이 열려 화면이 가려지면 보내지 않는다", () => {
    const page = createPage();
    page.start();

    vi.advanceTimersByTime(500);
    page.hide();
    vi.advanceTimersByTime(5000);

    expect(page.win.location.href).toBe("https://moyeorak.site/meetings/m1");
  });

  it("숨김 알림이 오기 전에 타이머가 불려도 화면이 가려져 있으면 보내지 않는다", () => {
    const page = createPage();
    page.start();

    page.doc.visibilityState = "hidden";
    vi.advanceTimersByTime(1500);

    expect(page.win.location.href).toBe("https://moyeorak.site/meetings/m1");
  });

  it("페이지를 떠나면 보내지 않는다", () => {
    const page = createPage();
    page.start();

    page.win.dispatchEvent(new Event("pagehide"));
    vi.advanceTimersByTime(5000);

    expect(page.win.location.href).toBe("https://moyeorak.site/meetings/m1");
  });

  it("브라우저가 멈췄다가 타이머가 2초 넘게 늦게 불리면 보내지 않는다", () => {
    const page = createPage();
    let clock = 0;
    page.start(() => clock);

    clock = 2000;
    vi.advanceTimersByTime(1500);

    expect(page.win.location.href).toBe("https://moyeorak.site/meetings/m1");
  });

  it("돌려준 함수로 멈출 수 있다", () => {
    const page = createPage();
    const stop = page.start();

    stop();
    vi.advanceTimersByTime(5000);

    expect(page.win.location.href).toBe("https://moyeorak.site/meetings/m1");
  });
});
