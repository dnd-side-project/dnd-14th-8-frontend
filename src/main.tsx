import "@/index.css";
import { registerSW } from "virtual:pwa-register";
import { createRoot, hydrateRoot } from "react-dom/client";
import { App } from "@/app";
import { ReactRouterProvider } from "@/shared/providers/react-router-provider";
import { openUpdatePrompt } from "@/shared/providers/update-prompt-provider";
import { createUpdateNotifier } from "@/shared/utils/service-worker-update";

const updateNotifier = createUpdateNotifier({
  showPrompt: openUpdatePrompt,
  updateSW: (reloadPage) => {
    void updateSW(reloadPage);
  },
});

const updateSW = registerSW({
  onNeedRefresh() {
    updateNotifier.notify();
  },
});

// 렌더마다 새 함수가 되면 구독 이펙트가 매번 다시 돈다.
const handleInstallPromptVisibility = (isVisible: boolean) => {
  updateNotifier.setBlocked(isVisible);
};

const rootElement = document.getElementById("root");
if (rootElement) {
  const app = (
    <App
      Router={ReactRouterProvider}
      onRefresh={updateNotifier.applyUpdate}
      onInstallPromptVisibilityChange={handleInstallPromptVisibility}
    />
  );

  // "/"는 빌드할 때 랜딩을 미리 그려 둔 landing.html을 받는다. React 문서는 빌드 때 그린 HTML에
  // hydrateRoot를 쓰라고 한다. createRoot는 그 HTML을 지우고 새로 그린다. 다른 화면은 #root가
  // 빈 HTML을 받으므로 createRoot로 그린다(#295).
  if (rootElement.hasChildNodes()) {
    hydrateRoot(rootElement, app);
  } else {
    createRoot(rootElement).render(app);
  }
}
