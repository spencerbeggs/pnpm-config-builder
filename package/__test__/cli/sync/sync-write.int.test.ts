import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { CliEnv, CliExit, CliLinks } from "@effected/cli-kit";
import { CliUiTest } from "@effected/cli-kit/ui/testing";
import { Cause, Effect, Exit, Fiber, Layer, Option } from "effect";
import { Command } from "effect/cli";
import { onTestFinished } from "vitest";
import {
	MembershipError,
	SyncUsageError,
	runSyncWrite,
	syncCommand,
	syncWriteDoc,
} from "../../../src/cli/commands/sync.js";
import { WorkingDirectory } from "../../../src/cli/cwd.js";
import { EXIT_CODES } from "../../../src/cli/exit-codes.js";
import { SyncConfigError } from "../../../src/cli/sync/config.js";
import { makeWorkspaceResolver } from "../../../src/cli/workspace-resolve.js";
import { plainText } from "../utils/doc.js";
import { provideNodeFs } from "../utils/fs.js";
import { makeStubResolver, stubResolverLayer } from "../utils/stub-resolver.js";

const FIXTURE = fileURLToPath(new URL("../fixtures/sync/write/", import.meta.url));
// `@x/b` is a 0.x dependent with a `workspace:^` peer on `@x/a`, so its patch crosses a breaking floor.
const FLOORS_FIXTURE = fileURLToPath(new URL("../fixtures/sync/write-floors/", import.meta.url));
const CONFIG_PATH = "packages/plugin/lib/configs/pnpm-config.plugin.ts";
const CHANGESET = ".changeset/catalog-sync.md";
const COMMIT = ".changeset/catalog-sync.commit.txt";

interface ConfigOptions {
	readonly sync?: string | null;
	readonly floors?: boolean;
	readonly withB?: boolean;
	/** `@x/b`'s range and peer literal. */
	readonly bRange?: string;
	/** Resolve `@x/b` from the registry instead of the workspace. */
	readonly bFromRegistry?: boolean;
}

/**
 * The plugin config. `@x/a` has a minor changeset, so the workspace resolver
 * moves it (an upgrade move); `@x/b` depends on it and is bumped only as a
 * ripple, which the upgrade cannot see.
 */
function configSource(opts: ConfigOptions = {}): string {
	const sync =
		opts.sync === null
			? ""
			: (opts.sync ?? `sync: { catalog: "x", members: { scope: "@x/*" }, floors: ${opts.floors ?? false} },\n`);
	const b =
		opts.withB === false
			? ""
			: `   "@x/b": { range: "${opts.bRange ?? "^1.0.0"}", peer: "${opts.bRange ?? "^1.0.0"}", strategy: "lock-minor"${opts.bFromRegistry ? "" : ', source: "workspace"'} },\n`;
	return `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@x/pnpm-plugin",
 ${sync} catalogs: {
  x: { packages: {
   "@x/a": { range: "^0.23.1", source: "workspace" },
${b}  } },
 },
});
`;
}

/** A scratch copy of the write fixture with `source` as the plugin config; returns the workspace root. */
function scratch(source: string, fixture = FIXTURE): string {
	const dir = mkdtempSync(join(tmpdir(), "sync-write-"));
	onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
	cpSync(fixture, dir, { recursive: true });
	const file = join(dir, CONFIG_PATH);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, source, "utf8");
	return dir;
}

const read = (root: string, relative: string): string => readFileSync(join(root, relative), "utf8");

/** One write-mode run against `root`, with fresh resolvers (the workspace resolver caches its reads). */
const sync = (root: string, registry: Record<string, string[]> = {}) =>
	runSyncWrite({
		configFile: join(root, CONFIG_PATH),
		resolver: makeStubResolver({ versions: registry }),
		workspaceResolver: makeWorkspaceResolver(root),
	});

const presentation = Layer.mergeAll(
	CliEnv.layerTest({ tty: false, columns: 100, audience: "agent" }),
	CliLinks.layerTest("off"),
);

