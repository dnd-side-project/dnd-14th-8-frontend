// 추천역 화면의 참여자 카드는 출발지를 시/구/동으로 줄여 보여 준다.
// 검색에서 고른 이름이나 도로명 주소는 길어 카드에서 잘리고, 소요 시간을 비교하는 데 번지까지는 필요 없다.
// 출발지 관리 화면은 고른 그대로 보여 주므로 이 함수를 쓰지 않는다.

interface KakaoRegionAddress {
  region_1depth_name: string;
  region_2depth_name: string;
  region_3depth_name: string;
}

interface KakaoGeocoderResult {
  address: KakaoRegionAddress | null;
}

interface KakaoServices {
  Geocoder: new () => {
    coord2Address: (
      lng: number,
      lat: number,
      callback: (result: KakaoGeocoderResult[], status: string) => void,
    ) => void;
  };
  Status: { OK: string };
}

function getKakaoServices() {
  return (window.kakao as { maps?: { services?: KakaoServices } } | undefined)
    ?.maps?.services;
}

// 카카오 SDK는 응답이 오지 않으면 콜백을 부르지 않는다. 이 시간이 지나면 못 찾은 것으로 본다.
export const FIND_REGION_TIMEOUT_MS = 10_000;

const SEJONG = "세종특별자치시";

/**
 * 카카오 coord2Address의 지번 주소 단계를 "시도 시군구 동"으로 잇는다.
 * - 시도는 카카오가 준 줄인 이름("서울", "경기")을 그대로 쓴다. 같은 이름의 구(서울 중구, 부산 중구)가 있어 늘 붙인다.
 * - 동은 법정동이다. 검색 결과의 지번 주소와 같은 이름이다.
 * - 구가 없는 시는 세 단계("경기 광명시 광명동"), 구가 있는 시는 네 단계("경기 수원시 팔달구 매산로1가")다.
 * - 세종은 카카오가 "세종특별자치시 세종시 보람동"으로 줘서 "세종 보람동"으로 줄인다.
 */
export function formatRegion({
  region_1depth_name,
  region_2depth_name,
  region_3depth_name,
}: KakaoRegionAddress): string | null {
  const parts =
    region_1depth_name === SEJONG
      ? ["세종", region_3depth_name]
      : [region_1depth_name, region_2depth_name, region_3depth_name];

  const region = parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");

  return region || null;
}

// 좌표로 시/구/동을 찾는다. 못 찾거나 시간이 지나면 null이고, SDK가 없으면 reject한다.
export function findRegionByCoords(
  lat: number,
  lng: number,
): Promise<string | null> {
  const services = getKakaoServices();

  if (!services) {
    return Promise.reject(new Error("KAKAO_SERVICES_UNAVAILABLE"));
  }

  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), FIND_REGION_TIMEOUT_MS);

    new services.Geocoder().coord2Address(lng, lat, (result, status) => {
      clearTimeout(timer);

      const address = status === services.Status.OK ? result[0]?.address : null;
      resolve(address ? formatRegion(address) : null);
    });
  });
}
