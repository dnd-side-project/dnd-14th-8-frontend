import { cn } from "@/shared/utils/cn";

/**
 * 회색 상자. 빛이 왼쪽에서 오른쪽으로 1.5초마다 지나간다(SEED 스켈레톤 기본값).
 * 기기에서 동작 줄이기를 켜면 빛이 지나가지 않고 회색 상자로만 둔다.
 */
const BLOCK =
  "block shrink-0 rounded-md bg-linear-to-r from-fill-neutral-subtler via-fill-neutral-faintest to-fill-neutral-subtler [background-size:300%_100%] animate-skeleton-shimmer motion-reduce:animate-none";

function Block({ className }: { className: string }) {
  return <span className={cn(BLOCK, className)} />;
}

/**
 * 글자 한 줄의 자리. 결과와 같은 글자 스타일을 줘서 줄 높이를 맞추고, 가운데에 상자를 둔다.
 * 폭 없는 공백(U+200B)이 줄 높이를 만든다.
 */
function TextLine({
  textStyle,
  blockClassName,
  className,
}: {
  textStyle: string;
  blockClassName: string;
  className?: string;
}) {
  return (
    <span className={cn(textStyle, "flex items-center", className)}>
      {"​"}
      <Block className={blockClassName} />
    </span>
  );
}

/** 추천역 카드(StationCard) 모양. 순위, 역 이름, 노선 배지 두 개, 평균 시간 자리다. */
function StationCardShape() {
  return (
    <div className="flex min-w-48 shrink-0 flex-col items-start rounded-xl border border-stroke-neutral-subtle bg-fill-neutral-faintest p-4">
      <span className="flex items-center gap-2">
        <Block className="size-[18px] rounded" />
        <TextLine textStyle="textStyle_title3" blockClassName="h-4 w-26" />
      </span>
      <span className="mt-1.5 flex gap-1">
        <Block className="h-[18px] w-10 rounded-full" />
        <Block className="h-[18px] w-10 rounded-full" />
      </span>
      {/* 실제 카드의 시간 줄은 크기가 다른 글자를 기준선에 맞춰 줄 높이가 45px이 된다(위 여백 16px 포함, Chromium에서 잼). 막대로는 그 높이가 나오지 않아 높이를 정해 둔다. */}
      <span className="mt-auto flex h-[45px] items-end gap-1 pt-4">
        <TextLine textStyle="textStyle_caption1" blockClassName="h-3 w-6" />
        <TextLine textStyle="textStyle_head2" blockClassName="h-6 w-12" />
      </span>
    </div>
  );
}

/** 참여자 카드(CardLocationMember) 모양. 이름, 동네 이름 칩, 소요 시간 자리다. */
function MemberCardShape() {
  return (
    <div className="flex w-full items-center justify-between gap-3 rounded-lg border border-stroke-neutral-subtle bg-fill-neutral-faintest p-4">
      <div className="min-w-0 flex-1">
        <TextLine
          textStyle="textStyle_title3"
          blockClassName="h-4 w-10"
          className="mb-1"
        />
        {/* 디자인 시스템 Badge sm의 높이(26px)다. */}
        <Block className="h-[26px] w-28" />
      </div>
      <TextLine textStyle="textStyle_title3" blockClassName="h-4 w-11" />
    </div>
  );
}

/** 주변 장소 카드(NearbyPlaceCard, SelectedPlaceCard) 모양. 이름, 주소, 역에서 거리 칩 자리다. */
function PlaceCardShape({ bordered }: { bordered: boolean }) {
  return (
    <div
      className={cn(
        "flex w-full flex-col items-start",
        bordered &&
          "rounded-lg border border-stroke-neutral-subtle bg-fill-neutral-faintest p-4",
      )}
    >
      <TextLine textStyle="textStyle_title3" blockClassName="h-4 w-32" />
      <TextLine
        textStyle="textStyle_body5"
        blockClassName="h-3.5 w-48"
        className="mt-1"
      />
      <Block className="mt-3 h-[26px] w-24" />
    </div>
  );
}

/**
 * 결과 시트의 어느 모양을 흉내 낼지.
 * participants: 참여자 탭(기본), nearby: 주변 살펴보기 탭, place: 장소를 고른 링크로 연 시트(장소 카드 하나).
 */
export type ResultSheetSkeletonVariant = "participants" | "nearby" | "place";

/**
 * 결과 시트를 불러오는 동안 보여 주는 스켈레톤. 결과가 나올 자리와 크기를 그대로 흉내 내,
 * 결과가 오면 상자 자리에 내용이 들어가고 화면이 거의 움직이지 않게 한다.
 * 화면 읽기 기능에는 읽히지 않게 숨긴다. 회색 상자에는 읽을 내용이 없다.
 */
export function ResultSheetSkeleton({
  variant,
}: {
  variant: ResultSheetSkeletonVariant;
}) {
  if (variant === "place") {
    return (
      <div
        aria-hidden
        data-result-sheet-skeleton={variant}
        className="px-5 pt-1 pb-[calc(var(--fixed-bottom-area-height,0px)+12px)]"
      >
        <div className="pt-[7px]">
          <PlaceCardShape bordered={false} />
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden
      data-result-sheet-skeleton={variant}
      className="flex flex-col gap-4 px-5 pb-[calc(var(--fixed-bottom-area-height,0px)+28px)]"
    >
      <TextLine textStyle="textStyle_title1" blockClassName="h-5 w-45" />

      <div className="-mx-5 -my-1 flex gap-3 overflow-hidden px-5 py-1">
        <StationCardShape />
        <StationCardShape />
      </div>

      <div className="flex border-stroke-neutral-subtle border-b">
        {[0, 1].map((index) => (
          // 실제 탭처럼 아래 2px 테두리를 두고 1px을 겹쳐, 탭 줄 높이(50px)를 맞춘다.
          <span
            key={index}
            className="-mb-px flex flex-1 justify-center border-transparent border-b-2 py-3"
          >
            <TextLine textStyle="textStyle_body1" blockClassName="h-4 w-18" />
          </span>
        ))}
      </div>

      {variant === "participants" ? (
        <>
          <TextLine
            textStyle="textStyle_title3"
            blockClassName="h-4 w-19"
            className="py-1"
          />
          <div className="flex flex-col gap-2">
            <MemberCardShape />
            <MemberCardShape />
          </div>
        </>
      ) : (
        <>
          <div className="-mx-5 -my-1 flex gap-2 overflow-hidden px-5 py-1">
            {[0, 1, 2, 3].map((index) => (
              <Block key={index} className="h-[34px] w-16 rounded-full" />
            ))}
          </div>
          <div className="flex flex-col gap-2">
            <PlaceCardShape bordered />
            <PlaceCardShape bordered />
          </div>
        </>
      )}
    </div>
  );
}
