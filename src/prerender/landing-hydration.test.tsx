// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { hydrateRoot, type Root } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ReactRouterProvider } from "@/shared/providers/react-router-provider";

// 빌드는 운영 모드로 그리므로 개발 모드에서만 그리는 React Query 개발 도구를 끈다.
// 이 값은 모듈을 불러올 때 읽으므로 앱을 불러오기 전에 바꾼다.
vi.stubEnv("DEV", false);
const { App } = await import("@/app");
const { renderLandingHtml } = await import("@/prerender/landing");

function skipRefresh() {}

// 브라우저는 미리 그린 landing.html에 hydrateRoot로 이벤트를 붙인다(main.tsx). 브라우저가 처음
// 그린 결과와 글자가 다르면 React는 오류를 알리고(onRecoverableError) 그 부분을 새로 그린다.
// 속성이 다르면 개발 모드에서 console.error로 경고만 하고 고치지 않을 수 있다.
it("hydrates the prerendered landing without mismatches and keeps the card images", async () => {
  // 빌드할 때처럼 window와 document 없이 그린다.
  vi.stubGlobal("window", undefined);
  vi.stubGlobal("document", undefined);
  let html: string;
  try {
    html = renderLandingHtml();
  } finally {
    vi.unstubAllGlobals();
  }

  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.append(container);
  const cardImages = [...container.querySelectorAll("img")];

  const recoverableErrors: unknown[] = [];
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  let root: Root | undefined;
  try {
    await act(async () => {
      root = hydrateRoot(
        container,
        <App Router={ReactRouterProvider} onRefresh={skipRefresh} />,
        {
          onRecoverableError: (error) => {
            recoverableErrors.push(error);
          },
        },
      );
    });

    expect(recoverableErrors).toEqual([]);
    expect(consoleError).not.toHaveBeenCalled();
    // createRoot는 미리 그린 HTML을 지우고 새로 그려 카드 이미지도 새로 만든다.
    // hydrateRoot는 미리 그린 노드를 그대로 쓴다.
    expect(cardImages).toHaveLength(2);
    const imagesAfter = container.querySelectorAll("img");
    cardImages.forEach((image, index) => {
      expect(imagesAfter[index]).toBe(image);
    });
  } finally {
    consoleError.mockRestore();
    await act(async () => {
      root?.unmount();
    });
    container.remove();
  }
});
