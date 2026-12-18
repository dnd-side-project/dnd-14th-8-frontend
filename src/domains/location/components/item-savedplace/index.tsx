import { Button } from "@moyeorak/design-system";
import type { HTMLAttributes } from "react";
import { cn } from "@/shared/utils/cn";

export interface ItemSavedplaceProps extends HTMLAttributes<HTMLDivElement> {
  name: string;
  location: string;
  address: string;
  onEdit?: () => void;
  onDelete?: () => void;
}

// 출발지 관리 목록의 한 줄이다. 참여자 이름, 고른 장소 이름, 고를 때 본 주소 순서로 보여 준다.
// 장소 이름과 주소는 검색에서 고른 그대로다. 추천역 카드처럼 줄이지 않는다.
export function ItemSavedplace({
  name,
  location,
  address,
  onEdit,
  onDelete,
  className,
  ...props
}: ItemSavedplaceProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 border-stroke-neutral-subtle border-b bg-bg-neutral-default pt-4 pb-3",
        className,
      )}
      {...props}
    >
      <p className="textStyle_title3 truncate text-fg-neutral-stronger">
        {name}
      </p>

      <div className="flex min-w-0 flex-col">
        <p className="textStyle_body5 truncate text-fg-neutral-subtle">
          {location}
        </p>
        {/* 주소가 없는 출발지(주소로 고른 것, 현 위치, 기존 출발지)는 빈 줄을 남기지 않는다 */}
        {address && (
          <p className="textStyle_caption3 truncate text-fg-neutral-subtler">
            {address}
          </p>
        )}
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onEdit}
          disabled={!onEdit}
        >
          수정
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onDelete}
          disabled={!onDelete}
        >
          삭제
        </Button>
      </div>
    </div>
  );
}