/** `rolldown-pnpm-config sync <args>` under a non-interactive session; resolves to its exit and stdout. */
const syncCli = (args: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const session = yield* CliUiTest.session({ color: "none", interactive: false });
		const exit = yield* Command.runWith(syncCommand, { version: "0.0.0" })(args).pipe(
			Effect.provide(session.layer),
			Effect.provide(presentation),
			Effect.provide(stubResolverLayer({})),
			Effect.provide(CliExit.layer),
			Effect.provideService(WorkingDirectory, "/"),
			Effect.provide(NodeServices.layer),
			Effect.forkScoped,
			Effect.flatMap(Fiber.await),
		);
		return { exit, stdout: yield* session.stdout, stderr: yield* session.stderr };
	});

const failureOf = (exit: Exit.Exit<unknown, unknown>): unknown =>
	Exit.isFailure(exit) ? Option.getOrUndefined(Cause.findErrorOption(exit.cause)) : undefined;

/** The exit code `CliRuntime.main` maps a typed failure to: `EXIT_CODES` by tag, else 1. */
const exitCodeOf = (error: unknown): number =>
	error !== null && typeof error === "object" && "_tag" in error && typeof error._tag === "string"
		? (EXIT_CODES[error._tag] ?? 1)
		: 1;

describe("sync (write mode)", () => {
	it.effect("refuses a membership gap before any file changes", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ withB: false }));
			const before = read(root, CONFIG_PATH);
			const error = yield* Effect.flip(sync(root));
			expect(error).toBeInstanceOf(MembershipError);
			expect(error.message).toContain("@x/b");
			expect(exitCodeOf(error)).toBe(1);
			expect(read(root, CONFIG_PATH)).toBe(before);
			expect(existsSync(join(root, CHANGESET))).toBe(false);
		}).pipe(provideNodeFs),
	);

	it.effect("moves the catalog, repairs a ripple, and writes the running list and commit message", () =>
		Effect.gen(function* () {
			const root = scratch(configSource());
			const result = yield* sync(root);
			const config = read(root, CONFIG_PATH);
			expect(config).toContain('"@x/a": { range: "^0.24.0"');
			expect(config).toContain('"@x/b": { range: "^1.0.1", peer: "^1.0.0"');
			expect(result.wrote).toBe(true);
			expect(result.ripples.map((r) => `${r.pkg} ${r.from} -> ${r.to}`)).toEqual(["@x/b ^1.0.0 -> ^1.0.1"]);
			expect(result.moves.map((m) => m.pkg)).toEqual(["@x/a", "@x/b"]);
			const changeset = read(root, CHANGESET);
			expect(changeset).toContain('"@x/pnpm-plugin": patch');
			expect(changeset).toContain("### Updates 2 catalog:x versions");
			expect(changeset).toContain("- `@x/a` ^0.23.1 -> ^0.24.0");
			expect(changeset).toContain("- `@x/b` ^1.0.0 -> ^1.0.1 (peer ^1.0.0)");
			expect(read(root, COMMIT)).toContain("chore(x): sync catalog to the next release versions");
		}).pipe(provideNodeFs),
	);

	it.effect("a second run with nothing to move writes nothing and leaves the list byte-identical", () =>
		Effect.gen(function* () {
			const root = scratch(configSource());
			yield* sync(root);
			const changeset = read(root, CHANGESET);
			const config = read(root, CONFIG_PATH);
			const again = yield* sync(root);
			expect(again.wrote).toBe(false);
			expect(again.moves).toEqual([]);
			expect(read(root, CHANGESET)).toBe(changeset);
			expect(read(root, CONFIG_PATH)).toBe(config);
		}).pipe(provideNodeFs),
	);

	it.effect("with no running list and the config current, writes nothing and succeeds", () =>
		Effect.gen(function* () {
			const root = scratch(configSource());
			yield* sync(root);
			rmSync(join(root, CHANGESET));
			rmSync(join(root, COMMIT));
			const again = yield* sync(root);
			expect(again.wrote).toBe(false);
			expect(existsSync(join(root, CHANGESET))).toBe(false);
			expect(existsSync(join(root, COMMIT))).toBe(false);
		}).pipe(provideNodeFs),
	);

	it.effect("rewrites a hand-edited stale running list from the config", () =>
		Effect.gen(function* () {
			const root = scratch(configSource());
			yield* sync(root);
			const good = read(root, CHANGESET);
			writeFileSync(join(root, CHANGESET), good.replace("-> ^0.24.0", "-> ^0.99.0"), "utf8");
			const again = yield* sync(root);
			expect(again.wrote).toBe(true);
			expect(again.listWritten).toBe(true);
			expect(read(root, CHANGESET)).toBe(good);
			expect(plainText(syncWriteDoc(again))).toContain("rewrote the stale running list");
		}).pipe(provideNodeFs),
	);

	// `@x/b` resolves from a registry that publishes only 0.5.0, so the upgrade
	// leaves it alone and only a ripple can move it.
	it.effect("floors: true raises the floor before the plan is read, so the ripple names the raised minor", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ floors: true, bRange: "^0.5.0", bFromRegistry: true }), FLOORS_FIXTURE);
			const result = yield* sync(root, { "@x/b": ["0.5.0"] });
			expect(result.floors).toBe(1);
			expect(existsSync(join(root, ".changeset/breaking-floor-x-b.md"))).toBe(true);
			expect(result.ripples.find((r) => r.pkg === "@x/b")?.to).toBe("^0.6.0");
			expect(read(root, CONFIG_PATH)).toContain('"@x/b": { range: "^0.6.0", peer: "^0.6.0"');
		}).pipe(provideNodeFs),
	);

	// The control: the same workspace without the floor pass releases `@x/b` as a patch.
	it.effect("floors off: the ripple names the patch the plan would release", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ floors: false, bRange: "^0.5.0", bFromRegistry: true }), FLOORS_FIXTURE);
			const result = yield* sync(root, { "@x/b": ["0.5.0"] });
			expect(result.floors).toBe(0);
			expect(existsSync(join(root, ".changeset/breaking-floor-x-b.md"))).toBe(false);
			expect(result.ripples.find((r) => r.pkg === "@x/b")?.to).toBe("^0.5.1");
		}).pipe(provideNodeFs),
	);

	// A floors-only write: the config and the list are current, but the floor
	// pass deletes an obsolete file. The report must not claim a list rewrite.
	it.effect("a floors-only write reports the floor changesets, not a running-list rewrite", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ floors: true, bRange: "^0.5.0", bFromRegistry: true }), FLOORS_FIXTURE);
			yield* sync(root, { "@x/b": ["0.5.0"] });
			const changeset = read(root, CHANGESET);
			rmSync(join(root, ".changeset/one.md"));
			const again = yield* sync(root, { "@x/b": ["0.5.0"] });
			expect(again.floors).toBe(1);
			expect(existsSync(join(root, ".changeset/breaking-floor-x-b.md"))).toBe(false);
			expect(again.wrote).toBe(true);
			expect(again.listWritten).toBe(false);
			expect(read(root, CHANGESET)).toBe(changeset);
			const text = plainText(syncWriteDoc(again));
			expect(text).not.toContain("rewrote the stale running list");
			expect(text).toContain("Updated 1 breaking-floor changeset.");
		}).pipe(provideNodeFs),
	);
});

