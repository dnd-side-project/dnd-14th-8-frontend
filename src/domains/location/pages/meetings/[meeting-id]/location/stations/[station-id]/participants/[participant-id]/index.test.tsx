// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { type ReactNode, useState } from "react";
import {
  MemoryRouter,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getMidpointRecommendations,
  getPersonalRoute,
} from "@/domains/location/apis/location-api";
import { getDeparturesQueryKey } from "@/domains/location/hooks/use-get-departures";
import {
  getDeparturesSignature,
  getMidpointRecommendationsQueryKey,
} from "@/domains/location/hooks/use-get-midpoint-recommendations";
import { getPersonalRouteQueryKey } from "@/domains/location/hooks/use-get-personal-route";
import type { MapPageOutletContext } from "@/domains/location/pages/meetings/[meeting-id]/location";
import { RouteDetailPage } from "@/domains/location/pages/meetings/[meeting-id]/location/stations/[station-id]/participants/[participant-id]";
import type {
  LocationVote,
  PersonalRouteResponse,
  StationRecommendationDto,
} from "@/domains/location/types/location-api-types";
import { fitMapBounds } from "@/domains/location/utils/fit-map-bounds";
import { startAppStoreFallback } from "@/domains/location/utils/naver-map-route";
import type { ParticipantInfo } from "@/domains/meeting/types/participant-api-types";
import { listParticipantsQueryKey } from "@/domains/schedule/hooks/use-list-participants";

// 지도 맞춤은 결과 화면 테스트와 map-viewport 테스트가 본다. 여기서는 무엇을 담는지만 본다.
vi.mock("@/domains/location/utils/fit-map-bounds", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/domains/location/utils/fit-map-bounds")
  >()),
  fitMapBounds: vi.fn(() => true),
}));

// 앱스토어로 보내기는 naver-map-route 테스트가 본다. 여기서는 언제 거는지만 본다.
const stopFallback = vi.fn();
vi.mock("@/domains/location/utils/naver-map-route", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/domains/location/utils/naver-map-route")
  >()),
  startAppStoreFallback: vi.fn(() => stopFallback),
}));

// 캐시에 넣지 않은 요청은 끝나지 않게 둔다. 불러오는 동안의 화면을 보려고 쓴다.
vi.mock("@/domains/location/apis/location-api", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/domains/location/apis/location-api")
  >()),
  getPersonalRoute: vi.fn(() => new Promise(() => undefined)),
  getMidpointRecommendations: vi.fn(() => new Promise(() => undefined)),
}));
vi.mock("@/domains/meeting/apis/participant-api", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/domains/meeting/apis/participant-api")
  >()),
  listParticipants: vi.fn(() => new Promise(() => undefined)),
}));

// 지도 SDK 없이 핀을 문서에 그린다. 쌓는 순서는 data-z로 남긴다.
vi.mock("@/domains/location/components/map-marker", () => ({
  MapMarker: ({
    children,
    zIndex,
  }: {
    children: ReactNode;
    zIndex?: number;
  }) => (
    <div data-testid="map-marker" data-z={zIndex}>
      {children}
    </div>
  ),
}));

// jsdom에는 ResizeObserver가 없다(시트 높이 재기와 아래 버튼 영역이 쓴다).
vi.stubGlobal(
  "ResizeObserver",
  class {
    disconnect() {}
    observe() {}
    unobserve() {}
  },
);

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";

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
    latitude: 37.5663,
    longitude: 126.9918,
    ...over,
  };
}

const RECOMMENDATIONS = [
  station({}),
  station({
    stationId: 105,
    stationName: "서울역",
    latitude: 37.5547,
    longitude: 126.9707,
    rank: 2,
  }),
];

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

const PARTICIPANTS: ParticipantInfo[] = [
  { participantId: 8, name: "모락", isHost: true },
  { participantId: 7, name: "락이", isHost: false },
];

const TRANSIT = {
  distanceMeters: 12_000,
  durationMinutes: 70,
  fare: 1550,
  transferCount: 2,
  walkDistanceMeters: 500,
};
const DRIVING = {
  distanceMeters: 14_606,
  durationMinutes: 59,
  estimatedTaxiFare: 21_000,
  tollFare: 0,
};

