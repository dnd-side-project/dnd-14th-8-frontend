// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { AxiosResponse } from "axios";
import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getDepartures } from "@/domains/location/apis/location-api";
import {
  getDeparturesQueryKey,
  refetchDeparturesAfterChange,
  useGetDepartures,
} from "@/domains/location/hooks/use-get-departures";
import type { LocationVote } from "@/domains/location/types/location-api-types";

vi.mock("@/domains/location/apis/location-api", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/domains/location/apis/location-api")
  >()),
  getDepartures: vi.fn(),
}));

function departure(locationVoteId: number): LocationVote {
  return {
    locationVoteId,
    participantName: `참여${locationVoteId}`,
    departureLocation: "강남역 2호선",
    departureLat: 37.4979,
    departureLng: 127.0276,
  };
}

function okResponse(data: LocationVote[]) {
  return { data: { code: "S200", message: "", data } } as AxiosResponse;
}

/** 출발지 관리 화면에서 목록을 받은 뒤 폼 화면으로 넘어간 상태(목록을 쓰는 화면이 없음)를 만든다. */
async function leaveListScreen(queryClient: QueryClient) {
  vi.mocked(getDepartures).mockResolvedValue(okResponse([departure(11)]));
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  const { result, unmount } = renderHook(
    () => useGetDepartures({ meetingId: "m1" }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  unmount();
  vi.mocked(getDepartures).mockClear();
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("refetchDeparturesAfterChange", () => {
  it("목록을 쓰는 화면이 없어도(폼 화면) 바로 다시 받고, 새 목록을 받은 뒤에 끝난다", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const key = getDeparturesQueryKey({ meetingId: "m1" });
    await leaveListScreen(queryClient);
    const next = [departure(11), departure(12)];
    vi.mocked(getDepartures).mockResolvedValue(okResponse(next));

    await refetchDeparturesAfterChange(queryClient, "m1");

    expect(getDepartures).toHaveBeenCalledWith({ meetingId: "m1" });
    expect(queryClient.getQueryData(key)).toEqual(next);
  });

  it("다시 받지 못해도 오류를 던지지 않는다(출발지는 이미 저장됐다)", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    await leaveListScreen(queryClient);
    vi.mocked(getDepartures).mockRejectedValue(new Error("Network Error"));

    await expect(
      refetchDeparturesAfterChange(queryClient, "m1"),
    ).resolves.toBeUndefined();
    expect(getDepartures).toHaveBeenCalledTimes(1);
  });
});
