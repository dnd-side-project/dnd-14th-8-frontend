import { type Query, useQuery } from "@tanstack/react-query";
import axios from "axios";
import {
  type GetMidpointRecommendationsParams,
  getMidpointRecommendations,
} from "@/domains/location/apis/location-api";
import type { LocationLiveQueryOptions } from "@/domains/location/constants/live-query-options";
import type {
  LocationVote,
  MidpointRecommendationResponse,
} from "@/domains/location/types/location-api-types";
import type { ApiResponse } from "@/shared/utils/axios";

const DEFAULT_CENTER = {
  latitude: 37.5665,
  longitude: 126.978,
};

interface MidpointInsufficientDepartureData {
  registeredCount?: number;
  totalCount?: number;
}

export interface MidpointQueryData
  extends Omit<
    MidpointRecommendationResponse,
    "registeredCount" | "totalCount"
  > {
  /** 무게중심 반경 내 지하철역이 없어 추천 불가 (E417) */
  noNearbyStations?: boolean;
  /** 후보 역 모두에 대중교통으로 갈 수 있는 사람이 없어 추천 불가 (E429). 다시 요청해도 같으므로 실패가 아니라 결과로 받는다. */
  noReachableStations?: boolean;
  registeredCount?: number;
  totalCount?: number;
}

function getPhysicalStationKey(
  recommendation: MidpointRecommendationResponse["recommendations"][number],
) {
  return [
    recommendation.stationName,
    recommendation.latitude,
    recommendation.longitude,
  ].join(":");
}

function dedupeRecommendations(
  recommendations: MidpointRecommendationResponse["recommendations"],
) {
  const seenStationIds = new Set<number>();
  const seenPhysicalStations = new Set<string>();

  return recommendations.filter((recommendation) => {
    const physicalStationKey = getPhysicalStationKey(recommendation);
    if (
      seenStationIds.has(recommendation.stationId) ||
      seenPhysicalStations.has(physicalStationKey)
    ) {
      return false;
    }

    seenStationIds.add(recommendation.stationId);
    seenPhysicalStations.add(physicalStationKey);
    return true;
  });
}

export function normalizeMidpointResponse(
  response: MidpointRecommendationResponse,
): MidpointRecommendationResponse {
  const recommendations = dedupeRecommendations(response.recommendations);
  const registeredCount = response.registeredCount ?? recommendations.length;
  const totalCount = response.totalCount ?? registeredCount;

  return {
    ...response,
    recommendations,
    registeredCount,
    totalCount,
  };
}

/**
 * 앱의 QueryClient 기본값(tanstack-query-provider)과 같은 횟수다. 이 훅은 다시 요청할 오류를 따로 고르므로
 * 횟수도 여기에 둔다.
 */
const MAX_RETRIES = 1;

/**
 * 4xx는 같은 요청을 다시 보내도 결과가 같다. E431(재계산 한도 초과)은 다시 보낸 요청도 한도에 들어간다.
 * 5xx와 응답 없이 끊긴 요청만 한 번 더 보낸다.
 */
function shouldRetryMidpoint(failureCount: number, error: Error) {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  if (status !== undefined && status >= 400 && status < 500) return false;
  return failureCount < MAX_RETRIES;
}

/** 재계산 한도 초과(E431). 이때는 자동 조회를 멈추고 사용자가 다시 불러올 때만 요청한다. */
export function isMidpointRateLimited(error: unknown) {
  return (
    axios.isAxiosError<ApiResponse<unknown>>(error) &&
    error.response?.status === 429 &&
    error.response.data?.code === "E431"
  );
}

export function getMidpointRecommendationsQueryKey({
  meetingId,
  departureTime,
}: {
  meetingId: string;
  departureTime?: string;
}) {
  return ["locations", "midpoint-recommendations", meetingId, departureTime];
}

/**
 * 추천은 서버가 이 모임의 출발지로 계산하므로, 받은 출발지 목록을 키에 넣어 출발지가 바뀌면 다른 결과로 본다.
 * 누가 어느 기기에서 바꿨든 출발지 목록이 바뀌면 저장된 옛 추천(출발지 부족 안내 포함)을 그리지 않는다.
 * 번호와 좌표만 쓴다. 이름은 추천 결과를 바꾸지 않는다.
 * undefined: 아직 목록을 받지 못함(추천도 요청하지 않는다). null: 목록을 받지 못함(목록 없이 요청한다).
 */
export function getDeparturesSignature(
  departures: LocationVote[] | undefined,
  hasDeparturesFailed: boolean,
): string | null | undefined {
  if (departures === undefined) return hasDeparturesFailed ? null : undefined;
  return [...departures]
    .sort((a, b) => a.locationVoteId - b.locationVoteId)
    .map((d) => `${d.locationVoteId}:${d.departureLat}:${d.departureLng}`)
    .join(",");
}

export function useGetMidpointRecommendations({
  meetingId,
  departureTime,
  departuresSignature,
  refetchInterval,
  ...liveQueryOptions
}: GetMidpointRecommendationsParams &
  LocationLiveQueryOptions & {
    /** getDeparturesSignature 값. undefined면 목록을 받을 때까지 요청하지 않는다. */
    departuresSignature: string | null | undefined;
  }) {
  return useQuery({
    queryFn: async (): Promise<MidpointQueryData> => {
      try {
        const { data } = await getMidpointRecommendations({
          meetingId,
          departureTime,
        });

        return normalizeMidpointResponse(data.data);
      } catch (error) {
        // E417: 출발지들의 무게중심 반경 내 지하철역이 없음 (서로 너무 멀리 떨어진 경우)
        if (
          axios.isAxiosError<ApiResponse<unknown>>(error) &&
          error.response?.data?.code === "E417"
        ) {
          return {
            centerPoint: DEFAULT_CENTER,
            departureTime,
            recommendations: [],
            noNearbyStations: true,
          };
        }

        // E429: 후보 역 모두에 대중교통으로 갈 수 있는 사람이 없음
        if (
          axios.isAxiosError<ApiResponse<unknown>>(error) &&
          error.response?.status === 422 &&
          error.response.data?.code === "E429"
        ) {
          return {
            centerPoint: DEFAULT_CENTER,
            departureTime,
            recommendations: [],
            noReachableStations: true,
          };
        }

        if (
          axios.isAxiosError<ApiResponse<MidpointInsufficientDepartureData>>(
            error,
          ) &&
          error.response?.status === 400 &&
          error.response.data?.code === "E425"
        ) {
          const registeredCount =
            error.response.data.data?.registeredCount ?? 0;
          const totalCount =
            error.response.data.data?.totalCount ?? registeredCount;

          return {
            centerPoint: DEFAULT_CENTER,
            departureTime,
            recommendations: [],
            registeredCount,
            totalCount,
          };
        }

        throw error;
      }
    },
    queryKey: [
      ...getMidpointRecommendationsQueryKey({
        meetingId,
        departureTime,
      }),
      departuresSignature,
    ],
    staleTime: 30 * 1000,
    enabled: !!meetingId && departuresSignature !== undefined,
    retry: shouldRetryMidpoint,
    // 한도를 넘으면 10초마다 다시 보내도 계속 거절되고, 그 요청도 한도에 들어간다.
    refetchInterval:
      refetchInterval === undefined
        ? undefined
        : (query: Query<MidpointQueryData, Error>) =>
            isMidpointRateLimited(query.state.error) ? false : refetchInterval,
    ...liveQueryOptions,
  });
}