function personalRoute(
  over: Partial<PersonalRouteResponse> = {},
): PersonalRouteResponse {
  return {
    participant: {
      departureAddress: "강남역 2호선",
      participantId: 7,
      participantName: "락이",
    },
    station: { line: "2호선", stationId: 101, stationName: "을지로3가" },
    transit: TRANSIT,
    driving: DRIVING,
    ...over,
  };
}

/** 지금 주소와 넘어온 방식(PUSH, REPLACE)을 글자로 보여 준다. */
function LocationProbe() {
  const location = useLocation();
  const navigationType = useNavigationType();
  return (
    <>
      <p data-testid="location">{location.pathname + location.search}</p>
      <p data-testid="navigation-type">{navigationType}</p>
    </>
  );
}

function MapLayout() {
  const [sheetHeight, setSheetHeight] = useState(0);
  const context: MapPageOutletContext = {
    mapInst: {} as naver.maps.Map,
    sheetHeight,
    setSheetHeight,
    setMapBlurred: () => undefined,
  };
  return (
    <>
      <Outlet context={context} />
      <LocationProbe />
    </>
  );
}

function renderRoute({
  path = "/meetings/m1/location/stations/101/participants/7",
  route = personalRoute(),
  hasParticipants = true,
  hasRecommendations = true,
  departures = DEPARTURES,
}: {
  path?: string;
  /** null이면 경로를 찾지 못한 응답이다(E414, E415, E428). "pending"이면 아직 받는 중이다. */
  route?: PersonalRouteResponse | null | "pending";
  /** 참여자 목록을 이미 받았는지. 모임 확인 단계(MeetingGuard)가 먼저 불러 둔다. */
  hasParticipants?: boolean;
  /** 추천 결과를 이미 받았는지. 결과 화면에서 넘어오면 받아 둔 상태다. */
  hasRecommendations?: boolean;
  departures?: LocationVote[];
} = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryData(
    getDeparturesQueryKey({ meetingId: "m1" }),
    departures,
  );
  if (hasRecommendations) {
    queryClient.setQueryData(
      [
        ...getMidpointRecommendationsQueryKey({ meetingId: "m1" }),
        getDeparturesSignature(departures, false),
      ],
      {
        centerPoint: { latitude: 37.5663, longitude: 126.9918 },
        registeredCount: 2,
        totalCount: 2,
        recommendations: RECOMMENDATIONS,
      },
    );
  }
  if (hasParticipants) {
    queryClient.setQueryData(listParticipantsQueryKey({ meetingId: "m1" }), {
      participants: PARTICIPANTS,
      totalCount: PARTICIPANTS.length,
    });
  }
  const stationId = Number(path.split("/stations/")[1]?.split("/")[0]);
  if (route !== "pending") {
    queryClient.setQueryData(
      getPersonalRouteQueryKey({
        meetingId: "m1",
        stationId,
        participantId: 7,
        mode: "both",
      }),
      route,
    );
  }

  const view = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/meetings/:meetingId/location" element={<MapLayout />}>
            <Route
              path="stations/:stationId/participants/:participantId"
              element={<RouteDetailPage />}
            />
            <Route path="stations" element={<p>결과 화면</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return Object.assign(view, { queryClient });
}

function currentUrl() {
  return new URL(
    screen.getByTestId("location").textContent ?? "",
    "https://moyeorak.site",
  );
}

function setDevice(userAgent: string, maxTouchPoints: number) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  Object.defineProperty(navigator, "maxTouchPoints", {
    value: maxTouchPoints,
    configurable: true,
  });
}

function card(name: "대중교통" | "자동차") {
  return screen.getByRole("button", { name: new RegExp(`^${name}`) });
}

function naverMapLink() {
  return screen.queryByRole("link", { name: "네이버 지도에서 보기" });
}

function markerTexts() {
  return screen
    .getAllByTestId("map-marker")
    .map((marker) => marker.textContent)
    .filter(Boolean);
}

function skeletons(name: string) {
  return document.querySelectorAll(`[data-${name}-skeleton]`);
}

beforeEach(() => {
  setDevice(IPHONE, 5);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.mocked(fitMapBounds).mockClear();
  vi.mocked(startAppStoreFallback).mockClear();
  stopFallback.mockClear();
});

