import { ActionArea, Button } from "@moyeorak/design-system";
import { useQueryClient } from "@tanstack/react-query";
import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import {
  useLocation,
  useNavigate,
  useOutletContext,
  useParams,
  useSearchParams,
} from "react-router";
import {
  EmptyNotFoundCharacter,
  EmptyNotYetCharacter,
} from "@/assets/characters";
import {
  BottomSheet,
  type SheetSnap,
} from "@/domains/location/components/bottom-sheet";
import { CardLocationMember } from "@/domains/location/components/card-location-member";
import { DotPin } from "@/domains/location/components/dot-pin";
import {
  FacilityPinDefault,
  FacilityPinDot,
  FacilityPinSelected,
  type FacilityType,
} from "@/domains/location/components/facility-pin";
import { LayeredMarker } from "@/domains/location/components/layered-marker";
import { MapMarker } from "@/domains/location/components/map-marker";
import { NearbyPlacesPanel } from "@/domains/location/components/nearby-places-panel";
import {
  ResultSheetSkeleton,
  type ResultSheetSkeletonVariant,
} from "@/domains/location/components/result-sheet-skeleton";
import { SelectedPlaceCard } from "@/domains/location/components/selected-place-card";
import { StationCard } from "@/domains/location/components/station-card";
import { TextPin } from "@/domains/location/components/text-pin";
import { LOCATION_MIDPOINT_RESULT_LIVE_QUERY_OPTIONS } from "@/domains/location/constants/live-query-options";
import {
  LOCATION_QUERY_PARAMS,
  parseResultTab,
  RESULT_TAB_VALUES,
  ROUTE_TAB_VALUES,
} from "@/domains/location/constants/location-query-params";
import {
  type FoodCondition,
  NEARBY_FACILITY_TYPE,
  type NearbyCategory,
  parseFoodCondition,
  parseNearbyCategory,
} from "@/domains/location/constants/nearby-categories";
import { UPDATING_CLASS } from "@/domains/location/constants/updating-class";
import {
  type DepartureCoords,
  useDepartureRegions,
} from "@/domains/location/hooks/use-departure-regions";
import {
  getDeparturesQueryKey,
  useGetDepartures,
} from "@/domains/location/hooks/use-get-departures";
import {
  getDeparturesSignature,
  useGetMidpointRecommendations,
} from "@/domains/location/hooks/use-get-midpoint-recommendations";
import { useNearbyPlaces } from "@/domains/location/hooks/use-nearby-places";
import type { MapPageOutletContext } from "@/domains/location/pages/meetings/[meeting-id]/location";
import type {
  RouteDto,
  StationRecommendationDto,
} from "@/domains/location/types/location-api-types";
import type { NearbyPlace } from "@/domains/location/types/nearby-place";
import { formatStationName } from "@/domains/location/utils/format";
import {
  canManageDepartures,
  getInsufficientDepartureCopy,
} from "@/domains/location/utils/insufficient-departures";
import {
  getMapFit,
  getPinFitPadding,
} from "@/domains/location/utils/map-viewport";
import {
  panToVisibleCenter,
  revealAnchoredBox,
} from "@/domains/location/utils/pan-to-visible-center";
import { getPinShape, type PinShape } from "@/domains/location/utils/pin-shape";
import { hasVoteId } from "@/domains/meeting/utils/vote-id";
import { useGetMyParticipant } from "@/domains/schedule/hooks/use-get-my-participant";
import { BottomActionBarWithButtonAndShare } from "@/shared/components/bottom-action-bar-with-button-and-share";
import { FixedBottomArea } from "@/shared/components/fixed-bottom-area";
import { ParticipantCount } from "@/shared/components/participant-count";
import { PlaceholderContent } from "@/shared/components/placeholder-content";
import { Tab } from "@/shared/components/tab";
import { toast } from "@/shared/components/toast";
import { useShareSheet } from "@/shared/hooks/use-share-sheet";
import {
  attachRevealFocusedChip,
  revealInScroller,
} from "@/shared/utils/reveal-in-scroller";

/** 점이 하나일 때의 확대 단계. 핀 옆 역 이름과 동 이름이 읽히는 정도다. */
const SINGLE_POINT_ZOOM = 15;
/**
 * 여러 점을 맞출 때 들어갈 수 있는 가장 큰 확대 단계. 출발지가 모두 고른 역
 * 가까이에 모여 있으면 fitBounds가 건물 단위(18 이상)까지 확대해 어느 동네인지
 * 알 수 없다. 16은 주변 건물과 길 이름이 보이면서, 가까운 이름표끼리 덜 겹치는
 * 단계다.
 */
const MAX_FIT_ZOOM = 16;

/**
 * 지도 핀을 쌓는 순서. 아래부터 모여락 핀(LayeredMarker의 아이콘 층, 80), 남의 점,
 * 내 점, 남의 이름표, 내 이름표, 주변 장소 핀, 역 이름표, 고른 장소 핀이다. 내 것은 남의 것 위에 온다.
 * 주변 장소 핀은 주변 살펴보기 탭에서만 있고 그때 사람 핀은 숨는다. 고른 장소는 다른 핀에 가려지지 않게 맨 위다(#271).
 * 주변 장소는 축소해 점이 되어도 같은 순서(place)에 둔다(#277). 사람 점처럼 따로 두면 모양이 바뀔 때 MapMarker가
 * 핀을 지도에서 내렸다 다시 올린다.
 */
const PIN_Z_INDEX = {
  otherDot: 84,
  myDot: 86,
  otherLabel: 90,
  myLabel: 100,
  place: 110,
  stationLabel: 120,
  selectedPlace: 130,
} as const;

/**
 * 지도를 맞출 때 좌표 위로 비워 둘 높이(px, getMapFit).
 * 역과 사람은 핀이 그려지는 높이다. 역은 이름표 33 + 꼬리 6 + 모여락 핀 48 + 아래 여백 4(Marker sm), 사람은
 * 이름표 33 + 꼬리 6(TextPin)이다. 장소 핀은 31px이지만 고르면 이름표가 붙은 큰 핀(115px)이 되어, 화면 위에 걸리면
 * 지도를 옮긴다(#271). 115px를 다 비우면 핀이 뭉쳐 보여서, 예전 위 여백인 80px를 비운다.
 */
const PIN_ABOVE = { station: 91, person: 39, place: 80 } as const;

/** 지도에 담을 좌표와, 그 위로 비워 둘 높이 */
interface FitPoint {
  latitude: number;
  longitude: number;
  above: number;
}

/**
 * 목록이나 지도에서 장소를 골라 쌓은 기록에 붙이는 표시(#271). 닫기(X)는 이 표시가 있으면 뒤로 가기처럼
 * 목록 기록으로 돌아가고, 없으면(링크로 바로 열었을 때) 주소에서 place_id만 지운다.
 */
const PLACE_PICKED_IN_APP_STATE = { placePickedInApp: true } as const;

function isPlacePickedInApp(state: unknown) {
  return (
    typeof state === "object" &&
    state !== null &&
    "placePickedInApp" in state &&
    state.placePickedInApp === true
  );
}

/** 추천이 없을 때 쓰는 빈 목록. 렌더마다 새 배열을 만들면 지도 맞춤 effect가 다시 돈다. */
const EMPTY_RECOMMENDATIONS: StationRecommendationDto[] = [];
/** 주변 장소를 찾지 못했을 때 쓰는 빈 목록. 같은 이유로 하나만 둔다. */
const EMPTY_NEARBY_PLACES: NearbyPlace[] = [];
const EMPTY_DEPARTURES: DepartureCoords[] = [];
const EMPTY_REGION_KEYS: ReadonlySet<string> = new Set();

/**
 * 동네 이름(시/구/동)을 기다리는 최대 시간(ms). 추천, 출발지 목록, 내 정보가 다 온 뒤부터 센다.
 * 로컬에서 카카오 조회는 길어야 0.63초였다(2026-12-21). 그보다 넉넉하게 1초로 둔다. 운영 시간은 재지 않았다.
 */
const REGION_WAIT_LIMIT_MS = 1000;

/** 동네 이름을 출발지 좌표로 찾으므로, 좌표로 출발지를 가린다. */
function getRegionKey({ departureLat, departureLng }: DepartureCoords) {
  return `${departureLat},${departureLng}`;
}

/** 주소의 장소(place_id)를 검색 결과에서 찾지 못했을 때 목록으로 열며 띄우는 안내(#271, 작성자 결정). */
const PLACE_NOT_FOUND_MESSAGE = "장소 정보를 찾지 못했어요";
/** 같은 안내가 연달아 쌓이지 않게 하나의 id로 띄운다. */
const PLACE_NOT_FOUND_TOAST_ID = "nearby-place-not-found";

