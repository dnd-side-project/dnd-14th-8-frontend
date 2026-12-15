import type { HTMLAttributes } from "react";
import type { MeetingPermissions } from "@/domains/meeting/utils/meeting-permissions";
import { ScheduleMainOptimalContent } from "@/domains/schedule/components/schedule-main-optimal-content";
import { ScheduleMainSummary } from "@/domains/schedule/components/schedule-main-summary";
import { ScheduleMainVoteContent } from "@/domains/schedule/components/schedule-main-vote-content";
import { getScheduleMainAction } from "@/domains/schedule/utils/schedule-main-action";
import { BottomActionBarWithButtonAndShare } from "@/shared/components/bottom-action-bar-with-button-and-share";
import {
  FIXED_BOTTOM_AREA_PADDING_WITH_FLOATING,
  FixedBottomArea,
} from "@/shared/components/fixed-bottom-area";
import { FloatingScrollTop } from "@/shared/components/floating-scroll-top";
import { Tab } from "@/shared/components/tab";
import { toast } from "@/shared/components/toast";
import { useShareSheet } from "@/shared/hooks/use-share-sheet";
import { cn } from "@/shared/utils/cn";

export interface ScheduleMainViewProps extends HTMLAttributes<HTMLDivElement> {
  meetingId: string;
  tab: "optimal" | "vote";
  hasExistingVote: boolean;
  permissions: MeetingPermissions;
  onVoteAction: () => void;
  onEditSchedule: () => void;
  onParticipantEdit: () => void;
  onTabChange: (tab: "optimal" | "vote") => void;
  onGoToLocation?: () => void;
  onMoveToLocation: () => void;
}

export function ScheduleMainView({
  className,
  meetingId,
  hasExistingVote,
  permissions,
  onVoteAction,
  onEditSchedule,
  onParticipantEdit,
  onTabChange,
  onGoToLocation,
  onMoveToLocation,
  tab,
  ...props
}: ScheduleMainViewProps) {
  const { share } = useShareSheet();

  const mainAction = getScheduleMainAction({
    tab,
    hasExistingVote,
    permissions,
  });
  const mainActionHandlers = {
    move: onMoveToLocation,
    confirm: onGoToLocation ?? onVoteAction,
    vote: onVoteAction,
  };

  // 메인 시간표는 읽기 전용이라, 칸을 누르면 하단 버튼으로 안내만 한다.
  const showVoteGuide = () => {
    toast.message(
      !permissions.canVote
        ? "중간지점 찾기로 이동해서 가능한 시간을 바꿀 수 없어요"
        : hasExistingVote
          ? "일정 수정하기를 눌러 가능한 시간을 바꿀 수 있어요"
          : "일정 추가하기를 눌러 가능한 시간을 선택해주세요",
      { id: "schedule-main-timetable-guide" },
    );
  };

  return (
    <div
      className={cn(
        "relative flex min-h-dvh flex-col bg-bg-neutral-default",
        className,
      )}
      {...props}
    >
      <ScheduleMainSummary
        meetingId={meetingId}
        canEditRange={permissions.canEditRange}
        onEditSchedule={onEditSchedule}
      />

      <section className="sticky top-0 z-30 shrink-0 bg-bg-neutral-default">
        <Tab
          tabs={[
            { id: "vote", label: "시간표" },
            { id: "optimal", label: "최적 일정" },
          ]}
          activeTabId={tab}
          onTabChange={(id) =>
            onTabChange(id === "optimal" ? "optimal" : "vote")
          }
        />
      </section>

      <section
        className={cn(
          "flex min-h-0 flex-1 flex-col px-5 pt-3",
          FIXED_BOTTOM_AREA_PADDING_WITH_FLOATING,
        )}
      >
        {tab === "vote" && (
          <ScheduleMainVoteContent
            onParticipantEdit={onParticipantEdit}
            onTimetableTap={showVoteGuide}
          />
        )}
        {tab === "optimal" && <ScheduleMainOptimalContent />}
      </section>

      <FixedBottomArea floating={<FloatingScrollTop top={4} />}>
        <BottomActionBarWithButtonAndShare
          onClick={mainActionHandlers[mainAction.type]}
          onShare={share}
        >
          {mainAction.label}
        </BottomActionBarWithButtonAndShare>
      </FixedBottomArea>
    </div>
  );
}
