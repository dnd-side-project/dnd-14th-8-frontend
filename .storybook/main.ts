import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: ["../src/**/*.mdx", "../src/**/*.stories.@(js|jsx|mjs|ts|tsx)"],
  addons: [
    "@storybook/addon-essentials",
    "@storybook/addon-onboarding",
    "@chromatic-com/storybook",
    "@storybook/experimental-addon-test",
    "storybook-addon-pseudo-states",
  ],
  framework: {
    name: "@storybook/react-vite",
    options: {},
  },
  // vite.config.ts를 그대로 쓰므로 랜딩 프리렌더 플러그인도 들어온다. Storybook 빌드에는
  // index.html이 없어 그 플러그인이 실패하므로 뺀다(plugins/prerender-landing.ts).
  viteFinal(config) {
    config.plugins = config.plugins
      ?.flat(Number.POSITIVE_INFINITY)
      .filter(
        (plugin) =>
          !(
            plugin &&
            typeof plugin === "object" &&
            "name" in plugin &&
            plugin.name === "moyeorak:prerender-landing"
          ),
      );
    return config;
  },
};
export default config;