const RESULT_TABS = [
  { id: RESULT_TAB_VALUES.routes, label: "개인별 경로" },
  { id: RESULT_TAB_VALUES.nearby, label: "주변 살펴보기" },
];

/**
 * 핀들을 시트가 비워 둔 영역에 담는다. 맞췄으면 true, 맞출 수 없어 그대로 뒀으면 false를 돌려준다.
 *
 * 확대 단계와 중심을 움직임 없이 한 번에 바꾼다(#275). 예전에는 fitBounds로 맞춘 뒤 panTo로 가운데에
 * 옮겨, 분류를 바꿀 때마다 역 이름표가 시트 바로 위(375 x 812px에서 y 120에서 258)까지 떨어졌다가 1초 동안
 * 올라왔다(2026-11-21 측정). 끝 화면은 누르기 전과 거의 같았다. 같은 함수라 탭을 바꾸거나 시트 높이가 바뀔 때도
 * 한 번에 바뀐다.
 *
 * 확대 단계와 자리는 좌표 위로 그려지는 핀까지 세어 고른다(getMapFit). 네이버 fitBounds는 넘긴 여백을 다 지키지
 * 않고, 좌표만 담으면 역 이름표가 화면 위로 잘린다.
 */
function fitMapBounds({
  mapInst,
  sheetHeight,
  points,
}: {
  mapInst: naver.maps.Map;
  sheetHeight: number;
  points: FitPoint[];
}): boolean {
  const maps = window.naver?.maps;
  if (!maps || points.length === 0) return false;

  // 점이 하나면 상자 크기가 0이라 가장 큰 단계까지 확대해 건물만 보인다. 확대 단계를 고정하고
  // 시트가 비워 둔 영역의 가운데로 보낸다.
  if (points.length === 1) {
    const [point] = points;
    mapInst.setZoom(SINGLE_POINT_ZOOM, false);
    panToVisibleCenter({
      latitude: point.latitude,
      longitude: point.longitude,
      mapInst,
      sheetHeight,
      animate: false,
    });
    return true;
  }

  const { width: mapWidth, height: mapHeight } = mapInst.getSize();
  const padding = getPinFitPadding({ mapHeight, sheetHeight });
  // 시트가 지도를 거의 다 덮은 상태(full 스냅)면 맞출 여지가 없다.
  // 억지로 맞추는 대신 마지막 프레이밍을 그대로 둔다.
  if (!padding) return false;

  // 자리의 기준점은 확대 단계마다 다르지만, 같은 단계 안의 차이는 맞다.
  const projection = mapInst.getProjection();
  const fit = getMapFit({
    pins: points.map((point) => {
      const { x, y } = projection.fromCoordToOffset(
        new maps.LatLng(point.latitude, point.longitude),
      );
      return { x, y, above: point.above };
    }),
    zoom: mapInst.getZoom(),
    mapWidth,
    mapHeight,
    padding,
    maxZoom: MAX_FIT_ZOOM,
  });
  if (!fit) return false;

  mapInst.setZoom(fit.zoom, false);

  const latitudes = points.map((point) => point.latitude);
  const longitudes = points.map((point) => point.longitude);

  panToVisibleCenter({
    latitude: (Math.min(...latitudes) + Math.max(...latitudes)) / 2,
    longitude: (Math.min(...longitudes) + Math.max(...longitudes)) / 2,
    mapInst,
    sheetHeight,
    animate: false,
    anchorY: fit.anchorY,
  });
  return true;
}

/** 주소의 역이 추천 목록에 없으면 1순위 역을 고른다. */
function findSelectedStation(
  recommendations: StationRecommendationDto[],
  stationId: number,
) {
  return (
    recommendations.find((station) => station.stationId === stationId) ??
    recommendations.find((station) => station.rank === 1) ??
    recommendations[0] ??
    null
  );
}

/**
 * 역 카드 줄의 ref. 줄이 처음 그려질 때 고른 카드가 다 보이지 않으면(예: 다섯 번째 역을
 * 고른 채 열었을 때) 가운데로 넘겨 양옆 카드도 함께 보이게 한다. 그 뒤 카드를 눌러
 * 고를 때는 줄을 움직이지 않는다. 키보드로 옮긴 카드는 링까지 보이게 넘긴다.
 */
function attachStationCardRow(scroller: HTMLElement | null) {
  if (!scroller) return;

  const selectedCard = scroller.querySelector<HTMLElement>(
    '[aria-pressed="true"]',
  );
  if (selectedCard) {
    revealInScroller(scroller, selectedCard, { align: "center" });
  }

  return attachRevealFocusedChip(scroller);
}

/**
 * 주변 장소 핀. 누르면 그 장소를 고른다(#271). 지도를 맞춘 직후보다 축소하면(shape가 dot) 사람 핀처럼 점으로
 * 그린다(#277). 28px 핀은 축소하면 서로 덮고 역의 모여락 핀까지 가린다. 점도 누르면 그 장소를 고른다.
 *
 * 핀과 점은 MapMarker 하나 안에서 내용만 바꾼다. MapMarker는 onClick, zIndex, anchor가 바뀌면 핀을 지도에서
 * 내렸다 다시 올려 빈 프레임이 생길 수 있으므로, 장소마다 고정한 함수를 넘기고 나머지는 모양과 상관없이 그대로 둔다.
 * dimmed면 새 결과를 받는 동안 남겨 둔 이전 결과라 흐리게 그린다(#275). 누르지 못하게 하는 것은 onSelect가 맡는다.
 */
function NearbyPlacePin({
  place,
  type,
  shape,
  dimmed,
  onSelect,
}: {
  place: NearbyPlace;
  type: FacilityType;
  shape: PinShape;
  dimmed: boolean;
  onSelect: (place: NearbyPlace) => void;
}) {
  const handleClick = useCallback(() => onSelect(place), [onSelect, place]);
  const className = dimmed ? UPDATING_CLASS : undefined;

  return (
    <MapMarker
      latitude={place.latitude}
      longitude={place.longitude}
      zIndex={PIN_Z_INDEX.place}
      onClick={handleClick}
    >
      {shape === "dot" ? (
        // 보이는 점은 14px, 누르는 영역은 장소 핀과 같은 28px다. MapMarker는 상자의 아래 가운데를 좌표에 맞추는데
        // 점은 좌표가 한가운데에 와야 해서, 아래 절반(14px)을 음수 margin으로 MapMarker 상자 밖에 내놓는다.
        // translate로 내리면 MapMarker 상자가 위에 남아 누르는 영역이 28 x 42px가 된다. inline-flex로 두면
        // 줄 높이 틈만큼 상자가 커져 어긋나므로 flex로 둔다.
        <div className="-mb-3.5 flex size-7 items-center justify-center">
          <FacilityPinDot className={className} />
        </div>
      ) : (
        <FacilityPinDefault type={type} className={className} />
      )}
    </MapMarker>
  );
}

/**
 * 고른 장소의 핀(#271). 큰 핀 위에 검은 이름표를 얹어 파란 역 이름표와 구분하고, 다른 핀보다 위에 쌓는다.
 * 축소해도 점으로 바꾸지 않는다(#277). 눌러도 아무 일이 없다. boxRef로 받은 상자(이름표와 핀)의 크기로 시트 뒤나 화면 밖에 걸리는지 본다.
 */
function SelectedPlacePin({
  place,
  type,
  boxRef,
}: {
  place: NearbyPlace;
  type: FacilityType;
  boxRef: (box: HTMLDivElement | null) => void;
}) {
  return (
    <MapMarker
      latitude={place.latitude}
      longitude={place.longitude}
      zIndex={PIN_Z_INDEX.selectedPlace}
    >
      <div ref={boxRef} className="flex flex-col items-center">
        <TextPin text={place.name} variant="black" />
        <FacilityPinSelected type={type} />
      </div>
    </MapMarker>
  );
}

/** 빈 화면이 놓인 시트 본문의 높이. 그림, 글, 버튼 묶음의 최소 높이를 남은 공간에 맞출 때 쓴다. */
const SHEET_BODY_HEIGHT_VARIABLE = "--sheet-body-height";

