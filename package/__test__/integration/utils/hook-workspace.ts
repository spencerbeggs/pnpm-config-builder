import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Effect } from "effect";
import type { PluginConfig } from "../../../src/define-plugin.js";
import { freeze } from "../../../src/plugin/freeze.js";
import { emitPnpmfileModule } from "../../../src/plugin/serialize.js";

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
/** The built zero-dependency runtime, the file consumers' pnpmfile imports. */
export const builtRuntime = join(pkgRoot, "dist", "prod", "npm", "pkg", "runtime.js");

/** Write a `file:` package (a folder with a package.json) under `root`. */
export function writeLocalPackage(root: string, dir: string, name: string, version: string): void {
	mkdirSync(join(root, dir), { recursive: true });
	writeFileSync(join(root, dir, "package.json"), JSON.stringify({ name, version }));
}

export interface HookWorkspace {
	readonly root: string;
	readonly lockfile: () => string;
	readonly install: () => { status: number | null; output: string };
}

/**
 * Build a throwaway pnpm workspace outside the repo whose `.pnpmfile.mjs` is the plugin's
 * real emitted pnpmfile source (`emitPnpmfileModule` over `freeze`), with its runtime
 * import pointed at the built runtime by absolute file URL.
 */
export async function createHookWorkspace(
	config: PluginConfig,
	manifest: Record<string, unknown>,
	pnpmVersion: string,
): Promise<HookWorkspace> {
	const root = mkdtempSync(join(tmpdir(), "rpc-hook-ws-"));
	const frozen = await Effect.runPromise(freeze(config));
	const source = emitPnpmfileModule(frozen.base, frozen.manifest, frozen.name).replace(
		"rolldown-pnpm-config/runtime",
		pathToFileURL(builtRuntime).href,
	);
	writeFileSync(join(root, ".pnpmfile.mjs"), source);
	writeFileSync(join(root, "pnpm-workspace.yaml"), "packages: []\n");
	writeFileSync(
		join(root, "package.json"),
		JSON.stringify({
			name: "consumer",
			version: "1.0.0",
			private: true,
			packageManager: `pnpm@${pnpmVersion}`,
			...manifest,
		}),
	);
	return {
		root,
		lockfile: () => readFileSync(join(root, "pnpm-lock.yaml"), "utf8"),
		install: () => {
			// An empty NODE_OPTIONS: the repo's `--import=tsx` would leak into child pnpm processes.
			const r = spawnSync("pnpm", ["install", "--lockfile-only", "--ignore-scripts"], {
				cwd: root,
				encoding: "utf8",
				env: { ...process.env, NODE_OPTIONS: "", CI: "true" },
			});
			return { status: r.status, output: `${r.stdout}${r.stderr}` };
		},
	};
}
