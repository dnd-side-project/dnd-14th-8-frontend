import type { MeetingPermissions } from "@/domains/meeting/utils/meeting-permissions";

export type ScheduleMainActionType = "move" | "confirm" | "vote";

export interface ScheduleMainAction {
  type: ScheduleMainActionType;
  label: string;
}

/** 일정 메인 하단 버튼이 무엇을 할지 정한다. */
export function getScheduleMainAction({
  tab,
  hasExistingVote,
  permissions,
}: {
  tab: "optimal" | "vote";
  hasExistingVote: boolean;
  permissions: MeetingPermissions;
}): ScheduleMainAction {
  // 확정된 뒤에는 탭과 상관없이 장소로 안내한다.
  if (permissions.canMoveToLocation) {
    return { type: "move", label: "중간지점 결과 보러 가기" };
  }

  if (tab === "optimal" && permissions.canConfirmSchedule) {
    return { type: "confirm", label: "중간지점 찾으러 가기" };
  }

  return {
    type: "vote",
    label: hasExistingVote ? "일정 수정하기" : "일정 추가하기",
  };
}
