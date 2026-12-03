import { describe, expect, it } from "vitest";
import { renderLandingHtml } from "@/prerender/landing";

// 빌드할 때 Node에서 앱 전체를 "/"로 그린다. 그리는 동안 window처럼 브라우저에만 있는 값을
// 읽으면 여기서 먼저 실패한다.
describe("renderLandingHtml", () => {
  it("renders the landing first screen with both card images", () => {
    const html = renderLandingHtml();

    expect(html.startsWith("<link")).toBe(false);
    expect(html).toContain("<main");
    expect(html).toContain("일정 조율하기");
    expect(html).toContain("중간 장소 찾기");
    expect([...html.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)]).toHaveLength(2);
  });
});
