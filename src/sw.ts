/// <reference lib="webworker" />
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  type PrecacheEntry,
  precacheAndRoute,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
};

// 갱신 토스트에서 "새로고침"을 누르면 기다리던 새 서비스 워커를 바로 켠다(main.tsx의 registerSW).
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    void self.skipWaiting();
  }
});

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// "/"는 랜딩을 미리 그려 둔 landing.html로, 다른 화면은 빈 #root인 app.html로 답한다.
// "/"를 precacheAndRoute의 directoryIndex로 주면 iPhone Safari가 HTML을 늦게 읽어
// 카드가 한 프레임 비어 보였다(#295). 다른 화면처럼 NavigationRoute로 주면 생기지 않는다.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL("landing.html"), {
    allowlist: [/^\/(?:\?.*)?$/],
  }),
);
registerRoute(
  new NavigationRoute(createHandlerBoundToURL("app.html"), {
    denylist: [/^\/api\//],
  }),
);
