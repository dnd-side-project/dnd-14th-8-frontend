import type { ComponentProps } from "react";
import { cn } from "@/shared/utils/cn";

/**
 * 스켈레톤의 회색 상자. 빛이 왼쪽에서 오른쪽으로 1.5초마다 지나간다(SEED 스켈레톤 기본값).
 * 기기에서 동작 줄이기를 켜면 빛이 지나가지 않고 회색 상자로만 둔다.
 * 읽을 내용이 없어 화면 읽기 기능에는 숨긴다.
 */
const BLOCK =
  "block shrink-0 rounded-md bg-linear-to-r from-fill-neutral-subtler via-fill-neutral-faintest to-fill-neutral-subtler [background-size:300%_100%] animate-skeleton-shimmer motion-reduce:animate-none";

export function SkeletonBlock({
  className,
  ...props
}: Omit<ComponentProps<"span">, "children">) {
  return <span aria-hidden className={cn(BLOCK, className)} {...props} />;
}

/**
 * 글자 한 줄의 자리. 결과와 같은 글자 스타일을 줘서 줄 높이를 맞추고, 가운데에 상자를 둔다.
 * 폭 없는 공백(U+200B)이 줄 높이를 만든다.
 */
export function SkeletonTextLine({
  textStyle,
  blockClassName,
  className,
}: {
  textStyle: string;
  blockClassName: string;
  className?: string;
}) {
  return (
    <span aria-hidden className={cn(textStyle, "flex items-center", className)}>
      {"​"}
      <SkeletonBlock className={blockClassName} />
    </span>
  );
}
