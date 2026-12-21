// @vitest-environment jsdom
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  AxiosError,
  AxiosHeaders,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import { type ReactNode, useState } from "react";
import {
  MemoryRouter,
  type NavigateFunction,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getDepartures,
  getMidpointRecommendations,
} from "@/domains/location/apis/location-api";
import { getDeparturesQueryKey } from "@/domains/location/hooks/use-get-departures";
import {
  getDeparturesSignature,
  getMidpointRecommendationsQueryKey,
} from "@/domains/location/hooks/use-get-midpoint-recommendations";
import type { MapPageOutletContext } from "@/domains/location/pages/meetings/[meeting-id]/location";
import { LocationMainPage } from "@/domains/location/pages/meetings/[meeting-id]/location/stations";
import type {
  LocationVote,
  RouteDto,
  StationRecommendationDto,
} from "@/domains/location/types/location-api-types";
import type { NearbyPlace } from "@/domains/location/types/nearby-place";
import { findRegionByCoords } from "@/domains/location/utils/find-region-by-coords";
import {
  getMapFit,
  getPinFitPadding,
} from "@/domains/location/utils/map-viewport";
import { searchNearbyPlaces } from "@/domains/location/utils/search-nearby-places";
import { getMyParticipant } from "@/domains/meeting/apis/participant-api";
import { getMyParticipantQueryKey } from "@/domains/schedule/hooks/use-get-my-participant";
import { toast } from "@/shared/components/toast";
import { ShareSheetContext } from "@/shared/providers/share-sheet-provider";
import { getGuestId } from "@/shared/utils/auth";

vi.mock("@/domains/location/utils/search-nearby-places", () => ({
  searchNearbyPlaces: vi.fn(),
}));

// 참여자 카드의 시/구/동은 카카오 지도 SDK로 찾는다. 각 테스트가 돌려줄 값을 정한다.
vi.mock("@/domains/location/utils/find-region-by-coords", () => ({
  findRegionByCoords: vi.fn(),
}));

// 백엔드 대역. 미리 넣어 둔 응답이 30초 안에는 다시 부르지 않으므로 대부분의 테스트는 이 함수를 부르지 않는다.
// 10초 자동 조회나 첫 조회를 보는 테스트만 응답을 정한다.
vi.mock("@/domains/location/apis/location-api", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/domains/location/apis/location-api")
  >()),
  getDepartures: vi.fn(),
  getMidpointRecommendations: vi.fn(),
}));

// 내 참여자 정보도 대역이다. 대부분의 테스트는 응답을 미리 넣어 두어 부르지 않는다.
vi.mock("@/domains/meeting/apis/participant-api", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/domains/meeting/apis/participant-api")
  >()),
  getMyParticipant: vi.fn(),
}));

// 지도 SDK 없이 핀을 문서에 그린다. 누를 수 있는 핀은 버튼이고, 쌓는 순서는 data-z, 좌표에 맞출 자리는 data-anchor로 남긴다.
vi.mock("@/domains/location/components/map-marker", () => ({
  MapMarker: ({
    children,
    onClick,
    zIndex,
    anchor = "bottom",
  }: {
    children: ReactNode;
    onClick?: () => void;
    zIndex?: number;
    anchor?: string;
  }) =>
    onClick ? (
      <button
        type="button"
        data-testid="map-pin"
        data-z={zIndex}
        data-anchor={anchor}
        onClick={onClick}
      >
        {children}
      </button>
    ) : (
      <div data-testid="map-marker" data-z={zIndex} data-anchor={anchor}>
        {children}
      </div>
    ),
}));

// jsdom에는 ResizeObserver가 없다(아래 버튼 영역 FixedBottomArea가 쓴다).
vi.stubGlobal(
  "ResizeObserver",
  class {
    disconnect() {}
    observe() {}
    unobserve() {}
  },
);

const STATION = { latitude: 37.5663, longitude: 126.9918 };

function station(
  over: Partial<StationRecommendationDto>,
): StationRecommendationDto {
  return {
    avgTransitDuration: 25,
    distanceFromCenter: 300,
    lines: ["2호선"],
    rank: 1,
    routes: [],
    stationId: 101,
    stationName: "을지로3가",
    ...STATION,
    ...over,
  };
}

const DEPARTURES: LocationVote[] = [
  {
    locationVoteId: 11,
    participantName: "락이",
    departureLocation: "강남역 2호선",
    departureLat: 37.4979,
    departureLng: 127.0276,
  },
  {
    locationVoteId: 12,
    participantName: "모락",
    departureLocation: "합정역 2호선",
    departureLat: 37.5495,
    departureLng: 126.9139,
  },
];

// 카카오 장소 ID는 문자열이다. 이름과 주소는 지어낸 것이다.
const PLACES: NearbyPlace[] = [
  {
    id: "9000",
    name: "모여 스터디룸",
    address: "서울 중구 을지로 100",
    distanceMeters: 120,
    latitude: 37.5671,
    longitude: 126.9912,
    placeUrl: "https://place.map.kakao.com/9000",
  },
  {
    id: "9001",
    name: "을지 스터디카페",
    address: "서울 중구 을지로 101",
    distanceMeters: 260,
    latitude: 37.5648,
    longitude: 126.993,
    placeUrl: "https://place.map.kakao.com/9001",
  },
];

const LIST_PATH = `/meetings/m1/location/stations?station_id=101&tab=nearby&category=${encodeURIComponent("스터디룸")}`;

/** 테스트에서 뒤로 가기, 앞으로 가기를 하려고 LocationProbe가 담아 두는 navigate. */
let historyNavigate: NavigateFunction | null = null;

/** 지금 주소, 넘어온 방식(PUSH, REPLACE, POP), 기록에 붙은 표시를 글자로 보여 준다. */
function LocationProbe() {
  const location = useLocation();
  const navigationType = useNavigationType();
  historyNavigate = useNavigate();
  return (
    <>
      <p data-testid="location">{location.pathname + location.search}</p>
      <p data-testid="navigation-type">{navigationType}</p>
      <p data-testid="state">{JSON.stringify(location.state)}</p>
    </>
  );
}

/** MapDefaultPage처럼 시트 높이를 받아 결과 화면에 다시 넘긴다. */
function MapLayout({ mapInst }: { mapInst: naver.maps.Map | null }) {
  const [sheetHeight, setSheetHeight] = useState(0);
  const context: MapPageOutletContext = {
    mapInst,
    sheetHeight,
    setSheetHeight,
    setMapBlurred: () => undefined,
  };
  return (
    <>
      <Outlet context={context} />
      <LocationProbe />
      <p data-testid="sheet-height">{sheetHeight}</p>
    </>
  );
}

