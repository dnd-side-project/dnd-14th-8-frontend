import { type ComponentType, type PropsWithChildren, StrictMode } from "react";
import { CustomRoutes } from "@/routes";
import { BackendConnectionProvider } from "@/shared/providers/backend-connection-provider";
import { InstallPromptProvider } from "@/shared/providers/install-prompt-provider";
import { ShareSheetProvider } from "@/shared/providers/share-sheet-provider";
import { TanstackQueryProvider } from "@/shared/providers/tanstack-query-provider";
import { ToastProvider } from "@/shared/providers/toast-provider";
import { UpdatePromptProvider } from "@/shared/providers/update-prompt-provider";

interface AppProps {
  /**
   * main.tsx는 BrowserRouter를, 빌드할 때 랜딩을 미리 그리는 src/prerender/landing.tsx는 "/"의
   * StaticRouter를 넘긴다. 브라우저가 미리 그린 HTML을 지우지 않고 hydrateRoot로 이벤트만
   * 붙이려면 두 곳이 같은 트리를 그려야 한다(#295).
   */
  Router: ComponentType<PropsWithChildren>;
  /** 새 버전 안내에서 "새로고침"을 고르면 부른다. */
  onRefresh: () => void;
  /** 홈 화면 추가 안내가 화면을 차지하는 동안 알린다. */
  onInstallPromptVisibilityChange?: (isVisible: boolean) => void;
}

export function App({
  Router,
  onRefresh,
  onInstallPromptVisibilityChange,
}: AppProps) {
  return (
    <StrictMode>
      <BackendConnectionProvider>
        <TanstackQueryProvider>
          <Router>
            <ToastProvider>
              <UpdatePromptProvider onRefresh={onRefresh}>
                <ShareSheetProvider>
                  <InstallPromptProvider
                    onVisibilityChange={onInstallPromptVisibilityChange}
                  >
                    <CustomRoutes />
                  </InstallPromptProvider>
                </ShareSheetProvider>
              </UpdatePromptProvider>
            </ToastProvider>
          </Router>
        </TanstackQueryProvider>
      </BackendConnectionProvider>
    </StrictMode>
  );
}
