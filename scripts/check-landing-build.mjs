// 빌드 결과에서 랜딩 프리렌더, preload, 프리캐시가 모두 들어갔는지 확인한다.
// 이미지 이름이나 경로가 틀려도 화면은 지금처럼 그려져서 눈으로는 찾기 어렵다.
// 실행: pnpm build 마지막 단계(node scripts/check-landing-build.mjs)
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const dist = path.resolve("dist");
const read = (file) => readFileSync(path.join(dist, file), "utf8");
const failures = [];
const expect = (ok, message) => {
  if (!ok) failures.push(message);
};

const landing = read("landing.html");
const index = read("index.html");
const app = read("app.html");
const sw = read("sw.js");
const redirects = read("_redirects");
// injectManifest가 src/sw.ts의 self.__WB_MANIFEST 자리에 넣은 프리캐시 목록
const precached = [...sw.matchAll(/"url":"([^"]+)"/g)].map((m) => m[1]);

const root =
  landing.match(/<div id="root">([\s\S]*?)<\/div>\s*<script/)?.[1] ?? "";
// 앱 전체 트리를 그리므로 <main>은 #root 안쪽 깊이 있다(src/prerender/landing.tsx).
expect(root.includes("<main"), "landing.html의 #root에 랜딩(<main>)이 없다.");
for (const text of ["일정 조율하기", "중간 장소 찾기"]) {
  expect(root.includes(text), `landing.html에 "${text}"가 없다.`);
}

const images = [...root.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
const preloads = [
  ...landing.matchAll(/<link rel="preload" as="image" href="([^"]+)"/g),
].map((m) => m[1]);
expect(
  images.length === 2,
  `카드 이미지가 2장이 아니라 ${images.length}장이다.`,
);
expect(
  JSON.stringify([...preloads].sort()) === JSON.stringify([...images].sort()),
  `preload(${preloads.join(", ")})와 카드 이미지(${images.join(", ")})가 다르다.`,
);
expect(
  landing.indexOf('rel="preload" as="image"') < landing.indexOf("<meta"),
  "preload가 <head> 맨 앞에 있지 않다.",
);
for (const url of images) {
  expect(existsSync(path.join(dist, url)), `${url} 파일이 dist에 없다.`);
  expect(
    precached.includes(url.replace(/^\//, "")),
    `sw.js 프리캐시 목록에 ${url}가 없다.`,
  );
}

expect(
  index.includes('<div id="root"></div>'),
  "index.html의 #root가 비어 있지 않다.",
);
expect(
  !index.includes('rel="preload" as="image"'),
  "index.html에 이미지 preload가 들어갔다.",
);
for (const file of ["landing.html", "app.html"]) {
  expect(precached.includes(file), `sw.js 프리캐시 목록에 ${file}이 없다.`);
}
expect(app === index, "app.html이 index.html과 다르다.");
// /index.html은 Pages가 /로 보내 landing.html 내용을 받으므로 미리 받으면 안 된다.
expect(
  !precached.includes("index.html"),
  "sw.js 프리캐시 목록에 index.html이 들어갔다.",
);
// src/sw.ts의 두 NavigationRoute. 함수 이름은 압축되므로 인자 모양으로 찾는다.
expect(
  sw.includes('("landing.html"),{allowlist:[/^\\/(?:\\?.*)?$/]}'),
  'sw.js가 "/"에 landing.html을 내주지 않는다.',
);
expect(
  sw.includes('("app.html"),{denylist:[/^\\/api\\//]}'),
  "sw.js가 다른 화면에 app.html을 내주지 않는다.",
);
expect(
  /^\/ \/landing 200$/m.test(redirects),
  '_redirects에 "/ /landing 200"이 없다.',
);

if (failures.length > 0) {
  console.error(`랜딩 빌드 검사 실패 ${failures.length}건`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`랜딩 빌드 검사 통과 (카드 이미지 ${images.length}장)`);