function renderResult({
  path,
  forwardPath,
  mapInst = null,
  prefillMidpoint = true,
  routes = [],
  departures = DEPARTURES,
  prefillMyInfo = true,
  invalidateDepartures = false,
}: {
  path: string;
  /** 있으면 기록에서 path 다음(앞으로 가기)에 둔다. */
  forwardPath?: string;
  mapInst?: naver.maps.Map | null;
  /** false면 추천 응답을 미리 넣지 않는다(첫 조회가 아직 끝나지 않은 상태). */
  prefillMidpoint?: boolean;
  /** 첫째 추천역의 참여자별 경로. 있으면 참여자 카드를 그린다. */
  routes?: RouteDto[];
  /** 미리 넣어 둘 출발지 목록. null이면 넣지 않는다(목록 첫 조회가 끝나지 않은 상태). */
  departures?: LocationVote[] | null;
  /** false면 내 참여자 정보를 미리 넣지 않는다(첫 조회가 아직 끝나지 않은 상태). */
  prefillMyInfo?: boolean;
  /** true면 출발지 목록을 무효로 표시해 둔다(출발지를 바꾼 뒤 새 목록을 받지 못한 상태). */
  invalidateDepartures?: boolean;
}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  // 백엔드 응답은 미리 넣어 둔다(30초 동안 다시 부르지 않음). 주변 장소는 매번 searchNearbyPlaces를 부른다.
  if (departures)
    queryClient.setQueryData(
      getDeparturesQueryKey({ meetingId: "m1" }),
      departures,
    );
  if (prefillMidpoint)
    queryClient.setQueryData(
      // 방법 2: 추천 키에 출발지 목록이 들어간다.
      [
        ...getMidpointRecommendationsQueryKey({ meetingId: "m1" }),
        getDeparturesSignature(departures ?? undefined, false),
      ],
      {
        centerPoint: STATION,
        registeredCount: 2,
        totalCount: 2,
        recommendations: [
          station({ routes }),
          station({
            stationId: 105,
            stationName: "서울역",
            latitude: 37.5547,
            longitude: 126.9707,
            rank: 2,
          }),
        ],
      },
    );
  if (prefillMyInfo)
    queryClient.setQueryData(
      getMyParticipantQueryKey({
        localStorageKey: getGuestId(),
        meetingId: "m1",
      }),
      { participantId: 1, name: "락이", locationVoteId: 11, isHost: true },
    );

  if (invalidateDepartures)
    void queryClient.invalidateQueries({
      queryKey: getDeparturesQueryKey({ meetingId: "m1" }),
      refetchType: "none",
    });

  const view = render(
    <QueryClientProvider client={queryClient}>
      <ShareSheetContext.Provider value={{ share: () => undefined }}>
        <MemoryRouter
          initialEntries={forwardPath ? [path, forwardPath] : [path]}
          initialIndex={0}
        >
          <Routes>
            <Route
              path="/meetings/:meetingId/location"
              element={<MapLayout mapInst={mapInst} />}
            >
              <Route path="stations" element={<LocationMainPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </ShareSheetContext.Provider>
    </QueryClientProvider>,
  );
  return { ...view, queryClient };
}

function currentUrl() {
  return new URL(
    screen.getByTestId("location").textContent ?? "",
    "https://moyeorak.site",
  );
}

function navigationType() {
  return screen.getByTestId("navigation-type").textContent;
}

/** 시트 안 장소 카드(목록). data-place-id가 붙은 버튼이다. */
function listCard(placeId: string) {
  const card = document.querySelector<HTMLElement>(
    `button[data-place-id="${placeId}"]`,
  );
  if (!card) throw new Error(`목록 카드 없음: ${placeId}`);
  return card;
}

/** 고른 장소 핀(검은 이름표와 큰 핀). 쌓는 순서 130에 있다. */
function selectedPin() {
  return document.querySelector<HTMLElement>(
    '[data-testid="map-marker"][data-z="130"]',
  );
}

/** 결과 시트 스켈레톤. 화면 읽기 기능에는 숨겨 두므로 표시용 속성으로 찾는다. */
async function findSkeleton() {
  return waitFor(() => {
    const skeleton = document.querySelector("[data-result-sheet-skeleton]");
    if (!skeleton) throw new Error("스켈레톤 없음");
    return skeleton;
  });
}

beforeEach(() => {
  vi.mocked(searchNearbyPlaces).mockResolvedValue(PLACES);
  vi.mocked(findRegionByCoords).mockResolvedValue(null);
  // 따로 정하지 않으면 백엔드는 답하지 않는다(요청이 끝나지 않음).
  vi.mocked(getMidpointRecommendations).mockImplementation(
    () => new Promise(() => undefined),
  );
  vi.mocked(getDepartures).mockImplementation(
    () => new Promise(() => undefined),
  );
  vi.mocked(getMyParticipant).mockImplementation(
    () => new Promise(() => undefined),
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  delete (window as unknown as { naver?: unknown }).naver;
});

describe("결과 화면 주변 살펴보기에서 장소 고르기(#271)", () => {
  it("목록 카드를 누르면 결과 화면에 머문 채 place_id를 더하고 기록을 쌓는다", async () => {
    renderResult({ path: LIST_PATH });
    await screen.findByText("을지 스터디카페");

    fireEvent.click(listCard("9001"));

    const url = currentUrl();
    expect(url.pathname).toBe("/meetings/m1/location/stations");
    expect(url.searchParams.get("place_id")).toBe("9001");
    expect(url.searchParams.get("tab")).toBe("nearby");
    expect(url.searchParams.get("category")).toBe("스터디룸");
    expect(navigationType()).toBe("PUSH");
  });

  it("고른 상태의 시트는 장소 카드 하나이고 아래 버튼은 카카오맵에서 보기 하나다", async () => {
    renderResult({ path: LIST_PATH });
    await screen.findByText("을지 스터디카페");

    fireEvent.click(listCard("9001"));

    const title = screen.getByRole("heading", { name: "을지 스터디카페" });
    expect(title).toBeTruthy();
    expect(screen.getByText("서울 중구 을지로 101")).toBeTruthy();
    expect(screen.getByText("을지로3가역에서 260m")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "을지 스터디카페 닫기" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "카카오맵에서 보기" }),
    ).toBeTruthy();

    // 제목, 역 카드, 탭, 분류 칩, 다른 장소 카드, 공유, 출발지 버튼은 없다.
    expect(screen.queryByText(/최적의/)).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByRole("button", { name: "스터디룸" })).toBeNull();
    expect(document.body.textContent).not.toContain("평균");
    expect(document.querySelector("button[data-place-id]")).toBeNull();
    expect(screen.queryByRole("button", { name: "공유하기" })).toBeNull();
    expect(screen.queryByText("출발지 관리하기")).toBeNull();
  });

  it("카카오맵에서 보기는 카카오맵 장소 페이지를 새 창으로 여는 링크다", async () => {
    renderResult({ path: `${LIST_PATH}&place_id=9000` });

    const link = await screen.findByRole("link", { name: "카카오맵에서 보기" });

    // window.open은 아이폰 홈 화면 앱에 빈 창을 남겨서 링크로 연다(#282).
    expect(link.getAttribute("href")).toBe("https://place.map.kakao.com/9000");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener");
  });

  it("지도의 장소 핀을 눌러도 고르고(push), 고른 상태에서 다른 핀을 누르면 기록을 쌓지 않고 바꾼다", async () => {
    renderResult({ path: LIST_PATH });
    await screen.findByText("을지 스터디카페");

    const pins = screen.getAllByTestId("map-pin");
    expect(pins).toHaveLength(2);
    fireEvent.click(pins[0]);
    expect(currentUrl().searchParams.get("place_id")).toBe("9000");
    expect(navigationType()).toBe("PUSH");

    // 고른 장소는 누를 수 없는 큰 핀이 되고, 남은 핀은 하나다.
    const [otherPin] = screen.getAllByTestId("map-pin");
    fireEvent.click(otherPin);
    expect(currentUrl().searchParams.get("place_id")).toBe("9001");
    expect(navigationType()).toBe("REPLACE");
    // 앱 안에서 골랐다는 표시는 바꿔도 남아 닫기가 뒤로 가기로 동작한다.
    expect(screen.getByTestId("state").textContent).toContain(
      "placePickedInApp",
    );
    expect(
      screen.getByRole("heading", { name: "을지 스터디카페" }),
    ).toBeTruthy();
  });

  it("고른 장소는 검은 이름표와 큰 핀으로 다른 장소 핀(110)과 역 이름표(120) 위(130)에 그린다", async () => {
    renderResult({ path: `${LIST_PATH}&place_id=9001` });
    await screen.findByRole("heading", { name: "을지 스터디카페" });

    const pin = selectedPin();
    expect(pin).not.toBeNull();
    expect(
      within(pin as HTMLElement).getByText("을지 스터디카페"),
    ).toBeTruthy();
    // 검은 이름표(TextPin black)다. 역 이름표는 파란색이다.
    expect(pin?.innerHTML).toContain("bg-fill-neutral-default");
    expect(pin?.innerHTML).not.toContain("bg-fill-brand-default");
    // 다른 장소 핀은 그대로 누를 수 있게 남는다.
    const others = screen.getAllByTestId("map-pin");
    expect(others).toHaveLength(1);
    expect(others[0].dataset.z).toBe("110");
  });

  it("앱 안에서 고른 뒤 닫기를 누르면 뒤로 가기처럼 목록 기록으로 돌아간다", async () => {
    renderResult({ path: LIST_PATH });
    await screen.findByText("을지 스터디카페");
    fireEvent.click(listCard("9001"));

    fireEvent.click(
      screen.getByRole("button", { name: "을지 스터디카페 닫기" }),
    );

    expect(navigationType()).toBe("POP");
    expect(currentUrl().searchParams.has("place_id")).toBe(false);
    expect(screen.getByText(/최적의/)).toBeTruthy();
    expect(screen.getByRole("tab", { name: "주변 살펴보기" })).toBeTruthy();
  });

  it("링크로 바로 연 고른 상태에서 닫기를 누르면 place_id만 지운다(replace)", async () => {
    renderResult({ path: `${LIST_PATH}&place_id=9001` });
    await screen.findByRole("heading", { name: "을지 스터디카페" });

    fireEvent.click(
      screen.getByRole("button", { name: "을지 스터디카페 닫기" }),
    );

    const url = currentUrl();
    expect(navigationType()).toBe("REPLACE");
    expect(url.searchParams.has("place_id")).toBe(false);
    expect(url.searchParams.get("station_id")).toBe("101");
    expect(url.searchParams.get("tab")).toBe("nearby");
    expect(url.searchParams.get("category")).toBe("스터디룸");
    expect(listCard("9001")).toBeTruthy();
  });

  it("주소의 장소가 검색 결과에 없으면 토스트로 알리고 목록으로 열며 place_id를 replace로 지운다", async () => {
    const toastMessage = vi.spyOn(toast, "message");
    renderResult({ path: `${LIST_PATH}&place_id=1` });

    await screen.findByText("을지 스터디카페");

    expect(navigationType()).toBe("REPLACE");
    expect(currentUrl().searchParams.has("place_id")).toBe(false);
    expect(screen.queryByRole("button", { name: /닫기$/ })).toBeNull();
    expect(screen.getByText("출발지 관리하기")).toBeTruthy();
    expect(toastMessage).toHaveBeenCalledTimes(1);
    expect(toastMessage).toHaveBeenCalledWith("장소 정보를 찾지 못했어요", {
      id: "nearby-place-not-found",
    });
    toastMessage.mockRestore();
  });

  it("오프라인이라 추천 첫 조회가 멈춰 있으면 place_id를 지우지 않는다", async () => {
    // 오프라인이면 첫 조회가 멈춰(paused) isLoading은 false, 결과가 없어 isPending은 true다.
    onlineManager.setOnline(false);
    const toastMessage = vi.spyOn(toast, "message");
    try {
      renderResult({
        path: `${LIST_PATH}&place_id=9001`,
        prefillMidpoint: false,
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(currentUrl().searchParams.get("place_id")).toBe("9001");
      expect(toastMessage).not.toHaveBeenCalled();
    } finally {
      toastMessage.mockRestore();
      onlineManager.setOnline(true);
    }
  });

  it("주변 살펴보기 탭이 아닌 주소의 place_id는 토스트 없이 지운다", async () => {
    const toastMessage = vi.spyOn(toast, "message");
    renderResult({
      path: "/meetings/m1/location/stations?station_id=101&tab=routes&place_id=9000",
    });

    await screen.findByText("출발지 관리하기");
    expect(currentUrl().searchParams.has("place_id")).toBe(false);
    expect(searchNearbyPlaces).not.toHaveBeenCalled();
    expect(toastMessage).not.toHaveBeenCalled();
    toastMessage.mockRestore();
  });

  it("목록에서 고르고 닫는 동안 카카오는 처음 목록을 찾을 때 한 번만 부른다", async () => {
    renderResult({ path: LIST_PATH });
    await screen.findByText("을지 스터디카페");

    fireEvent.click(listCard("9001"));
    fireEvent.click(
      screen.getByRole("button", { name: "을지 스터디카페 닫기" }),
    );
    fireEvent.click(listCard("9000"));
    await screen.findByRole("heading", { name: "모여 스터디룸" });

    expect(searchNearbyPlaces).toHaveBeenCalledTimes(1);
  });

  it("링크로 열면 목록을 한 번 찾아 그 결과에서 장소를 고르고, 찾았으면 토스트를 띄우지 않는다", async () => {
    const toastMessage = vi.spyOn(toast, "message");
    renderResult({ path: `${LIST_PATH}&place_id=9000` });

    await screen.findByRole("heading", { name: "모여 스터디룸" });
    expect(searchNearbyPlaces).toHaveBeenCalledTimes(1);
    expect(searchNearbyPlaces).toHaveBeenCalledWith({
      ...STATION,
      category: "스터디룸",
    });
    expect(toastMessage).not.toHaveBeenCalled();
    toastMessage.mockRestore();
  });

  it("고르면 카드 제목으로, 닫으면 방금 고른 목록 카드로 포커스를 옮긴다", async () => {
    renderResult({ path: LIST_PATH });
    await screen.findByText("을지 스터디카페");

    listCard("9001").focus();
    fireEvent.click(listCard("9001"));
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "을지 스터디카페" }),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "을지 스터디카페 닫기" }),
    );
    expect(document.activeElement).toBe(listCard("9001"));
  });

  it("링크로 바로 열면 포커스를 옮기지 않는다", async () => {
    renderResult({ path: `${LIST_PATH}&place_id=9001` });
    const title = await screen.findByRole("heading", {
      name: "을지 스터디카페",
    });

    expect(document.activeElement).not.toBe(title);
  });
});

