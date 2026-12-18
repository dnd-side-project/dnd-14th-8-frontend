import type { ReactNode } from "react";
import { cn } from "@/shared/utils/cn";

export function PlaceholderContent({
  graphic,
  title,
  description,
  action,
  contentClassName,
}: {
  graphic?: ReactNode;
  title: ReactNode;
  description: ReactNode;
  /** 설명 아래에 두는 버튼(예: 다시 불러오기). */
  action?: ReactNode;
  /** 그림, 글, 버튼 묶음에 더할 클래스(예: 여러 빈 화면의 그림 높이를 맞출 때 최소 높이). */
  contentClassName?: string;
}) {
  return (
    <div className="grid min-h-0 flex-1 place-items-center">
      <div
        className={cn(
          "flex flex-col items-center text-center",
          contentClassName,
        )}
      >
        {graphic}
        <div className="mt-4 flex flex-col gap-3">
          <p className="textStyle_title1 text-fg-neutral-default">{title}</p>
          <p className="textStyle_body4 text-fg-neutral-subtle">
            {description}
          </p>
        </div>
        {action && <div className="mt-5">{action}</div>}
      </div>
    </div>
  );
}