describe("개인 루트 화면", () => {
  it("제목은 이름만 파랑이고, 오른쪽 닫기 버튼은 이름을 넣어 읽는다", () => {
    renderRoute();

    const title = screen.getByRole("heading", { level: 2 });
    expect(title.textContent).toBe("락이님의 경로");
    expect(within(title).getByText("락이").className).toContain(
      "text-fg-brand-default",
    );
    expect(
      screen.getByRole("button", { name: "락이님의 경로 닫기" }),
    ).toBeTruthy();
  });

  it("대중교통과 자동차 카드를 나란히 두고, 처음에는 대중교통 카드를 고른다", () => {
    renderRoute();

    expect(card("대중교통").textContent).toBe(
      "대중교통1시간 10분환승2회교통비1,550원",
    );
    expect(card("자동차").textContent).toBe(
      "자동차59분택시비약 21,000원통행료0원",
    );
    expect(card("대중교통").getAttribute("aria-pressed")).toBe("true");
    expect(card("자동차").getAttribute("aria-pressed")).toBe("false");
    expect(card("대중교통").parentElement?.className).toContain("grid-cols-2");
    expect(currentUrl().searchParams.get("tab")).toBe("transit");
  });

  it("환승이 없으면 0회로 쓴다", () => {
    renderRoute({
      route: personalRoute({ transit: { ...TRANSIT, transferCount: 0 } }),
    });

    expect(card("대중교통").textContent).toContain("환승0회");
  });

  it("카드를 누르면 그 카드를 고르고 주소에 남긴다. 기록은 쌓지 않는다", () => {
    renderRoute();

    fireEvent.click(card("자동차"));

    expect(card("자동차").getAttribute("aria-pressed")).toBe("true");
    expect(card("대중교통").getAttribute("aria-pressed")).toBe("false");
    expect(currentUrl().searchParams.get("tab")).toBe("driving");
    expect(screen.getByTestId("navigation-type").textContent).toBe("REPLACE");
  });

  it("주소의 tab으로 연 카드를 고른다", () => {
    renderRoute({
      path: "/meetings/m1/location/stations/101/participants/7?tab=driving",
    });

    expect(card("자동차").getAttribute("aria-pressed")).toBe("true");
  });

  it("한쪽 경로가 없으면 남은 카드 하나가 줄 전체를 쓰고 골라져 있다", () => {
    renderRoute({
      path: "/meetings/m1/location/stations/101/participants/7?tab=driving",
      route: personalRoute({ driving: undefined }),
    });

    expect(screen.queryByRole("button", { name: /^자동차/ })).toBeNull();
    expect(card("대중교통").getAttribute("aria-pressed")).toBe("true");
    expect(card("대중교통").parentElement?.className).toContain("grid-cols-1");
    expect(currentUrl().searchParams.get("tab")).toBe("transit");
  });

  it("탭과 출발 시간 버튼은 없다", () => {
    renderRoute();

    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByText(/출발 시간/)).toBeNull();
    expect(screen.queryByText(/출발$/)).toBeNull();
  });

  it("역 칩은 고른 역을 aria-pressed로 알리고, 누르면 그 역으로 바꾼다", () => {
    renderRoute({
      path: "/meetings/m1/location/stations/101/participants/7?tab=driving",
    });

    const chosen = screen.getByRole("button", { name: "을지로3가역" });
    const other = screen.getByRole("button", { name: "서울역" });
    expect(chosen.getAttribute("aria-pressed")).toBe("true");
    expect(other.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(other);

    expect(currentUrl().pathname).toBe(
      "/meetings/m1/location/stations/105/participants/7",
    );
    expect(currentUrl().searchParams.get("tab")).toBe("driving");
    expect(screen.getByTestId("navigation-type").textContent).toBe("REPLACE");
  });

  it("닫기를 누르면 고른 역으로 결과 화면에 간다. 기록은 쌓지 않는다", () => {
    renderRoute();

    fireEvent.click(screen.getByRole("button", { name: "락이님의 경로 닫기" }));

    expect(currentUrl().pathname).toBe("/meetings/m1/location/stations");
    expect(currentUrl().searchParams.get("station_id")).toBe("101");
    expect(currentUrl().searchParams.has("tab")).toBe(false);
    expect(screen.getByTestId("navigation-type").textContent).toBe("REPLACE");
  });

  it("지도에는 고른 역의 파란 핀과 이 사람의 검은 이름표만 그린다", () => {
    renderRoute();

    const markers = screen.getAllByTestId("map-marker");
    const texts = markers.map((marker) => marker.textContent).filter(Boolean);
    expect(texts).toEqual(["을지로3가역", "락이"]);
    expect(texts).not.toContain("서울역");

    const person = markers.find((marker) => marker.textContent === "락이");
    expect(person?.dataset.z).toBe("90");
    expect(person?.innerHTML).toContain("bg-fill-neutral-default");
    expect(person?.innerHTML).not.toContain("bg-fill-brand-default");
  });

  it("지도에는 고른 역과 이 사람의 출발지를 핀 높이까지 세어 담는다", () => {
    renderRoute();

    expect(vi.mocked(fitMapBounds)).toHaveBeenLastCalledWith(
      expect.objectContaining({
        points: [
          { latitude: 37.5663, longitude: 126.9918, above: 91 },
          { latitude: 37.4979, longitude: 127.0276, above: 39 },
        ],
      }),
    );
  });

  describe("네이버 지도에서 보기", () => {
    it("아이폰은 고른 카드의 교통수단으로 앱 주소를 연다", () => {
      renderRoute();

      expect(naverMapLink()?.getAttribute("href")).toBe(
        "nmap://route/public?slat=37.4979&slng=127.0276&sname=%EA%B0%95%EB%82%A8%EC%97%AD%202%ED%98%B8%EC%84%A0&dlat=37.5663&dlng=126.9918&dname=%EC%9D%84%EC%A7%80%EB%A1%9C3%EA%B0%80%EC%97%AD&appname=https%3A%2F%2Fmoyeorak.site",
      );
      expect(naverMapLink()?.getAttribute("target")).toBeNull();

      fireEvent.click(card("자동차"));

      expect(naverMapLink()?.getAttribute("href")).toMatch(
        /^nmap:\/\/route\/car\?/,
      );
    });

    it("아이폰은 누를 때 앱스토어 보내기를 걸고, 화면을 떠나면 멈춘다", () => {
      const view = renderRoute();
      const link = naverMapLink();
      if (!link) throw new Error("네이버 지도 버튼이 없다");
      // jsdom은 링크를 따라가지 못하므로 기본 동작은 막는다.
      link.addEventListener("click", (event) => event.preventDefault());

      fireEvent.click(link);
      expect(startAppStoreFallback).toHaveBeenCalledTimes(1);

      view.unmount();
      expect(stopFallback).toHaveBeenCalled();
    });

    it("아이폰에서 앱스토어 보내기를 건 뒤 다른 역 칩을 누르면 멈춘다", () => {
      renderRoute();
      const link = naverMapLink();
      if (!link) throw new Error("네이버 지도 버튼이 없다");
      link.addEventListener("click", (event) => event.preventDefault());

      fireEvent.click(link);
      expect(stopFallback).not.toHaveBeenCalled();

      // 역만 바뀌고 화면은 그대로라 화면을 떠날 때의 정리가 돌지 않는다.
      fireEvent.click(screen.getByRole("button", { name: "서울역" }));

      expect(currentUrl().pathname).toBe(
        "/meetings/m1/location/stations/105/participants/7",
      );
      expect(stopFallback).toHaveBeenCalled();
    });

    it("출발지가 바뀌어 새 추천을 받는 동안에도 이미 본 역이면 버튼을 둔다", async () => {
      const { queryClient } = renderRoute();
      const href = naverMapLink()?.getAttribute("href");
      expect(href).toContain("dlat=37.5663&dlng=126.9918");

      // 다른 참여자가 출발지를 더하면 추천 키가 바뀌어 새 추천을 받는 동안 목록이 빈다.
      act(() => {
        queryClient.setQueryData(getDeparturesQueryKey({ meetingId: "m1" }), [
          ...DEPARTURES,
          {
            locationVoteId: 13,
            participantName: "소락",
            departureLocation: "노원역 4호선",
            departureLat: 37.655,
            departureLng: 127.0613,
          },
        ]);
      });

      // 쿼리가 바뀐 것은 다음 틱에 화면에 알린다.
      await waitFor(() => expect(skeletons("station-chip")).toHaveLength(3));
      expect(naverMapLink()?.getAttribute("href")).toBe(href);
    });

    it("터치 화면이 있는 Mac(컴퓨터용 사이트를 요청한 아이패드)도 아이폰처럼 연다", () => {
      setDevice(MAC, 5);
      renderRoute();

      expect(naverMapLink()?.getAttribute("href")).toMatch(/^nmap:\/\//);
    });

    it("안드로이드는 intent 주소를 열고 앱스토어 보내기는 걸지 않는다", () => {
      setDevice(ANDROID, 5);
      renderRoute();
      const link = naverMapLink();
      if (!link) throw new Error("네이버 지도 버튼이 없다");
      link.addEventListener("click", (event) => event.preventDefault());

      expect(link.getAttribute("href")).toMatch(
        /^intent:\/\/route\/public\?.*#Intent;scheme=nmap;.*;package=com\.nhn\.android\.nmap;end$/,
      );

      fireEvent.click(link);
      expect(startAppStoreFallback).not.toHaveBeenCalled();
    });

    it("컴퓨터에서는 버튼을 숨긴다", () => {
      setDevice(MAC, 0);
      renderRoute();

      // 주소가 없는 a는 link 역할이 아니라서 글로도 찾는다.
      expect(naverMapLink()).toBeNull();
      expect(screen.queryByText("네이버 지도에서 보기")).toBeNull();
      expect(card("대중교통")).toBeTruthy();
    });
  });

  describe("같은 이름의 출발지가 둘이면", () => {
    // 앞에 둔 출발지는 같은 이름의 다른 사람이다. 이름만으로 찾으면 이것을 고른다.
    const SAME_NAME_DEPARTURES: LocationVote[] = [
      {
        locationVoteId: 10,
        participantName: "락이",
        departureLocation: "신촌역 2호선",
        departureLat: 37.5552,
        departureLng: 126.9368,
      },
      ...DEPARTURES,
    ];

    it("경로 응답의 출발지 이름으로 이 사람의 출발지를 고른다", () => {
      renderRoute({ departures: SAME_NAME_DEPARTURES });

      expect(naverMapLink()?.getAttribute("href")).toContain(
        "slat=37.4979&slng=127.0276",
      );
      expect(vi.mocked(fitMapBounds)).toHaveBeenLastCalledWith(
        expect.objectContaining({
          points: [
            expect.anything(),
            { latitude: 37.4979, longitude: 127.0276, above: 39 },
          ],
        }),
      );
    });

    it("경로를 받기 전에는 고르지 않아 사람 핀을 그리지 않고 지도도 맞추지 않는다", () => {
      renderRoute({ departures: SAME_NAME_DEPARTURES, route: "pending" });

      expect(markerTexts()).toEqual(["을지로3가역"]);
      expect(vi.mocked(fitMapBounds)).not.toHaveBeenCalled();
    });
  });

  describe("경로를 받는 동안", () => {
    it("이름과 역 칩은 그대로 두고, 카드 두 장과 버튼 자리는 막대로 둔다", () => {
      renderRoute({ route: "pending" });

      expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
        "락이님의 경로",
      );
      expect(
        screen.getByRole("button", { name: "락이님의 경로 닫기" }),
      ).toBeTruthy();
      expect(
        screen
          .getByRole("button", { name: "을지로3가역" })
          .getAttribute("aria-pressed"),
      ).toBe("true");
      expect(skeletons("station-chip")).toHaveLength(0);

      const cardSkeletons = skeletons("route-info-card");
      expect(cardSkeletons).toHaveLength(2);
      expect(cardSkeletons[0]?.parentElement?.className).toContain(
        "grid-cols-2",
      );
      expect(screen.queryByRole("button", { name: /^대중교통/ })).toBeNull();

      expect(skeletons("naver-map-button")).toHaveLength(1);
      expect(naverMapLink()).toBeNull();
      expect(screen.queryByText("경로 정보를 찾지 못했어요")).toBeNull();
    });

    it("막대는 화면 읽기 기능에 읽히지 않는다", () => {
      renderRoute({ route: "pending", hasParticipants: false });

      for (const name of ["route-info-card", "naver-map-button"]) {
        for (const element of skeletons(name)) {
          expect(element.closest("[aria-hidden='true']")).not.toBeNull();
        }
      }
      const title = document.querySelector(".textStyle_title1");
      expect(title?.getAttribute("aria-hidden")).toBe("true");
    });

    it("사람 핀을 먼저 그리고, 고른 역과 출발지로 지도를 맞춘다", () => {
      renderRoute({ route: "pending" });

      expect(markerTexts()).toEqual(["을지로3가역", "락이"]);
      expect(vi.mocked(fitMapBounds)).toHaveBeenLastCalledWith(
        expect.objectContaining({
          points: [
            { latitude: 37.5663, longitude: 126.9918, above: 91 },
            { latitude: 37.4979, longitude: 127.0276, above: 39 },
          ],
        }),
      );
    });

    it("컴퓨터에서는 버튼 자리 막대를 두지 않는다", () => {
      setDevice(MAC, 0);
      renderRoute({ route: "pending" });

      expect(skeletons("naver-map-button")).toHaveLength(0);
      expect(skeletons("route-info-card")).toHaveLength(2);
    });

    it("참여자 목록도 받기 전이면 제목을 막대로 두고, 닫기 버튼은 이름 없이 읽는다", () => {
      renderRoute({ route: "pending", hasParticipants: false });

      expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
      expect(screen.getByRole("button", { name: "경로 닫기" })).toBeTruthy();
      // 이름을 모르면 출발지도 찾지 못해 사람 핀을 그리지 않고, 역 하나로는 지도를 맞추지 않는다.
      expect(markerTexts()).toEqual(["을지로3가역"]);
      expect(vi.mocked(fitMapBounds)).not.toHaveBeenCalled();
    });

    it("추천 결과도 받기 전이면 역 칩 자리에 막대 셋을 두고, 사람 핀만으로는 지도를 맞추지 않는다", () => {
      renderRoute({ route: "pending", hasRecommendations: false });

      expect(skeletons("station-chip")).toHaveLength(3);
      expect(screen.queryByRole("button", { name: "을지로3가역" })).toBeNull();
      expect(markerTexts()).toEqual(["락이"]);
      expect(vi.mocked(fitMapBounds)).not.toHaveBeenCalled();
    });

    it("추천 결과를 받지 못하면 역 칩 막대를 거둔다", async () => {
      vi.mocked(getMidpointRecommendations).mockRejectedValueOnce(
        new AxiosError("잘못된 요청", "ERR_BAD_REQUEST", undefined, undefined, {
          status: 400,
          data: { code: "E400" },
        } as AxiosResponse),
      );
      renderRoute({ route: "pending", hasRecommendations: false });

      expect(skeletons("station-chip")).toHaveLength(3);
      await waitFor(() => expect(skeletons("station-chip")).toHaveLength(0));
    });

    it("경로가 오면 막대 자리에 카드와 네이버 지도 버튼이 들어온다", async () => {
      let resolveRoute: (route: PersonalRouteResponse) => void = () =>
        undefined;
      vi.mocked(getPersonalRoute).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRoute = (route) =>
              resolve({ data: { data: route } } as Awaited<
                ReturnType<typeof getPersonalRoute>
              >);
          }),
      );
      renderRoute({ route: "pending" });
      expect(skeletons("route-info-card")).toHaveLength(2);

      act(() => resolveRoute(personalRoute()));

      // 쿼리 결과는 다음 틱에 화면에 알린다.
      await waitFor(() => expect(skeletons("route-info-card")).toHaveLength(0));
      expect(skeletons("naver-map-button")).toHaveLength(0);
      expect(card("대중교통").getAttribute("aria-pressed")).toBe("true");
      expect(naverMapLink()).not.toBeNull();
    });
  });

  it("경로를 찾지 못하면 실패 화면을 보여 주고 네이버 지도 버튼은 없다", () => {
    renderRoute({ route: null });

    expect(screen.getByText("경로 정보를 찾지 못했어요")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "중간지점 결과로 돌아가기" }),
    ).toBeTruthy();
    expect(naverMapLink()).toBeNull();
  });

  it("실패 화면에서도 고른 역과 이 사람의 출발지를 지도에 그린다", () => {
    renderRoute({ route: null });

    expect(markerTexts()).toEqual(["을지로3가역", "락이"]);
    expect(vi.mocked(fitMapBounds)).toHaveBeenCalled();
  });

  it("대중교통과 자동차 경로가 모두 없으면 실패 화면을 보여 준다", () => {
    renderRoute({
      route: personalRoute({ transit: undefined, driving: undefined }),
    });

    expect(screen.getByText("경로 정보를 찾지 못했어요")).toBeTruthy();
    expect(naverMapLink()).toBeNull();
  });
});
