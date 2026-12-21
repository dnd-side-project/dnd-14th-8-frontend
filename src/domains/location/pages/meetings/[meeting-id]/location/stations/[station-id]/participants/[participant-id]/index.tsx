import { Button, Chip, Icon } from "@moyeorak/design-system";
import { useEffect, useMemo } from "react";
import {
  useNavigate,
  useOutletContext,
  useParams,
  useSearchParams,
} from "react-router";
import { BottomSheet } from "@/domains/location/components/bottom-sheet";
import { CardTraffic } from "@/domains/location/components/card-traffic";
import { MapMarker } from "@/domains/location/components/map-marker";
import { Marker } from "@/domains/location/components/marker";
import { StationBadges } from "@/domains/location/components/station-badges";
import { TextPin } from "@/domains/location/components/text-pin";
import {
  LOCATION_QUERY_PARAMS,
  parseRouteTab,
  ROUTE_TAB_VALUES,
} from "@/domains/location/constants/location-query-params";
import { useGetDepartures } from "@/domains/location/hooks/use-get-departures";
import {
  getDeparturesSignature,
  useGetMidpointRecommendations,
} from "@/domains/location/hooks/use-get-midpoint-recommendations";
import { useGetPersonalRoute } from "@/domains/location/hooks/use-get-personal-route";
import type { MapPageOutletContext } from "@/domains/location/pages/meetings/[meeting-id]/location";
import {
  formatDepartureDateTime,
  formatStationName,
} from "@/domains/location/utils/format";
import { getMapFitPadding } from "@/domains/location/utils/map-viewport";
import { Tab } from "@/shared/components/tab";
import { attachRevealFocusedChip } from "@/shared/utils/reveal-in-scroller";

