export function shareKakao(requestUrl: string): boolean {
  if (!window.Kakao?.Share?.sendDefault) {
    return false;
  }

  try {
    window.Kakao.Share.sendDefault({
      objectType: "feed",
      content: {
        title: "즐겁고 효율적인 모임 준비 할 사람, 여기 모여락!",
        description:
          "참여자의 일정을 맞추고 중간지점까지 한 번에 찾을 수 있어요",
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