/**
 * 장소를 고르기 전 시트의 빈 화면(출발지 부족, 역을 찾지 못함, 불러오지 못함).
 * 세 화면이 바뀌어도 그림과 제목이 같은 높이에 오게 한다(작성자 결정, 2026-12-18).
 * 가운데 정렬만 하면 참여자 줄, 설명 줄 수, 버튼 유무에 따라 그림 위치가 375 x 812에서 최대 46px 달랐다.
 * - 참여자 줄 자리(30px)는 줄이 없는 화면에도 같은 높이로 비워 둔다.
 * - 그림 자리는 더 큰 그림(122px) 높이로 고정한다. 찾지 못함 그림은 117px라 그대로 두면 제목이 5px 위로 갔다.
 * - 그림, 글, 버튼 묶음은 가장 큰 경우(그림, 제목, 설명 한 줄, 버튼, 262px)를 최소 높이로 잡고 그 안에서 위에 붙인다.
 *   다만 시트에 남은 공간이 그보다 작으면 남은 공간까지만 잡는다. 그러지 않으면 주소창이 있는 작은 화면(375 x 547)에서
 *   빈 자리 때문에 시트가 더 스크롤됐다. 그때는 세 화면 모두 그림이 참여자 줄 바로 아래에서 시작한다.
 *   남은 공간을 CSS 퍼센트로 잡으면 WebKit이 계산하지 않아서, 시트 본문 높이를 재서 변수로 넘긴다.
 */
