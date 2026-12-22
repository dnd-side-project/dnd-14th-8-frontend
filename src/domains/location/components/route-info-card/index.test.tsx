import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RouteInfoCard } from ".";

/** 태그를 지우고 화면 읽기 기능이 이어 읽는 글자만 남긴다. */
function textOf(markup: string) {
  return markup.replace(/<[^>]+>/g, "");
}

describe("RouteInfoCard", () => {
  it("교통수단, 시간, 아래 두 줄을 버튼 하나에 담는다", () => {
    const markup = renderToStaticMarkup(
      <RouteInfoCard
        mode="transit"
        durationMinutes={70}
        details={[
          { label: "환승", value: "2회" },
          { label: "교통비", value: "1,550원" },
        ]}
      />,
    );

    expect(markup.match(/<button/g)).toHaveLength(1);
    expect(markup).toContain('type="button"');
    expect(textOf(markup)).toBe("대중교통1시간 10분환승2회교통비1,550원");
  });

  it("자동차 카드는 자동차 이름과 택시비, 통행료를 보여 준다", () => {
    const markup = renderToStaticMarkup(
      <RouteInfoCard
        mode="driving"
        durationMinutes={59}
        details={[
          { label: "택시비", value: "약 21,000원" },
          { label: "통행료", value: "0원" },
        ]}
      />,
    );

    expect(textOf(markup)).toBe("자동차59분택시비약 21,000원통행료0원");
  });

  it("고른 상태를 aria-pressed와 파란 테두리로 알린다", () => {
    const selected = renderToStaticMarkup(
      <RouteInfoCard
        mode="transit"
        durationMinutes={30}
        details={[]}
        selected
      />,
    );
    const unselected = renderToStaticMarkup(
      <RouteInfoCard mode="transit" durationMinutes={30} details={[]} />,
    );

    expect(selected).toContain('aria-pressed="true"');
    expect(selected).toContain("border-stroke-brand-default");
    expect(unselected).toContain('aria-pressed="false"');
    expect(unselected).toContain("border-stroke-neutral-subtle");
  });
});
