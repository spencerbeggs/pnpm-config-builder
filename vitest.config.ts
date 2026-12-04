import { AgentPlugin } from "@vitest-agent/plugin";
import type { TestProjectInlineConfiguration } from "vitest/config";
import { configDefaults, defineConfig } from "vitest/config";

/**
 * One Vitest project per workspace package that has tests. A new package's tests are collected only once it is
 * listed here.
 */
const project = (name: string, dir: string): TestProjectInlineConfiguration => ({
	extends: true,
	test: {
		name,
		environment: "node",
		include: [`${dir}/__test__/**/*.{test,spec}.{ts,tsx,js,jsx}`],
		exclude: [...configDefaults.exclude, `${dir}/__test__/**/{fixtures,snapshots,utils}/**`],
	},
});

export default defineConfig({
	plugins: [
		AgentPlugin({
			console: {
				human: "stream",
				agent: "agent",
			},
			coverageTargets: { lines: 70, functions: 70, statements: 70, branches: 65 },
		}),
	],
	test: {
		projects: [
			project("rolldown-pnpm-config", "package"),
			project("@example/effected", "examples/effected"),
			project("@example/rolldown", "examples/rolldown"),
		],
		tags: [...AgentPlugin.TAGS],
		pool: "forks",
		globalSetup: ["vitest.setup.ts"],
		coverage: {
			provider: "v8",
			thresholds: { lines: 50, functions: 50, statements: 50, branches: 50 },
		},
	},
});