function MidpointSheetPlaceholder({
  participantCount,
  graphic,
  ...content
}: {
  participantCount?: ReactNode;
  graphic: ReactNode;
  title: ReactNode;
  description: ReactNode;
  action?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // 시트를 끌어 높이가 바뀌어도 따라가게 한다.
  useLayoutEffect(() => {
    const element = ref.current;
    const sheetBody = element?.parentElement;
    if (!element || !sheetBody) return;

    const update = () =>
      element.style.setProperty(
        SHEET_BODY_HEIGHT_VARIABLE,
        `${sheetBody.clientHeight}px`,
      );

    update();
    const observer = new ResizeObserver(update);
    observer.observe(sheetBody);

    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <div
      ref={ref}
      className="flex min-h-full flex-col px-5 pb-[calc(var(--fixed-bottom-area-height,0px)+28px)]"
    >
      <div className="min-h-[30px]">{participantCount}</div>
      <PlaceholderContent
        {...content}
        graphic={<div className="h-[122px]">{graphic}</div>}
        // 남은 공간 = 시트 본문 높이 - 참여자 줄 자리 - 아래 여백(위 pb와 같은 식)
        contentClassName="min-h-[min(262px,calc(var(--sheet-body-height,262px)_-_30px_-_var(--fixed-bottom-area-height,0px)_-_28px))]"
      />
    </div>
  );
}

export function LocationMainPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { share } = useShareSheet();
  const { meetingId = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { mapInst, sheetHeight, setSheetHeight, setMapBlurred } =
    useOutletContext<MapPageOutletContext>();

  const {
    data: departures,
    isError: hasDeparturesFailed,
    fetchStatus: departuresFetchStatus,
    refetch: refetchDepartures,
  } = useGetDepartures({
    meetingId,
    ...LOCATION_MIDPOINT_RESULT_LIVE_QUERY_OPTIONS,
  });
  /**
   * 출발지를 바꿔 무효로 표시한 목록을 아직 다시 받지 못했으면 true다. 이때 남은 목록은 옛 목록이라
   * 그 서명으로 저장된 옛 추천이 보였다(폼이 목록을 받다가 연결이 끊겨 끝난 경우, PR #308 리뷰).
   * 목록을 받기 전과 같이 보고, 오프라인이면 실패 화면을, 아니면 새 목록을 받는 동안 스켈레톤을 보여 준다.
   * 다시 받다가 오류가 나도 무효로 표시되므로, 오류일 때는 지금처럼 남은 목록을 쓴다(10초 조회가 한 번 실패해도 결과를 둔다).
   * 무효 표시는 구독하는 값이 아니지만, 다시 받기 시작하고 끝날 때 fetchStatus가 바뀌어 다시 그린다.
   */
  const queryClient = useQueryClient();
  const isDeparturesOutdated =
    !hasDeparturesFailed &&
    queryClient.getQueryState(getDeparturesQueryKey({ meetingId }))
      ?.isInvalidated === true;
  const departuresSignature = isDeparturesOutdated
    ? undefined
    : getDeparturesSignature(departures, hasDeparturesFailed);

  // 출발지가 하나도 없으면 지도에 보여 줄 것이 없으니 흐리게 배경으로만 둔다.
  // 목록을 받기 전(undefined)에는 흐리게 하지 않는다. 다른 화면으로 가면 되돌린다.
  const hasNoDepartures = departures?.length === 0;

  useEffect(() => {
    setMapBlurred(hasNoDepartures);

    return () => {
      setMapBlurred(false);
    };
  }, [hasNoDepartures, setMapBlurred]);
  const { data: myInfo, isLoading: isMyInfoLoading } = useGetMyParticipant({
    meetingId,
  });
  const {
    data: midpoint,
    isLoading: isMidpointLoading,
    errorUpdateCount: midpointErrorUpdateCount,
    fetchStatus: midpointFetchStatus,
    refetch: refetchMidpoint,
  } = useGetMidpointRecommendations({
    meetingId,
    departuresSignature,
    ...LOCATION_MIDPOINT_RESULT_LIVE_QUERY_OPTIONS,
  });
  /**
   * 추천을 한 번도 받지 못한 채 요청이 실패했거나(서버 오류, 한도 초과, 끊김) 오프라인이라 멈췄으면 true다.
   * 출발지 부족(E425)과 역 없음(E417, E429)은 실패가 아니라 결과로 받으므로 이때는 false다.
   * 받은 데이터가 없으면 TanStack Query는 다시 조회할 때 상태를 처음 불러오는 중(pending)으로 되돌리고 error도
   * 지운다. 그래서 오류가 한 번이라도 있었는지(errorUpdateCount)로 보고, 다시 조회하는 동안에도 실패 화면을 둔다.
   * 그러지 않으면 10초마다 시트와 아래 버튼이 1초쯤 사라졌다(2026-11-25 측정).
   * 출발지 목록이 없는 채 오프라인이면 추천은 요청하지 않아(멈춤이 아니라 대기) 목록이 멈춘 것으로 본다(PR #308 리뷰).
   */
  const isMidpointFailing =
    midpoint === undefined &&
    (midpointErrorUpdateCount > 0 ||
      midpointFetchStatus === "paused" ||
      (departuresSignature === undefined &&
        departuresFetchStatus === "paused"));
  /**
   * 실패 화면을 보여 준 요청(모임과 출발지 목록)이다. 추천을 받을 때까지 실패 화면을 둔다.
   * 오프라인으로 처음 열면 오류 없이 멈춰(paused) 실패 화면이 나오는데, 연결이 돌아와 요청이 나가면
   * 위 조건이 풀려 응답이 올 때까지 시트와 아래 버튼이 사라졌다(PR #304 리뷰).
   * 모임 id와 출발지 목록으로 기억해 다른 모임이나 바뀐 목록의 새 요청으로 넘어가지 않게 하고, 추천을 받으면 지운다.
   * 목록이 바뀐 뒤 새 추천을 기다리는 동안에는 실패 화면 대신 스켈레톤을 보여 준다(PR #308 리뷰).
   * 목록을 받기 전(아직 오지 않아 undefined, 목록 요청이 실패해 null)에 실패했으면 목록을 처음 받아도
   * 같은 요청으로 보고, 그 목록으로 바꿔 기억한다(PR #308 리뷰).
   */
  const [failedMidpointRequest, setFailedMidpointRequest] = useState<{
    meetingId: string;
    departuresSignature: string | null | undefined;
  } | null>(null);
  const isFailedMidpointRequest =
    failedMidpointRequest !== null &&
    failedMidpointRequest.meetingId === meetingId &&
    (failedMidpointRequest.departuresSignature == null ||
      failedMidpointRequest.departuresSignature === departuresSignature);
  if (midpoint !== undefined) {
    if (failedMidpointRequest !== null) setFailedMidpointRequest(null);
  } else if (
    (isMidpointFailing || isFailedMidpointRequest) &&
    !(
      failedMidpointRequest?.meetingId === meetingId &&
      failedMidpointRequest.departuresSignature === departuresSignature
    )
  ) {
    setFailedMidpointRequest({ meetingId, departuresSignature });
  }
  const hasMidpointFailed =
    isMidpointFailing || (midpoint === undefined && isFailedMidpointRequest);
  /** 추천을 처음 불러오는 중이면 true다. 실패한 뒤 다시 조회하는 동안은 false다. */
  // 출발지 목록을 받기 전에는 추천을 요청하지 않으므로(키에 목록이 들어감) 이때도 불러오는 중으로 본다.
  const isMidpointFirstLoading =
    (isMidpointLoading || departuresSignature === undefined) &&
    !hasMidpointFailed;
  /** "다시 불러오기"를 누른 뒤 응답을 기다리는 동안 true다. 자동 조회 때는 버튼을 그대로 둔다. */
  const [isRetryingMidpoint, setIsRetryingMidpoint] = useState(false);
  const handleMidpointRetry = async () => {
    setIsRetryingMidpoint(true);
    try {
      // 출발지 목록이 없으면 추천을 요청할 수 없으니 목록부터 다시 받는다. 받으면 추천은 이어서 요청한다.
      await (departuresSignature === undefined
        ? refetchDepartures()
        : refetchMidpoint());
    } finally {
      setIsRetryingMidpoint(false);
    }
  };

  const recommendations = midpoint?.recommendations ?? EMPTY_RECOMMENDATIONS;
  const stationId = Number(searchParams.get(LOCATION_QUERY_PARAMS.stationId));

  const selectedStation = useMemo(
    () => findSelectedStation(recommendations, stationId),
    [recommendations, stationId],
  );

  useEffect(() => {
    if (!selectedStation) return;

    const current = searchParams.get(LOCATION_QUERY_PARAMS.stationId);
    if (current === String(selectedStation.stationId)) return;

    const next = new URLSearchParams(searchParams);
    next.set(
      LOCATION_QUERY_PARAMS.stationId,
      String(selectedStation.stationId),
    );
    setSearchParams(next, { replace: true });
  }, [searchParams, selectedStation, setSearchParams]);

  /**
   * 시트의 탭과 주변 살펴보기 분류는 주소 쿼리에 둔다(#269). 값이 없으면 개인별 경로와 첫 분류다.
   * 주변 살펴보기 탭은 추천역이 있을 때만 있어서, 추천이 없는 화면은 주소에 tab=nearby가 있어도
   * 개인별 경로처럼 사람 핀을 보여 준다.
   */
  const resultTab = parseResultTab(
    searchParams.get(LOCATION_QUERY_PARAMS.resultTab),
  );
  const nearbyCategory = parseNearbyCategory(
    searchParams.get(LOCATION_QUERY_PARAMS.nearbyCategory),
  );
  /** 식당의 조건(#273). 주소에 없거나 모르는 값이면 가까운 순이다. 식당이 아니면 쓰지 않는다. */
  const foodCondition = parseFoodCondition(
    searchParams.get(LOCATION_QUERY_PARAMS.foodCondition),
  );
  const isNearbyTab =
    resultTab === RESULT_TAB_VALUES.nearby && selectedStation !== null;

  /**
   * 주변 장소는 주변 살펴보기 탭을 연 동안만 찾는다. 탭을 닫으면 좌표를 넘기지 않아 쿼리 키가
   * 바뀌고, 받은 장소는 바로 버려진다(gcTime 0). enabled만 끄면 화면이 같은 키를 계속 보고 있어
   * 결과가 남는다. 탭을 다시 열면 새로 찾는다.
   */
  const nearbyStation = isNearbyTab ? selectedStation : null;
  const nearbyPlacesQuery = useNearbyPlaces({
    latitude: nearbyStation?.latitude ?? Number.NaN,
    longitude: nearbyStation?.longitude ?? Number.NaN,
    category: nearbyCategory,
    foodCondition,
    enabled: nearbyStation !== null,
  });
  // 찾는 중이거나 탭을 닫았으면 undefined다. 찾지 못했으면(오류) 장소가 없을 때와 같게 둔다.
  const nearbyPlaces = nearbyPlacesQuery.isError
    ? EMPTY_NEARBY_PLACES
    : nearbyPlacesQuery.data;
  /**
   * 같은 역에서 분류나 식당 조건을 바꿔 새 결과를 받는 동안이면 true다(#275). 그동안 nearbyPlaces는 화면에 있던
   * 이전 결과다. 이전 핀과 카드는 흐리게 두고 누르지 못하게 하고, 고른 장소를 찾거나 찾지 못했다고 알리지 않는다.
   * 이전 결과를 누를 수 있으면 새 분류 주소에 이전 분류의 장소가 골라져, 새 결과에서 찾지 못했다는 안내가 뜬다.
   */
  const isNearbyPlaceholder = nearbyPlacesQuery.isPlaceholderData;
  /**
   * 지도 장소 핀의 아이콘 분류. 이전 결과를 남겨 둔 동안은 그 결과의 분류를 그대로 쓴다. 고른 칩을 따르면
   * 스터디룸 장소가 잠깐 식당 아이콘으로 그려진다. 새 결과를 받으면 고른 분류로 바꾼다(렌더 중에 상태를 맞춤).
   */
  const [placesCategory, setPlacesCategory] = useState(nearbyCategory);
  if (!isNearbyPlaceholder && placesCategory !== nearbyCategory) {
    setPlacesCategory(nearbyCategory);
  }

  /**
   * 주변 살펴보기에서 고른 장소(#271). 주소의 place_id(카카오 장소 ID)를 위 목록 결과에서 찾는다.
   * 목록에서 고르면 같은 쿼리 결과를 써서 카카오를 새로 부르지 않고, 링크로 열면 목록을 한 번 찾는다.
   * 찾는 중에는 isPlaceSelected만 true이고 selectedPlace는 null이다(시트와 아래 버튼을 비운다). 이전 결과를 남겨 둔
   * 동안(isNearbyPlaceholder, 뒤로 가기나 앞으로 가기로 다른 분류의 고른 상태에 갔을 때)도 찾는 중과 같다.
   */
  const placeIdParam = searchParams.get(LOCATION_QUERY_PARAMS.placeId);
  const selectedPlaceId = isNearbyTab ? placeIdParam : null;
  const isPlaceSelected = selectedPlaceId !== null;
  const selectedPlace =
    selectedPlaceId === null || isNearbyPlaceholder
      ? null
      : (nearbyPlaces?.find((place) => place.id === selectedPlaceId) ?? null);

  /**
   * place_id는 고른 상태를 보여 줄 수 있을 때만 주소에 둔다. 추천을 받은 뒤 주변 살펴보기 탭이 아니거나
   * (추천역이 없어 탭이 없을 때 포함), 찾은 장소에 없으면(옛 백엔드 번호, 검색 오류 등) replace로 지워
   * 목록으로 연다. 찾은 장소에 없을 때만 토스트로 알린다(#271). 추천역이 없는 화면은 그 화면이 이유를 보여 준다.
   * 추천을 아직 한 번도 받지 못했으면 지우지 않는다. 오프라인이라 첫 조회가 멈췄을 때(CodeRabbit 지적, PR #272)와
   * 첫 조회가 실패했을 때 모두 결과가 없어서, 지우면 다시 받아도 고른 장소로 돌아가지 못한다. 실패한 쿼리는
   * isPending이 false라 결과(midpoint)가 있는지로 본다.
   */
  useEffect(() => {
    if (placeIdParam === null || midpoint === undefined) return;
    if (selectedPlaceId !== null) {
      if (!nearbyPlaces || isNearbyPlaceholder) return;
      if (nearbyPlaces.some((place) => place.id === selectedPlaceId)) return;

      toast.message(PLACE_NOT_FOUND_MESSAGE, { id: PLACE_NOT_FOUND_TOAST_ID });
    }

    const next = new URLSearchParams(searchParams);
    next.delete(LOCATION_QUERY_PARAMS.placeId);
    setSearchParams(next, { replace: true });
  }, [
    midpoint,
    isNearbyPlaceholder,
    nearbyPlaces,
    placeIdParam,
    searchParams,
    selectedPlaceId,
    setSearchParams,
  ]);

  /**
   * 시트 높이. 장소를 고른 상태는 peek(높이는 장소 카드에 맞춤, 아래 selectedSheetContentHeight), 아니면 half다.
   * 닫으면 고르기 전 높이를 기억하지 않고 half로 연다(#271).
   * 링크로 고른 상태를 열면 추천을 받기 전부터 peek로 열어, half로 열었다가 줄어들지 않게 한다.
   */
  const isOpeningPlaceLink =
    isMidpointFirstLoading &&
    resultTab === RESULT_TAB_VALUES.nearby &&
    placeIdParam !== null;
  /** 고른 장소 카드 영역의 높이(아래 selectedSheetContentHeight 효과가 잰다). 시트 peek을 여기에 맞춘다. */
  const [selectedSheetContentHeight, setSelectedSheetContentHeight] =
    useState<number>();
  const sheetSnap: SheetSnap =
    isPlaceSelected || isOpeningPlaceLink ? "peek" : "half";

  const departurePoints = useMemo(
    () =>
      (departures ?? []).map((locationVote) => ({
        latitude: locationVote.departureLat,
        longitude: locationVote.departureLng,
        above: PIN_ABOVE.person,
      })),
    [departures],
  );
  const placePoints = useMemo(
    () =>
      nearbyPlaces?.map((place) => ({
        latitude: place.latitude,
        longitude: place.longitude,
        above: PIN_ABOVE.place,
      })),
    [nearbyPlaces],
  );
  /**
   * 고른 역과 함께 지도에 담을 점. 개인별 경로 탭은 출발지, 주변 살펴보기 탭은 고른 분류의 장소다.
   * 장소를 찾는 중이면 undefined라 아직 맞추지 않고, 받으면 그때 맞춘다. 탭을 바꾸면 이 값이
   * 바뀌어 그 탭의 점에 다시 맞춘다.
   */
  const fitPoints = isNearbyTab ? placePoints : departurePoints;

  /**
   * 지도는 고른 역과 출발지(주변 살펴보기 탭에서는 장소)만 담는다. 고르지 않은 추천역은 지도에 없다.
   *
   * 고른 역은 ref로 읽어 deps에 넣지 않는다. 넣으면 다른 역을 고를 때마다 지도를
   * 다시 맞춰 확대가 바뀐다. 역을 고를 때는 아래 panToVisibleCenter가 그 역을
   * 가운데로 옮기기만 한다. 주변 살펴보기 탭에서는 역을 바꾸면 장소도 바뀌어, 새 장소를
   * 받을 때 다시 맞춘다.
   */
  const stationIdRef = useRef(stationId);

  // 아래 맞춤 효과보다 먼저 바꾼다.
  useLayoutEffect(() => {
    stationIdRef.current = stationId;
  }, [stationId]);

  /**
   * 핀을 이름표로 그릴지 점으로 그릴지(getPinShape). 기준은 지도를 맞춘 직후의 확대
   * 단계이고, 시트를 움직이거나 출발지가 바뀌어 지도를 다시 맞추면 새로 잡는다.
   * 기준은 ref로 두고 모양만 state로 둬서, 확대가 바뀌어도 모양이 그대로면 다시 그리지 않는다.
   * 사람 핀과 주변 장소 핀이 같은 값을 쓴다(#277). 주변 살펴보기 탭에서 분류나 조건을 바꾸면 지도를
   * 다시 맞추므로 장소 핀은 핀 모양으로 돌아온다.
   */
  const fitZoomRef = useRef<number | null>(null);
  const isFittingRef = useRef(false);
  const [pinShape, setPinShape] = useState<PinShape>("label");
  /** 마지막으로 지도를 맞춘 점 목록. 장소를 고른 동안 이미 맞춘 목록이면 다시 맞추지 않는다(#271). */
  const fittedPointsRef = useRef<typeof fitPoints>(undefined);

  useEffect(() => {
    const maps = window.naver?.maps;
    if (!mapInst || !maps) return;

    const listener = maps.Event.addListener(mapInst, "zoom_changed", () => {
      // 지도를 맞추는 중이면 아래 효과가 기준과 모양을 새로 정한다. 효과 안에서는
      // flushSync를 부를 수 없어서 여기서 건너뛴다.
      if (isFittingRef.current) return;

      // 확대 단계가 정해진 그 자리에서 바로 그린다. 데스크톱 Chrome과 Edge에서는
      // 네이버 지도가 확대하는 동안 핀 층을 숨겼다가 zoom_changed 바로 뒤에 다시
      // 보인다(휴대폰은 NaverMap의 overlayZoomEffect로 숨기지 않는다). 평소처럼
      // React가 나중에 그리면 층이 먼저 보여 예전 모양이 한 프레임 비친다.
      flushSync(() => {
        setPinShape(
          getPinShape({ zoom: mapInst.getZoom(), fitZoom: fitZoomRef.current }),
        );
      });
    });

    return () => {
      maps.Event.removeListener(listener);
    };
  }, [mapInst]);

  // 화면을 그리기 전에 맞춘다. 그린 뒤에 맞추면 새 핀이 예전 지도 위에 한 프레임 보인다(#275, MapMarker도 같은 이유).
  useLayoutEffect(() => {
    if (!mapInst || !fitPoints) return;
    // 장소를 고른 동안은 지도를 다시 맞추지 않는다. 고르면 시트가 peek로 내려가 높이가 바뀌어도 지금 범위를
    // 그대로 두고, 고른 장소가 가려질 때만 아래 효과가 그 장소를 옮긴다. 닫으면 이 값이 바뀌어 다시 맞춘다.
    // 링크로 고른 상태를 열어 아직 맞춘 적이 없는 목록이면, 목록을 볼 때와 같게 한 번 맞춘다. 맞춤은 늘 움직임
    // 없이 한다(fitMapBounds). 움직이는 동안에는 지도 중심을 출발점으로 읽어, 뒤이어 고른 장소가 가려졌는지 잘못 본다.
    if (isPlaceSelected && fittedPointsRef.current === fitPoints) return;

    const station = findSelectedStation(recommendations, stationIdRef.current);
    const points: FitPoint[] = [
      ...(station
        ? [
            {
              latitude: station.latitude,
              longitude: station.longitude,
              above: PIN_ABOVE.station,
            },
          ]
        : []),
      ...fitPoints,
    ];

    // 맞추는 도중에도 zoom_changed가 나지만, 위 리스너는 건너뛰고 아래에서 정한다.
    isFittingRef.current = true;
    let fitted: boolean;
    try {
      fitted = fitMapBounds({ mapInst, sheetHeight, points });
    } finally {
      isFittingRef.current = false;
    }

    // 맞추지 않고 그대로 뒀으면(시트를 끝까지 올렸을 때) 기준도 그대로 둔다.
    if (!fitted) return;

    fittedPointsRef.current = fitPoints;
    // 맞춘 확대 단계를 새 기준으로 잡고 이름표로 되돌린다.
    fitZoomRef.current = mapInst.getZoom();
    setPinShape("label");
  }, [mapInst, sheetHeight, recommendations, fitPoints, isPlaceSelected]);

  /**
   * 고른 장소의 핀이나 이름표가 시트 뒤나 화면 밖에 걸리면 그 장소를 시트가 비워 둔 영역 가운데로 옮긴다(#271).
   * 다 보이면 지도를 그대로 둔다. 장소를 고르거나 바꿀 때(핀 상자가 새로 붙을 때)와 시트 높이가 바뀔 때 본다.
   */
  const [selectedPinBox, setSelectedPinBox] = useState<HTMLDivElement | null>(
    null,
  );
  /**
   * 시트가 마지막으로 알린 높이. 시트는 이 화면보다 먼저 효과를 돌려 높이를 알리므로, 같은 커밋에서 이 화면의
   * 효과가 읽는 sheetHeight 상태는 한 단계 늦을 수 있다. 장소를 고르며 시트가 카드 높이로 줄어드는 커밋에서
   * 늦은 높이로 옮기지 않게, 옮길 때는 이 값을 읽는다.
   */
  const reportedSheetHeightRef = useRef(sheetHeight);
  const handleSheetHeightChange = useCallback(
    (height: number) => {
      reportedSheetHeightRef.current = height;
      setSheetHeight(height);
    },
    [setSheetHeight],
  );
  /** 같은 장소를 같은 시트 높이로 이미 봤으면 다시 옮기지 않는다(지도가 옮겨지는 중이면 중심이 아직 예전 값이다). */
  const lastRevealRef = useRef<{
    placeId: string;
    sheetHeight: number;
    pinBox: HTMLDivElement;
  } | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: sheetHeight는 시트 높이가 바뀌면 다시 보라는 신호로만 쓴다. 값은 한 단계 늦을 수 있어 reportedSheetHeightRef에서 읽는다.
  useEffect(() => {
    if (!mapInst || !selectedPlace || !selectedPinBox) return;

    const currentSheetHeight = reportedSheetHeightRef.current;
    const last = lastRevealRef.current;
    if (
      last?.placeId === selectedPlace.id &&
      last.sheetHeight === currentSheetHeight &&
      last.pinBox === selectedPinBox
    ) {
      return;
    }
    lastRevealRef.current = {
      placeId: selectedPlace.id,
      sheetHeight: currentSheetHeight,
      pinBox: selectedPinBox,
    };

    revealAnchoredBox({
      latitude: selectedPlace.latitude,
      longitude: selectedPlace.longitude,
      boxWidth: selectedPinBox.offsetWidth,
      boxHeight: selectedPinBox.offsetHeight,
      mapInst,
      sheetHeight: currentSheetHeight,
    });
  }, [mapInst, selectedPlace, selectedPinBox, sheetHeight]);

  /**
   * sheetHeight를 deps에 넣지 않는다. 넣으면 스냅이 바뀔 때마다 panTo가
   * 다시 돌아, 시트만 올렸는데 지도가 따라 움직인다. 시트 높이에 맞춘
   * 재프레이밍은 위의 fitMapBounds가 맡는다.
   */
  const sheetHeightRef = useRef(sheetHeight);

  useEffect(() => {
    sheetHeightRef.current = sheetHeight;
  }, [sheetHeight]);

  /**
   * 주변 살펴보기 탭에서는 역을 옮기지 않는다. 새 역의 장소를 받으면 위 효과가 역과 장소에 다시
   * 맞춘다. 탭은 ref로 읽는다. deps에 넣으면 탭을 바꿀 때마다 역을 가운데로 옮겨 방금 맞춘 지도가 어긋난다.
   */
  const isNearbyTabRef = useRef(isNearbyTab);

  useEffect(() => {
    isNearbyTabRef.current = isNearbyTab;
  }, [isNearbyTab]);

  useEffect(() => {
    if (!mapInst || !selectedStation) return;
    if (isNearbyTabRef.current) return;

    panToVisibleCenter({
      latitude: selectedStation.latitude,
      longitude: selectedStation.longitude,
      mapInst,
      sheetHeight: sheetHeightRef.current,
    });
  }, [mapInst, selectedStation]);

  // 참여자 카드의 출발지는 시/구/동으로 줄여 보여 준다. 못 찾으면 고른 이름을 그대로 쓴다.
  const departureRegions = useDepartureRegions(departures ?? EMPTY_DEPARTURES);

  const routeByParticipantName = useMemo(() => {
    if (!selectedStation) return new Map<string, RouteDto>();

    return new Map(
      selectedStation.routes.map((route) => [route.departureName, route]),
    );
  }, [selectedStation]);

  /**
   * myInfo가 오기 전에는 hasMyDeparture가 false라, 이미 등록한 사람에게도
   * "출발지 추가하기"가 잠깐 떴다가 "출발지 관리하기"로 바뀐다. 문구와 하단
   * 버튼이 둘 다 이 값에 기대므로 midpoint와 함께 기다렸다가 한 번에 그린다.
   * 실패 화면을 이미 보여 주고 있으면 myInfo를 기다리지 않는다. 오프라인으로 열어 myInfo 없이
   * 실패 화면과 아래 버튼을 보여 준 뒤 연결이 돌아오면, myInfo를 받는 동안 둘 다 사라졌다(PR #304 리뷰).
   */
  const isWaitingResponses =
    isMidpointFirstLoading || (isMyInfoLoading && !hasMidpointFailed);
  const hasRecommendations = recommendations.length > 0;

  /**
   * 추천역이 있으면 참여자 카드의 동네 이름까지 기다렸다가 시트를 한 번에 그린다(작성자 결정, 2026-12-21).
   * 칩이 비었다가 나타나는 것이 어색해서다. 탭과 상관없이 기다려, 탭을 바꿨을 때 빈 칩이 보이지 않게 한다.
   * 카카오가 답하지 않으면 시트가 계속 스켈레톤으로 남으므로, 나머지가 다 온 뒤 REGION_WAIT_LIMIT_MS가 지나면
   * 그때까지 못 찾은 출발지는 고른 주소로 그린다(regionFallbackKeys). 이렇게 그린 출발지는 나중에 동네 이름이
   * 와도 바꾸지 않는다. 이미 보인 글자가 바뀌지 않게 하려는 것이다.
   */
  const [regionFallbackKeys, setRegionFallbackKeys] =
    useState<ReadonlySet<string>>(EMPTY_REGION_KEYS);
  const pendingRegionKeys = hasRecommendations
    ? (departures ?? []).flatMap((departure, index) => {
        const key = getRegionKey(departure);
        return departureRegions[index]?.status === "loading" &&
          !regionFallbackKeys.has(key)
          ? [key]
          : [];
      })
    : [];
  const isWaitingRegions = pendingRegionKeys.length > 0;
  // 시간이 다 됐을 때 그때까지 못 찾은 출발지를 고르려고, 마지막으로 그린 목록을 둔다.
  const pendingRegionKeysRef = useRef(pendingRegionKeys);
  useEffect(() => {
    pendingRegionKeysRef.current = pendingRegionKeys;
  });
  const shouldLimitRegionWait = isWaitingRegions && !isWaitingResponses;
  // biome-ignore lint/correctness/useExhaustiveDependencies: departuresSignature는 기다리는 동안 출발지 목록이 바뀌면 1초를 새 목록부터 다시 세라는 신호로만 쓴다(PR #308 리뷰).
  useEffect(() => {
    if (!shouldLimitRegionWait) return;

    const timer = window.setTimeout(() => {
      setRegionFallbackKeys(
        (prev) => new Set([...prev, ...pendingRegionKeysRef.current]),
      );
    }, REGION_WAIT_LIMIT_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [shouldLimitRegionWait, departuresSignature]);

  /** 시트를 그리기 전이면 true다. 그동안 시트에는 결과 모양의 스켈레톤을 바로 보여 주고, 아래 버튼은 숨긴다. */
  const isContentLoading = isWaitingResponses || isWaitingRegions;
  // 스켈레톤은 곧 나올 결과의 모양을 따른다. 장소를 고른 링크로 열면 장소 카드, 주변 살펴보기 탭이면 장소 목록이다.
  // isNearbyTab은 추천역을 받은 뒤에야 true라, 불러오는 동안에는 주소의 탭 값(resultTab)을 본다.
  const skeletonVariant: ResultSheetSkeletonVariant =
    isPlaceSelected || isOpeningPlaceLink
      ? "place"
      : resultTab === RESULT_TAB_VALUES.nearby
        ? "nearby"
        : "participants";
  // 점일 때 사람 이름은 참여자 목록에서 본다. 추천이 없으면 참여자 목록이 없으므로 이름표로 둔다.
  const shownPinShape: PinShape = hasRecommendations ? pinShape : "label";
  const departureCount = departures?.length ?? 0;
  const registeredCount = midpoint?.registeredCount ?? departureCount;
  const totalCount = midpoint?.totalCount ?? departureCount;
  const hasMyDeparture = hasVoteId(myInfo?.locationVoteId);
  const myLocationVoteId = hasMyDeparture ? myInfo?.locationVoteId : null;
  const shouldManageDepartures = canManageDepartures({
    registeredCount,
    hasMyDeparture,
  });
  const insufficientDepartureCopy = getInsufficientDepartureCopy({
    registeredCount,
    hasMyDeparture,
  });
  const handleStationClick = (stationId: number) => {
    const next = new URLSearchParams(searchParams);
    next.set(LOCATION_QUERY_PARAMS.stationId, String(stationId));
    setSearchParams(next, { replace: true });
  };

  // 탭과 분류는 역을 고를 때처럼 주소를 바꾸기만 해서(replace) 뒤로 가기 기록을 쌓지 않는다.
  const handleResultTabChange = (tabId: string) => {
    const next = new URLSearchParams(searchParams);
    next.set(LOCATION_QUERY_PARAMS.resultTab, parseResultTab(tabId));
    setSearchParams(next, { replace: true });
  };

  // 다른 분류로 바꾸면 식당 조건을 지워, 식당에 돌아오면 늘 가까운 순으로 연다(#273 "처음에는 늘 가까운 순").
  // 이미 고른 분류를 다시 누르면 조건을 그대로 둔다.
  const handleNearbyCategoryChange = (category: NearbyCategory) => {
    const next = new URLSearchParams(searchParams);
    next.set(LOCATION_QUERY_PARAMS.nearbyCategory, category);
    if (category !== nearbyCategory) {
      next.delete(LOCATION_QUERY_PARAMS.foodCondition);
    }
    setSearchParams(next, { replace: true });
  };

  // 식당 조건도 분류 칩처럼 주소만 바꾸고 뒤로 가기 기록을 쌓지 않는다(#273).
  const handleFoodConditionChange = (condition: FoodCondition) => {
    const next = new URLSearchParams(searchParams);
    next.set(LOCATION_QUERY_PARAMS.foodCondition, condition);
    setSearchParams(next, { replace: true });
  };

  /**
   * 장소 고르기(#271). 목록에서 고르면 새 기록을 쌓아(push) 휴대폰 뒤로 가기로 목록에 돌아오게 하고, 고른 상태에서
   * 다른 장소 핀을 누르면 기록을 쌓지 않고 바꾼다(replace). 여러 장소를 눌러 봐도 뒤로 가기 한 번이면 목록이다.
   * 주소와 기록 표시는 ref로 읽는다. 둘을 deps에 넣으면 고를 때마다 함수가 바뀌어 모든 장소 핀을 지도에서
   * 내렸다 다시 올린다(NearbyPlacePin).
   */
  const searchParamsRef = useRef(searchParams);
  const locationStateRef = useRef<unknown>(location.state);
  const isNearbyPlaceholderRef = useRef(isNearbyPlaceholder);

  useEffect(() => {
    searchParamsRef.current = searchParams;
    locationStateRef.current = location.state;
    isNearbyPlaceholderRef.current = isNearbyPlaceholder;
  }, [searchParams, location.state, isNearbyPlaceholder]);

  /** 고른 뒤 카드 제목으로 포커스를 옮길지. 링크로 열거나 뒤로 가기로 돌아왔을 때는 옮기지 않는다. */
  const focusSelectedTitleRef = useRef(false);

  const handlePlaceSelect = useCallback(
    (place: NearbyPlace) => {
      // 새 결과를 받는 동안 남겨 둔 이전 결과의 핀은 누르지 못한다(#275). 카드는 패널이 막는다(updating).
      if (isNearbyPlaceholderRef.current) return;

      const current = searchParamsRef.current;
      const next = new URLSearchParams(current);
      next.set(LOCATION_QUERY_PARAMS.placeId, place.id);
      focusSelectedTitleRef.current = true;

      if (current.has(LOCATION_QUERY_PARAMS.placeId)) {
        navigate(`?${next.toString()}`, {
          replace: true,
          state: locationStateRef.current,
        });
        return;
      }

      navigate(`?${next.toString()}`, { state: PLACE_PICKED_IN_APP_STATE });
    },
    [navigate],
  );

  // 앱 안에서 골랐으면 뒤로 가기와 같게 목록 기록으로 돌아간다. 링크로 바로 열었으면 뒤로 가면 앱을 떠나므로
  // place_id만 지운다(replace).
  const handlePlaceClose = () => {
    if (isPlacePickedInApp(location.state)) {
      navigate(-1);
      return;
    }

    const next = new URLSearchParams(searchParams);
    next.delete(LOCATION_QUERY_PARAMS.placeId);
    setSearchParams(next, { replace: true });
  };

  /**
   * 포커스(#271). 장소를 고르면 시트 내용이 장소 카드로 통째로 바뀌어 포커스가 사라지므로 카드 제목으로 옮긴다.
   * 고른 상태를 닫으면(닫기, 뒤로 가기) 방금 본 장소의 목록 카드로 돌려준다. 찾지 못해 목록으로 연 장소는
   * 카드로 보인 적이 없어 옮기지 않는다.
   */
  const selectedTitleRef = useRef<HTMLHeadingElement>(null);
  const sheetContentRef = useRef<HTMLDivElement>(null);
  const shownPlaceId = selectedPlace?.id ?? null;
  /**
   * 시트에 실제로 그린 장소 카드의 장소. 스켈레톤을 보여 주는 동안에는 카드가 없어 null이다.
   * 아래 두 효과는 카드를 잴 수 있고 포커스를 옮길 수 있을 때 실행해야 한다. 동네 이름을 기다리는 동안 장소를
   * 먼저 고르면 카드 없이 실행돼 높이를 재지 못하고 포커스 요청도 버려졌다(PR #308 리뷰).
   */
  const renderedPlaceId = isContentLoading ? null : shownPlaceId;
  const shownPlaceIdRef = useRef<string | null>(null);

  useEffect(() => {
    const previousPlaceId = shownPlaceIdRef.current;
    shownPlaceIdRef.current = renderedPlaceId;

    if (renderedPlaceId !== null) {
      if (focusSelectedTitleRef.current) {
        focusSelectedTitleRef.current = false;
        selectedTitleRef.current?.focus();
      }
      return;
    }
    if (previousPlaceId === null) return;

    const placeCards =
      sheetContentRef.current?.querySelectorAll<HTMLElement>(
        "[data-place-id]",
      ) ?? [];
    Array.from(placeCards)
      .find((card) => card.dataset.placeId === previousPlaceId)
      ?.focus();
  }, [renderedPlaceId]);

  /**
   * 고른 장소 카드 시트의 높이(#271). peek을 시안 높이로 두면 카드가 짧아 거리 배지와 아래 "카카오맵에서 보기" 사이가
   * 크게 빈다(작성자가 실기기에서 확인). 카드 영역을 재서 시트의 peek을 그 높이에 맞춘다. 카드 영역의 아래 여백은
   * 아래 버튼 영역 높이 + 12px라, 배지와 버튼 사이는 이 12px와 ActionArea 위 여백 12px를 더한 24px다(시안).
   * 장소 이름과 주소는 한 줄이라 높이가 거의 같아서, 한 번 잰 값을 다음 고르기에도 쓴다(상태는 위 sheetSnap 옆).
   */
  useLayoutEffect(() => {
    if (renderedPlaceId === null) return;
    const element = sheetContentRef.current;
    if (!element) return;

    const update = () => {
      const contentHeight = element.offsetHeight;
      if (contentHeight > 0) setSelectedSheetContentHeight(contentHeight);
    };

    update();
    // 아래 버튼 영역 높이가 바뀌면 여백(padding)만 바뀌므로 테두리 상자 기준으로 본다.
    const observer = new ResizeObserver(update);
    observer.observe(element, { box: "border-box" });

    return () => {
      observer.disconnect();
    };
  }, [renderedPlaceId]);

  // 주변 살펴보기 탭을 연 동안은 사람 핀(이름표와 점)을 비운다. 핀 층은 지도에 그대로 둬서 개인별 경로로 돌아오면 바로 보인다.
  const personPinShape: PinShape | null = isNearbyTab ? null : shownPinShape;

  const handleVoteAction = () => {
    if (shouldManageDepartures) {
      navigate(`/meetings/${meetingId}/location/votes`);
      return;
    }

    navigate(`/meetings/${meetingId}/location/votes/new`);
  };

  return (
    <>
      {/* 지도 핀 규칙: 역은 파란 이름표와 모여락 핀, 사람 출발지는 이름이 적힌 이름표다. 내 출발지는 파란 이름표, 다른 사람 출발지는 검은 이름표다. 지도를 맞춘 직후보다 축소하면 역은 이름표 없이 모여락 핀만, 사람은 같은 색의 점으로 그린다. 주변 살펴보기 탭을 연 동안은 사람 핀을 숨기고 고른 분류의 장소 핀을 올린다. 장소 핀도 지도를 맞춘 직후보다 축소하면 점으로 그리는데, 사람의 원 점과 달리 둥근 사각 점이다(#277). 장소를 고르면 그 장소만 큰 핀과 검은 이름표로 바꾸고, 고른 장소는 축소해도 그대로다. 겹치면 고른 장소 핀, 역 이름표, 장소 핀(점일 때도 같음), 내 이름표, 남의 이름표, 내 점, 남의 점, 모여락 핀 순서로 위에 온다(PIN_Z_INDEX). 고르지 않은 추천역은 지도에 그리지 않고 역 카드로만 고른다. */}
      {selectedStation && (
        <LayeredMarker
          latitude={selectedStation.latitude}
          longitude={selectedStation.longitude}
          zIndex={PIN_Z_INDEX.stationLabel}
          text={formatStationName(selectedStation.stationName)}
          variant="blue"
          size="sm"
          hideLabel={shownPinShape === "dot"}
        />
      )}

      {/* 사람마다 이름표 층과 점 층을 함께 올려 두고 지금 모양만 채운다. 모양이 바뀔 때 핀을 지도에서 내렸다 다시 올리지 않아, 모든 핀이 한 번에 바뀐다. 내 정보가 오기 전에는 모두 검은색이다. */}
      {(departures ?? []).map((locationVote) => {
        const isMine = locationVote.locationVoteId === myLocationVoteId;
        const variant = isMine ? "blue" : "black";

        return (
          <Fragment key={locationVote.locationVoteId}>
            <MapMarker
              latitude={locationVote.departureLat}
              longitude={locationVote.departureLng}
              zIndex={isMine ? PIN_Z_INDEX.myLabel : PIN_Z_INDEX.otherLabel}
            >
              {personPinShape === "label" && (
                <TextPin
                  text={locationVote.participantName}
                  variant={variant}
                />
              )}
            </MapMarker>
            <MapMarker
              latitude={locationVote.departureLat}
              longitude={locationVote.departureLng}
              zIndex={isMine ? PIN_Z_INDEX.myDot : PIN_Z_INDEX.otherDot}
              anchor="center"
            >
              {personPinShape === "dot" && (
                <DotPin text={locationVote.participantName} variant={variant} />
              )}
            </MapMarker>
          </Fragment>
        );
      })}

      {isNearbyTab &&
        (nearbyPlaces ?? []).map((place) =>
          place.id === selectedPlace?.id ? (
            <SelectedPlacePin
              key={`selected-${place.id}`}
              place={place}
              type={NEARBY_FACILITY_TYPE[placesCategory]}
              boxRef={setSelectedPinBox}
            />
          ) : (
            <NearbyPlacePin
              key={place.id}
              place={place}
              type={NEARBY_FACILITY_TYPE[placesCategory]}
              shape={shownPinShape}
              dimmed={isNearbyPlaceholder}
              onSelect={handlePlaceSelect}
            />
          ),
        )}

      <BottomSheet
        snap={sheetSnap}
        peekContentHeight={
          shownPlaceId !== null ? selectedSheetContentHeight : undefined
        }
        onHeightChange={handleSheetHeightChange}
      >
        {isContentLoading ? (
          <ResultSheetSkeleton variant={skeletonVariant} />
        ) : hasRecommendations && selectedStation && isPlaceSelected ? (
          // 장소를 고른 상태의 시트는 장소 카드 하나다. 제목, 역 카드, 탭, 분류 칩은 숨긴다(#271). 찾는 중에는 비운다.
          // 위 4px는 시트 위쪽 끝에 붙은 닫기 버튼의 포커스 링(두께 2px, 간격 2px)이 시트 스크롤 영역에 잘리지 않게 둔다.
          // 아래 여백은 아래 버튼 영역 높이 + 12px다. 시트 높이를 이 영역에 맞춘다(위 selectedSheetContentHeight).
          selectedPlace && (
            <div
              ref={sheetContentRef}
              className="px-5 pt-1 pb-[calc(var(--fixed-bottom-area-height,0px)+12px)]"
            >
              <SelectedPlaceCard
                name={selectedPlace.name}
                address={selectedPlace.address}
                stationName={formatStationName(selectedStation.stationName)}
                distanceMeters={selectedPlace.distanceMeters}
                onClose={handlePlaceClose}
                titleRef={selectedTitleRef}
              />
            </div>
          )
        ) : hasRecommendations && selectedStation ? (
          <div
            ref={sheetContentRef}
            className="flex flex-col gap-4 px-5 pb-[calc(var(--fixed-bottom-area-height,0px)+28px)]"
          >
            <h2 className="textStyle_title1 text-fg-neutral-strong">
              최적의 <span className="text-fg-brand-default">중간지점</span>
              이에요!
            </h2>

            {/* SEED 안전 영역 패턴(스크롤되는 콘텐츠)처럼 카드 줄을 화면 끝까지 잇는다. 첫 카드는 다른 콘텐츠와 같은 20px에서 시작하고, 끝까지 넘기면 마지막 카드 뒤에 20px가 남는다. 좌우 20px는 포커스 링(두께 2px, 간격 2px) 자리도 맡고, 위아래는 4px를 두고 margin으로 되돌린다. */}
            <div
              className="scrollbar-hide -mx-5 -my-1 flex gap-3 overflow-x-auto px-5 py-1"
              ref={attachStationCardRow}
            >
              {recommendations.map((station) => (
                <StationCard
                  key={station.stationId}
                  rank={station.rank}
                  name={formatStationName(station.stationName)}
                  lines={station.lines}
                  durationMinutes={Math.round(station.avgTransitDuration)}
                  selected={station.stationId === selectedStation.stationId}
                  onClick={() => handleStationClick(station.stationId)}
                />
              ))}
            </div>

            <Tab
              tabs={RESULT_TABS}
              activeTabId={resultTab}
              onTabChange={handleResultTabChange}
            />

            {isNearbyTab ? (
              <NearbyPlacesPanel
                category={nearbyCategory}
                onCategoryChange={handleNearbyCategoryChange}
                foodCondition={foodCondition}
                onFoodConditionChange={handleFoodConditionChange}
                places={nearbyPlaces ?? EMPTY_NEARBY_PLACES}
                updating={isNearbyPlaceholder}
                stationName={formatStationName(selectedStation.stationName)}
                onPlaceClick={handlePlaceSelect}
              />
            ) : (
              <>
                <ParticipantCount count={registeredCount} total={totalCount} />

                <div className="flex flex-col gap-2">
                  {(departures ?? []).map((locationVote, index) => {
                    const route = routeByParticipantName.get(
                      locationVote.participantName,
                    );
                    if (!route) return null;

                    const region = departureRegions[index];
                    const usesAddress = regionFallbackKeys.has(
                      getRegionKey(locationVote),
                    );

                    return (
                      <CardLocationMember
                        key={locationVote.locationVoteId}
                        name={locationVote.participantName}
                        address={
                          region?.status === "found" && !usesAddress
                            ? region.region
                            : route.departureAddress
                        }
                        addressLoading={
                          region?.status === "loading" && !usesAddress
                        }
                        durationMinutes={route.transitDuration}
                        unreachable={route.transitReachable === false}
                        onClick={() =>
                          navigate(
                            `/meetings/${meetingId}/location/stations/${selectedStation.stationId}/participants/${route.participantId}?${LOCATION_QUERY_PARAMS.routeTab}=${ROUTE_TAB_VALUES.transit}`,
                          )
                        }
                      />
                    );
                  })}
                </div>
              </>
            )}
          </div>
        ) : midpoint?.noNearbyStations || midpoint?.noReachableStations ? (
          // 근처에 역이 없을 때(E417)와 대중교통으로 갈 수 있는 역이 없을 때(E429)는 한 화면으로 보여 준다(작성자 결정, 2026-12-18).
          // 두 경우 모두 다시 요청해도 결과가 같고 사용자가 할 일(출발지 확인)도 같다. 설명은 두 경우에 모두 맞는 말로 쓴다.
          <MidpointSheetPlaceholder
            graphic={<EmptyNotFoundCharacter />}
            title="중간지점을 찾지 못했어요"
            description={
              // 이유와 할 일을 두 줄로 나눈다(작성자 결정). 한 줄로 두면 375px에서 낱말 중간에서 줄이 바뀌었다.
              <>
                중간에서 만날 수 있는 역이 없어요
                <br />
                출발지를 다시 확인해주세요
              </>
            }
          />
        ) : hasMidpointFailed ? (
          // 요청이 실패한 화면. 출발지 목록도 실패했을 수 있어 "참여자 n/m"은 보여 주지 않는다(0/0으로 틀리게 나왔다).
          // 아래 버튼은 그대로 둬서 실패해도 출발지를 고칠 수 있다.
          <MidpointSheetPlaceholder
            graphic={<EmptyNotYetCharacter />}
            title="중간지점을 불러오지 못했어요"
            description="잠시 후 다시 시도해주세요"
            action={
              <Button
                variant="outline"
                size="md"
                type="button"
                disabled={isRetryingMidpoint}
                onClick={handleMidpointRetry}
              >
                {isRetryingMidpoint ? "불러오는 중" : "다시 불러오기"}
              </Button>
            }
          />
        ) : (
          <MidpointSheetPlaceholder
            participantCount={
              <ParticipantCount count={registeredCount} total={totalCount} />
            }
            graphic={<EmptyNotYetCharacter />}
            title={insufficientDepartureCopy.title}
            description={insufficientDepartureCopy.description}
          />
        )}
      </BottomSheet>

      {/* 장소를 고른 상태의 아래 버튼은 "카카오맵에서 보기"(카카오맵 장소 페이지를 새 창으로) 하나다. 공유와 출발지 버튼은 숨긴다(#271). window.open이 아니라 링크로 연다. 아이폰 홈 화면 앱은 window.open 때 빈 브라우저 창을 먼저 띄우는데, 주소는 카카오맵 앱이 가져가 돌아오면 빈 창이 남는다(#282). */}
      {!isContentLoading && !(isPlaceSelected && !selectedPlace) && (
        <FixedBottomArea>
          {selectedPlace ? (
            <ActionArea
              type="single"
              main={
                <Button asChild variant="default" size="xl" display="full">
                  <a
                    href={selectedPlace.placeUrl}
                    target="_blank"
                    rel="noopener"
                  >
                    카카오맵에서 보기
                  </a>
                </Button>
              }
            />
          ) : (
            <BottomActionBarWithButtonAndShare
              onClick={handleVoteAction}
              onShare={share}
            >
              {shouldManageDepartures ? "출발지 관리하기" : "출발지 추가하기"}
            </BottomActionBarWithButtonAndShare>
          )}
        </FixedBottomArea>
      )}
    </>
  );
}
