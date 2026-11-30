import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { MembershipError, SyncUsageError, runSyncWrite, syncWriteDoc } from "../../../src/cli/commands/sync.js";
import { SyncConfigError } from "../../../src/cli/sync/config.js";
import { makeWorkspaceResolver } from "../../../src/cli/workspace-resolve.js";
import { plainText } from "../utils/doc.js";
import { provideNodeFs } from "../utils/fs.js";
import { makeStubResolver } from "../utils/stub-resolver.js";
import { SYNC_CONFIG_PATH, configSource, exitCodeOf, failureOf, scratch, syncCli } from "../utils/sync.js";

// `@x/b` is a 0.x dependent with a `workspace:^` peer on `@x/a`, so its patch crosses a breaking floor.
const FLOORS_FIXTURE = fileURLToPath(new URL("../fixtures/sync/write-floors/", import.meta.url));
const CONFIG_PATH = SYNC_CONFIG_PATH;
const CHANGESET = ".changeset/catalog-sync.md";
const COMMIT = ".changeset/catalog-sync.commit.txt";

const read = (root: string, relative: string): string => readFileSync(join(root, relative), "utf8");

/** One write-mode run against `root`, with fresh resolvers (the workspace resolver caches its reads). */
const sync = (root: string, registry: Record<string, string[]> = {}) =>
	runSyncWrite({
		configFile: join(root, CONFIG_PATH),
		resolver: makeStubResolver({ versions: registry }),
		workspaceResolver: makeWorkspaceResolver(root),
	});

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
			expect(config).toContain('"@x/a": { dependency: "^0.24.0"');
			expect(config).toContain('"@x/b": { dependency: "^1.0.1", peer: { value: "^1.0.0"');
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
			expect(read(root, CONFIG_PATH)).toContain('"@x/b": { dependency: "^0.6.0", peer: { value: "^0.6.0"');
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
