/**
 * @module-tag int
 */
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
import {
	PAIRS_FIXTURE,
	SYNC_CONFIG_PATH,
	configSource,
	exitCodeOf,
	failureOf,
	pairsConfigSource,
	scratch,
	syncCli,
} from "../utils/sync.js";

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

	it.effect("refuses a member catalogued as an npm entry before any file changes, naming it and its catalog", () =>
		Effect.gen(function* () {
			const root = scratch(
				configSource({ bFromRegistry: true, sync: 'sync: { catalog: "x", members: { scope: "@x/*" } },\n' }),
			);
			const before = read(root, CONFIG_PATH);
			const error = yield* Effect.flip(sync(root));
			expect(error).toBeInstanceOf(MembershipError);
			expect(error._tag === "MembershipError" && error.notWorkspace).toEqual(["@x/b"]);
			expect(error.message).toContain('catalog "x" names without `source: "workspace"`');
			expect(error.message).toContain("  - @x/b");
			expect(error.message).toContain('Set `source: "workspace"`');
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

	// `@x/b` has no changeset of its own, so without a floor only a ripple moves it.
	it.effect("floors: true raises the floor before the catalog moves, so the catalog names the raised minor", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ floors: true, bRange: "^0.5.0" }), FLOORS_FIXTURE);
			const result = yield* sync(root);
			expect(result.floors).toBe(1);
			expect(existsSync(join(root, ".changeset/breaking-floor-x-b.md"))).toBe(true);
			expect(result.moves.find((m) => m.pkg === "@x/b")?.to).toBe("^0.6.0");
			expect(read(root, CONFIG_PATH)).toContain('"@x/b": { dependency: "^0.6.0", peer: { value: "^0.6.0"');
		}).pipe(provideNodeFs),
	);

	// The control: the same workspace without the floor pass releases `@x/b` as a patch.
	it.effect("floors off: the ripple names the patch the plan would release", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ floors: false, bRange: "^0.5.0" }), FLOORS_FIXTURE);
			const result = yield* sync(root);
			expect(result.floors).toBe(0);
			expect(existsSync(join(root, ".changeset/breaking-floor-x-b.md"))).toBe(false);
			expect(result.ripples.find((r) => r.pkg === "@x/b")?.to).toBe("^0.5.1");
		}).pipe(provideNodeFs),
	);

	// A floors-only write: the config and the list are current, but the floor
	// pass deletes an obsolete file. The report must not claim a list rewrite.
	it.effect("a floors-only write reports the floor changesets, not a running-list rewrite", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ floors: true, bRange: "^0.5.0" }), FLOORS_FIXTURE);
			yield* sync(root);
			const changeset = read(root, CHANGESET);
			rmSync(join(root, ".changeset/one.md"));
			const again = yield* sync(root);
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

// Catalog `y` holds `@rspress/core` from npm; the registry offers a newer one.
const RSPRESS = { "@rspress/core": ["2.0.0", "2.1.0"] };

