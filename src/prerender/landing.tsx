import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { LandingPage } from "@/domains/meeting/pages";

// React 19는 <head> 없이 그릴 때 이미지 preload를 결과 맨 앞에 붙인다. preload는
// plugins/prerender-landing.ts가 <head> 맨 앞에 따로 넣으므로 #root 안에서는 뺀다.
const LEADING_PRELOADS = /^(?:<link rel="preload" as="image"[^>]*\/>)+/;

// 빌드할 때 Node에서 랜딩 첫 화면을 HTML로 그린다(plugins/prerender-landing.ts가 부른다).
// 브라우저에서는 createRoot가 이 HTML을 지우고 다시 그리므로 앱 전체가 아니라
// 첫 화면에 보이는 <main>만 그린다. 외부 SDK를 받는 동안에도 이 HTML은 그려진다.
export function renderLandingHtml() {
  return renderToString(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  ).replace(LEADING_PRELOADS, "");
}
