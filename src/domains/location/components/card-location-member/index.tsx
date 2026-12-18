import { Badge, Icon } from "@moyeorak/design-system";
import type { ButtonHTMLAttributes } from "react";
import { formatDuration } from "@/domains/location/utils/format";
import { cn } from "@/shared/utils/cn";

export interface CardLocationMemberProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  name: string;
  /** 출발지의 시/구/동. 찾는 동안에는 빈 칩으로 자리만 잡는다(addressLoading) */
  address: string;
  addressLoading?: boolean;
  durationMinutes: number;
  unreachable?: boolean;
}

export function CardLocationMember({
  name,
  address,
  addressLoading = false,
  durationMinutes,
  unreachable = false,
  className,
  ...props
}: CardLocationMemberProps) {
  return (
    <button
      type="button"
      className={cn(
        "flex w-full items-center justify-between gap-3 rounded-lg border border-stroke-neutral-subtle bg-fill-neutral-faintest p-4 text-left",
        "enabled:cursor-pointer disabled:cursor-default",
        "transition-colors",
        className,
      )}
      {...props}
    >
      <div className="min-w-0 flex-1">
        <p className="textStyle_title3 mb-1 truncate text-fg-neutral-strong">
          {name}
        </p>
        {/* 길면 칩 안에서 말줄임해 오른쪽 소요 시간을 덮지 않는다(#230) */}
        {/* 시/구/동을 찾는 동안 칩 높이만큼 자리를 잡아, 찾은 뒤 카드 높이가 바뀌지 않게 한다 */}
        <Badge
          size="sm"
          variant="neutral-weak"
          className={cn("max-w-full", addressLoading && "invisible")}
          aria-hidden={addressLoading || undefined}
        >
          <span className="min-w-0 truncate">
            {addressLoading ? "\u00a0" : address}
          </span>
        </Badge>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <span
          className={
            unreachable
              ? "textStyle_body4 text-fg-neutral-subtler"
              : "textStyle_title3 text-fg-neutral-stronger"
          }
        >
          {unreachable ? "경로 없음" : formatDuration(durationMinutes)}
        </span>
        <Icon type="chevron_right" size="xs" variant="weak" />
      </div>
    </button>
  );
}
