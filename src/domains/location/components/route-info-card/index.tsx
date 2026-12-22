import { Icon } from "@moyeorak/design-system";
import type { ButtonHTMLAttributes } from "react";
import {
  ROUTE_TAB_VALUES,
  type RouteTab,
} from "@/domains/location/constants/location-query-params";
import { formatDuration } from "@/domains/location/utils/format";
import { cn } from "@/shared/utils/cn";

const MODE_HEADER = {
  [ROUTE_TAB_VALUES.transit]: { icon: "traffic", label: "대중교통" },
  [ROUTE_TAB_VALUES.driving]: { icon: "car", label: "자동차" },
} as const;

export interface RouteInfoDetail {
  label: string;
  value: string;
}

export interface RouteInfoCardProps
  extends Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    "children" | "aria-pressed"
  > {
  /** 교통수단. 위 줄의 아이콘과 이름이 정해진다. */
  mode: RouteTab;
  /** 걸리는 시간(분) */
  durationMinutes: number;
  /** 시간 아래 줄들. 왼쪽에 이름, 오른쪽에 값을 둔다(대중교통은 환승과 교통비, 자동차는 택시비와 통행료). */
  details: RouteInfoDetail[];
  selected?: boolean;
}

/**
 * 개인 루트 화면의 교통 카드(#309). 대중교통과 자동차 카드를 나란히 두고 하나를 고른다.
 * 고른 교통수단으로 네이버 지도 길찾기를 연다.
 *
 * Figma `Routeinfo` 컴포넌트를 따른다. 테두리와 고른 상태의 색, 누름 색, 포커스 링은 역 카드(StationCard)와 같다.
 * 폭은 부르는 쪽이 정한다. 고른 상태는 색과 함께 `aria-pressed`로도 알린다.
 */
export function RouteInfoCard({
  mode,
  durationMinutes,
  details,
  selected = false,
  className,
  ...props
}: RouteInfoCardProps) {
  const header = MODE_HEADER[mode];

  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        "flex min-w-0 cursor-pointer flex-col gap-3 rounded-xl border p-4 text-left transition-colors",
        // Chrome 124(안드로이드 에뮬레이터에서 확인)는 버튼 기본 스타일이 align-items: flex-start라, 적지 않으면
        // 줄이 글자 폭으로 줄어 값이 오른쪽 끝에 붙지 않는다.
        "items-stretch",
        // 디자인 시스템 focusRing과 같은 값이다(두께 2px, 간격 2px, 키보드로 옮겼을 때만).
        "focus-visible:outline-2 focus-visible:outline-stroke-brand-default focus-visible:outline-offset-2",
        // 고른 카드는 눌러도 바뀌는 것이 없어 누름 색을 두지 않는다.
        selected
          ? "border-stroke-brand-default bg-fill-brand-subtlest"
          : "border-stroke-neutral-subtle bg-fill-neutral-faintest active:bg-fill-neutral-subtler",
        className,
      )}
      {...props}
    >
      <span className="flex flex-col gap-px">
        <span className="flex items-center">
          <Icon type={header.icon} size="sm" variant="brand" />
          <span className="textStyle_caption2 text-fg-neutral-subtle">
            {header.label}
          </span>
        </span>
        <span className="textStyle_title1 text-fg-neutral-strong">
          {formatDuration(durationMinutes)}
        </span>
      </span>
      <span className="flex flex-col gap-0.5">
        {details.map(({ label, value }) => (
          <span key={label} className="flex items-center justify-between gap-2">
            <span className="textStyle_body4 shrink-0 text-fg-neutral-default">
              {label}
            </span>
            <span className="textStyle_body5 min-w-0 text-right text-fg-neutral-subtle">
              {value}
            </span>
          </span>
        ))}
      </span>
    </button>
  );
}
