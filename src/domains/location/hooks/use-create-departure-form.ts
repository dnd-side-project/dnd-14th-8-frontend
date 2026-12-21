import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useCreateDeparture } from "@/domains/location/hooks/use-create-departure";
import { refetchDeparturesAfterChange } from "@/domains/location/hooks/use-get-departures";
import { getMidpointRecommendationsQueryKey } from "@/domains/location/hooks/use-get-midpoint-recommendations";
import {
  buildCreateDepartureRequest,
  DUPLICATE_DEPARTURE_MESSAGE,
  isDuplicateDepartureError,
} from "@/domains/location/utils/create-departure-request";
import {
  isOutOfServiceAreaError,
  isWithinServiceArea,
  OUT_OF_SERVICE_AREA_MESSAGE,
} from "@/domains/location/utils/service-area";
import { hasVoteId } from "@/domains/meeting/utils/vote-id";
import {
  getMyParticipantQueryKey,
  useGetMyParticipant,
} from "@/domains/schedule/hooks/use-get-my-participant";
import { toast } from "@/shared/components/toast";
import { useFlowReturn } from "@/shared/hooks/use-flow-return";
import { getGuestId } from "@/shared/utils/auth";

export const NAME_MAX_LENGTH = 4;

export function refineServiceArea(
  values: { departureLat: string; departureLng: string },
  ctx: z.RefinementCtx,
) {
  if (!values.departureLat || !values.departureLng) return;

  if (
    !isWithinServiceArea(
      Number(values.departureLat),
      Number(values.departureLng),
    )
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["departureLocation"],
      message: OUT_OF_SERVICE_AREA_MESSAGE,
    });
  }
}

export const createDepartureFormSchema = z
  .object({
    meetingId: z.string(),
    participantName: z
      .string()
      .trim()
      .max(NAME_MAX_LENGTH, `최대 ${NAME_MAX_LENGTH}자까지 입력할 수 있어요`)
      .optional(),
    participantId: z.string().optional(),
    departureLocation: z.string().min(1),
    departureAddress: z.string().optional(),
    departureLat: z.string().min(1),
    departureLng: z.string().min(1),
  })
  .superRefine(refineServiceArea);

export type CreateDepartureFormValues = z.infer<
  typeof createDepartureFormSchema
>;

export function useCreateDepartureForm(
  meetingId: string,
  initialValues?: Partial<CreateDepartureFormValues>,
  entryIdx?: number | null,
) {
  const returnToOrigin = useFlowReturn({
    entryIdx,
    fallbackPath: `/meetings/${meetingId}/location/stations`,
  });
  const queryClient = useQueryClient();
  const createDepartureMutation = useCreateDeparture();
  const { data: myInfo } = useGetMyParticipant({ meetingId });

  const {
    control,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CreateDepartureFormValues>({
    resolver: zodResolver(createDepartureFormSchema),
    defaultValues: {
      meetingId,
      participantName: initialValues?.participantName || "",
      participantId: initialValues?.participantId || "",
      departureLocation: initialValues?.departureLocation || "",
      departureAddress: initialValues?.departureAddress || "",
      departureLat: initialValues?.departureLat || "",
      departureLng: initialValues?.departureLng || "",
    },
    mode: "onChange",
  });

  const onSubmit = handleSubmit(async (data) => {
    try {
      const guestId = getGuestId();

      const requestPayload = buildCreateDepartureRequest({
        meetingId: data.meetingId,
        participantId: data.participantId,
        participantName: data.participantName || "",
        departureLocation: data.departureLocation,
        departureAddress: data.departureAddress,
        departureLat: data.departureLat,
        departureLng: data.departureLng,
        guestId,
        hasMyLocationVote: hasVoteId(myInfo?.locationVoteId),
      });

      await createDepartureMutation.mutateAsync(requestPayload);

      await Promise.all([
        refetchDeparturesAfterChange(queryClient, meetingId),
        queryClient.invalidateQueries({
          queryKey: getMidpointRecommendationsQueryKey({ meetingId }),
        }),
        queryClient.invalidateQueries({
          queryKey: getMyParticipantQueryKey({
            localStorageKey: guestId,
            meetingId,
          }),
        }),
      ]);

      toast.success("출발지를 추가했어요");
      returnToOrigin();
    } catch (error) {
      console.error("출발지 추가 실패:", error);
      if (isOutOfServiceAreaError(error)) {
        toast.error(OUT_OF_SERVICE_AREA_MESSAGE);
        return;
      }
      if (isDuplicateDepartureError(error)) {
        toast.error(DUPLICATE_DEPARTURE_MESSAGE);
        return;
      }
      toast.error("출발지를 추가하지 못했어요");
    }
  });

  return {
    control,
    watch,
    setValue,
    errors,
    canSubmit:
      !!watch("departureLocation") &&
      !!watch("departureLat") &&
      !!watch("departureLng") &&
      watch("departureLat") !== "undefined" &&
      watch("departureLng") !== "undefined" &&
      isWithinServiceArea(
        Number(watch("departureLat")),
        Number(watch("departureLng")),
      ) &&
      (!!watch("participantName")?.trim() || !!watch("participantId")),
    // 추가 요청이 끝난 뒤 목록을 다시 받는 동안에도 "완료"를 다시 누르지 못하게 둔다(PR #308 리뷰).
    isSubmitPending: createDepartureMutation.isPending || isSubmitting,
    maxNameLength: NAME_MAX_LENGTH,
    onSubmit,
  };
}
