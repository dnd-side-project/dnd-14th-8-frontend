// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import {
  AxiosError,
  AxiosHeaders,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMidpointRecommendations } from "@/domains/location/apis/location-api";
import {
  normalizeMidpointResponse,
  useGetMidpointRecommendations,
} from "@/domains/location/hooks/use-get-midpoint-recommendations";
import type {
  MidpointRecommendationResponse,
  StationRecommendationDto,
} from "@/domains/location/types/location-api-types";

function createRecommendation(
  overrides: Partial<StationRecommendationDto>,
): StationRecommendationDto {
  return {
    avgTransitDuration: 25,
    distanceFromCenter: 120,
    latitude: 37.5,
    lines: ["2호선"],
    longitude: 127,
    rank: 1,
    routes: [],
    stationId: 1,
    stationName: "강남역",
    ...overrides,
  };
}

describe("normalizeMidpointResponse", () => {
  it("같은 stationId의 중간지점 추천 역은 한 번만 남긴다", () => {
    const response: MidpointRecommendationResponse = {
      centerPoint: { latitude: 37.5, longitude: 127 },
      departureTime: null,
      recommendations: [
        createRecommendation({
          rank: 1,
          stationId: 10,
          stationName: "합정역",
        }),
        createRecommendation({
          rank: 2,
          stationId: 20,
          stationName: "홍대입구역",
        }),
        createRecommendation({
          rank: 3,
          stationId: 10,
          stationName: "합정역",
        }),
        createRecommendation({
          rank: 4,
          stationId: 30,
          stationName: "신촌역",
        }),
      ],
      registeredCount: 4,
      totalCount: 4,
    };

    expect(normalizeMidpointResponse(response).recommendations).toEqual([
      expect.objectContaining({ rank: 1, stationId: 10 }),
      expect.objectContaining({ rank: 2, stationId: 20 }),
      expect.objectContaining({ rank: 4, stationId: 30 }),
    ]);
  });

  it("stationId가 달라도 역 이름과 좌표가 같으면 한 번만 남긴다", () => {
    const response: MidpointRecommendationResponse = {
      centerPoint: { latitude: 37.5, longitude: 127 },
      departureTime: null,
      recommendations: [
        createRecommendation({
          latitude: 37.556,
          longitude: 126.923,
          rank: 1,
          stationId: 10,
          stationName: "합정역",
        }),
        createRecommendation({
          latitude: 37.556,
          lines: ["6호선"],
          longitude: 126.923,
          rank: 2,
          stationId: 11,
          stationName: "합정역",
        }),
        createRecommendation({
          latitude: 37.557,
          longitude: 126.935,
          rank: 3,
          stationId: 20,
          stationName: "홍대입구역",
        }),
      ],
      registeredCount: 4,
      totalCount: 4,
    };

    expect(normalizeMidpointResponse(response).recommendations).toEqual([
      expect.objectContaining({ rank: 1, stationId: 10 }),
      expect.objectContaining({ rank: 3, stationId: 20 }),
    ]);
  });
});

vi.mock("@/domains/location/apis/location-api", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/domains/location/apis/location-api")
  >()),
  getMidpointRecommendations: vi.fn(),
}));

/** 백엔드 오류 응답. 코드와 상태는 백엔드 dev a9278ea의 ErrorCode를 따른다. */
function apiError(status: number, code: string) {
  const config = {
    headers: new AxiosHeaders(),
  } as InternalAxiosRequestConfig;
  const response = {
    status,
    statusText: "",
    headers: {},
    config,
    data: { code, message: code },
  } as AxiosResponse;
  return new AxiosError("Request failed", undefined, config, null, response);
}

/**
 * 앱의 QueryClient(tanstack-query-provider)와 같은 기본값이다. 실패하면 한 번 더 요청한다.
 * 다시 요청하기 전 기다리는 시간만 0으로 줄인다.
 */
function renderMidpointHook({
  refetchInterval,
}: {
  refetchInterval?: number;
} = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 1, retryDelay: 0 } },
  });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  return renderHook(
    () =>
      useGetMidpointRecommendations({
        meetingId: "m1",
        departuresSignature: "1:37.5:127,2:37.6:127.1",
        refetchInterval,
      }),
    { wrapper },
  );
}

describe("추천역을 받지 못했을 때의 조회(T3)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(getMidpointRecommendations).mockReset();
  });

  it("E429(대중교통으로 갈 수 있는 역 없음)는 실패가 아니라 추천역이 없다는 결과로 받는다", async () => {
    vi.mocked(getMidpointRecommendations).mockRejectedValue(
      apiError(422, "E429"),
    );

    const { result } = renderMidpointHook();

    await waitFor(() => expect(result.current.isFetching).toBe(false));
    expect(result.current.isError).toBe(false);
    expect(result.current.data).toMatchObject({
      recommendations: [],
      noReachableStations: true,
    });
  });

  it.each([
    ["E431(재계산 한도 초과)", 429, "E431"],
    ["E429(갈 수 있는 역 없음)", 422, "E429"],
  ])("4xx 응답인 %s에는 다시 요청하지 않는다", async (_name, status, code) => {
    vi.mocked(getMidpointRecommendations).mockRejectedValue(
      apiError(status, code),
    );

    const { result } = renderMidpointHook();

    await waitFor(() => expect(result.current.isFetching).toBe(false));
    expect(getMidpointRecommendations).toHaveBeenCalledTimes(1);
  });

  it("5xx 응답에는 지금처럼 한 번 더 요청한다", async () => {
    vi.mocked(getMidpointRecommendations).mockRejectedValue(
      apiError(500, "E500"),
    );

    const { result } = renderMidpointHook();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(getMidpointRecommendations).toHaveBeenCalledTimes(2);
  });

  it("E431이면 10초 자동 조회를 멈춘다", async () => {
    vi.mocked(getMidpointRecommendations).mockRejectedValue(
      apiError(429, "E431"),
    );

    const { result } = renderMidpointHook({ refetchInterval: 10_000 });
    await waitFor(() => expect(result.current.isError).toBe(true));
    const callsAfterFirstFailure = vi.mocked(getMidpointRecommendations).mock
      .calls.length;

    await act(() => vi.advanceTimersByTimeAsync(35_000));

    expect(getMidpointRecommendations).toHaveBeenCalledTimes(
      callsAfterFirstFailure,
    );
  });

  it("E500이면 10초 자동 조회를 그대로 이어 간다", async () => {
    vi.mocked(getMidpointRecommendations).mockRejectedValue(
      apiError(500, "E500"),
    );

    const { result } = renderMidpointHook({ refetchInterval: 10_000 });
    await waitFor(() => expect(result.current.isError).toBe(true));
    const callsAfterFirstFailure = vi.mocked(getMidpointRecommendations).mock
      .calls.length;

    await act(() => vi.advanceTimersByTimeAsync(10_500));

    expect(
      vi.mocked(getMidpointRecommendations).mock.calls.length,
    ).toBeGreaterThan(callsAfterFirstFailure);
  });
});