function formatWon(value: number) {
  return `약 ${value.toLocaleString()}원`;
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
  const { data: midpoint } = useGetMidpointRecommendations({
    meetingId,
    departuresSignature: getDeparturesSignature(
      departures,
      hasDeparturesFailed,
    ),
  });
  const { data: personalRoute, isLoading } = useGetPersonalRoute({
    meetingId,
    stationId: Number(stationId),
    participantId: Number(participantId),
    mode: "both",
  });

  const recommendations = midpoint?.recommendations ?? [];
  const requestedTab = parseRouteTab(
    searchParams.get(LOCATION_QUERY_PARAMS.routeTab),
  );
  const transit = personalRoute?.transit;
  const driving = personalRoute?.driving;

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

  const selectedDeparture = useMemo(() => {
    const participantName = personalRoute?.participant.participantName;
    if (!participantName) return null;

    return (
      departures?.find(
        (locationVote) => locationVote.participantName === participantName,
      ) ?? null
    );
  }, [departures, personalRoute]);

  useEffect(() => {
    const maps = window.naver?.maps;
    if (!mapInst || !selectedStation || !selectedDeparture || !maps) return;

    const stationLatLng = new maps.LatLng(
      selectedStation.latitude,
      selectedStation.longitude,
    );
    const departureLatLng = new maps.LatLng(
      selectedDeparture.departureLat,
      selectedDeparture.departureLng,
    );
    const bounds = new maps.LatLngBounds(stationLatLng, departureLatLng);

    const padding = getMapFitPadding({
      mapHeight: mapInst.getSize().height,
      sheetHeight,
    });
    // 시트가 지도를 거의 다 덮은 상태(full 스냅)면 맞출 여지가 없다.
    // 억지로 맞추는 대신 마지막 프레이밍을 그대로 둔다.
    if (!padding) return;

    mapInst.fitBounds(bounds, padding);
  }, [mapInst, selectedStation, selectedDeparture, sheetHeight]);

  return (
    <>
      <StationBadges
        recommendations={recommendations}
        selectedStationId={selectedStation?.stationId}
        onBack={() => navigate(-1)}
        onStationClick={(station) => {
          navigate(
            `/meetings/${meetingId}/location/stations/${station.stationId}/participants/${participantId}?${LOCATION_QUERY_PARAMS.routeTab}=${activeTab}`,
            { replace: true },
          );
        }}
      />

      {recommendations.map((station) => (
        <MapMarker
          key={station.stationId}
          latitude={station.latitude}
          longitude={station.longitude}
          zIndex={station.stationId === selectedStation?.stationId ? 120 : 100}
        >
          <TextPin
            text={formatStationName(station.stationName)}
            variant={
              station.stationId === selectedStation?.stationId
                ? "blue"
                : "black"
            }
          />
        </MapMarker>
      ))}

      {selectedDeparture && personalRoute && (
        <MapMarker
          latitude={selectedDeparture.departureLat}
          longitude={selectedDeparture.departureLng}
          zIndex={130}
        >
          <Marker
            text={personalRoute.participant.participantName}
            variant="blue"
            size="sm"
          />
        </MapMarker>
      )}

      <BottomSheet defaultSnap="half" onHeightChange={setSheetHeight}>
        {isLoading ? null : personalRoute ? (
          <div className="flex flex-col gap-4 px-5 pb-[106px]">
            <h2 className="textStyle_head1 text-fg-neutral-stronger">
              {personalRoute.participant.participantName}님의 경로
            </h2>

            {/* SEED 안전 영역 패턴(스크롤되는 콘텐츠)처럼 칩 줄을 화면 끝까지 잇는다. 첫 칩은 다른 콘텐츠와 같은 20px에서 시작하고, 끝까지 넘기면 마지막 칩 뒤에 20px가 남는다. 좌우 20px는 포커스 링(두께 2px, 간격 2px) 자리도 맡고, 위아래는 4px를 두고 margin으로 되돌린다. */}
            <div
              className="scrollbar-hide -mx-5 -my-1 flex gap-2 overflow-x-auto px-5 py-1"
              ref={attachRevealFocusedChip}
            >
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
                  onClick={() =>
                    navigate(
                      `/meetings/${meetingId}/location/stations/${station.stationId}/participants/${participantId}?${LOCATION_QUERY_PARAMS.routeTab}=${activeTab}`,
                      { replace: true },
                    )
                  }
                >
                  {formatStationName(station.stationName)}
                </Chip>
              ))}
            </div>

            <Tab
              tabs={[
                {
                  id: "transit",
                  label: "대중교통",
                  icon: <Icon type="traffic" size="sm" />,
                },
                {
                  id: "driving",
                  label: "자동차",
                  icon: <Icon type="car" size="sm" />,
                },
              ]}
              activeTabId={activeTab}
              onTabChange={(tabId) => {
                if (tabId === ROUTE_TAB_VALUES.driving && !driving) return;
                if (tabId === ROUTE_TAB_VALUES.transit && !transit) return;

                const next = new URLSearchParams(searchParams);
                next.set(
                  LOCATION_QUERY_PARAMS.routeTab,
                  tabId === ROUTE_TAB_VALUES.driving
                    ? ROUTE_TAB_VALUES.driving
                    : ROUTE_TAB_VALUES.transit,
                );
                setSearchParams(next, { replace: true });
              }}
            />

            <button
              type="button"
              className="textStyle_body2 inline-flex w-fit items-center gap-0.5 text-fg-neutral-subtle"
            >
              {formatDepartureDateTime(personalRoute.departureTime)}
              <Icon type="chevron_down" size="sm" variant="weak" />
            </button>

            {activeTab === ROUTE_TAB_VALUES.transit && transit && (
              <CardTraffic
                departure={personalRoute.participant.departureAddress}
                arrival={formatStationName(personalRoute.station.stationName)}
                distanceMeters={transit.distanceMeters}
                durationMinutes={transit.durationMinutes}
                trafficGuides={[
                  { label: "요금", value: formatWon(transit.fare) },
                  { label: "환승", value: `${transit.transferCount}회` },
                ]}
              />
            )}

            {activeTab === ROUTE_TAB_VALUES.driving && driving && (
              <CardTraffic
                departure={personalRoute.participant.departureAddress}
                arrival={formatStationName(personalRoute.station.stationName)}
                distanceMeters={driving.distanceMeters}
                durationMinutes={driving.durationMinutes}
                trafficGuides={[
                  {
                    label: "택시비",
                    value: formatWon(driving.estimatedTaxiFare),
                  },
                  { label: "통행료", value: formatWon(driving.tollFare) },
                ]}
              />
            )}

            <Button
              variant="default"
              size="xl"
              display="full"
              onClick={() =>
                navigate(
                  `/meetings/${meetingId}/location/stations?${LOCATION_QUERY_PARAMS.stationId}=${personalRoute.station.stationId}`,
                  { replace: true },
                )
              }
            >
              지도에서 보기
            </Button>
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
    </>
  );
}
