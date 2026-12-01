import { PnpmConfigPlugin } from "rolldown-pnpm-config";
import { defineConfig } from "tsdown";

export default defineConfig({
	entry: ["src/index.ts", "src/pnpmfile.ts"],
	plugins: [
		PnpmConfigPlugin({
			name: "@example/tsdown",
			catalogs: {
				effect: {
					packages: {
						"@effect/ai-anthropic": {
							dependency: "^4.0.0-beta.98",
							peer: { value: "^4.0.0-beta.98", strategy: "lock" },
						},
					},
				},
			},
		}),
	],
	// Only prod builds rewrite package.json exports; dev builds (e2e suite,
	// prepare hook) would otherwise flip the committed dist/prod paths to dist/dev.
	exports: process.env.NODE_ENV === "production",
	sourcemap: process.env.NODE_ENV === "development" || false,
	dts: {
		neverBundle: true,
		// TypeScript 7.0.x ships neither the classic tsc API nor the tsgo declaration
		// emit API that rolldown-plugin-dts >=0.29 probes for, so pick Oxc explicitly.
		generator: "oxc",
	},
});
