import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react-swc";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import svgr from "vite-plugin-svgr";
import { prerenderLanding } from "./plugins/prerender-landing.ts";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    svgr(),
    prerenderLanding(),
    VitePWA({
      // 갱신 시점을 사용자가 고르도록 토스트로 알린다. main.tsx에서 직접
      // 등록하므로 자동 주입 스크립트는 끈다.
      registerType: "prompt",
      injectRegister: null,
      includeAssets: ["favicon.ico", "favicon.svg", "favicon-180.png"],
      manifest: {
        name: "모여락 | 모임 일정·장소 조율",
        short_name: "모여락",
        description: "모임 일정과 장소를 쉽고 빠르게 정하는 모여락",
        lang: "ko",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#fefefe",
        theme_color: "#4181ff",
        icons: [
          {
            src: "/favicon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/favicon-512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "/favicon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        // 설치 조건을 채우는 앱 셸과 랜딩 카드 이미지 두 장만 precache 한다. 카드 이미지는 HTTP 캐시가
        // 만료되거나 Safari가 새로고침마다 다시 받는 동안 카드가 비어 보여서 넣었다.
        // 글꼴 조각(woff2 92개, 모두 2.8MB)과 OG 공유 이미지는 첫 방문 트래픽만 키우고 앱 구동에
        // 필수는 아니라 HTTP 캐시에 맡긴다. 글꼴은 브라우저가 화면에 나온 글자가 든 조각만 골라 받는다.
        globPatterns: ["**/*.{css,html,js}", "assets/landing-*.webp"],
        // index.html은 Pages가 /index.html을 /로 보내 landing.html 내용이 저장되므로 빼고,
        // 같은 내용의 app.html을 다른 화면용으로 쓴다(plugins/prerender-landing.ts).
        globIgnores: ["**/node_modules/**/*", "images/**", "index.html"],
        // "/"로 끝나는 주소는 랜딩을 미리 그려 둔 landing.html로 찾고, 다른 화면은 app.html을 받는다.
        directoryIndex: "landing.html",
        navigateFallback: "app.html",
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    watch: {
      ignored: [
        "**/.direnv/**",
        "**/.git/**",
        "**/.storybook/**",
        "**/dist/**",
        "**/node_modules/**",
      ],
    },
  },
});