/**
 * 지도 대역. 경도와 위도 0.00001도를 1px로 바꾸는 단순한 투영이고, 컨테이너는 375x812, 확대 단계는 16이다
 * (setZoom은 부른 것만 남긴다). #271, #275 테스트의 기대값이 이 16단계 px에 묶여 있어 기본은 그대로 둔다.
 *
 * appliesZoom을 켜면 네이버 지도처럼 setZoom이 확대 단계를 바꾸고 zoom_changed를 알리며, 투영도 그 단계로
 * 그린다(한 단계 내려가면 같은 거리가 절반 px). 지도를 다시 맞춘 뒤의 확대 단계가 새 기준이 되는지 볼 때 쓴다(#277).
 * 사람이 두 손가락으로 확대 단계를 바꾼 것은 pinchTo로 흉내 낸다. 네이버 지도처럼 panTo는 움직이는 동안 중심을 출발점으로 돌려주다가 한 틱 뒤에
 * 도착하고, setCenter는 바로 옮긴다. 결과 화면은 지도를 맞출 때마다 setZoom과 setCenter를 한 번씩 부른다.
 */
function createFakeMap({ appliesZoom = false } = {}) {
  let center = { lat: STATION.latitude, lng: STATION.longitude };
  let zoom = 16;
  const zoomListeners: Array<() => void> = [];
  const scale = () => (appliesZoom ? 2 ** (zoom - 16) : 1);
  const toOffset = (coord: { lat: number; lng: number }) => ({
    x: (coord.lng - 126.9) * 100000 * scale(),
    y: (37.6 - coord.lat) * 100000 * scale(),
  });
  const changeZoom = (nextZoom: number) => {
    if (nextZoom === zoom) return;
    zoom = nextZoom;
    for (const listener of [...zoomListeners]) listener();
  };

  class LatLng {
    lat: number;
    lng: number;
    constructor(lat: number, lng: number) {
      this.lat = lat;
      this.lng = lng;
    }
  }
  (window as unknown as { naver: unknown }).naver = {
    maps: {
      LatLng,
      Point: class {
        x: number;
        y: number;
        constructor(x: number, y: number) {
          this.x = x;
          this.y = y;
        }
      },
      Event: {
        addListener: (_target: unknown, name: string, listener: () => void) => {
          if (name === "zoom_changed") zoomListeners.push(listener);
          return listener;
        },
        removeListener: (listener: () => void) => {
          const index = zoomListeners.indexOf(listener);
          if (index >= 0) zoomListeners.splice(index, 1);
        },
      },
    },
  };

  return {
    getSize: () => ({ width: 375, height: 812 }),
    getCenter: () => new LatLng(center.lat, center.lng),
    getProjection: () => ({
      fromCoordToOffset: toOffset,
      fromOffsetToCoord: (point: { x: number; y: number }) =>
        new LatLng(
          37.6 - point.y / scale() / 100000,
          126.9 + point.x / scale() / 100000,
        ),
    }),
    getZoom: () => zoom,
    setZoom: vi.fn((nextZoom: number) => {
      if (appliesZoom) changeZoom(nextZoom);
    }),
    pinchTo: changeZoom,
    panTo: vi.fn((target: LatLng) => {
      setTimeout(() => {
        center = { lat: target.lat, lng: target.lng };
      }, 0);
    }),
    setCenter: vi.fn((target: LatLng) => {
      center = { lat: target.lat, lng: target.lng };
    }),
  };
}

/** 대역 지도의 panTo가 도착할 때까지 기다린다. */
async function settleMap() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** 고른 상태 시트(손잡이 36px + 카드 90px = 126px)의 절반, 대역 투영(1px = 위도 0.00001도)으로 63px. */
const FITTED_SHEET_HALF_LAT = 0.00063;

// 역보다 380m(위도 0.0038도, 대역 투영으로 380px) 위에 있는 장소.
const PLACE_ABOVE: NearbyPlace = {
  ...PLACES[0],
  latitude: STATION.latitude + 0.0038,
};

const FOOD_PATH = `/meetings/m1/location/stations?station_id=101&tab=nearby&category=${encodeURIComponent("식당")}`;

function chip(name: string) {
  return screen.getByRole("button", { name });
}

describe("식당 조건(#273)", () => {
  it("식당이면 조건 스위치를 보여 주고 처음에는 가까운 순으로 찾는다", async () => {
    renderResult({ path: FOOD_PATH });
    await screen.findByText("을지 스터디카페");

    expect(chip("가까운 순").getAttribute("aria-pressed")).toBe("true");
    expect(chip("맛집").getAttribute("aria-pressed")).toBe("false");
    expect(chip("단체").getAttribute("aria-pressed")).toBe("false");
    expect(searchNearbyPlaces).toHaveBeenCalledWith({
      ...STATION,
      category: "식당",
      foodCondition: "nearest",
    });
  });

  it("조건을 누르면 주소에 condition을 남기고(replace) 그 조건으로 다시 찾는다", async () => {
    renderResult({ path: FOOD_PATH });
    await screen.findByText("을지 스터디카페");

    fireEvent.click(chip("맛집"));

    expect(currentUrl().searchParams.get("condition")).toBe("popular");
    expect(navigationType()).toBe("REPLACE");
    await vi.waitFor(() =>
      expect(searchNearbyPlaces).toHaveBeenLastCalledWith({
        ...STATION,
        category: "식당",
        foodCondition: "popular",
      }),
    );
    expect(chip("맛집").getAttribute("aria-pressed")).toBe("true");
  });

  it("다른 분류로 갔다 오면 가까운 순으로 돌아온다", async () => {
    renderResult({ path: `${FOOD_PATH}&condition=group` });
    await screen.findByText("을지 스터디카페");

    fireEvent.click(chip("카페"));
    expect(currentUrl().searchParams.has("condition")).toBe(false);
    expect(screen.queryByRole("button", { name: "단체" })).toBeNull();

    fireEvent.click(chip("식당"));
    await vi.waitFor(() =>
      expect(searchNearbyPlaces).toHaveBeenLastCalledWith({
        ...STATION,
        category: "식당",
        foodCondition: "nearest",
      }),
    );
    expect(chip("가까운 순").getAttribute("aria-pressed")).toBe("true");
  });

  it("이미 고른 식당 칩을 다시 누르면 조건을 그대로 둔다", async () => {
    renderResult({ path: `${FOOD_PATH}&condition=popular` });
    await screen.findByText("을지 스터디카페");

    fireEvent.click(chip("식당"));

    expect(currentUrl().searchParams.get("condition")).toBe("popular");
    expect(chip("맛집").getAttribute("aria-pressed")).toBe("true");
  });

  it("조건이 담긴 장소 링크는 같은 조건의 결과에서 장소를 찾고, 고른 상태에서는 조건 스위치를 숨긴다", async () => {
    renderResult({ path: `${FOOD_PATH}&condition=group&place_id=9001` });

    await screen.findByRole("heading", { name: "을지 스터디카페" });
    expect(searchNearbyPlaces).toHaveBeenCalledTimes(1);
    expect(searchNearbyPlaces).toHaveBeenCalledWith({
      ...STATION,
      category: "식당",
      foodCondition: "group",
    });
    expect(screen.queryByRole("button", { name: "단체" })).toBeNull();
    expect(currentUrl().searchParams.get("condition")).toBe("group");
  });

  it("식당이 아니면 주소에 condition이 있어도 조건 없이 찾는다", async () => {
    renderResult({ path: `${LIST_PATH}&condition=popular` });
    await screen.findByText("을지 스터디카페");

    expect(searchNearbyPlaces).toHaveBeenCalledWith({
      ...STATION,
      category: "스터디룸",
    });
    expect(screen.queryByRole("button", { name: "맛집" })).toBeNull();
  });
});

describe("고른 상태의 지도(#271)", () => {
  let restoreSize: () => void;

  beforeEach(() => {
    // jsdom은 레이아웃이 없다. 고른 장소 핀 상자(이름표와 큰 핀)를 120x90으로 둔다.
    const width = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "offsetWidth",
    );
    const height = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "offsetHeight",
    );
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
      configurable: true,
      get: () => 120,
    });
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get: () => 90,
    });
    restoreSize = () => {
      if (width)
        Object.defineProperty(HTMLElement.prototype, "offsetWidth", width);
      if (height)
        Object.defineProperty(HTMLElement.prototype, "offsetHeight", height);
    };
  });

  afterEach(() => {
    restoreSize();
  });

  it("장소를 고르면 시트 높이가 바뀌어도 지도를 다시 맞추지 않고, 닫으면 다시 맞춘다", async () => {
    const map = createFakeMap();
    renderResult({
      path: LIST_PATH,
      mapInst: map as unknown as naver.maps.Map,
    });
    await screen.findByText("을지 스터디카페");
    await settleMap();
    const fitsBeforeSelect = map.setZoom.mock.calls.length;
    expect(fitsBeforeSelect).toBeGreaterThan(0);

    // 을지 스터디카페는 목록 지도에서 다 보인다. 옮기지도 않는다.
    map.panTo.mockClear();
    fireEvent.click(listCard("9001"));
    await settleMap();

    expect(map.setZoom).toHaveBeenCalledTimes(fitsBeforeSelect);
    expect(map.panTo).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", { name: "을지 스터디카페 닫기" }),
    );
    await settleMap();

    expect(map.setZoom.mock.calls.length).toBeGreaterThan(fitsBeforeSelect);
    expect(map.panTo).not.toHaveBeenCalled();
  });

  it("목록에서 고른 장소의 이름표가 화면 위로 나가면 그 장소를 시트 위 영역 가운데로 옮긴다", async () => {
    vi.mocked(searchNearbyPlaces).mockResolvedValue([PLACE_ABOVE, PLACES[1]]);
    const map = createFakeMap();
    renderResult({
      path: LIST_PATH,
      mapInst: map as unknown as naver.maps.Map,
    });
    await screen.findByText("을지 스터디카페");
    await settleMap();
    map.panTo.mockClear();
    const fitsBeforeSelect = map.setZoom.mock.calls.length;

    fireEvent.click(listCard("9000"));
    await settleMap();

    expect(map.setZoom).toHaveBeenCalledTimes(fitsBeforeSelect);
    expect(map.panTo).toHaveBeenCalledTimes(1);
    // 고른 상태의 시트는 카드 높이에 맞춘다. 이 묶음은 모든 요소 높이를 90px로 두어 시트가 손잡이 36px + 90px = 126px다.
    // 시트 높이의 절반(63px, 대역 투영으로 위도 0.00063도)만큼 장소보다 아래를 중심으로 잡아, 장소가 시트 위 영역 가운데에 온다.
    const [target] = map.panTo.mock.calls[0] as [{ lat: number; lng: number }];
    expect(target.lng).toBeCloseTo(PLACE_ABOVE.longitude, 6);
    expect(target.lat).toBeCloseTo(
      PLACE_ABOVE.latitude - FITTED_SHEET_HALF_LAT,
      6,
    );
  });

  it("링크로 바로 열면 목록처럼 한 번 맞춘 자리에서 고른 장소가 가려졌는지 보고 옮긴다", async () => {
    vi.mocked(searchNearbyPlaces).mockResolvedValue([PLACE_ABOVE, PLACES[1]]);
    const map = createFakeMap();
    renderResult({
      path: `${LIST_PATH}&place_id=9000`,
      mapInst: map as unknown as naver.maps.Map,
    });
    await screen.findByRole("heading", { name: "모여 스터디룸" });
    await settleMap();

    // 맞춤은 한 번이고 움직임 없이 옮긴다. 움직이는 동안 중심을 출발점으로 읽으면 가려진 것을 놓친다.
    expect(map.setZoom).toHaveBeenCalledTimes(1);
    expect(map.setCenter).toHaveBeenCalledTimes(1);
    expect(map.panTo).toHaveBeenCalledTimes(1);
    const [target] = map.panTo.mock.calls[0] as [{ lat: number; lng: number }];
    expect(target.lat).toBeCloseTo(
      PLACE_ABOVE.latitude - FITTED_SHEET_HALF_LAT,
      6,
    );
  });
});

