/**
 * @module-tag int
 */
import {
	chmodSync,
	lstatSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	realpathSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { PnpmWorkspaceFile } from "@effected/pnpm";
import { Effect, Exit, Result } from "effect";
import { runExport } from "../../src/cli/commands/export.js";

const parseWorkspace = (source: string): Record<string, unknown> => ({
	...Result.getOrThrow(PnpmWorkspaceFile.parseResult(source)).value,
});

import { plainText } from "./utils/doc.js";
import { provideNodeFs } from "./utils/fs.js";

it.effect("resolves excludeByRepo from the workspace dir's package.json name, not cwd", () =>
	Effect.gen(function* () {
		const dir = mkdtempSync(join(tmpdir(), "rpc-exrepo-"));
		writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "my-mono" }), "utf8");
		const configFile = join(dir, "savvy.build.ts");
		writeFileSync(
			configFile,
			`import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { silk: { packages: { typescript: "^5.9.0" } } },
 publicHoistPattern: { value: ["@types/*", "@x/cli"], excludeByRepo: { "my-mono": ["@x/cli"] } },
});
`,
			"utf8",
		);
		const workspacePath = join(dir, "pnpm-workspace.yaml");
		writeFileSync(workspacePath, "packages:\n  - pkg/*\n", "utf8");
		yield* runExport({ configFile, workspacePath, preview: false });
		const out = parseWorkspace(readFileSync(workspacePath, "utf8")) as Record<string, unknown>;
		// @x/cli dropped for "my-mono"; resolution must come from the temp dir's package.json,
		// NOT the test process cwd (which is the rolldown-pnpm-config repo).
		expect(out.publicHoistPattern).toEqual(["@types/*"]);
	}).pipe(provideNodeFs),
);

it.effect("writes an opted-in exact catalog beside the base catalog, with a family's owner-scoped override", () =>
	Effect.gen(function* () {
		const dir = mkdtempSync(join(tmpdir(), "rpc-exact-"));
		const configFile = join(dir, "savvy.build.ts");
		writeFileSync(
			configFile,
			`import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: {
  effected: {
   exact: true,
   packages: { effect: "4.1.3", "@effected/npm": "^0.34.0" },
   families: [{ name: "effect", members: ["effect"], owners: ["@effected/*"] }],
  },
 },
});
`,
			"utf8",
		);
		const workspacePath = join(dir, "pnpm-workspace.yaml");
		writeFileSync(workspacePath, "packages:\n  - pkg/*\n", "utf8");
		yield* runExport({ configFile, workspacePath, preview: false });
		const out = parseWorkspace(readFileSync(workspacePath, "utf8")) as Record<string, unknown>;
		const catalogs = out.catalogs as Record<string, unknown>;
		expect(catalogs.effected).toEqual({ effect: "4.1.3", "@effected/npm": "^0.34.0" });
		expect(catalogs["effected:exact"]).toEqual({ effect: "4.1.3", "@effected/npm": "0.34.0" });
		expect(out.overrides).toEqual({ "@effected/*>effect": "4.1.3" });
	}).pipe(provideNodeFs),
);

