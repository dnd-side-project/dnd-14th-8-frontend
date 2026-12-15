/**
 * 공유 메시지의 설명. 받는 사람은 공유한 화면의 주소로 들어가 그 단계의 초대 화면을 보므로,
 * 초대 화면(meeting-join-invite)과 같은 기준인 주소의 "location"으로 단계를 나눈다(#300).
 */
function getShareDescription(requestUrl: string): string {
  return new URL(requestUrl).pathname.includes("location")
    ? "각자 얼마나 걸리는지 한눈에 보고 모임 장소를 정해요"
    : "누가 언제 되는지 한눈에 보고 모임 시간을 정해요";
}

export function shareKakao(requestUrl: string): boolean {
  if (!window.Kakao?.Share?.sendDefault) {
    return false;
  }

  try {
    window.Kakao.Share.sendDefault({
      objectType: "feed",
      content: {
        title: "즐겁고 효율적인 모임 준비 할 사람, 여기 모여락!",
        description: getShareDescription(requestUrl),
        imageUrl: "https://moyeorak.site/images/kakao-share.png",
        link: { mobileWebUrl: requestUrl, webUrl: requestUrl },
      },
      buttons: [
        {
          title: "웹으로 보기",
          link: { mobileWebUrl: requestUrl, webUrl: requestUrl },
        },
      ],
    });
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}
