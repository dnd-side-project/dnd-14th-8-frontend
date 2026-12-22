import {
  ActionArea,
  Button,
  Chip,
  Icon,
  IconButton,
} from "@moyeorak/design-system";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  useNavigate,
  useOutletContext,
  useParams,
  useSearchParams,
} from "react-router";
import { BottomSheet } from "@/domains/location/components/bottom-sheet";
import { LayeredMarker } from "@/domains/location/components/layered-marker";
import { MapMarker } from "@/domains/location/components/map-marker";
import {
  RouteInfoCard,
  type RouteInfoDetail,
} from "@/domains/location/components/route-info-card";
import { RouteInfoCardSkeleton } from "@/domains/location/components/route-info-card-skeleton";
import {
  SkeletonBlock,
  SkeletonTextLine,
} from "@/domains/location/components/skeleton-block";
import { TextPin } from "@/domains/location/components/text-pin";
import {
  LOCATION_QUERY_PARAMS,
  parseRouteTab,
  ROUTE_TAB_VALUES,
  type RouteTab,
} from "@/domains/location/constants/location-query-params";
import { useGetDepartures } from "@/domains/location/hooks/use-get-departures";
import {
  getDeparturesSignature,
  useGetMidpointRecommendations,
} from "@/domains/location/hooks/use-get-midpoint-recommendations";
import { useGetPersonalRoute } from "@/domains/location/hooks/use-get-personal-route";
import type { MapPageOutletContext } from "@/domains/location/pages/meetings/[meeting-id]/location";
import {
  fitMapBounds,
  PIN_ABOVE,
} from "@/domains/location/utils/fit-map-bounds";
import { formatStationName } from "@/domains/location/utils/format";
import {
  getNaverMapRouteHref,
  type NaverMapRouteMode,
  startAppStoreFallback,
} from "@/domains/location/utils/naver-map-route";
import { useListParticipants } from "@/domains/schedule/hooks/use-list-participants";
import { FixedBottomArea } from "@/shared/components/fixed-bottom-area";
import { cn } from "@/shared/utils/cn";
import { getMobileOs } from "@/shared/utils/mobile-os";
import { attachRevealFocusedChip } from "@/shared/utils/reveal-in-scroller";

/**
 * 지도 핀을 쌓는 순서. 결과 화면(PIN_Z_INDEX)과 같은 값이다. 역 이름표가 사람 이름표 위에 오고,
 * 모여락 핀(LayeredMarker의 아이콘 층, 80)은 둘보다 아래다.
 */
const PIN_Z_INDEX = { personLabel: 90, stationLabel: 120 } as const;

const NAVER_MAP_ROUTE_MODE: Record<RouteTab, NaverMapRouteMode> = {
  [ROUTE_TAB_VALUES.transit]: "public",
  [ROUTE_TAB_VALUES.driving]: "car",
};

function formatWon(value: number) {
  return `${value.toLocaleString()}원`;
}

