// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shareKakao } from "@/shared/utils/kakao";

const sendDefault = vi.fn();

function sentDescription() {
  const [payload] = sendDefault.mock.calls[0] as [
    { content: { description: string } },
  ];
  return payload.content.description;
}

describe("카카오톡 공유 메시지의 설명(#300)", () => {
  beforeEach(() => {
    window.Kakao = { Share: { sendDefault } };
  });

  afterEach(() => {
    sendDefault.mockReset();
    delete window.Kakao;
  });

  it.each([
    {
      case: "일정 메인에서 보내면 일정 단계 설명을 쓴다",
      url: "https://moyeorak.site/meetings/abc/schedule",
      expected: "누가 언제 되는지 한눈에 보고 모임 시간을 정해요",
    },
    {
      case: "중간지점 결과에서 보내면 중간지점 단계 설명을 쓴다",
      url: "https://moyeorak.site/meetings/abc/location/stations?tab=routes",
      expected: "각자 얼마나 걸리는지 한눈에 보고 모임 장소를 정해요",
    },
  ])("$case", ({ url, expected }) => {
    expect(shareKakao(url)).toBe(true);
    expect(sentDescription()).toBe(expected);
  });
});
