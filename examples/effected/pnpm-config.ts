import { PnpmConfigPlugin } from "rolldown-pnpm-config";

/**
 * The rolldown plugin `effected package build` loads from `effected.toml`'s
 * `plugins` list: a module whose default export is the plugin. The annotation
 * names the plugin's type without importing rolldown, which this example does
 * not depend on.
 */
const plugin: ReturnType<typeof PnpmConfigPlugin> = PnpmConfigPlugin({
	name: "@example/effected",
	catalogs: {
		effect: {
			packages: {
				"@effect/ai-anthropic": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/ai-openai": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/ai-openai-compat": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/ai-openrouter": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/atom-react": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/atom-solid": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/atom-vue": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/openapi-generator": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/opentelemetry": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/platform-browser": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/platform-bun": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/platform-node": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/platform-node-shared": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/sql-clickhouse": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/sql-d1": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/sql-libsql": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/sql-mssql": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/sql-mysql2": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/sql-pg": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/sql-pglite": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/sql-sqlite-bun": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/sql-sqlite-do": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/sql-sqlite-node": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/sql-sqlite-react-native": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/sql-sqlite-wasm": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/vitest": {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
				"@effect/tsgo": {
					dependency: "0.24.1",
					peer: { value: "0.24.1", strategy: "lock" },
				},
				effect: {
					dependency: "^4.0.0-beta.98",
					peer: { value: "^4.0.0-beta.98", strategy: "lock" },
				},
			},
		},
		effect3: {
			packages: {
				"@effect/ai": {
					dependency: "^0.36.0",
					peer: { value: "^0.36.0", strategy: "interop" },
				},
				"@effect/ai-amazon-bedrock": {
					dependency: "^0.16.1",
					peer: { value: "^0.16.1", strategy: "interop" },
				},
				"@effect/ai-anthropic": {
					dependency: "^0.26.0",
					peer: { value: "^0.26.0", strategy: "interop" },
				},
				"@effect/ai-google": {
					dependency: "^0.15.0",
					peer: { value: "^0.15.0", strategy: "interop" },
				},
				"@effect/ai-openai": {
					dependency: "^0.40.1",
					peer: { value: "^0.40.1", strategy: "interop" },
				},
				"@effect/cli": {
					dependency: "^0.75.2",
					peer: { value: "^0.75.2", strategy: "interop" },
				},
				"@effect/cluster": {
					dependency: "^0.59.0",
					peer: { value: "^0.59.0", strategy: "interop" },
				},
				"@effect/experimental": {
					dependency: "^0.60.0",
					peer: { value: "^0.60.0", strategy: "interop" },
				},
				"@effect/language-service": {
					dependency: "^0.86.6",
					peer: { value: "^0.86.6", strategy: "interop" },
				},
				"@effect/opentelemetry": {
					dependency: "^0.63.0",
					peer: { value: "^0.63.0", strategy: "interop" },
				},
				"@effect/platform": {
					dependency: "^0.96.2",
					peer: { value: "^0.96.0", strategy: "interop" },
				},
				"@effect/platform-browser": {
					dependency: "^0.76.0",
					peer: { value: "^0.76.0", strategy: "interop" },
				},
				"@effect/platform-bun": {
					dependency: "^0.90.0",
					peer: { value: "^0.90.0", strategy: "interop" },
				},
				"@effect/platform-node": {
					dependency: "^0.107.0",
					peer: { value: "^0.107.0", strategy: "interop" },
				},
				"@effect/platform-node-shared": {
					dependency: "^0.60.0",
					peer: { value: "^0.60.0", strategy: "interop" },
				},
				"@effect/printer": {
					dependency: "^0.49.0",
					peer: { value: "^0.49.0", strategy: "interop" },
				},
				"@effect/printer-ansi": {
					dependency: "^0.49.0",
					peer: { value: "^0.49.0", strategy: "interop" },
				},
				"@effect/rpc": {
					dependency: "^0.75.1",
					peer: { value: "^0.75.1", strategy: "interop" },
				},
				"@effect/sql": {
					dependency: "^0.51.1",
					peer: { value: "^0.51.0", strategy: "interop" },
				},
				"@effect/sql-clickhouse": {
					dependency: "^0.49.0",
					peer: { value: "^0.49.0", strategy: "interop" },
				},
				"@effect/sql-d1": {
					dependency: "^0.49.0",
					peer: { value: "^0.49.0", strategy: "interop" },
				},
				"@effect/sql-drizzle": {
					dependency: "^0.50.0",
					peer: { value: "^0.50.0", strategy: "interop" },
				},
				"@effect/sql-kysely": {
					dependency: "^0.47.0",
					peer: { value: "^0.47.0", strategy: "interop" },
				},
				"@effect/sql-libsql": {
					dependency: "^0.41.0",
					peer: { value: "^0.41.0", strategy: "interop" },
				},
				"@effect/sql-mssql": {
					dependency: "^0.52.0",
					peer: { value: "^0.52.0", strategy: "interop" },
				},
				"@effect/sql-mysql2": {
					dependency: "^0.52.0",
					peer: { value: "^0.52.0", strategy: "interop" },
				},
				"@effect/sql-pg": {
					dependency: "^0.52.1",
					peer: { value: "^0.52.1", strategy: "interop" },
				},
				"@effect/sql-sqlite-bun": {
					dependency: "^0.52.0",
					peer: { value: "^0.52.0", strategy: "interop" },
				},
				"@effect/sql-sqlite-do": {
					dependency: "^0.29.0",
					peer: { value: "^0.29.0", strategy: "interop" },
				},
				"@effect/sql-sqlite-node": {
					dependency: "^0.52.0",
					peer: { value: "^0.52.0", strategy: "interop" },
				},
				"@effect/sql-sqlite-react-native": {
					dependency: "^0.54.0",
					peer: { value: "^0.54.0", strategy: "interop" },
				},
				"@effect/sql-sqlite-wasm": {
					dependency: "^0.52.0",
					peer: { value: "^0.52.0", strategy: "interop" },
				},
				"@effect/typeclass": {
					dependency: "^0.40.0",
					peer: { value: "^0.40.0", strategy: "interop" },
				},
				"@effect/vitest": {
					dependency: "^0.29.0",
					peer: { value: "^0.29.0", strategy: "interop" },
				},
				"@effect/workflow": {
					dependency: "^0.18.2",
					peer: { value: "^0.18.2", strategy: "interop" },
				},
				effect: {
					dependency: "^3.21.4",
					peer: { value: "^3.21.0", strategy: "interop" },
				},
			},
		},
	},
	overrides: {
		"tar@<6.2.1": ">=6.2.1",
	},
	publicHoistPattern: ["@types/*"],
	allowBuilds: {
		esbuild: true,
	},
	strictDepBuilds: true,
	minimumReleaseAge: {
		value: 1440,
		enforcement: "warn",
	},
	peerDependencyRules: {
		allowedVersionsFromCatalogs: {
			catalog: "effect", // which catalog supplies the satellites
			peer: "effect", // the peer each rule targets
			prefix: null,
		},
	},
});

export default plugin;