// 회의실 결과. 스터디룸 결과(PLACES)와 자리와 이름이 다르다. 이름과 주소는 지어낸 것이다.
const MEETING_ROOMS: NearbyPlace[] = [
  {
    id: "9100",
    name: "모여 회의실",
    address: "서울 중구 을지로 120",
    distanceMeters: 330,
    latitude: 37.569,
    longitude: 126.989,
    placeUrl: "https://place.map.kakao.com/9100",
  },
  {
    id: "9101",
    name: "을지 미팅룸",
    address: "서울 중구 을지로 121",
    distanceMeters: 450,
    latitude: 37.563,
    longitude: 126.996,
    placeUrl: "https://place.map.kakao.com/9101",
  },
];

const MEETING_ROOM_PATH = `/meetings/m1/location/stations?station_id=101&tab=nearby&category=${encodeURIComponent("회의실")}`;

/**
 * 다음 검색을 끝내지 않고 붙잡는다. 돌려준 함수로 결과를 넘기면 끝난다. 새 결과를 받는 동안을 본다.
 *
 * TanStack Query는 결과를 받으면 화면에 알리는 일을 타이머(setTimeout 0)로 미룬다. 그 타이머는 결과를 넘긴 뒤
 * 마이크로태스크를 여러 번 거친 다음에야 걸린다. 한 틱만 기다리면 그 틱이 알림 타이머보다 먼저 걸려서, 먼저 끝나는
 * 날에는 테스트가 예전 화면을 본다. 그래서 두 틱을 기다린다. 첫 틱이 돌 때는 알림 타이머가 이미 걸려 있고, 그 뒤에
 * 건 둘째 틱은 늘 알림 타이머보다 늦게 돈다.
 */
function holdNextSearch() {
  let resolve: (places: NearbyPlace[]) => void = () => undefined;
  const pending = new Promise<NearbyPlace[]>((done) => {
    resolve = done;
  });
  vi.mocked(searchNearbyPlaces).mockReturnValueOnce(pending);

  return async (places: NearbyPlace[]) => {
    await act(async () => {
      resolve(places);
      await pending;
      await new Promise((tick) => setTimeout(tick, 0));
      await new Promise((tick) => setTimeout(tick, 0));
    });
  };
}

/** 장소 카드 목록. 새 결과를 받는 동안인지(aria-busy)를 단다. */
function placeList(placeId: string) {
  const list = listCard(placeId).closest<HTMLElement>("[aria-busy]");
  if (!list) throw new Error(`카드 목록 없음: ${placeId}`);
  return list;
}

function pinIcon(pin: HTMLElement) {
  return pin.querySelector("svg")?.outerHTML;
}

describe("분류와 조건을 바꿀 때(#275)", () => {
  it("분류를 바꾸면 지도를 움직임 없이 한 번에 맞춘다", async () => {
    const map = createFakeMap();
    renderResult({
      path: LIST_PATH,
      mapInst: map as unknown as naver.maps.Map,
    });
    await screen.findByText("을지 스터디카페");
    await settleMap();
    vi.mocked(searchNearbyPlaces).mockResolvedValue(MEETING_ROOMS);
    map.panTo.mockClear();
    map.setZoom.mockClear();
    map.setCenter.mockClear();

    fireEvent.click(chip("회의실"));
    await screen.findByText("모여 회의실");
    await settleMap();

    // 예전에는 맞춘 뒤 panTo로 1초 동안 옮겼다.
    expect(map.panTo).not.toHaveBeenCalled();
    expect(map.setZoom).toHaveBeenCalledTimes(1);
    expect(map.setCenter).toHaveBeenCalledTimes(1);
  });

  it.each([
    // 장소가 모두 역 남쪽이면 역이 맨 위라 역 이름표(91px)까지 세고, 북쪽에 장소가 있으면 장소 위로 80px를 비운다.
    ["역이 맨 위", 37.5655, 37.564],
    ["장소가 맨 위", 37.569, 37.563],
  ])("%s일 때 좌표 위로 비울 높이까지 세어 띠의 가운데에 둔다", async (_, firstLatitude, secondLatitude) => {
    const rooms = [
      { ...MEETING_ROOMS[0], latitude: firstLatitude },
      { ...MEETING_ROOMS[1], latitude: secondLatitude },
    ];
    const map = createFakeMap();
    renderResult({
      path: LIST_PATH,
      mapInst: map as unknown as naver.maps.Map,
    });
    await screen.findByText("을지 스터디카페");
    await settleMap();
    vi.mocked(searchNearbyPlaces).mockResolvedValue(rooms);
    map.setZoom.mockClear();
    map.setCenter.mockClear();

    fireEvent.click(chip("회의실"));
    await screen.findByText("모여 회의실");
    await settleMap();

    // 대역 지도는 위도 0.00001도가 1px이고 확대 단계는 늘 16이다.
    const sheetHeight = Number(screen.getByTestId("sheet-height").textContent);
    const padding = getPinFitPadding({ mapHeight: 812, sheetHeight });
    if (!padding) throw new Error("여백 없음");
    const pin = (
      coord: { latitude: number; longitude: number },
      above: number,
    ) => ({
      x: (coord.longitude - 126.9) * 100000,
      y: (37.6 - coord.latitude) * 100000,
      above,
    });
    const fit = getMapFit({
      pins: [pin(STATION, 91), pin(rooms[0], 80), pin(rooms[1], 80)],
      zoom: 16,
      mapWidth: 375,
      mapHeight: 812,
      padding,
      maxZoom: 16,
    });
    if (!fit) throw new Error("맞추지 못함");
    expect(map.setZoom).toHaveBeenLastCalledWith(fit.zoom, false);
    // 좌표들의 한가운데를 anchorY에 둔다. 지도 중심은 컨테이너 한가운데(406px)에 그려진다.
    const latitudes = [STATION.latitude, firstLatitude, secondLatitude];
    const middleLatitude =
      (Math.min(...latitudes) + Math.max(...latitudes)) / 2;
    const [target] = map.setCenter.mock.calls[0] as [
      { lat: number; lng: number },
    ];
    expect(target.lng).toBeCloseTo(126.9925, 6);
    expect(target.lat).toBeCloseTo(
      middleLatitude - (406 - fit.anchorY) / 100000,
      6,
    );
  });

  it("새 결과를 받는 동안 이전 핀과 카드를 흐리게 남기고, 누르거나 키보드로 옮겨 가지 못한다", async () => {
    renderResult({ path: LIST_PATH });
    await screen.findByText("을지 스터디카페");
    expect(placeList("9001").getAttribute("aria-busy")).toBe("false");
    const finish = holdNextSearch();

    fireEvent.click(chip("회의실"));

    // 칩은 바로 바뀌고, 카드와 핀은 이전 결과(스터디룸)가 흐리게 남는다.
    expect(chip("회의실").getAttribute("aria-pressed")).toBe("true");
    const list = placeList("9001");
    expect(list.getAttribute("aria-busy")).toBe("true");
    expect(list.hasAttribute("inert")).toBe(true);
    expect(list.className).toContain("opacity-40");
    // 결과가 0.2초 안에 오면 흐려지지 않고 바로 바뀌게 흐림만 늦춘다. 막는 것은 처음부터다.
    expect(list.className).toContain("delay-200");
    const pins = screen.getAllByTestId("map-pin");
    expect(pins).toHaveLength(2);
    expect(
      pins.every(
        (pin) =>
          pin.innerHTML.includes("opacity-40") &&
          pin.innerHTML.includes("delay-200"),
      ),
    ).toBe(true);

    fireEvent.click(pins[0]);
    expect(currentUrl().searchParams.has("place_id")).toBe(false);

    await finish(MEETING_ROOMS);

    expect(screen.queryByText("을지 스터디카페")).toBeNull();
    const newList = placeList("9100");
    expect(newList.getAttribute("aria-busy")).toBe("false");
    expect(newList.hasAttribute("inert")).toBe(false);
    expect(newList.className).not.toContain("opacity-40");
    expect(
      screen
        .getAllByTestId("map-pin")
        .some((pin) => pin.innerHTML.includes("opacity-40")),
    ).toBe(false);
  });

  it("이전 결과의 핀은 새 결과가 올 때까지 이전 분류의 아이콘으로 그린다", async () => {
    renderResult({ path: LIST_PATH });
    await screen.findByText("을지 스터디카페");
    const studyRoomIcon = pinIcon(screen.getAllByTestId("map-pin")[0]);
    expect(studyRoomIcon).toBeTruthy();
    const finish = holdNextSearch();

    fireEvent.click(chip("회의실"));
    expect(pinIcon(screen.getAllByTestId("map-pin")[0])).toBe(studyRoomIcon);

    await finish(MEETING_ROOMS);
    expect(pinIcon(screen.getAllByTestId("map-pin")[0])).not.toBe(
      studyRoomIcon,
    );
  });

  it("식당 조건을 바꿀 때도 새 결과를 받는 동안 이전 결과를 남긴다", async () => {
    renderResult({ path: FOOD_PATH });
    await screen.findByText("을지 스터디카페");
    const finish = holdNextSearch();

    fireEvent.click(chip("맛집"));

    expect(placeList("9001").getAttribute("aria-busy")).toBe("true");
    await finish(MEETING_ROOMS);
    expect(placeList("9100").getAttribute("aria-busy")).toBe("false");
  });

  it("역을 바꾸면 다른 역 주변 장소가 남지 않게 비우고 새로 찾는다", async () => {
    renderResult({ path: LIST_PATH });
    await screen.findByText("을지 스터디카페");
    const finish = holdNextSearch();

    fireEvent.click(screen.getByRole("button", { name: /서울역/ }));

    expect(document.querySelector("button[data-place-id]")).toBeNull();
    expect(screen.queryAllByTestId("map-pin")).toHaveLength(0);
    await finish(MEETING_ROOMS);
    expect(screen.getByText("모여 회의실")).toBeTruthy();
  });

  it("개인별 경로 탭에 갔다 오면 이전 결과를 남기지 않고 새로 찾는다", async () => {
    renderResult({ path: LIST_PATH });
    await screen.findByText("을지 스터디카페");

    fireEvent.click(screen.getByRole("tab", { name: "개인별 경로" }));
    // 탭을 닫으면 받은 장소는 다음 틱에 버려진다(gcTime 0). 사람이 탭을 오가는 사이는 그보다 길다.
    await settleMap();
    const finish = holdNextSearch();
    fireEvent.click(screen.getByRole("tab", { name: "주변 살펴보기" }));

    expect(document.querySelector("button[data-place-id]")).toBeNull();
    await finish(PLACES);
    expect(placeList("9001").getAttribute("aria-busy")).toBe("false");
  });

  it("앞으로 가기로 다른 분류의 고른 상태에 가면, 새 결과를 받기 전에는 찾지 못했다고 하지 않는다", async () => {
    const toastMessage = vi.spyOn(toast, "message");
    renderResult({
      path: LIST_PATH,
      forwardPath: `${MEETING_ROOM_PATH}&place_id=9100`,
    });
    await screen.findByText("을지 스터디카페");
    const finish = holdNextSearch();

    act(() => {
      historyNavigate?.(1);
    });

    // 남겨 둔 스터디룸 결과에는 9100이 없지만, 회의실 결과를 받기 전이라 지우지 않는다.
    expect(currentUrl().searchParams.get("place_id")).toBe("9100");
    expect(toastMessage).not.toHaveBeenCalled();

    await finish(MEETING_ROOMS);

    expect(
      await screen.findByRole("heading", { name: "모여 회의실" }),
    ).toBeTruthy();
    expect(currentUrl().searchParams.get("place_id")).toBe("9100");
    expect(toastMessage).not.toHaveBeenCalled();
    toastMessage.mockRestore();
  });
});

