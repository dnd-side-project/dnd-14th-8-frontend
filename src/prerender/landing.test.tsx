import { describe, expect, it } from "vitest";
import { renderLandingHtml } from "@/prerender/landing";

// 빌드할 때 Node에서 랜딩을 그리므로, 랜딩에 브라우저에서만 되는 코드가 들어오면 여기서 먼저 깨진다.
describe("renderLandingHtml", () => {
  it("renders the landing first screen with both card images", () => {
    const html = renderLandingHtml();

    expect(html.startsWith("<main")).toBe(true);
    expect(html).toContain("일정 조율하기");
    expect(html).toContain("중간 장소 찾기");
    expect([...html.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)]).toHaveLength(2);
  });
});
