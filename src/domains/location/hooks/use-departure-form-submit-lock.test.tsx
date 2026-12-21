// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { AxiosResponse } from "axios";
import { createElement, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createLocationVote,
  getDepartures,
  updateLocationVote,
} from "@/domains/location/apis/location-api";
import { useCreateDepartureForm } from "@/domains/location/hooks/use-create-departure-form";
import { useGetDepartures } from "@/domains/location/hooks/use-get-departures";
import { useUpdateDepartureForm } from "@/domains/location/hooks/use-update-departure-form";
import type { LocationVote } from "@/domains/location/types/location-api-types";
import { getMyParticipant } from "@/domains/meeting/apis/participant-api";

vi.mock("@/domains/location/apis/location-api", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/domains/location/apis/location-api")
  >()),
  createLocationVote: vi.fn(),
  getDepartures: vi.fn(),
  updateLocationVote: vi.fn(),
}));

vi.mock("@/domains/meeting/apis/participant-api", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/domains/meeting/apis/participant-api")
  >()),
  getMyParticipant: vi.fn(),
}));

const OK = { data: { code: "S200", message: "", data: null } } as AxiosResponse;

const DEPARTURE: LocationVote = {
  locationVoteId: 11,
  participantName: "락이",
  departureLocation: "강남역 2호선",
  departureLat: 37.4979,
  departureLng: 127.0276,
};

/** 잠실역. 서비스 지역 안이다. */
const PICKED = {
  participantName: "여락",
  departureLocation: "잠실역 2호선",
  departureLat: "37.5133",
  departureLng: "127.1001",
};

function createWrapper(queryClient: QueryClient) {
  return ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(MemoryRouter, null, children),
    );
}

/** 출발지 관리 화면에서 목록을 받은 뒤 폼으로 온 상태를 만든다. 그 뒤 목록 요청은 답하지 않는다. */
async function arriveFromListScreen(queryClient: QueryClient) {
  vi.mocked(getDepartures).mockResolvedValue({
    data: { code: "S200", message: "", data: [DEPARTURE] },
  } as AxiosResponse);
  const { result, unmount } = renderHook(
    () => useGetDepartures({ meetingId: "m1" }),
    { wrapper: createWrapper(queryClient) },
  );
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  unmount();
  vi.mocked(getDepartures).mockImplementation(
    () => new Promise(() => undefined),
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("출발지 폼의 완료 잠금(PR #308 리뷰)", () => {
  it("추가 폼은 저장한 뒤 새 목록을 기다리는 동안에도 완료를 잠근다", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    await arriveFromListScreen(queryClient);
    vi.mocked(getMyParticipant).mockImplementation(
      () => new Promise(() => undefined),
    );
    vi.mocked(createLocationVote).mockResolvedValue(OK);

    const { result } = renderHook(() => useCreateDepartureForm("m1", PICKED), {
      wrapper: createWrapper(queryClient),
    });
    act(() => {
      void result.current.onSubmit();
    });

    // 저장은 끝났고 새 목록 요청은 답을 기다린다.
    await waitFor(() => expect(getDepartures).toHaveBeenCalled());
    expect(createLocationVote).toHaveBeenCalledTimes(1);
    expect(result.current.isSubmitPending).toBe(true);
  });

  it("수정 폼도 저장한 뒤 새 목록을 기다리는 동안 완료를 잠근다", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    await arriveFromListScreen(queryClient);
    vi.mocked(updateLocationVote).mockResolvedValue(OK);

    const { result } = renderHook(
      () =>
        useUpdateDepartureForm({
          meetingId: "m1",
          locationVoteId: 11,
          initialValues: PICKED,
        }),
      { wrapper: createWrapper(queryClient) },
    );
    act(() => {
      void result.current.onSubmit();
    });

    await waitFor(() => expect(getDepartures).toHaveBeenCalled());
    expect(updateLocationVote).toHaveBeenCalledTimes(1);
    expect(result.current.isSubmitPending).toBe(true);
  });
});