/** 장소 핀이 28px 핀(분류 아이콘이 있음)인지 둥근 사각 점인지. */
function placePinShape(pin: HTMLElement) {
  if (pin.querySelector("svg")) return "pin";
  return pin.innerHTML.includes("rounded-sm") ? "dot" : "unknown";
}

function placePinShapes() {
  return screen.queryAllByTestId("map-pin").map(placePinShape);
}

describe("축소하면 장소 핀을 점으로(#277)", () => {
  /**
   * 주변 살펴보기 목록을 열고 지도를 맞춘 데까지 간다. 대역 지도가 맞춘 확대 단계를 실제로 적용하므로,
   * 돌려준 fitZoom이 기준이다.
   */
  async function openNearbyList(path = LIST_PATH) {
    const map = createFakeMap({ appliesZoom: true });
    renderResult({ path, mapInst: map as unknown as naver.maps.Map });
    await screen.findByText("을지 스터디카페");
    await settleMap();
    const fitZoom = map.getZoom();
    expect(map.setZoom).toHaveBeenLastCalledWith(fitZoom, false);
    return { map, fitZoom };
  }

  /** 지금 확대 단계가 지도를 마지막으로 맞춘 단계이고, 그 단계가 새 기준인지 본다. */
  function expectRefitBaseline(map: ReturnType<typeof createFakeMap>) {
    const refitZoom = map.getZoom();
    expect(map.setZoom).toHaveBeenLastCalledWith(refitZoom, false);

    pinch(map, refitZoom - 1);
    expect(new Set(placePinShapes())).toEqual(new Set(["dot"]));
    pinch(map, refitZoom);
    expect(new Set(placePinShapes())).toEqual(new Set(["pin"]));

    return refitZoom;
  }

  function pinch(map: ReturnType<typeof createFakeMap>, zoom: number) {
    act(() => {
      map.pinchTo(zoom);
    });
  }

  it("지도를 맞춘 직후보다 축소하면 점으로, 기준과 같거나 더 확대하면 핀으로 그린다", async () => {
    const { map, fitZoom } = await openNearbyList();
    expect(placePinShapes()).toEqual(["pin", "pin"]);

    pinch(map, fitZoom - 1);
    expect(placePinShapes()).toEqual(["dot", "dot"]);

    pinch(map, fitZoom - 2);
    expect(placePinShapes()).toEqual(["dot", "dot"]);

    pinch(map, fitZoom);
    expect(placePinShapes()).toEqual(["pin", "pin"]);

    pinch(map, fitZoom + 1);
    expect(placePinShapes()).toEqual(["pin", "pin"]);
  });

  it("보이는 점은 14px, 누르는 영역은 28px이고, 아래 절반을 상자 밖에 내놓아 좌표가 점 한가운데에 온다", async () => {
    const { map, fitZoom } = await openNearbyList();

    pinch(map, fitZoom - 1);

    const [pin] = screen.getAllByTestId("map-pin");
    const touchArea = pin.firstElementChild as HTMLElement;
    const dot = touchArea.firstElementChild as HTMLElement;
    expect(pin.children).toHaveLength(1);
    expect(touchArea.children).toHaveLength(1);
    expect(dot.className).toContain("size-3.5");
    const touchClasses = touchArea.className.split(" ");
    expect(touchClasses).toContain("size-7");
    expect(touchClasses).toContain("-mb-3.5");
    // inline-flex면 줄 높이 틈으로 상자가 커져 점이 좌표에서 어긋난다.
    expect(touchClasses).toContain("flex");
    expect(touchClasses).not.toContain("inline-flex");
  });

  it("모양이 바뀌어도 핀을 지도에서 내렸다 올리지 않게 쌓는 순서와 맞출 자리를 그대로 둔다", async () => {
    const { map, fitZoom } = await openNearbyList();
    const before = screen.getAllByTestId("map-pin");

    pinch(map, fitZoom - 1);

    const after = screen.getAllByTestId("map-pin");
    expect(after).toHaveLength(2);
    after.forEach((pin, index) => {
      // 같은 핀 상자 안에서 내용만 바뀐다.
      expect(pin).toBe(before[index]);
      expect(pin.dataset.z).toBe("110");
      expect(pin.dataset.anchor).toBe("bottom");
    });
  });

  it("점을 눌러도 그 장소를 고르고, 고른 장소는 축소한 채로도 큰 핀과 이름표로 그린다", async () => {
    const { map, fitZoom } = await openNearbyList();
    pinch(map, fitZoom - 1);

    fireEvent.click(screen.getAllByTestId("map-pin")[0]);
    await settleMap();

    expect(currentUrl().searchParams.get("place_id")).toBe("9000");
    expect(navigationType()).toBe("PUSH");
    const pin = selectedPin();
    expect(pin).not.toBeNull();
    expect(within(pin as HTMLElement).getByText("모여 스터디룸")).toBeTruthy();
    expect(pin?.querySelector("svg")).not.toBeNull();
    // 고르지 않은 장소는 점 그대로다.
    expect(placePinShapes()).toEqual(["dot"]);

    // 고른 뒤 더 축소해도 고른 장소는 그대로다.
    pinch(map, fitZoom - 2);
    const pinAfterZoomOut = selectedPin();
    expect(
      within(pinAfterZoomOut as HTMLElement).getByText("모여 스터디룸"),
    ).toBeTruthy();
    expect(pinAfterZoomOut?.querySelector("svg")).not.toBeNull();
    expect(placePinShapes()).toEqual(["dot"]);
  });

  it("고른 장소를 닫으면 지도를 다시 맞춰 핀으로 돌아오고, 다시 맞춘 단계가 기준이 된다", async () => {
    const { map, fitZoom } = await openNearbyList();
    // 두 단계 축소한 채로 고른다. 닫으면 같은 장소에 다시 맞추므로 처음 기준으로 돌아온다.
    pinch(map, fitZoom - 2);
    fireEvent.click(screen.getAllByTestId("map-pin")[0]);
    await settleMap();
    expect(placePinShapes()).toEqual(["dot"]);

    fireEvent.click(screen.getByRole("button", { name: "모여 스터디룸 닫기" }));
    await settleMap();

    expect(placePinShapes()).toEqual(["pin", "pin"]);
    expect(expectRefitBaseline(map)).toBe(fitZoom);
  });

  it("새 결과를 받는 동안 점 그대로 흐리게 두고 누르지 못하며, 받으면 지도를 다시 맞춰 핀으로 돌아오고 그 단계가 기준이 된다", async () => {
    const { map, fitZoom } = await openNearbyList();
    pinch(map, fitZoom - 1);
    const finish = holdNextSearch();

    fireEvent.click(chip("회의실"));

    const pins = screen.getAllByTestId("map-pin");
    expect(pins.map(placePinShape)).toEqual(["dot", "dot"]);
    expect(
      pins.every(
        (pin) =>
          pin.innerHTML.includes("opacity-40") &&
          pin.innerHTML.includes("delay-200"),
      ),
    ).toBe(true);
    fireEvent.click(pins[0]);
    expect(currentUrl().searchParams.has("place_id")).toBe(false);

    await finish(MEETING_ROOMS);
    await settleMap();

    const newPins = screen.getAllByTestId("map-pin");
    expect(newPins.map(placePinShape)).toEqual(["pin", "pin"]);
    expect(newPins.some((pin) => pin.innerHTML.includes("opacity-40"))).toBe(
      false,
    );
    // 회의실은 스터디룸보다 넓게 퍼져 있어 더 낮은 단계로 맞춘다. 예전 기준이 남아 있으면 이 단계에서 점으로 그린다.
    expect(expectRefitBaseline(map)).toBeLessThan(fitZoom);
  });

  it("개인별 경로 탭에서 축소한 채 주변 살펴보기 탭을 열면 장소에 다시 맞춰 핀으로 그리고, 그 단계가 기준이 된다", async () => {
    const map = createFakeMap({ appliesZoom: true });
    renderResult({
      path: "/meetings/m1/location/stations?station_id=101",
      mapInst: map as unknown as naver.maps.Map,
    });
    await screen.findByRole("tab", { name: "주변 살펴보기" });
    await settleMap();
    // 출발지(강남, 합정)는 장소보다 훨씬 넓게 퍼져 있어 낮은 단계로 맞춰져 있다.
    const routesFitZoom = map.getZoom();
    pinch(map, routesFitZoom - 1);

    fireEvent.click(screen.getByRole("tab", { name: "주변 살펴보기" }));
    await screen.findByText("을지 스터디카페");
    await settleMap();

    expect(placePinShapes()).toEqual(["pin", "pin"]);
    // 예전 기준(출발지에 맞춘 단계)이 남아 있으면 장소에 맞춘 단계에서 한 단계 축소해도 핀으로 그린다.
    expect(expectRefitBaseline(map)).toBeGreaterThan(routesFitZoom);
  });
});