export function RouteDetailPage() {
  const navigate = useNavigate();
  const { meetingId = "", stationId = "", participantId = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { mapInst, sheetHeight, setSheetHeight } =
    useOutletContext<MapPageOutletContext>();

  const { data: departures, isError: hasDeparturesFailed } = useGetDepartures({
    meetingId,
  });
  const { data: midpoint, isError: hasMidpointFailed } =
    useGetMidpointRecommendations({
      meetingId,
      departuresSignature: getDeparturesSignature(
        departures,
        hasDeparturesFailed,
      ),
    });
  // 모임 확인 단계(MeetingGuard)가 늘 불러 두는 참여자 목록이다. 이름을 경로보다 먼저 알 수 있다.
  const { data: participantList } = useListParticipants({ meetingId });
  const { data: personalRoute, isLoading } = useGetPersonalRoute({
    meetingId,
    stationId: Number(stationId),
    participantId: Number(participantId),
    mode: "both",
  });

  /**
   * 경로 응답의 이름과 참여자 목록의 이름은 백엔드에서 같은 값(participant.getName())이다.
   * 경로는 받을 때마다 ODsay와 카카오를 새로 불러 늦으므로, 그 전에는 목록에서 찾은 이름으로 제목과 사람 핀을 그린다.
   */
  const participantName =
    personalRoute?.participant.participantName ??
    participantList?.participants.find(
      (participant) => participant.participantId === Number(participantId),
    )?.name;

  const recommendations = midpoint?.recommendations ?? [];
  const requestedTab = parseRouteTab(
    searchParams.get(LOCATION_QUERY_PARAMS.routeTab),
  );
  const transit = personalRoute?.transit;
  const driving = personalRoute?.driving;
  /** 대중교통과 자동차 경로를 모두 찾지 못했으면 실패 화면을 보여 준다. */
  const hasRoute = Boolean(personalRoute && (transit || driving));

  // 고른 카드는 주소의 tab 값이다. 고른 교통수단의 경로가 없으면 다른 카드를 고른다.
  const activeTab =
    requestedTab === ROUTE_TAB_VALUES.driving
      ? driving
        ? ROUTE_TAB_VALUES.driving
        : transit
          ? ROUTE_TAB_VALUES.transit
          : ROUTE_TAB_VALUES.driving
      : transit
        ? ROUTE_TAB_VALUES.transit
        : driving
          ? ROUTE_TAB_VALUES.driving
          : ROUTE_TAB_VALUES.transit;

  useEffect(() => {
    const currentTab = searchParams.get(LOCATION_QUERY_PARAMS.routeTab);
    if (currentTab === activeTab) return;

    const next = new URLSearchParams(searchParams);
    next.set(LOCATION_QUERY_PARAMS.routeTab, activeTab);
    setSearchParams(next, { replace: true });
  }, [activeTab, searchParams, setSearchParams]);

  const handleCardSelect = (tab: RouteTab) => {
    if (tab === activeTab) return;

    const next = new URLSearchParams(searchParams);
    next.set(LOCATION_QUERY_PARAMS.routeTab, tab);
    setSearchParams(next, { replace: true });
  };

  const selectedStation = useMemo(
    () =>
      recommendations.find(
        (station) => station.stationId === Number(stationId),
      ) ??
      recommendations.find((station) => station.rank === 1) ??
      recommendations[0] ??
      null,
    [recommendations, stationId],
  );

  /**
   * 출발지 목록에는 참여자 번호가 없어 이름으로 찾는다. 백엔드는 한 모임에 같은 이름을 막지 않는다(코드 기준).
   * 같은 이름의 출발지가 둘 이상이면 경로 응답의 출발지 이름(participant.departureAddress, 백엔드가 출발지 이름을 넣는다)으로 가린다.
   * 그래도 하나로 정해지지 않으면 고르지 않는다. 다른 사람의 출발지로 지도를 맞추거나 길찾기를 열지 않게 한다(PR #310 리뷰).
   */
  const selectedDeparture = useMemo(() => {
    if (!participantName) return null;

    const sameName =
      departures?.filter(
        (locationVote) => locationVote.participantName === participantName,
      ) ?? [];
    if (sameName.length <= 1) return sameName[0] ?? null;

    const routeDepartureLocation = personalRoute?.participant.departureAddress;
    const matched = sameName.filter(
      (locationVote) =>
        locationVote.departureLocation === routeDepartureLocation,
    );
    return matched.length === 1 ? matched[0] : null;
  }, [departures, participantName, personalRoute]);

  // 화면을 그리기 전에 맞춘다. 그린 뒤에 맞추면 새 핀이 예전 지도 위에 한 프레임 보인다(결과 화면과 같다).
  // 핀이 둘뿐이라 축소해도 이름표를 점으로 바꾸지 않는다.
  useLayoutEffect(() => {
    if (!mapInst || !selectedStation || !selectedDeparture) return;

    fitMapBounds({
      mapInst,
      sheetHeight,
      points: [
        {
          latitude: selectedStation.latitude,
          longitude: selectedStation.longitude,
          above: PIN_ABOVE.station,
        },
        {
          latitude: selectedDeparture.departureLat,
          longitude: selectedDeparture.departureLng,
          above: PIN_ABOVE.person,
        },
      ],
    });
  }, [mapInst, selectedStation, selectedDeparture, sheetHeight]);

  /**
   * 네이버 지도 길찾기는 휴대폰에서만 연다. 문서에 웹 길찾기 주소가 없어 컴퓨터에서는 버튼을 숨긴다.
   * 아이패드가 컴퓨터용 사이트를 요청해 Mac처럼 보여도 터치 화면이면 아이패드로 본다(getMobileOs).
   */
  const [mobileOs] = useState(() =>
    typeof navigator === "undefined"
      ? null
      : getMobileOs({
          userAgent: navigator.userAgent,
          maxTouchPoints: navigator.maxTouchPoints ?? 0,
        }),
  );

  /**
   * 이 화면에서 받은 추천역의 좌표를 역 번호로 기억한다. 역 좌표는 출발지와 상관없이 같다.
   * 출발지 목록이 바뀌면 새 추천을 받는 동안 목록이 비고, 새 추천에서 이 역이 빠질 수도 있다.
   * 그래도 이미 본 역이면 길찾기 도착역 좌표로 쓴다(PR #310 리뷰).
   */
  const [knownStationCoordinates, setKnownStationCoordinates] = useState<
    Record<number, { latitude: number; longitude: number }>
  >({});
  if (
    recommendations.some(
      (station) => !(station.stationId in knownStationCoordinates),
    )
  ) {
    setKnownStationCoordinates((known) => ({
      ...known,
      ...Object.fromEntries(
        recommendations.map((station) => [
          station.stationId,
          { latitude: station.latitude, longitude: station.longitude },
        ]),
      ),
    }));
  }

  /** 길찾기의 도착역 좌표. 개인 루트 응답에는 좌표가 없어 추천역에서 같은 역을 찾는다. */
  const routeStation = personalRoute
    ? (recommendations.find(
        (station) => station.stationId === personalRoute.station.stationId,
      ) ??
      knownStationCoordinates[personalRoute.station.stationId] ??
      null)
    : null;

  // 출발지와 도착역의 좌표를 모두 알 때만 주소를 만든다. 문서는 출발지를 빼면 지금 위치에서 출발한다.
  const naverMapHref =
    mobileOs && hasRoute && personalRoute && selectedDeparture && routeStation
      ? getNaverMapRouteHref({
          os: mobileOs,
          mode: NAVER_MAP_ROUTE_MODE[activeTab],
          from: {
            latitude: selectedDeparture.departureLat,
            longitude: selectedDeparture.departureLng,
            name: selectedDeparture.departureLocation,
          },
          to: {
            latitude: routeStation.latitude,
            longitude: routeStation.longitude,
            name: formatStationName(personalRoute.station.stationName),
          },
        })
      : null;

  /** 아이폰에서 앱스토어로 보내기를 기다리는 중이면 멈추는 함수. 1.5초 안에 화면을 떠나거나 역 칩을 누르면 멈춘다. */
  const stopAppStoreFallbackRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopAppStoreFallbackRef.current?.(), []);

  const handleNaverMapClick = () => {
    if (mobileOs !== "ios") return;

    stopAppStoreFallbackRef.current?.();
    stopAppStoreFallbackRef.current = startAppStoreFallback();
  };

  // 닫으면 결과 화면으로 간다. 이 화면에서 바꾼 역이 골라져 있고 탭은 개인별 경로다. 뒤로 가기 기록은 쌓지 않는다.
  const handleClose = () => {
    navigate(
      `/meetings/${meetingId}/location/stations?${LOCATION_QUERY_PARAMS.stationId}=${personalRoute?.station.stationId ?? stationId}`,
      { replace: true },
    );
  };

  /**
   * 경로를 보여 줄 때는 시트 높이를 내용에 맞춘다(Figma 화면의 시트는 내용 높이다). 아래 여백은 아래 버튼 영역
   * 높이 + 20px라, 컴퓨터처럼 버튼이 없으면 20px다. 실패 화면은 예전처럼 half로 연다.
   */
  const sheetContentRef = useRef<HTMLDivElement>(null);
  const [sheetContentHeight, setSheetContentHeight] = useState<number>();
  const showsRoute = !isLoading && hasRoute;
  // 불러오는 동안의 스켈레톤과 경로는 같은 틀 안에서 바뀌므로 높이를 이어서 잰다.
  const showsRouteFrame = isLoading || showsRoute;
  useLayoutEffect(() => {
    const element = sheetContentRef.current;
    if (!showsRouteFrame || !element) return;

    const update = () => {
      const contentHeight = element.offsetHeight;
      if (contentHeight > 0) setSheetContentHeight(contentHeight);
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(element, { box: "border-box" });

    return () => {
      observer.disconnect();
    };
  }, [showsRouteFrame]);

  const routeCards: {
    tab: RouteTab;
    durationMinutes: number;
    details: RouteInfoDetail[];
  }[] = [
    ...(transit
      ? [
          {
            tab: ROUTE_TAB_VALUES.transit,
            durationMinutes: transit.durationMinutes,
            details: [
              { label: "환승", value: `${transit.transferCount}회` },
              { label: "교통비", value: formatWon(transit.fare) },
            ],
          },
        ]
      : []),
    ...(driving
      ? [
          {
            tab: ROUTE_TAB_VALUES.driving,
            durationMinutes: driving.durationMinutes,
            details: [
              // 택시비만 예상 요금이라 "약"을 붙인다.
              {
                label: "택시비",
                value: `약 ${formatWon(driving.estimatedTaxiFare)}`,
              },
              { label: "통행료", value: formatWon(driving.tollFare) },
            ],
          },
        ]
      : []),
  ];

  return (
    <>
      {/* 지도 핀 규칙은 결과 화면과 같다. 역은 파란 이름표와 모여락 핀, 사람 출발지는 이름이 적힌 이름표다. 이 화면에는 고른 역 하나와 이 사람의 출발지만 그린다. 내 경로를 볼 때도 이름표는 검정이다. */}
      {selectedStation && (
        <LayeredMarker
          latitude={selectedStation.latitude}
          longitude={selectedStation.longitude}
          zIndex={PIN_Z_INDEX.stationLabel}
          text={formatStationName(selectedStation.stationName)}
          variant="blue"
          size="sm"
        />
      )}

      {selectedDeparture && participantName && (
        <MapMarker
          latitude={selectedDeparture.departureLat}
          longitude={selectedDeparture.departureLng}
          zIndex={PIN_Z_INDEX.personLabel}
        >
          <TextPin text={participantName} variant="black" />
        </MapMarker>
      )}

      <BottomSheet
        snap={isLoading || hasRoute ? "peek" : "half"}
        peekContentHeight={sheetContentHeight}
        onHeightChange={setSheetHeight}
      >
        {/* 경로를 받는 동안에는 같은 틀에 스켈레톤을 둔다. 이미 아는 이름과 역 칩은 그대로 보여 주고, 경로에서 오는 값의 자리만 막대로 둔다(#309). */}
        {showsRouteFrame ? (
          // 위 4px는 시트 위쪽 끝에 붙은 닫기 버튼의 포커스 링(두께 2px, 간격 2px)이 시트 스크롤 영역에 잘리지 않게 둔다(장소 카드와 같다).
          <div ref={sheetContentRef} className="flex flex-col pt-1">
            <div className="flex flex-col gap-4 border-stroke-neutral-subtler border-b px-5 pb-3">
              <div className="flex items-center justify-between gap-2">
                {participantName ? (
                  <h2 className="textStyle_title1 min-w-0 truncate text-fg-neutral-strong">
                    <span className="text-fg-brand-default">
                      {participantName}
                    </span>
                    님의 경로
                  </h2>
                ) : (
                  <SkeletonTextLine
                    textStyle="textStyle_title1"
                    blockClassName="h-5 w-36"
                  />
                )}
                <IconButton
                  aria-label={
                    participantName
                      ? `${participantName}님의 경로 닫기`
                      : "경로 닫기"
                  }
                  size="sm"
                  variant="clear"
                  className="shrink-0"
                  onClick={handleClose}
                >
                  <Icon type="x_circle" size="md" />
                </IconButton>
              </div>

              {/* SEED 안전 영역 패턴(스크롤되는 콘텐츠)처럼 칩 줄을 화면 끝까지 잇는다. 첫 칩은 다른 콘텐츠와 같은 20px에서 시작하고, 끝까지 넘기면 마지막 칩 뒤에 20px가 남는다. 좌우 20px는 포커스 링(두께 2px, 간격 2px) 자리도 맡고, 위아래는 4px를 두고 margin으로 되돌린다. */}
              <div
                className="scrollbar-hide -mx-5 -my-1 flex gap-2 overflow-x-auto px-5 py-1"
                ref={attachRevealFocusedChip}
              >
                {/* 추천 결과를 받기 전에는 칩 자리에 막대 셋을 둔다. 추천역은 최대 세 곳이다(백엔드 TOP_RECOMMENDATIONS). */}
                {!midpoint &&
                  !hasMidpointFailed &&
                  [0, 1, 2].map((index) => (
                    <SkeletonBlock
                      key={index}
                      data-station-chip-skeleton
                      className="h-[34px] w-20 rounded-full"
                    />
                  ))}
                {recommendations.map((station) => (
                  <Chip
                    key={station.stationId}
                    shape="pill"
                    pressed={station.stationId === selectedStation?.stationId}
                    variant={
                      station.stationId === selectedStation?.stationId
                        ? "brand"
                        : "neutral-weak"
                    }
                    className="shrink-0"
                    onClick={() => {
                      // 역만 바뀌고 이 화면은 그대로라 화면을 떠날 때의 정리가 돌지 않는다. 앞 역에서 건 앱스토어 보내기를 여기서 멈춘다(PR #310 리뷰).
                      stopAppStoreFallbackRef.current?.();
                      navigate(
                        `/meetings/${meetingId}/location/stations/${station.stationId}/participants/${participantId}?${LOCATION_QUERY_PARAMS.routeTab}=${activeTab}`,
                        { replace: true },
                      );
                    }}
                  >
                    {formatStationName(station.stationName)}
                  </Chip>
                ))}
              </div>
            </div>

            {/* 두 카드는 줄을 반씩 나눈다. 한쪽 경로가 없으면 남은 카드가 줄 전체를 쓴다. */}
            <div
              className={cn(
                "grid gap-3 px-5 pt-5 pb-[calc(var(--fixed-bottom-area-height,0px)+20px)]",
                isLoading || routeCards.length > 1
                  ? "grid-cols-2"
                  : "grid-cols-1",
              )}
            >
              {isLoading
                ? [0, 1].map((index) => <RouteInfoCardSkeleton key={index} />)
                : routeCards.map((card) => (
                    <RouteInfoCard
                      key={card.tab}
                      mode={card.tab}
                      durationMinutes={card.durationMinutes}
                      details={card.details}
                      selected={card.tab === activeTab}
                      onClick={() => handleCardSelect(card.tab)}
                    />
                  ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4 px-5 pb-[106px]">
            <p className="textStyle_body2 text-center text-fg-neutral-subtle">
              경로 정보를 찾지 못했어요
            </p>
            <Button
              variant="default"
              size="xl"
              display="full"
              onClick={() =>
                navigate(
                  `/meetings/${meetingId}/location/stations?${LOCATION_QUERY_PARAMS.stationId}=${stationId}`,
                  { replace: true },
                )
              }
            >
              중간지점 결과로 돌아가기
            </Button>
          </div>
        )}
      </BottomSheet>

      {/* 불러오는 동안에는 버튼 자리에 같은 크기의 막대를 둔다. 버튼을 숨기면 시트 아래 여백이 버튼 영역 높이만큼 줄었다가 늘어난다. */}
      {isLoading && mobileOs && (
        <FixedBottomArea>
          <ActionArea
            type="single"
            main={
              // 디자인 시스템 Button xl과 같은 높이와 모서리다(54px, 8px, 화면에서 잼).
              <SkeletonBlock
                data-naver-map-button-skeleton
                className="h-[54px] w-full rounded-lg"
              />
            }
          />
        </FixedBottomArea>
      )}
      {/* 앱 주소는 window.open이 아니라 같은 창의 링크로 연다. 아이폰 홈 화면 앱은 window.open 때 빈 창을 먼저 띄운다(#282). 아이폰은 앱이 없을 때를 위해 누를 때 앱스토어 보내기를 건다. 안드로이드 intent 주소는 앱이 없으면 브라우저가 Play 스토어로 보낸다. */}
      {!isLoading && naverMapHref && (
        <FixedBottomArea>
          <ActionArea
            type="single"
            main={
              <Button asChild variant="default" size="xl" display="full">
                <a href={naverMapHref} onClick={handleNaverMapClick}>
                  네이버 지도에서 보기
                </a>
              </Button>
            }
          />
        </FixedBottomArea>
      )}
    </>
  );
}
