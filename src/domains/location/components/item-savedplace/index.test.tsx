import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ItemSavedplace } from ".";

describe("ItemSavedplace", () => {
  it("이름, 장소 이름, 주소 순서로 보여 준다", () => {
    const markup = renderToStaticMarkup(
      <ItemSavedplace
        name="락이"
        location="서대문역 5호선"
        address="서울 종로구 통일로 지하 126"
      />,
    );

    const name = markup.indexOf("락이");
    const location = markup.indexOf("서대문역 5호선");
    const address = markup.indexOf("서울 종로구 통일로 지하 126");
    expect(name).toBeGreaterThan(-1);
    expect(location).toBeGreaterThan(name);
    expect(address).toBeGreaterThan(location);
  });

  it("주소가 없으면 주소 줄을 그리지 않는다", () => {
    const markup = renderToStaticMarkup(
      <ItemSavedplace
        name="민지"
        location="서울 강남구 강남대로 지하 396"
        address=""
      />,
    );

    // 이름과 장소 이름 두 줄만 있다.
    expect(markup.match(/<p /g)).toHaveLength(2);
  });
});