describe("참여자 카드의 출발지는 시/구/동으로", () => {
  function route(
    participantId: number,
    departureName: string,
    departureAddress: string,
  ): RouteDto {
    return {
      participantId,
      departureName,
      departureAddress,
      drivingDistance: 1000,
      drivingDuration: 20,
      transitDistance: 1000,
      transitDuration: 30,
    };
  }

  const ROUTES = [
    route(1, "락이", "강남역 2호선"),
    route(2, "모락", "합정역 2호선"),
  ];

  it("출발지 좌표로 찾은 시/구/동을 보여 주고, 고른 이름은 보여 주지 않는다", async () => {
    vi.mocked(findRegionByCoords).mockImplementation(async (lat) =>
      lat === DEPARTURES[0].departureLat
        ? "서울 강남구 역삼동"
        : "서울 마포구 합정동",
    );

    renderResult({ path: "/meetings/m1/location/stations", routes: ROUTES });

    expect(await screen.findByText("서울 강남구 역삼동")).toBeTruthy();
    expect(screen.getByText("서울 마포구 합정동")).toBeTruthy();
    expect(screen.queryByText("강남역 2호선")).toBeNull();
    expect(findRegionByCoords).toHaveBeenCalledWith(
      DEPARTURES[0].departureLat,
      DEPARTURES[0].departureLng,
    );
  });

  it("찾지 못하거나 SDK가 없으면 고른 이름을 그대로 보여 준다", async () => {
    vi.mocked(findRegionByCoords).mockImplementation(async (lat) => {
      if (lat === DEPARTURES[0].departureLat) return null;
      throw new Error("KAKAO_SERVICES_UNAVAILABLE");
    });

    renderResult({ path: "/meetings/m1/location/stations", routes: ROUTES });

    expect(await screen.findByText("강남역 2호선")).toBeTruthy();
    expect(await screen.findByText("합정역 2호선")).toBeTruthy();
  });

  /** 지도 이름표에도 같은 이름이 있어, 소요 시간이 함께 있는 참여자 카드를 고른다. */
  function memberCard(name: string) {
    return screen
      .queryAllByText(name)
      .map((element) => element.closest("button"))
      .find((button) => button?.textContent?.includes("30분"));
  }

  it("동네 이름을 찾는 동안에는 시트에 스켈레톤만 보여 주고 참여자 카드와 아래 버튼을 그리지 않는다", async () => {
    vi.mocked(findRegionByCoords).mockReturnValue(new Promise(() => {}));

    renderResult({ path: ROUTES_PATH, routes: ROUTES });

    expect(await findSkeleton()).toBeTruthy();
    expect(memberCard("락이")).toBeUndefined();
    expect(screen.queryByText("최적의")).toBeNull();
    expect(screen.queryByText("출발지 관리하기")).toBeNull();
  });

  it("동네 이름이 모두 오면 스켈레톤을 지우고 시트를 한 번에 그린다", async () => {
    let resolveFirst: (region: string) => void = () => undefined;
    vi.mocked(findRegionByCoords).mockImplementation((lat) =>
      lat === DEPARTURES[0].departureLat
        ? new Promise((resolve) => {
            resolveFirst = resolve;
          })
        : Promise.resolve("서울 마포구 합정동"),
    );

    renderResult({ path: ROUTES_PATH, routes: ROUTES });

    // 하나만 오면 아직 그리지 않는다.
    await waitFor(() => expect(findRegionByCoords).toHaveBeenCalledTimes(2));
    expect(await findSkeleton()).toBeTruthy();
    expect(screen.queryByText("서울 마포구 합정동")).toBeNull();

    await act(async () => resolveFirst("서울 강남구 역삼동"));

    expect(await screen.findByText("서울 강남구 역삼동")).toBeTruthy();
    expect(screen.getByText("서울 마포구 합정동")).toBeTruthy();
    expect(document.querySelector("[data-result-sheet-skeleton]")).toBeNull();
    expect(screen.getByText("출발지 관리하기")).toBeTruthy();
  });

  describe("동네 이름을 기다리는 동안 장소를 고를 때(PR #308 리뷰)", () => {
    let restoreHeight: () => void;

    beforeEach(() => {
      // jsdom은 레이아웃이 없다. 고른 장소 카드 영역을 90px로 둔다. 시트 peek은 손잡이 36px를 더한 126px다.
      const height = Object.getOwnPropertyDescriptor(
        HTMLElement.prototype,
        "offsetHeight",
      );
      Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
        configurable: true,
        get: () => 90,
      });
      restoreHeight = () => {
        if (height)
          Object.defineProperty(HTMLElement.prototype, "offsetHeight", height);
      };
    });

    afterEach(() => {
      restoreHeight();
    });

    /** 동네 이름은 answerRegions를 부를 때까지 오지 않는다. */
    function holdRegions() {
      const resolvers: ((region: string | null) => void)[] = [];
      vi.mocked(findRegionByCoords).mockImplementation(
        () =>
          new Promise((resolve) => {
            resolvers.push(resolve);
          }),
      );
      return async () => {
        await act(async () => {
          for (const resolve of resolvers) resolve(null);
        });
      };
    }

    it("장소 링크로 열 때 주변 장소가 먼저 와도, 카드를 그린 뒤 시트 높이를 카드에 맞춘다", async () => {
      const answerRegions = holdRegions();
      renderResult({ path: `${LIST_PATH}&place_id=9001`, routes: ROUTES });

      await waitFor(() => expect(searchNearbyPlaces).toHaveBeenCalled());
      await act(async () => undefined);
      expect(await findSkeleton()).toBeTruthy();

      await answerRegions();

      expect(
        await screen.findByRole("heading", { name: "을지 스터디카페" }),
      ).toBeTruthy();
      await waitFor(() =>
        expect(screen.getByTestId("sheet-height").textContent).toBe("126"),
      );
    });

    it("기다리는 동안 지도의 장소 핀을 누르면, 카드를 그린 뒤 카드 제목으로 포커스를 옮긴다", async () => {
      const answerRegions = holdRegions();
      renderResult({ path: LIST_PATH, routes: ROUTES });

      await waitFor(() =>
        expect(screen.getAllByTestId("map-pin").length).toBeGreaterThan(0),
      );
      expect(await findSkeleton()).toBeTruthy();
      fireEvent.click(screen.getAllByTestId("map-pin")[0]);
      expect(currentUrl().searchParams.get("place_id")).toBe("9000");

      await answerRegions();

      const title = await screen.findByRole("heading", {
        name: "모여 스터디룸",
      });
      expect(document.activeElement).toBe(title);
    });
  });

  describe("동네 이름이 늦을 때", () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("1초가 지나도 못 찾으면 고른 주소로 그리고, 나중에 찾아도 글자를 바꾸지 않는다", async () => {
      let resolveFirst: (region: string) => void = () => undefined;
      vi.mocked(findRegionByCoords).mockImplementation((lat) =>
        lat === DEPARTURES[0].departureLat
          ? new Promise((resolve) => {
              resolveFirst = resolve;
            })
          : Promise.resolve("서울 마포구 합정동"),
      );

      renderResult({ path: ROUTES_PATH, routes: ROUTES });
      await elapse(900);

      expect(
        document.querySelector("[data-result-sheet-skeleton]"),
      ).toBeTruthy();

      await elapse(200);

      const card = memberCard("락이");
      if (!card) throw new Error("참여자 카드 없음");
      expect(within(card).getByText("강남역 2호선")).toBeTruthy();
      expect(card.querySelector('[aria-hidden="true"].invisible')).toBeNull();
      expect(screen.getByText("서울 마포구 합정동")).toBeTruthy();
      expect(document.querySelector("[data-result-sheet-skeleton]")).toBeNull();

      await act(async () => resolveFirst("서울 강남구 역삼동"));
      await elapse(100);

      expect(screen.queryByText("서울 강남구 역삼동")).toBeNull();
      expect(within(card).getByText("강남역 2호선")).toBeTruthy();
    });

    it("기다리는 동안 출발지 목록이 바뀌면 1초를 새 목록부터 다시 센다(PR #308 리뷰)", async () => {
      vi.mocked(findRegionByCoords).mockReturnValue(new Promise(() => {}));
      const { queryClient } = renderResult({
        path: ROUTES_PATH,
        routes: ROUTES,
      });
      await elapse(600);
      expect(
        document.querySelector("[data-result-sheet-skeleton]"),
      ).toBeTruthy();

      // 다른 참여자가 출발지를 더했고, 새 목록의 추천은 이미 저장돼 있다.
      const next: LocationVote[] = [
        ...DEPARTURES,
        {
          locationVoteId: 13,
          participantName: "여락",
          departureLocation: "서울역 1호선",
          departureLat: 37.5547,
          departureLng: 126.9707,
        },
      ];
      const midpointKey = getMidpointRecommendationsQueryKey({
        meetingId: "m1",
      });
      act(() => {
        queryClient.setQueryData(
          [...midpointKey, getDeparturesSignature(next, false)],
          queryClient.getQueryData([
            ...midpointKey,
            getDeparturesSignature(DEPARTURES, false),
          ]),
        );
        queryClient.setQueryData(
          getDeparturesQueryKey({ meetingId: "m1" }),
          next,
        );
      });

      // 처음 목록부터 세면 1초가 지났지만, 새 목록부터는 0.5초다.
      await elapse(500);
      expect(
        document.querySelector("[data-result-sheet-skeleton]"),
      ).toBeTruthy();

      await elapse(600);
      expect(document.querySelector("[data-result-sheet-skeleton]")).toBeNull();
      expect(memberCard("락이")).toBeTruthy();
    });
  });
});

