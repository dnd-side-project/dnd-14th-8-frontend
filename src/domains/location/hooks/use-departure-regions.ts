import { useQueries } from "@tanstack/react-query";
import { findRegionByCoords } from "@/domains/location/utils/find-region-by-coords";

export interface DepartureCoords {
  departureLat: number;
  departureLng: number;
}

export type DepartureRegion =
  | { status: "loading" }
  | { status: "found"; region: string }
  | { status: "failed" };

export function getDepartureRegionQueryKey({
  departureLat,
  departureLng,
}: DepartureCoords) {
  return ["locations", "departure-region", departureLat, departureLng] as const;
}

/**
 * 출발지마다 시/구/동을 카카오 지도 SDK로 찾는다. 결과는 넘긴 출발지와 같은 순서다.
 * 카카오 결과는 저장해 다시 쓰지 않으므로, 화면에서 쓰지 않게 되면 바로 버린다(gcTime 0).
 * 화면에 있는 동안에는 좌표가 같으면 결과도 같아 다시 부르지 않는다(staleTime Infinity).
 */
export function useDepartureRegions(
  departures: DepartureCoords[],
): DepartureRegion[] {
  return useQueries({
    queries: departures.map((departure) => ({
      queryKey: getDepartureRegionQueryKey(departure),
      queryFn: () =>
        findRegionByCoords(departure.departureLat, departure.departureLng),
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: 0,
      retry: false,
    })),
    combine: (results) =>
      results.map((result): DepartureRegion => {
        if (result.isPending) return { status: "loading" };
        if (result.data) return { status: "found", region: result.data };
        return { status: "failed" };
      }),
  });
}