describe("sync (command)", () => {
	it.effect("--check and --local together are a usage error (64)", () =>
		Effect.gen(function* () {
			const root = scratch(configSource());
			const { exit } = yield* syncCli([join(root, CONFIG_PATH), "--check", "--local"]);
			const error = failureOf(exit);
			expect(error).toBeInstanceOf(SyncUsageError);
			expect(exitCodeOf(error)).toBe(64);
		}),
	);

	it.effect("a config without a `sync` block is a usage error (64) naming the block", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ sync: null }));
			const before = read(root, CONFIG_PATH);
			const { exit } = yield* syncCli([join(root, CONFIG_PATH)]);
			const error = failureOf(exit);
			expect(error).toBeInstanceOf(SyncConfigError);
			expect((error as SyncConfigError).message).toContain("`sync`");
			expect(exitCodeOf(error)).toBe(64);
			expect(read(root, CONFIG_PATH)).toBe(before);
		}),
	);

	it.effect("--format json prints one sync document on stdout", () =>
		Effect.gen(function* () {
			const root = scratch(configSource());
			const { exit, stdout } = yield* syncCli([join(root, CONFIG_PATH), "--format", "json"]);
			expect(Exit.isSuccess(exit)).toBe(true);
			const doc = JSON.parse(stdout) as Record<string, unknown>;
			expect(doc).toMatchObject({ command: "sync", mode: "write", wrote: true, listWritten: true });
			expect(doc.moves).toHaveLength(2);
			expect(doc.ripples).toHaveLength(1);
			expect(doc.membership).toMatchObject({ missing: [] });
		}),
	);
});