describe("불러오는 동안 스켈레톤(결과 시트)", () => {
  it("추천을 처음 불러오는 동안 기다리지 않고 바로 참여자 탭 모양의 스켈레톤을 보여 주고 아래 버튼은 숨긴다", () => {
    renderResult({ path: ROUTES_PATH, prefillMidpoint: false });

    const skeleton = document.querySelector("[data-result-sheet-skeleton]");
    expect(skeleton).toBeTruthy();
    expect(skeleton?.getAttribute("aria-hidden")).toBe("true");
    expect(skeleton?.getAttribute("data-result-sheet-skeleton")).toBe(
      "participants",
    );
    // 참여자 카드 두 장 자리가 있다.
    expect(skeleton?.querySelectorAll(".rounded-lg").length).toBe(2);
    expect(screen.queryByText("출발지 관리하기")).toBeNull();
    expect(screen.queryByRole("button", { name: "공유하기" })).toBeNull();
  });

  it("주변 살펴보기 탭 링크로 열면 장소 목록 모양, 장소를 고른 링크로 열면 장소 카드 모양의 스켈레톤을 보여 준다", () => {
    const { unmount } = renderResult({
      path: `${ROUTES_PATH}?tab=nearby`,
      prefillMidpoint: false,
    });
    expect(
      document
        .querySelector("[data-result-sheet-skeleton]")
        ?.getAttribute("data-result-sheet-skeleton"),
    ).toBe("nearby");
    unmount();

    renderResult({
      path: `${ROUTES_PATH}?tab=nearby&place_id=p1`,
      prefillMidpoint: false,
    });
    const skeleton = document.querySelector("[data-result-sheet-skeleton]");
    expect(skeleton?.getAttribute("data-result-sheet-skeleton")).toBe("place");
    // 제목과 역 카드 자리 없이 장소 카드 하나다.
    expect(skeleton?.querySelector(".rounded-xl")).toBeNull();
  });

  it("빛이 지나가는 상자는 기기의 동작 줄이기 설정을 켜면 멈춘다", () => {
    renderResult({ path: ROUTES_PATH, prefillMidpoint: false });

    const blocks = document.querySelectorAll(
      "[data-result-sheet-skeleton] .animate-skeleton-shimmer",
    );
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      expect(block.classList.contains("motion-reduce:animate-none")).toBe(true);
    }
  });

  it("추천이 오면 스켈레톤을 지운다", async () => {
    vi.mocked(getMidpointRecommendations).mockResolvedValue(
      okResponse({
        centerPoint: STATION,
        registeredCount: 2,
        totalCount: 2,
        recommendations: [station({ routes: [] })],
      }),
    );

    renderResult({ path: ROUTES_PATH, prefillMidpoint: false });

    expect(await screen.findByText("출발지 관리하기")).toBeTruthy();
    expect(document.querySelector("[data-result-sheet-skeleton]")).toBeNull();
  });
});

/** 백엔드 오류 응답. 코드와 상태는 백엔드 dev a9278ea의 ErrorCode를 따른다. */
function apiError(status: number, code: string, data?: unknown) {
  const config = {
    headers: new AxiosHeaders(),
  } as InternalAxiosRequestConfig;
  const response = {
    status,
    statusText: "",
    headers: {},
    config,
    data: { code, message: code, data },
  } as AxiosResponse;
  return new AxiosError("Request failed", undefined, config, null, response);
}

/** 응답 없이 끊긴 요청(axios의 Network Error). */
function networkError() {
  return new AxiosError("Network Error", AxiosError.ERR_NETWORK);
}

/** 오류 대신 받는 성공 응답. API 함수는 axios 응답을 돌려준다. */
function okResponse<T>(data: T) {
  return { data: { code: "S200", message: "", data } } as AxiosResponse;
}

const ROUTES_PATH = "/meetings/m1/location/stations";
const FAILURE_TITLE = "중간지점을 불러오지 못했어요";
const FAILURE_DESCRIPTION = "잠시 후 다시 시도해주세요";
const RETRY_LABEL = "다시 불러오기";
/** 역을 찾지 못한 화면(E417, E429)의 설명. 이유와 할 일을 두 줄로 보여 준다. */
const NOT_FOUND_DESCRIPTION_HTML =
  "중간에서 만날 수 있는 역이 없어요<br>출발지를 다시 확인해주세요";
const SHORTAGE_TITLES = [
  "출발지가 하나 더 필요해요",
  "두 명 이상의 출발지가 필요해요",
];

/** 가짜 시계를 ms만큼 돌리고, 그동안 끝난 요청의 결과를 화면에 반영한다. */
async function elapse(ms: number) {
  await act(() => vi.advanceTimersByTimeAsync(ms));
}

