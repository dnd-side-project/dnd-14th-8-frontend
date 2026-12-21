import { type QueryClient, useQuery } from "@tanstack/react-query";
import axios from "axios";
import { getDepartures } from "@/domains/location/apis/location-api";
import type { LocationLiveQueryOptions } from "@/domains/location/constants/live-query-options";
import { getApiErrorShape } from "@/shared/utils/api-error";

export function getDeparturesQueryKey({ meetingId }: { meetingId: string }) {
  return ["locations", "vote", meetingId];
}

/**
 * 출발지를 더하거나 고친 뒤 부른다. 목록을 쓰는 화면이 없어도 바로 다시 받고, 받을 때까지 기다린다.
 * 폼 화면은 목록을 쓰지 않아 무효화만 하면 돌아간 관리 화면이 그제야 다시 받는다. 그 사이 결과 화면으로 가면
 * 옛 목록으로 저장된 옛 추천이 잠깐 보였다(PR #308 리뷰). 다시 받지 못해도 오류를 던지지 않는다.
 * 연결이 끊겨 요청이 멈추면(paused) 연결이 돌아올 때까지 폼이 끝나지 않으므로 그때는 기다리지 않는다.
 */
export async function refetchDeparturesAfterChange(
  queryClient: QueryClient,
  meetingId: string,
) {
  const queryKey = getDeparturesQueryKey({ meetingId });
  const refetch = queryClient.invalidateQueries({
    queryKey,
    refetchType: "all",
  });
  let unsubscribe = () => {};
  const paused = new Promise<void>((resolve) => {
    const resolveIfPaused = () => {
      if (queryClient.getQueryState(queryKey)?.fetchStatus === "paused") {
        resolve();
      }
    };
    unsubscribe = queryClient.getQueryCache().subscribe(resolveIfPaused);
    // 처음부터 연결이 없으면 구독하기 전에 이미 멈춰 있을 수 있다.
    resolveIfPaused();
  });

  try {
    await Promise.race([refetch, paused]);
  } finally {
    unsubscribe();
  }
}

export function useGetDepartures({
  meetingId,
  ...liveQueryOptions
}: { meetingId: string } & LocationLiveQueryOptions) {
  return useQuery({
    queryKey: getDeparturesQueryKey({ meetingId }),
    queryFn: async () => {
      try {
        const { data } = await getDepartures({ meetingId });

        return data.data;
      } catch (error) {
        const apiError = getApiErrorShape(error);

        if (
          axios.isAxiosError(error) &&
          error.response?.status === 404 &&
          apiError?.code === "E412"
        ) {
          return [];
        }

        throw error;
      }
    },
    staleTime: 30 * 1000,
    enabled: !!meetingId,
    ...liveQueryOptions,
  });
}
