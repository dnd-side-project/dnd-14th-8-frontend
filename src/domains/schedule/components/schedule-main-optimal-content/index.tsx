import { Button, Icon } from "@moyeorak/design-system";
import { useMemo, useState } from "react";
import { useParams } from "react-router";
import { CardRecommended } from "@/domains/schedule/components/card-recommended";
import { ScheduleMainOptimalPlaceholder } from "@/domains/schedule/components/schedule-main-optimal-content/placeholder";
import { splitResults } from "@/domains/schedule/components/schedule-main-optimal-content/split-results";
import { useGetMeetingScheduleVoteResults } from "@/domains/schedule/hooks/use-get-meeting-schedule-vote-results";
import { PlaceholderContent } from "@/shared/components/placeholder-content";
import { cn } from "@/shared/utils/cn";

export function ScheduleMainOptimalContent() {
  const { meetingId } = useParams() as { meetingId: string };
  const { data, isPending } = useGetMeetingScheduleVoteResults({ meetingId });

  const [isExpanded, setIsExpanded] = useState(false);
  const results = data?.scheduleVoteResult ?? [];
  const [visible, hidden] = useMemo(() => splitResults(results), [results]);

  if (isPending) {
    return (
      <PlaceholderContent
        title="최적 일정을 불러오는 중이에요"
        description="잠시만 기다려주세요"
      />
    );
  }

  if (data?.scheduleVoteResult.length === 0) {
    return <ScheduleMainOptimalPlaceholder meetingId={meetingId} />;
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="textStyle_body3 mb-2 text-fg-neutral-strong">
        총 {results.length}개
      </div>
      {visible.map((recommendation, index) => (
        <CardRecommended
          key={`${recommendation.scheduleDate}-${recommendation.startTime}-${recommendation.endTime}`}
          index={index + 1}
          scheduleDate={recommendation.scheduleDate}
          scheduleDayOfWeek={recommendation.scheduleDayOfWeek}
          startTime={recommendation.startTime}
          endTime={recommendation.endTime}
          voteCount={recommendation.voteCount}
          participantCount={data?.participantCount ?? 0}
          availableParticipantNames={recommendation.availableParticipantNames}
          unavailableParticipantNames={
            recommendation.unavailableParticipantNames
          }
        />
      ))}

      {hidden.length > 0 && (
        <>
          <div
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
              isExpanded && "grid-rows-[1fr] opacity-100",
              !isExpanded && "pointer-events-none grid-rows-[0fr] opacity-0",
            )}
          >
            <div className="min-h-0 overflow-hidden">
              <div className="mt-2 flex flex-col gap-2">
                {hidden.map((recommendation, index) => (
                  <CardRecommended
                    key={`${recommendation.scheduleDate}-${recommendation.startTime}-${recommendation.endTime}`}
                    index={visible.length + index + 1}
                    scheduleDate={recommendation.scheduleDate}
                    scheduleDayOfWeek={recommendation.scheduleDayOfWeek}
                    startTime={recommendation.startTime}
                    endTime={recommendation.endTime}
                    voteCount={recommendation.voteCount}
                    participantCount={data?.participantCount ?? 0}
                    availableParticipantNames={
                      recommendation.availableParticipantNames
                    }
                    unavailableParticipantNames={
                      recommendation.unavailableParticipantNames
                    }
                  />
                ))}
              </div>
            </div>
          </div>

          <Button
            variant="outline"
            size="md"
            display="full"
            className="mt-2 gap-1.5"
            trailingIcon={
              <span
                aria-hidden
                className="inline-flex shrink-0 items-center justify-center"
              >
                <Icon
                  type={isExpanded ? "chevron_up" : "chevron_down"}
                  size="xs"
                />
              </span>
            }
            aria-expanded={isExpanded}
            onClick={() => setIsExpanded((prev) => !prev)}
          >
            {isExpanded ? "더보기 접기" : "최적 일정 더보기"}
          </Button>
        </>
      )}
    </div>
  );
}