describe("추천역을 받지 못했을 때(T3)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["E500(서버 오류)", () => apiError(500, "E500")],
    ["E418(외부 API 실패)", () => apiError(500, "E418")],
    ["E431(재계산 한도 초과)", () => apiError(429, "E431")],
    ["네트워크 끊김", networkError],
  ])("출발지가 충분한데 처음 조회가 %s로 실패하면 출발지가 부족하다고 하지 않는다", async (_name, makeError) => {
    vi.mocked(getMidpointRecommendations).mockRejectedValue(makeError());

    renderResult({ path: ROUTES_PATH, prefillMidpoint: false });
    // 다시 요청하는 1초까지 기다린다.
    await elapse(1_500);

    expect(getMidpointRecommendations).toHaveBeenCalled();
    // 아래 버튼은 그대로 있다(불러오는 중이 아니다).
    expect(screen.getByText("출발지 관리하기")).toBeTruthy();
    for (const title of SHORTAGE_TITLES) {
      expect(screen.queryByText(title)).toBeNull();
    }
    expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();
    expect(screen.getByText(FAILURE_DESCRIPTION)).toBeTruthy();
    expect(screen.getByRole("button", { name: RETRY_LABEL })).toBeTruthy();
    expect(screen.queryByText("참여자")).toBeNull();
  });

  it("E429(갈 수 있는 역 없음)도 출발지가 부족하다고 하지 않는다", async () => {
    vi.mocked(getMidpointRecommendations).mockRejectedValue(
      apiError(422, "E429"),
    );

    renderResult({ path: ROUTES_PATH, prefillMidpoint: false });
    await elapse(1_500);

    expect(screen.getByText("출발지 관리하기")).toBeTruthy();
    for (const title of SHORTAGE_TITLES) {
      expect(screen.queryByText(title)).toBeNull();
    }
    // 다시 요청해도 같으므로 실패 화면이 아니라 찾지 못한 화면이다.
    expect(screen.getByText("중간지점을 찾지 못했어요")).toBeTruthy();
    // 이유와 할 일을 두 줄로 보여 준다. E417과 같은 화면이다.
    expect(
      screen.getByText(/중간에서 만날 수 있는 역이 없어요/).innerHTML,
    ).toBe(NOT_FOUND_DESCRIPTION_HTML);
    expect(screen.queryByRole("button", { name: RETRY_LABEL })).toBeNull();
    expect(getMidpointRecommendations).toHaveBeenCalledTimes(1);
  });

  it("추천역과 출발지 목록이 모두 실패해도 출발지가 없다고 하거나 참여자 0/0을 보여 주지 않는다", async () => {
    vi.mocked(getMidpointRecommendations).mockRejectedValue(
      apiError(500, "E500"),
    );
    vi.mocked(getDepartures).mockRejectedValue(apiError(500, "E500"));

    renderResult({
      path: ROUTES_PATH,
      prefillMidpoint: false,
      departures: null,
    });
    await elapse(1_500);

    expect(screen.getByText("출발지 관리하기")).toBeTruthy();
    for (const title of SHORTAGE_TITLES) {
      expect(screen.queryByText(title)).toBeNull();
    }
    expect(screen.queryByText("참여자")).toBeNull();
    expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();
  });

  it("오프라인이라 첫 조회가 멈춰 있으면 출발지가 부족하다고 하지 않고 실패 화면을 보여 준다", async () => {
    onlineManager.setOnline(false);
    try {
      renderResult({ path: ROUTES_PATH, prefillMidpoint: false });
      await elapse(0);

      expect(getMidpointRecommendations).not.toHaveBeenCalled();
      for (const title of SHORTAGE_TITLES) {
        expect(screen.queryByText(title)).toBeNull();
      }
      expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();
      expect(screen.getByText("출발지 관리하기")).toBeTruthy();
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("출발지를 바꾼 뒤 연결이 끊겨 새 목록을 받지 못했으면, 옛 목록으로 저장된 추천을 보여 주지 않는다(PR #308 리뷰)", async () => {
    onlineManager.setOnline(false);
    try {
      // 폼이 목록을 다시 받다가 멈춰 끝난 상태: 옛 목록과 옛 추천이 남고, 목록은 무효로 표시돼 있다.
      renderResult({ path: ROUTES_PATH, invalidateDepartures: true });
      // 동네 이름을 기다리는 1초가 지나도록 둔다.
      await elapse(1_500);

      expect(getDepartures).not.toHaveBeenCalled();
      expect(screen.queryByText("참여자")).toBeNull();
      expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();
      expect(screen.getByText("출발지 관리하기")).toBeTruthy();
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("출발지를 바꾼 뒤 새 목록을 받기 전에 결과 화면을 열면, 받을 때까지 스켈레톤을 보여 준다(PR #308 리뷰)", async () => {
    let resolveDepartures: (value: AxiosResponse) => void = () => {};
    vi.mocked(getDepartures).mockReturnValue(
      new Promise((resolve) => {
        resolveDepartures = resolve;
      }),
    );

    renderResult({ path: ROUTES_PATH, invalidateDepartures: true });
    await elapse(1_500);

    expect(getDepartures).toHaveBeenCalledTimes(1);
    expect(
      document.querySelector("[data-result-sheet-skeleton]"),
    ).not.toBeNull();
    expect(screen.queryByText("참여자")).toBeNull();

    // 같은 목록이 오면 저장된 추천을 그대로 쓴다.
    resolveDepartures(okResponse(DEPARTURES));
    await elapse(1_500);

    expect(screen.getByText("참여자")).toBeTruthy();
    expect(getMidpointRecommendations).not.toHaveBeenCalled();
  });

  it("오프라인 실패 화면에서 연결이 돌아와 응답을 기다리는 동안에도 실패 화면과 아래 버튼을 둔다", async () => {
    onlineManager.setOnline(false);
    let answer: (value: AxiosResponse) => void = () => undefined;
    vi.mocked(getMidpointRecommendations).mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    try {
      renderResult({ path: ROUTES_PATH, prefillMidpoint: false });
      await elapse(0);
      expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();
    } finally {
      await act(async () => {
        onlineManager.setOnline(true);
      });
    }
    await elapse(100);

    // 연결이 돌아와 요청이 나갔지만 응답은 아직이다.
    expect(getMidpointRecommendations).toHaveBeenCalled();
    expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();
    expect(screen.getByText("출발지 관리하기")).toBeTruthy();
    for (const title of SHORTAGE_TITLES) {
      expect(screen.queryByText(title)).toBeNull();
    }

    // 응답이 오면 결과로 바뀐다.
    answer(
      okResponse({
        centerPoint: STATION,
        departureTime: null,
        registeredCount: 2,
        totalCount: 2,
        recommendations: [station({})],
      }),
    );
    await elapse(0);
    expect(
      screen.getByRole("heading", { name: "최적의 중간지점이에요!" }),
    ).toBeTruthy();
    expect(screen.queryByText(FAILURE_TITLE)).toBeNull();
  });

  it("내 참여자 정보도 아직 없을 때 연결이 돌아와 두 응답을 기다리는 동안에도 실패 화면과 아래 버튼을 둔다", async () => {
    onlineManager.setOnline(false);
    try {
      renderResult({
        path: ROUTES_PATH,
        prefillMidpoint: false,
        prefillMyInfo: false,
      });
      await elapse(0);
      expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();
    } finally {
      await act(async () => {
        onlineManager.setOnline(true);
      });
    }
    await elapse(100);

    // 연결이 돌아와 두 요청이 나갔지만 응답은 둘 다 아직이다.
    expect(getMidpointRecommendations).toHaveBeenCalled();
    expect(getMyParticipant).toHaveBeenCalled();
    expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();
    expect(screen.getByText("출발지 관리하기")).toBeTruthy();
  });

  it("출발지 목록도 없이 오프라인으로 열면 스켈레톤에 머물지 않고 실패 화면을 보여 주고, 연결이 돌아와 목록과 추천을 기다리는 동안에도 실패 화면을 둔다(PR #308 리뷰)", async () => {
    onlineManager.setOnline(false);
    vi.mocked(getDepartures).mockResolvedValue(okResponse(DEPARTURES));
    try {
      renderResult({
        path: ROUTES_PATH,
        prefillMidpoint: false,
        departures: null,
      });
      await elapse(0);

      expect(getDepartures).not.toHaveBeenCalled();
      expect(document.querySelector("[data-result-sheet-skeleton]")).toBeNull();
      expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();
      expect(screen.getByText("출발지 관리하기")).toBeTruthy();
    } finally {
      await act(async () => {
        onlineManager.setOnline(true);
      });
    }
    await elapse(100);

    // 목록을 받아 추천 요청이 나갔지만 응답은 아직이다. 같은 첫 요청이라 실패 화면과 아래 버튼을 둔다(PR #304와 같음).
    expect(getDepartures).toHaveBeenCalled();
    expect(getMidpointRecommendations).toHaveBeenCalled();
    expect(document.querySelector("[data-result-sheet-skeleton]")).toBeNull();
    expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();
    expect(screen.getByText("출발지 관리하기")).toBeTruthy();
  });

  it("출발지 목록이 먼저 실패하고 추천도 실패하면, 첫 목록을 받아 추천을 기다리는 동안에도 실패 화면을 둔다(PR #308 리뷰)", async () => {
    vi.mocked(getDepartures).mockRejectedValue(apiError(500, "E500"));
    vi.mocked(getMidpointRecommendations).mockRejectedValue(
      apiError(500, "E500"),
    );
    renderResult({
      path: ROUTES_PATH,
      prefillMidpoint: false,
      departures: null,
    });
    await elapse(1_500);
    expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();

    // 10초 자동 조회에서 목록을 처음 받는다. 그 목록의 추천은 아직 오지 않는다.
    vi.mocked(getDepartures).mockResolvedValue(okResponse(DEPARTURES));
    vi.mocked(getMidpointRecommendations).mockImplementation(
      () => new Promise(() => undefined),
    );
    await elapse(10_000);

    expect(vi.mocked(getDepartures).mock.calls.length).toBeGreaterThan(1);
    expect(document.querySelector("[data-result-sheet-skeleton]")).toBeNull();
    expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();
    expect(screen.getByText("출발지 관리하기")).toBeTruthy();
  });

  it("실패한 뒤 출발지 목록이 바뀌면 새 추천을 기다리는 동안 실패 화면 대신 스켈레톤을 보여 준다(PR #308 리뷰)", async () => {
    vi.mocked(getMidpointRecommendations).mockRejectedValue(
      apiError(500, "E500"),
    );
    renderResult({ path: ROUTES_PATH, prefillMidpoint: false });
    await elapse(1_500);
    expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();

    // 10초 자동 조회에서 다른 참여자가 더한 출발지를 받는다. 새 목록의 추천은 아직 오지 않는다.
    vi.mocked(getDepartures).mockResolvedValue(
      okResponse([
        ...DEPARTURES,
        {
          locationVoteId: 13,
          participantName: "여락",
          departureLocation: "서울역 1호선",
          departureLat: 37.5547,
          departureLng: 126.9707,
        },
      ]),
    );
    vi.mocked(getMidpointRecommendations).mockImplementation(
      () => new Promise(() => undefined),
    );
    await elapse(10_000);

    expect(getDepartures).toHaveBeenCalled();
    expect(document.querySelector("[data-result-sheet-skeleton]")).toBeTruthy();
    expect(screen.queryByText(FAILURE_TITLE)).toBeNull();
  });

  it("다시 불러오기를 누르면 10초를 기다리지 않고 요청하고, 받는 동안 버튼은 불러오는 중이다", async () => {
    vi.mocked(getMidpointRecommendations).mockRejectedValue(
      apiError(500, "E500"),
    );
    renderResult({ path: ROUTES_PATH, prefillMidpoint: false });
    await elapse(1_500);
    const callsBefore = vi.mocked(getMidpointRecommendations).mock.calls.length;

    let answer: (value: AxiosResponse) => void = () => undefined;
    vi.mocked(getMidpointRecommendations).mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    fireEvent.click(screen.getByRole("button", { name: RETRY_LABEL }));
    await elapse(0);

    expect(getMidpointRecommendations).toHaveBeenCalledTimes(callsBefore + 1);
    const pressed = screen.getByRole("button", { name: "불러오는 중" });
    expect(pressed.hasAttribute("disabled")).toBe(true);
    // 누른 뒤에도 실패 화면과 아래 버튼은 그대로다.
    expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();
    expect(screen.getByText("출발지 관리하기")).toBeTruthy();

    answer(
      okResponse({
        centerPoint: STATION,
        departureTime: null,
        registeredCount: 2,
        totalCount: 2,
        recommendations: [station({})],
      }),
    );
    await elapse(0);

    expect(
      screen.getByRole("heading", { name: "최적의 중간지점이에요!" }),
    ).toBeTruthy();
    expect(screen.queryByText(FAILURE_TITLE)).toBeNull();
  });

  it("E431이면 10초 자동 조회를 멈추고, 다시 불러오기를 누를 때만 요청한다", async () => {
    vi.mocked(getMidpointRecommendations).mockRejectedValue(
      apiError(429, "E431"),
    );
    renderResult({ path: ROUTES_PATH, prefillMidpoint: false });
    await elapse(1_500);
    expect(getMidpointRecommendations).toHaveBeenCalledTimes(1);
    expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();

    await elapse(35_000);
    expect(getMidpointRecommendations).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: RETRY_LABEL }));
    await elapse(0);
    expect(getMidpointRecommendations).toHaveBeenCalledTimes(2);
    expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();
  });

  it("실패한 뒤 10초 자동 조회를 기다리는 동안 시트와 아래 버튼이 사라지지 않는다", async () => {
    vi.mocked(getMidpointRecommendations).mockRejectedValue(
      apiError(500, "E500"),
    );
    renderResult({ path: ROUTES_PATH, prefillMidpoint: false });
    await elapse(1_500);
    expect(screen.getByText("출발지 관리하기")).toBeTruthy();
    const callsBefore = vi.mocked(getMidpointRecommendations).mock.calls.length;

    // 다음 자동 조회는 응답이 오지 않은 채 머문다.
    vi.mocked(getMidpointRecommendations).mockImplementation(
      () => new Promise(() => undefined),
    );
    await elapse(10_000);

    expect(getMidpointRecommendations).toHaveBeenCalledTimes(callsBefore + 1);
    expect(screen.getByText("출발지 관리하기")).toBeTruthy();
    expect(screen.getByText(FAILURE_TITLE)).toBeTruthy();
    // 자동 조회 때는 버튼 글자를 바꾸지 않는다.
    expect(screen.getByRole("button", { name: RETRY_LABEL })).toBeTruthy();
  });

  it("장소 링크로 열었는데 처음 조회가 실패하면 place_id를 지우지 않고, 다시 받으면 그 장소를 연다", async () => {
    vi.mocked(getMidpointRecommendations).mockRejectedValue(
      apiError(500, "E500"),
    );
    renderResult({
      path: `${LIST_PATH}&place_id=9001`,
      prefillMidpoint: false,
    });
    await elapse(1_500);

    expect(currentUrl().searchParams.get("place_id")).toBe("9001");

    vi.mocked(getMidpointRecommendations).mockResolvedValue(
      okResponse({
        centerPoint: STATION,
        departureTime: null,
        registeredCount: 2,
        totalCount: 2,
        recommendations: [station({})],
      }),
    );
    await elapse(10_000);

    expect(await screen.findByText("카카오맵에서 보기")).toBeTruthy();
    expect(currentUrl().searchParams.get("place_id")).toBe("9001");
  });

  describe("지금과 같아야 하는 경우", () => {
    it("진짜로 출발지가 하나뿐이면(E425) 출발지가 하나 더 필요하다고 한다", async () => {
      vi.mocked(getMidpointRecommendations).mockRejectedValue(
        apiError(400, "E425", { registeredCount: 1, totalCount: 4 }),
      );
      renderResult({
        path: ROUTES_PATH,
        prefillMidpoint: false,
        departures: [DEPARTURES[0]],
      });
      await elapse(1_500);

      expect(screen.getByText("출발지가 하나 더 필요해요")).toBeTruthy();
      expect(getMidpointRecommendations).toHaveBeenCalledTimes(1);
    });

    it("출발지가 하나도 없으면(E425) 두 명 이상의 출발지가 필요하다고 한다", async () => {
      vi.mocked(getMidpointRecommendations).mockRejectedValue(
        apiError(400, "E425", { registeredCount: 0, totalCount: 4 }),
      );
      renderResult({
        path: ROUTES_PATH,
        prefillMidpoint: false,
        departures: [],
      });
      await elapse(1_500);

      expect(screen.getByText("두 명 이상의 출발지가 필요해요")).toBeTruthy();
    });

    it("반경 안에 역이 없으면(E417) 중간지점을 찾지 못했다고 한다", async () => {
      vi.mocked(getMidpointRecommendations).mockRejectedValue(
        apiError(404, "E417"),
      );
      renderResult({ path: ROUTES_PATH, prefillMidpoint: false });
      await elapse(1_500);

      expect(screen.getByText("중간지점을 찾지 못했어요")).toBeTruthy();
      // E429와 같은 화면이다(2026-12-18 합침).
      expect(
        screen.getByText(/중간에서 만날 수 있는 역이 없어요/).innerHTML,
      ).toBe(NOT_FOUND_DESCRIPTION_HTML);
    });

    it("한 번 받은 결과는 그 뒤 자동 조회가 실패해도 그대로 남는다", async () => {
      vi.mocked(getMidpointRecommendations).mockRejectedValue(
        apiError(500, "E500"),
      );
      vi.mocked(getDepartures).mockResolvedValue(okResponse(DEPARTURES));
      renderResult({ path: ROUTES_PATH });
      expect(
        await screen.findByRole("heading", { name: "최적의 중간지점이에요!" }),
      ).toBeTruthy();

      await elapse(12_000);

      expect(getMidpointRecommendations).toHaveBeenCalled();
      expect(
        screen.getByRole("heading", { name: "최적의 중간지점이에요!" }),
      ).toBeTruthy();
      expect(screen.getByText("출발지 관리하기")).toBeTruthy();
    });
  });
});
