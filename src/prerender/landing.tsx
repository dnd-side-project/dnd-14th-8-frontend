import type { PropsWithChildren } from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router";
import { App } from "@/app";

// React 19는 <head> 없이 그릴 때 이미지 preload를 결과 맨 앞에 붙인다. preload는
// plugins/prerender-landing.ts가 <head> 맨 앞에 따로 넣으므로 #root 안에서는 뺀다.
const LEADING_PRELOADS = /^(?:<link rel="preload" as="image"[^>]*\/>)+/;

function LandingRouter({ children }: PropsWithChildren) {
  return <StaticRouter location="/">{children}</StaticRouter>;
}

// 미리 그릴 때는 새 버전 안내가 열리지 않으므로 아무것도 하지 않는다.
function skipRefresh() {}

// 빌드할 때 Node에서 "/" 첫 화면을 HTML로 그린다(plugins/prerender-landing.ts가 부른다).
// 브라우저는 이 HTML에 hydrateRoot로 이벤트를 붙이므로(main.tsx) 랜딩 화면만이 아니라
// main.tsx와 같은 앱 전체 트리를 그린다. 브라우저가 처음 그린 결과와 다르면
// landing-hydration.test.tsx가 실패한다.
export function renderLandingHtml() {
  return renderToString(
    <App Router={LandingRouter} onRefresh={skipRefresh} />,
  ).replace(LEADING_PRELOADS, "");
}
