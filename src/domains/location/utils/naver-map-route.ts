import type { MobileOs } from "@/shared/utils/mobile-os";

/**
 * 네이버 지도 앱 길찾기 주소(#309). NAVER Cloud 문서 "지도 앱 연동 URL Scheme"을 따른다.
 * https://guide.ncloud-docs.com/docs/application-maps-url-scheme-vpc
 *
 * 문서에는 웹 길찾기 주소와 출발 시각을 넣는 칸이 없다. 그래서 휴대폰에서만 앱으로 열고, 출발 시각은 앱이 정한다.
 */

/** 대중교통은 public, 자동차는 car다. 두 주소는 앱에서 서로 다른 길찾기 화면으로 열린다(2026-12-21 아이폰에서 확인). */
export type NaverMapRouteMode = "public" | "car";

export interface NaverMapRoutePlace {
  latitude: number;
  longitude: number;
  /** 앱의 출발지, 도착지 칸에 보일 이름 */
  name: string;
}

/** 문서는 appname에 앱 이름이나, 모바일 웹이면 웹 페이지 주소를 넣으라고 한다. */
const NAVER_MAP_APP_NAME = "https://moyeorak.site";

/** 안드로이드 모바일 웹은 문서대로 intent 주소로 연다. 앱이 없으면 브라우저가 Play 스토어의 이 앱으로 보낸다. */
const ANDROID_INTENT_SUFFIX =
  "#Intent;scheme=nmap;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;end";

/** 아이폰에 앱이 없을 때 보낼 앱스토어 주소. 문서 예제의 주소를 https로 쓴다. */
export const NAVER_MAP_APP_STORE_URL =
  "https://itunes.apple.com/app/id311867728?mt=8";

/** 앱 주소를 연 뒤 이 시간이 지나도 화면이 그대로면 앱이 없다고 보고 앱스토어로 보낸다(문서 예제). */
const APP_STORE_FALLBACK_DELAY_MS = 1500;
/**
 * 타이머가 이보다 늦게 불리면 앱스토어로 보내지 않는다(문서 예제). 앱이 열려 브라우저가 멈췄다가 돌아오면
 * 타이머가 늦게 불리는데, 그때 앱스토어가 열리면 안 된다.
 */
const APP_STORE_FALLBACK_LATE_MS = 2000;

/** 길찾기 주소의 경로와 값. 이름은 앱에 그대로 보이도록 encodeURIComponent로 넣는다(공백이 +가 되지 않게). */
function getRoutePath({
  mode,
  from,
  to,
}: {
  mode: NaverMapRouteMode;
  from: NaverMapRoutePlace;
  to: NaverMapRoutePlace;
}) {
  const params = [
    ["slat", String(from.latitude)],
    ["slng", String(from.longitude)],
    ["sname", from.name],
    ["dlat", String(to.latitude)],
    ["dlng", String(to.longitude)],
    ["dname", to.name],
    ["appname", NAVER_MAP_APP_NAME],
  ]
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");

  return `route/${mode}?${params}`;
}

/** 고른 교통수단으로 네이버 지도 앱의 길찾기를 여는 주소. 아이폰은 앱 주소, 안드로이드는 intent 주소다. */
export function getNaverMapRouteHref({
  os,
  mode,
  from,
  to,
}: {
  os: MobileOs;
  mode: NaverMapRouteMode;
  from: NaverMapRoutePlace;
  to: NaverMapRoutePlace;
}) {
  const path = getRoutePath({ mode, from, to });

  return os === "android"
    ? `intent://${path}${ANDROID_INTENT_SUFFIX}`
    : `nmap://${path}`;
}

/**
 * 아이폰에서 앱 주소를 연 직후에 부른다. 1.5초 안에 앱이 열려 화면이 가려지지 않으면 앱스토어로 보낸다(문서 예제).
 * 화면이 가려지거나 페이지를 떠나면 보내지 않는다. 돌려준 함수로 직접 멈출 수도 있다.
 */
export function startAppStoreFallback({
  doc = document,
  win = window,
  now = Date.now,
}: {
  doc?: Document;
  win?: Window;
  now?: () => number;
} = {}) {
  const startedAt = now();

  const stop = () => {
    win.clearTimeout(timer);
    doc.removeEventListener("visibilitychange", handleVisibilityChange);
    win.removeEventListener("pagehide", stop);
  };

  function handleVisibilityChange() {
    if (doc.visibilityState === "hidden") stop();
  }

  const timer = win.setTimeout(() => {
    stop();
    if (doc.visibilityState === "hidden") return;
    if (now() - startedAt >= APP_STORE_FALLBACK_LATE_MS) return;
    win.location.href = NAVER_MAP_APP_STORE_URL;
  }, APP_STORE_FALLBACK_DELAY_MS);

  doc.addEventListener("visibilitychange", handleVisibilityChange);
  win.addEventListener("pagehide", stop);

  return stop;
}
