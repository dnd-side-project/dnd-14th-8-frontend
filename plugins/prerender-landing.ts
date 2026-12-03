import { writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import react from "@vitejs/plugin-react-swc";
import { build, type Plugin, type ResolvedConfig } from "vite";
import svgr from "vite-plugin-svgr";

const EMPTY_ROOT = '<div id="root"></div>';
const RENDER_ENTRY = "src/prerender/landing.tsx";

// 빌드 결과에 HTML 두 개를 더한다. index.html은 그대로 둔다.
// - landing.html: #root 안에 랜딩 첫 화면을 미리 그려 넣어, 외부 SDK를 받는 동안에도 화면을
//   그릴 수 있게 한다. 카드 이미지는 <head> 맨 앞에서 preload해 React가 그리기 전에 요청한다.
// - app.html: index.html과 같은 빈 HTML이다. 서비스 워커가 랜딩 말고 다른 화면에 내준다.
//   index.html을 미리 받으면 Pages가 /index.html을 /로 보내고 /는 landing.html을 내주므로,
//   index.html이라는 이름으로 랜딩이 저장된다. 그래서 /를 거치지 않는 이름을 따로 둔다.
// 서비스 워커는 closeBundle에서 dist를 훑어 프리캐시 목록을 만들므로, 그보다 앞인 writeBundle에서 쓴다.
export function prerenderLanding(): Plugin {
  let config: ResolvedConfig;

  return {
    name: "moyeorak:prerender-landing",
    apply: (_, env) => env.command === "build" && !env.isSsrBuild,
    configResolved(resolved) {
      config = resolved;
    },
    async writeBundle(outputOptions, bundle) {
      const indexAsset = bundle["index.html"];
      if (indexAsset?.type !== "asset") {
        throw new Error("빌드 결과에서 index.html을 찾지 못했다.");
      }
      const indexHtml = String(indexAsset.source);
      if (!indexHtml.includes(EMPTY_ROOT)) {
        throw new Error(`index.html에서 ${EMPTY_ROOT}를 찾지 못했다.`);
      }

      const markup = await renderLanding(config);
      const imageUrls = [...markup.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)].map(
        (match) => match[1],
      );
      if (imageUrls.length === 0) {
        throw new Error("프리렌더한 랜딩에 이미지가 없다.");
      }
      // 서버 렌더 빌드와 앱 빌드가 이미지 파일 이름을 같게 만들었는지 확인한다.
      for (const url of imageUrls) {
        if (!bundle[url.replace(/^\//, "")]) {
          throw new Error(`프리렌더한 이미지 ${url}가 빌드 결과에 없다.`);
        }
      }

      const preloadLinks = imageUrls
        .map((url) => `<link rel="preload" as="image" href="${url}" />`)
        .join("\n    ");
      const landingHtml = indexHtml
        .replace("<head>", `<head>\n    ${preloadLinks}`)
        .replace(EMPTY_ROOT, `<div id="root">${markup}</div>`);

      const outDir =
        outputOptions.dir ?? path.resolve(config.root, config.build.outDir);
      await writeFile(path.join(outDir, "landing.html"), landingHtml);
      await writeFile(path.join(outDir, "app.html"), indexHtml);
    },
  };
}

// 랜딩 컴포넌트를 Node에서 실행할 수 있게 서버 렌더용으로 따로 빌드한 뒤 불러온다.
// 이미지 import는 앱 빌드와 같은 규칙으로 /assets/이름-해시.webp 주소가 된다.
async function renderLanding(config: ResolvedConfig): Promise<string> {
  // node_modules 아래에 두어야 빌드 결과가 react 같은 패키지를 찾을 수 있다.
  const outDir = path.join(
    config.root,
    "node_modules/.cache/prerender-landing",
  );

  await build({
    configFile: false,
    root: config.root,
    mode: config.mode,
    logLevel: "warn",
    publicDir: false,
    resolve: { alias: { "@": path.join(config.root, "src") } },
    plugins: [react(), svgr()],
    build: {
      ssr: RENDER_ENTRY,
      outDir,
      emptyOutDir: true,
      rollupOptions: { output: { entryFileNames: "landing.mjs" } },
    },
  });

  const entryUrl = pathToFileURL(path.join(outDir, "landing.mjs")).href;
  const { renderLandingHtml } = (await import(
    `${entryUrl}?t=${Date.now()}`
  )) as {
    renderLandingHtml: () => string;
  };
  return renderLandingHtml();
}
