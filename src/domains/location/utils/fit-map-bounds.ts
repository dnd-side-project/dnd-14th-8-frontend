import {
  getMapFit,
  getPinFitPadding,
} from "@/domains/location/utils/map-viewport";
import { panToVisibleCenter } from "@/domains/location/utils/pan-to-visible-center";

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
 * 지도를 맞출 때 좌표 위로 비워 둘 높이(px, getMapFit).
 * 역과 사람은 핀이 그려지는 높이다. 역은 이름표 33 + 꼬리 6 + 모여락 핀 48 + 아래 여백 4(Marker sm), 사람은
 * 이름표 33 + 꼬리 6(TextPin)이다. 장소 핀은 31px이지만 고르면 이름표가 붙은 큰 핀(115px)이 되어, 화면 위에 걸리면
 * 지도를 옮긴다(#271). 115px를 다 비우면 핀이 뭉쳐 보여서, 예전 위 여백인 80px를 비운다.
 */
export const PIN_ABOVE = { station: 91, person: 39, place: 80 } as const;

/** 지도에 담을 좌표와, 그 위로 비워 둘 높이 */
export interface FitPoint {
  latitude: number;
  longitude: number;
  above: number;
}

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
export function fitMapBounds({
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
