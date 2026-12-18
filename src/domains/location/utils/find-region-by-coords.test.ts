import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FIND_REGION_TIMEOUT_MS,
  findRegionByCoords,
  formatRegion,
} from "@/domains/location/utils/find-region-by-coords";

// 아래 지역 단계는 2026-12-18 카카오 coord2Address를 실제로 불러 받은 값이다.
const region = (first: string, second: string, third: string) => ({
  region_1depth_name: first,
  region_2depth_name: second,
  region_3depth_name: third,
});

describe("formatRegion", () => {
  it("시도, 구, 법정동을 잇고 시도는 카카오가 준 줄인 이름을 쓴다", () => {
    expect(formatRegion(region("서울", "강남구", "역삼동"))).toBe(
      "서울 강남구 역삼동",
    );
  });

  it("같은 이름의 구가 있어 시도를 늘 붙인다", () => {
    expect(formatRegion(region("서울", "중구", "예관동"))).toBe(
      "서울 중구 예관동",
    );
    expect(formatRegion(region("부산", "중구", "대청동1가"))).toBe(
      "부산 중구 대청동1가",
    );
  });

  it("구가 없는 시는 세 단계, 구가 있는 시는 네 단계다", () => {
    expect(formatRegion(region("경기", "광명시", "광명동"))).toBe(
      "경기 광명시 광명동",
    );
    expect(formatRegion(region("경기", "수원시 팔달구", "매산로1가"))).toBe(
      "경기 수원시 팔달구 매산로1가",
    );
  });

  it("세종은 '세종 동'으로 줄인다", () => {
    expect(formatRegion(region("세종특별자치시", "세종시", "보람동"))).toBe(
      "세종 보람동",
    );
  });

  it("빈 단계는 건너뛰고, 모두 비면 null이다", () => {
    expect(formatRegion(region("강원특별자치도", "", "주문진읍"))).toBe(
      "강원특별자치도 주문진읍",
    );
    expect(formatRegion(region("", "", ""))).toBeNull();
  });
});

type Callback = (result: unknown[], status: string) => void;

function stubKakao(onRequest: (callback: Callback) => void) {
  class Geocoder {
    coord2Address(_lng: number, _lat: number, callback: Callback) {
      onRequest(callback);
    }
  }

  vi.stubGlobal("window", {
    kakao: { maps: { services: { Geocoder, Status: { OK: "OK" } } } },
  });
}

describe("findRegionByCoords", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("지번 주소의 단계로 시/구/동을 돌려준다", async () => {
    stubKakao((callback) =>
      callback(
        [
          {
            road_address: { address_name: "경기도 광명시 오리로 지하 980" },
            address: {
              address_name: "경기 광명시 광명동 158-1",
              ...region("경기", "광명시", "광명동"),
            },
          },
        ],
        "OK",
      ),
    );

    await expect(findRegionByCoords(37.4793, 126.8549)).resolves.toBe(
      "경기 광명시 광명동",
    );
  });

  it("찾지 못하면 null이다", async () => {
    stubKakao((callback) => callback([], "ZERO_RESULT"));

    await expect(findRegionByCoords(0, 0)).resolves.toBeNull();
  });

  it("응답이 오지 않으면 정한 시간 뒤 null이다", async () => {
    stubKakao(() => {});

    const result = findRegionByCoords(37.5, 127);
    vi.advanceTimersByTime(FIND_REGION_TIMEOUT_MS);

    await expect(result).resolves.toBeNull();
  });

  it("SDK가 없으면 reject한다", async () => {
    vi.stubGlobal("window", {});

    await expect(findRegionByCoords(37.5, 127)).rejects.toThrow(
      "KAKAO_SERVICES_UNAVAILABLE",
    );
  });
});
