import {
  SkeletonBlock,
  SkeletonTextLine,
} from "@/domains/location/components/skeleton-block";

/**
 * 교통 카드(RouteInfoCard)를 불러오는 동안의 모양(#309). 카드와 같은 테두리, 여백, 글자 줄 높이를 써서
 * 값이 오면 막대 자리에 글자가 들어가고 카드 크기는 그대로다. 글자 자리는 모두 막대로 둔다.
 * 고른 표시도 하지 않는다. 어느 카드를 고를지는 경로가 와야 정해진다(한쪽 경로가 없으면 남은 카드를 고른다).
 */
export function RouteInfoCardSkeleton() {
  return (
    <div
      aria-hidden
      data-route-info-card-skeleton
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-stroke-neutral-subtle bg-fill-neutral-faintest p-4"
    >
      <span className="flex flex-col gap-px">
        {/* 교통수단 아이콘과 이름 줄 */}
        <span className="flex items-center gap-1">
          <span className="flex size-5 items-center justify-center">
            <SkeletonBlock className="size-4 rounded" />
          </span>
          <SkeletonTextLine
            textStyle="textStyle_caption2"
            blockClassName="h-3 w-10"
          />
        </span>
        <SkeletonTextLine
          textStyle="textStyle_title1"
          blockClassName="h-5 w-16"
        />
      </span>
      {/* 환승과 교통비, 택시비와 통행료 두 줄 */}
      <span className="flex flex-col gap-0.5">
        {[0, 1].map((row) => (
          <span key={row} className="flex items-center justify-between gap-2">
            <SkeletonTextLine
              textStyle="textStyle_body4"
              blockClassName="h-3.5 w-8"
            />
            <SkeletonTextLine
              textStyle="textStyle_body5"
              blockClassName="h-3.5 w-12"
            />
          </span>
        ))}
      </span>
    </div>
  );
}
