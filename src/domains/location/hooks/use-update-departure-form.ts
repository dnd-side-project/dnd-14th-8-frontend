import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  NAME_MAX_LENGTH,
  refineServiceArea,
} from "@/domains/location/hooks/use-create-departure-form";
import { refetchDeparturesAfterChange } from "@/domains/location/hooks/use-get-departures";
import { getMidpointRecommendationsQueryKey } from "@/domains/location/hooks/use-get-midpoint-recommendations";
import { useUpdateDeparture } from "@/domains/location/hooks/use-update-departure";
import type { UpdateLocationVoteRequest } from "@/domains/location/types/location-api-types";
import {
  isOutOfServiceAreaError,
  isWithinServiceArea,
  OUT_OF_SERVICE_AREA_MESSAGE,
} from "@/domains/location/utils/service-area";
import { toast } from "@/shared/components/toast";
import { useFlowReturn } from "@/shared/hooks/use-flow-return";

export const updateDepartureFormSchema = z
  .object({
    participantName: z
      .string()
      .trim()
      .min(1, "이름을 입력해주세요")
      .max(NAME_MAX_LENGTH, `최대 ${NAME_MAX_LENGTH}자까지 입력할 수 있어요`),
    departureLocation: z.string().min(1),
    departureAddress: z.string().optional(),
    departureLat: z.string().min(1),
    departureLng: z.string().min(1),
  })
  .superRefine(refineServiceArea);

export type UpdateDepartureFormValues = z.infer<
  typeof updateDepartureFormSchema
>;

export function useUpdateDepartureForm({
  meetingId,
  locationVoteId,
  initialValues,
  entryIdx,
}: {
  meetingId: string;
  locationVoteId: number;
  initialValues?: Partial<UpdateDepartureFormValues>;
  entryIdx?: number | null;
}) {
  const returnToOrigin = useFlowReturn({
    entryIdx,
    fallbackPath: `/meetings/${meetingId}/location/votes`,
  });
  const queryClient = useQueryClient();
  const updateDepartureMutation = useUpdateDeparture();

  const {
    control,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<UpdateDepartureFormValues>({
    resolver: zodResolver(updateDepartureFormSchema),
    defaultValues: {
      participantName: initialValues?.participantName ?? "",
      departureLocation: initialValues?.departureLocation ?? "",
      departureAddress: initialValues?.departureAddress ?? "",
      departureLat: initialValues?.departureLat ?? "",
      departureLng: initialValues?.departureLng ?? "",
    },
    mode: "onChange",
  });

  const onSubmit = handleSubmit(async (data) => {
    try {
      const requestPayload: UpdateLocationVoteRequest = {
        participantName: data.participantName,
        departureLocation: data.departureLocation,
        // 수정은 모든 값을 덮어쓴다. 주소가 없으면 보내지 않아 백엔드가 null로 바꾼다.
        ...(data.departureAddress
          ? { departureAddress: data.departureAddress }
          : {}),
        departureLat: data.departureLat,
        departureLng: data.departureLng,
      };

      await updateDepartureMutation.mutateAsync({
        locationVoteId,
        payload: requestPayload,
      });

      await Promise.all([
        refetchDeparturesAfterChange(queryClient, meetingId),
        queryClient.invalidateQueries({
          queryKey: getMidpointRecommendationsQueryKey({ meetingId }),
        }),
        queryClient.invalidateQueries({
          queryKey: ["locations", "personal-route", meetingId],
        }),
      ]);

      toast.success("출발지를 수정했어요");
      returnToOrigin();
    } catch (error) {
      console.error("출발지 수정 실패:", error);
      if (isOutOfServiceAreaError(error)) {
        toast.error(OUT_OF_SERVICE_AREA_MESSAGE);
        return;
      }
      toast.error("출발지를 수정하지 못했어요");
    }
  });

  return {
    control,
    watch,
    setValue,
    errors,
    canSubmit:
      !!watch("participantName")?.trim() &&
      !!watch("departureLocation") &&
      !!watch("departureLat") &&
      !!watch("departureLng") &&
      watch("departureLat") !== "undefined" &&
      watch("departureLng") !== "undefined" &&
      isWithinServiceArea(
        Number(watch("departureLat")),
        Number(watch("departureLng")),
      ),
    // 수정 요청이 끝난 뒤 목록을 다시 받는 동안에도 "완료"를 다시 누르지 못하게 둔다(PR #308 리뷰).
    isSubmitPending: updateDepartureMutation.isPending || isSubmitting,
    maxNameLength: NAME_MAX_LENGTH,
    onSubmit,
  };
}