const CONFIG = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 local: { publicHoistPattern: ["@override/*"] },
 catalogs: { silk: { packages: { typescript: "^5.9.0" } } },
 overrides: { "tar@<6.2.1": ">=6.2.1" },
 publicHoistPattern: ["@types/*"],
 strictDepBuilds: true,
});
`;

function setup(workspaceContent?: string): { dir: string; configFile: string; workspacePath: string } {
	const dir = mkdtempSync(join(tmpdir(), "rpc-export-"));
	const configFile = join(dir, "savvy.build.ts");
	writeFileSync(configFile, CONFIG, "utf8");
	const workspacePath = join(dir, "pnpm-workspace.yaml");
	if (workspaceContent !== undefined) writeFileSync(workspacePath, workspaceContent, "utf8");
	return { dir, configFile, workspacePath };
}

describe("runExport atomic write", () => {
	const BEFORE = "packages:\n  - pkg/*\n";
	// Root ignores permission bits, so a permission refusal cannot be observed there.
	const isRoot = process.getuid?.() === 0;

	it.effect("writes through a symlinked target, keeps the link and its mode, and leaves no temp file", () =>
		Effect.gen(function* () {
			const { dir, configFile, workspacePath } = setup();
			const real = join(dir, "real.yaml");
			writeFileSync(real, BEFORE, "utf8");
			chmodSync(real, 0o640);
			symlinkSync(real, workspacePath);
			yield* runExport({ configFile, workspacePath, preview: false });
			expect(lstatSync(workspacePath).isSymbolicLink()).toBe(true);
			expect(realpathSync(workspacePath)).toBe(realpathSync(real));
			expect(readFileSync(real, "utf8")).toContain("publicHoistPattern");
			expect(statSync(real).mode & 0o777).toBe(0o640);
			expect(readdirSync(dir).filter((name) => name.endsWith(".tmp"))).toEqual([]);
		}).pipe(provideNodeFs),
	);

	it.effect.skipIf(isRoot)("refuses a read-only target and leaves it untouched", () =>
		Effect.gen(function* () {
			const { configFile, workspacePath } = setup(BEFORE);
			chmodSync(workspacePath, 0o444);
			const exit = yield* Effect.exit(runExport({ configFile, workspacePath, preview: false }));
			expect(Exit.isFailure(exit)).toBe(true);
			expect(readFileSync(workspacePath, "utf8")).toBe(BEFORE);
		}).pipe(provideNodeFs),
	);

	it.effect.skipIf(isRoot)("fails in a read-only directory even when the file itself is writable", () =>
		Effect.gen(function* () {
			const { dir, configFile, workspacePath } = setup(BEFORE);
			chmodSync(dir, 0o555);
			const exit = yield* Effect.exit(runExport({ configFile, workspacePath, preview: false }));
			chmodSync(dir, 0o755);
			expect(Exit.isFailure(exit)).toBe(true);
			expect(readFileSync(workspacePath, "utf8")).toBe(BEFORE);
		}).pipe(provideNodeFs),
	);
});

describe("runExport", () => {
	it.effect("overlays managed fields, applies local, preserves unknown, drops config-only", () =>
		Effect.gen(function* () {
			const { configFile, workspacePath } = setup(
				'packages:\n  - pkg/*\ncatalogs:\n  tsdown:\n    tsdown: "^2.0.0"\nautoInstallPeers: true\n',
			);
			const res = yield* runExport({ configFile, workspacePath, preview: false });
			const out = parseWorkspace(readFileSync(workspacePath, "utf8")) as Record<string, unknown>;
			expect(res.written).toBe(true);
			expect(out.packages).toEqual(["pkg/*"]); // preserved
			expect(out.autoInstallPeers).toBe(true); // preserved
			expect(out.publicHoistPattern).toEqual(["@override/*"]); // local override applied
			expect(out.overrides).toEqual({ "tar@<6.2.1": ">=6.2.1" });
			expect((out.catalogs as Record<string, unknown>).silk).toEqual({ typescript: "^5.9.0" }); // plugin catalog
			expect((out.catalogs as Record<string, unknown>).tsdown).toEqual({ tsdown: "^2.0.0" }); // local catalog kept
		}).pipe(provideNodeFs),
	);

	it.effect("keeps a hand-added entry of a union field", () =>
		Effect.gen(function* () {
			const dir = mkdtempSync(join(tmpdir(), "rpc-union-"));
			const configFile = join(dir, "savvy.build.ts");
			writeFileSync(
				configFile,
				`import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { silk: { packages: { typescript: "^5.9.0" } } },
 minimumReleaseAgeExclude: ["managed-pkg"],
});
`,
				"utf8",
			);
			const workspacePath = join(dir, "pnpm-workspace.yaml");
			writeFileSync(workspacePath, "packages:\n  - pkg/*\nminimumReleaseAgeExclude:\n  - hand-added\n", "utf8");
			yield* runExport({ configFile, workspacePath, preview: false });
			const out = parseWorkspace(readFileSync(workspacePath, "utf8")) as Record<string, unknown>;
			// the writer sorts list entries, so assert membership, not order
			expect([...(out.minimumReleaseAgeExclude as string[])].sort()).toEqual(["hand-added", "managed-pkg"]);
		}).pipe(provideNodeFs),
	);

	it.effect("keeps a hand-added entry of a map field (#355)", () =>
		Effect.gen(function* () {
			const dir = mkdtempSync(join(tmpdir(), "rpc-map-"));
			const configFile = join(dir, "savvy.build.ts");
			writeFileSync(
				configFile,
				`import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { silk: { packages: { typescript: "^5.9.0" } } },
 allowedDeprecatedVersions: { managed: "1" },
});
`,
				"utf8",
			);
			const workspacePath = join(dir, "pnpm-workspace.yaml");
			writeFileSync(workspacePath, "packages:\n  - pkg/*\nallowedDeprecatedVersions:\n  hand: '2'\n", "utf8");
			const preview = yield* runExport({ configFile, workspacePath, preview: true, full: true });
			const diff = plainText(preview.diff);
			expect(diff).toContain("hand");
			expect(diff).not.toMatch(/^- .*hand/m);
			yield* runExport({ configFile, workspacePath, preview: false });
			const out = parseWorkspace(readFileSync(workspacePath, "utf8"));
			expect(out.allowedDeprecatedVersions).toEqual({ managed: "1", hand: "2" });
		}).pipe(provideNodeFs),
	);

	it.effect("exports a managed bump of a map key the file already holds (Ruling 17)", () =>
		Effect.gen(function* () {
			const dir = mkdtempSync(join(tmpdir(), "rpc-map-bump-"));
			const configFile = join(dir, "savvy.build.ts");
			writeFileSync(
				configFile,
				`import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { silk: { packages: { typescript: "^5.9.0" } } },
 configDependencies: { "@acme/pnpm-config": "2.0.0" },
});
`,
				"utf8",
			);
			const workspacePath = join(dir, "pnpm-workspace.yaml");
			writeFileSync(
				workspacePath,
				"packages:\n  - pkg/*\nconfigDependencies:\n  '@acme/pnpm-config': 1.0.0\n  '@other/cfg': 3.0.0\n",
				"utf8",
			);
			yield* runExport({ configFile, workspacePath, preview: false });
			const out = parseWorkspace(readFileSync(workspacePath, "utf8"));
			expect(out.configDependencies).toEqual({ "@acme/pnpm-config": "2.0.0", "@other/cfg": "3.0.0" });
		}).pipe(provideNodeFs),
	);

	it.effect("never writes local.localPatchesDir into pnpm-workspace.yaml (#354)", () =>
		Effect.gen(function* () {
			const dir = mkdtempSync(join(tmpdir(), "rpc-local-only-"));
			const configFile = join(dir, "savvy.build.ts");
			writeFileSync(
				configFile,
				`import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 local: { localPatchesDir: "patches-src", publicHoistPattern: ["@local/*"] },
 catalogs: { silk: { packages: { typescript: "^5.9.0" } } },
});
`,
				"utf8",
			);
			const workspacePath = join(dir, "pnpm-workspace.yaml");
			writeFileSync(workspacePath, "packages:\n  - pkg/*\n", "utf8");
			const preview = yield* runExport({ configFile, workspacePath, preview: true });
			expect(preview.rendered).not.toContain("localPatchesDir");
			expect(plainText(preview.diff)).not.toContain("localPatchesDir");
			yield* runExport({ configFile, workspacePath, preview: false });
			const out = parseWorkspace(readFileSync(workspacePath, "utf8"));
			expect("localPatchesDir" in out).toBe(false);
			expect(out.publicHoistPattern).toEqual(["@local/*"]); // a real setting still applies
		}).pipe(provideNodeFs),
	);

	it.effect("creates a fresh file when none exists", () =>
		Effect.gen(function* () {
			const { configFile, workspacePath } = setup();
			const res = yield* runExport({ configFile, workspacePath, preview: false });
			expect(res.written).toBe(true);
			const out = parseWorkspace(readFileSync(workspacePath, "utf8")) as Record<string, unknown>;
			expect((out.catalogs as Record<string, unknown>).silk).toEqual({ typescript: "^5.9.0" });
		}).pipe(provideNodeFs),
	);

	it.effect("--dry-run writes nothing", () =>
		Effect.gen(function* () {
			const { configFile, workspacePath } = setup("packages:\n  - pkg/*\n");
			const before = readFileSync(workspacePath, "utf8");
			const res = yield* runExport({ configFile, workspacePath, preview: true });
			expect(res.written).toBe(false);
			expect(res.rendered).toContain("publicHoistPattern");
			expect(readFileSync(workspacePath, "utf8")).toBe(before);
		}).pipe(provideNodeFs),
	);

	it.effect("fails cleanly on a malformed existing pnpm-workspace.yaml", () =>
		Effect.gen(function* () {
			// Tab character mixed with spaces causes a yaml parse error
			const { configFile, workspacePath } = setup("foo:\n  - a\n\t- b\n");
			const exit = yield* Effect.exit(runExport({ configFile, workspacePath, preview: false }));
			expect(Exit.isFailure(exit)).toBe(true);
		}).pipe(provideNodeFs),
	);

	it.effect("--dry-run returns a styled diff with added/unmanaged lines", () =>
		Effect.gen(function* () {
			const { configFile, workspacePath } = setup("packages:\n  - pkg/*\n");
			const res = yield* runExport({ configFile, workspacePath, preview: true, full: true });
			expect(res.written).toBe(false);
			expect(res.diff._tag).toBe("Lines");
			const text = plainText(res.diff);
			// publicHoistPattern comes from local override -> tagged local
			expect(text).toContain("(local)");
			// packages is unmanaged -> tagged unmanaged
			expect(text).toContain("packages");
			expect(text).toContain("(unmanaged)");
		}).pipe(provideNodeFs),
	);

	it.effect("preserves a file: override from the existing workspace on write", () =>
		Effect.gen(function* () {
			const { configFile, workspacePath } = setup(
				'overrides:\n  "rolldown-pnpm-config": "file:/abs/pkg"\n  lodash: "^4.0.0"\npackages:\n  - pkg/*\n',
			);
			const res = yield* runExport({ configFile, workspacePath, preview: false });
			expect(res.written).toBe(true);
			const out = parseWorkspace(readFileSync(workspacePath, "utf8")) as Record<string, unknown>;
			const overrides = out.overrides as Record<string, string>;
			// the local file: link survives the managed-overrides overlay
			expect(overrides["rolldown-pnpm-config"]).toBe("file:/abs/pkg");
			// a managed override is still present
			expect(overrides["tar@<6.2.1"]).toBe(">=6.2.1");
			// a non-protocol pre-existing override is NOT preserved (managed overrides replace)
			expect("lodash" in overrides).toBe(false);
		}).pipe(provideNodeFs),
	);

	it.effect("writes as edits in the file's own style, keeping comments and unchanged lines (#280)", () =>
		Effect.gen(function* () {
			const source = [
				"# hand-maintained",
				"packages:",
				'  - "pkg/*"',
				"catalogs:",
				"  silk:",
				'    "typescript": "^5.8.0" # bumped by export',
				"",
			].join("\n");
			const { configFile, workspacePath } = setup(source);
			yield* runExport({ configFile, workspacePath, preview: false });
			const out = readFileSync(workspacePath, "utf8");
			// Untouched lines keep their bytes; the changed scalar keeps its quotes and comment.
			expect(out.startsWith('# hand-maintained\npackages:\n  - "pkg/*"\ncatalogs:\n  silk:\n')).toBe(true);
			expect(out).toContain('    "typescript": "^5.9.0" # bumped by export\n');
			// Inserted sequences follow the file: indented under their key, double-quoted.
			expect(out).toContain('publicHoistPattern:\n  - "@override/*"\n');
			// A second export over its own output is byte-identical.
			yield* runExport({ configFile, workspacePath, preview: false });
			expect(readFileSync(workspacePath, "utf8")).toBe(out);
		}).pipe(provideNodeFs),
	);
});

describe("runExport default catalog spelling", () => {
	const DEFAULT_CONFIG = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { default: { packages: { typescript: "^5.9.0" } }, silk: { packages: { tsdown: "^1.0.0" } } },
 catalogMode: "strict",
});
`;
	const exportOver = (workspace: string) =>
		Effect.gen(function* () {
			const dir = mkdtempSync(join(tmpdir(), "rpc-default-"));
			const configFile = join(dir, "savvy.build.ts");
			writeFileSync(configFile, DEFAULT_CONFIG, "utf8");
			const workspacePath = join(dir, "pnpm-workspace.yaml");
			writeFileSync(workspacePath, workspace, "utf8");
			yield* runExport({ configFile, workspacePath, preview: false });
			return parseWorkspace(readFileSync(workspacePath, "utf8"));
		});
	const defaultOf = (out: Record<string, unknown>) => (out.catalogs as Record<string, unknown> | undefined)?.default;

	it.effect("keeps a flat catalog file flat", () =>
		Effect.gen(function* () {
			const out = yield* exportOver('packages:\n  - pkg/*\ncatalog:\n  typescript: "^5.0.0"\n');
			expect(out.catalog).toEqual({ typescript: "^5.9.0" });
			expect(defaultOf(out)).toBeUndefined();
			expect(out.catalogMode).toBe("strict");
			expect((out.catalogs as Record<string, unknown>).silk).toEqual({ tsdown: "^1.0.0" });
		}).pipe(provideNodeFs),
	);

	it.effect("keeps a nested catalog file nested", () =>
		Effect.gen(function* () {
			const out = yield* exportOver(
				'packages:\n  - pkg/*\ncatalog:\n  mode: prefer\n  entries:\n    typescript: "^5.0.0"\n',
			);
			expect(out.catalog).toEqual({ mode: "strict", entries: { typescript: "^5.9.0" } });
			expect(defaultOf(out)).toBeUndefined();
			expect("catalogMode" in out).toBe(false);
		}).pipe(provideNodeFs),
	);

	it.effect("keeps a catalogs.default file under catalogs.default", () =>
		Effect.gen(function* () {
			const out = yield* exportOver('packages:\n  - pkg/*\ncatalogs:\n  default:\n    typescript: "^5.0.0"\n');
			expect(defaultOf(out)).toEqual({ typescript: "^5.9.0" });
			expect("catalog" in out).toBe(false);
		}).pipe(provideNodeFs),
	);

	for (const [form, workspace, read] of [
		[
			"flat catalog",
			'packages:\n  - pkg/*\ncatalog:\n  typescript: "^5.0.0"\n  lodash: "^4"\n',
			(out: Record<string, unknown>) => out.catalog,
		],
		[
			"nested catalog",
			'packages:\n  - pkg/*\ncatalog:\n  entries:\n    typescript: "^5.0.0"\n    lodash: "^4"\n',
			(out: Record<string, unknown>) => (out.catalog as Record<string, unknown>).entries,
		],
		[
			"catalogs.default",
			'packages:\n  - pkg/*\ncatalogs:\n  default:\n    typescript: "^5.0.0"\n    lodash: "^4"\n',
			(out: Record<string, unknown>) => defaultOf(out),
		],
	] as const) {
		it.effect(`keeps a hand-added default-catalog entry (${form})`, () =>
			Effect.gen(function* () {
				const out = yield* exportOver(workspace);
				expect(read(out)).toEqual({ typescript: "^5.9.0", lodash: "^4" });
				expect(["catalog" in out, defaultOf(out) !== undefined].filter(Boolean)).toHaveLength(1);
			}).pipe(provideNodeFs),
		);
	}

	it.effect("writes nested overrides back nested, keeping file: rules", () =>
		Effect.gen(function* () {
			const out = yield* exportOver(
				'packages:\n  - pkg/*\noverrides:\n  unused: ignore\n  rules:\n    foo: "file:./foo"\n',
			);
			expect(out.overrides).toEqual({ unused: "ignore", rules: { foo: "file:./foo" } });
		}).pipe(provideNodeFs),
	);

	it.effect("fails typed on a file that sets catalog and catalogs.default", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(
				exportOver('packages:\n  - pkg/*\ncatalog:\n  a: "1"\ncatalogs:\n  default:\n    a: "2"\n'),
			);
			expect(error._tag).toBe("ExportError");
			expect(error.message).toMatch(/^pnpm-workspace\.yaml: catalog and catalogs\.default/);
		}).pipe(provideNodeFs),
	);
});