describe("sync over several pairs", () => {
	it.effect(
		"plain sync over two pairs writes one changeset with a heading per moved catalog and one commit message",
		() =>
			Effect.gen(function* () {
				const root = scratch(pairsConfigSource(), PAIRS_FIXTURE);
				const result = yield* sync(root, RSPRESS);
				const config = read(root, CONFIG_PATH);
				expect(config).toContain('"@x/a": { dependency: "^0.24.0"');
				expect(config).toContain('"@x/b": { dependency: "^1.0.1"');
				expect(config).toContain('"@y/c": { dependency: "^2.0.1"');
				expect(result.moves.map((m) => `${m.catalog}.${m.pkg}`)).toEqual(["x.@x/a", "y.@y/c", "x.@x/b"]);
				const changeset = read(root, CHANGESET);
				expect(changeset.match(/^### Updates /gm)).toHaveLength(2);
				expect(changeset).toContain("### Updates 2 catalog:x versions");
				expect(changeset).toContain("### Updates 1 catalog:y version\n\n- `@y/c` ^2.0.0 -> ^2.0.1");
				expect(changeset.indexOf("catalog:x")).toBeLessThan(changeset.indexOf("catalog:y"));
				expect(read(root, COMMIT)).toBe(
					"chore(plugin): sync catalogs to the next release versions\n\n- @x/a ^0.23.1 -> ^0.24.0\n- @x/b ^1.0.0 -> ^1.0.1\n- @y/c ^2.0.0 -> ^2.0.1\n",
				);
			}).pipe(provideNodeFs),
	);

	it.effect("a pair with no moves gets no heading", () =>
		Effect.gen(function* () {
			const root = scratch(pairsConfigSource(), PAIRS_FIXTURE);
			yield* sync(root, RSPRESS);
			expect(read(root, CHANGESET)).not.toContain("catalog:z");
			expect(read(root, CONFIG_PATH)).toContain('"@z/d": { dependency: "^1.0.0", source: "workspace" }');
		}).pipe(provideNodeFs),
	);

	it.effect("sync never moves an npm entry in a synced catalog", () =>
		Effect.gen(function* () {
			const root = scratch(pairsConfigSource(), PAIRS_FIXTURE);
			const result = yield* sync(root, RSPRESS);
			expect(read(root, CONFIG_PATH)).toContain('"@rspress/core": { dependency: "^2.0.0" }');
			expect(result.moves.map((m) => m.pkg)).not.toContain("@rspress/core");
			expect(read(root, CHANGESET)).not.toContain("@rspress/core");
		}).pipe(provideNodeFs),
	);

	// `@rspress/core` 2.0.0 peers on `@y/c` >=2.0.0, so the group floors `@y/c`'s
	// peer at ^2.0.0. Were the npm entry dropped from the group, nothing would
	// peer on `@y/c` and its peer would follow its own new version, ^2.0.1.
	it.effect("a workspace interop entry is reconciled against an npm interop peer that sync never moves", () =>
		Effect.gen(function* () {
			const root = scratch(pairsConfigSource({ interop: true }), PAIRS_FIXTURE);
			yield* runSyncWrite({
				configFile: join(root, CONFIG_PATH),
				resolver: makeStubResolver({
					versions: RSPRESS,
					peerDependencies: { "@rspress/core": { "2.0.0": { "@y/c": ">=2.0.0" } } },
				}),
				workspaceResolver: makeWorkspaceResolver(root),
			});
			const config = read(root, CONFIG_PATH);
			expect(config).toContain('"@y/c": { dependency: "^2.0.1", peer: { value: "^2.0.0", strategy: "interop" }');
			expect(config).toContain(
				'"@rspress/core": { dependency: "^2.0.0", peer: { value: "^2.0.0", strategy: "interop" } }',
			);
		}).pipe(provideNodeFs),
	);

	// The control for the test above: with no peer declared, `@y/c`'s floor is its own version.
	it.effect("control: with no in-group peer on it, the workspace interop entry floors at its own version", () =>
		Effect.gen(function* () {
			const root = scratch(pairsConfigSource({ interop: true }), PAIRS_FIXTURE);
			yield* sync(root, RSPRESS);
			expect(read(root, CONFIG_PATH)).toContain('"@y/c": { dependency: "^2.0.1", peer: { value: "^2.0.1"');
		}).pipe(provideNodeFs),
	);

	// `@x/b` is catalogued from npm: the plan bumps it as a ripple, but an npm
	// entry is `upgrade`'s, so sync leaves it.
	it.effect("a ripple never moves an npm entry", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ bFromRegistry: true }));
			const result = yield* sync(root);
			expect(result.ripples).toEqual([]);
			expect(read(root, CONFIG_PATH)).toContain('"@x/b": { dependency: "^1.0.0", peer: { value: "^1.0.0"');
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
