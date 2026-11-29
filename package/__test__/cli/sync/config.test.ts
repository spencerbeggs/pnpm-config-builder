import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { EXIT_CODES } from "../../../src/cli/exit-codes.js";
import { resolveEvaluatedSync, resolveSyncConfig } from "../../../src/cli/sync/config.js";
import { freeze } from "../../../src/plugin/freeze.js";

const minimal = { sync: { catalog: "effected", members: { scope: "@effected/*" } } };

describe("resolveSyncConfig", () => {
	it.effect("fails when the sync block is absent, naming sync and PnpmConfigPlugin", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(resolveSyncConfig({}));
			expect(error._tag).toBe("SyncConfigError");
			expect(error.message).toContain("sync");
			expect(error.message).toContain("PnpmConfigPlugin");
		}),
	);

	it.effect("applies every default to a minimal block", () =>
		Effect.gen(function* () {
			const resolved = yield* resolveSyncConfig(minimal);
			expect(resolved).toEqual({
				catalog: "effected",
				scope: "@effected/*",
				packages: undefined,
				exclude: [],
				changesetPath: ".changeset/catalog-sync.md",
				bump: "patch",
				commitScope: "effected",
				messagePath: ".changeset/catalog-sync.commit.txt",
				floors: false,
				pnpmfile: "dist/prod/npm/pkg/pnpmfile.mjs",
				localCatalogs: undefined,
			});
		}),
	);

	it.effect("honors every authored override", () =>
		Effect.gen(function* () {
			const resolved = yield* resolveSyncConfig({
				sync: {
					catalog: "effected",
					members: { scope: "@effected/*", packages: ["a"], exclude: ["b"] },
					changeset: { path: "c.md", bump: "minor" },
					commit: { scope: "deps", messagePath: "m.txt" },
					floors: true,
					local: { pnpmfile: "x.mjs", catalogs: ["silk"] },
				},
			});
			expect(resolved).toEqual({
				catalog: "effected",
				scope: "@effected/*",
				packages: ["a"],
				exclude: ["b"],
				changesetPath: "c.md",
				bump: "minor",
				commitScope: "deps",
				messagePath: "m.txt",
				floors: true,
				pnpmfile: "x.mjs",
				localCatalogs: ["silk"],
			});
		}),
	);

	it.effect("names a missing catalog", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(resolveSyncConfig({ sync: { members: { scope: "@effected/*" } } }));
			expect(error.message).toContain("catalog");
		}),
	);

	it.effect("names a missing members.scope", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(resolveSyncConfig({ sync: { catalog: "effected", members: {} } }));
			expect(error.message).toContain("members");
			expect(error.message).toContain("scope");
		}),
	);

	it.effect("rejects an empty members.scope as a usage error (exit 64)", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(resolveSyncConfig({ sync: { catalog: "effected", members: { scope: "" } } }));
			expect(error._tag).toBe("SyncConfigError");
			expect(error.message).toContain("scope");
			expect(EXIT_CODES[error._tag]).toBe(64);
		}),
	);

	it.effect("rejects an unknown bump value, naming the field", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(resolveSyncConfig({ sync: { ...minimal.sync, changeset: { bump: "major" } } }));
			expect(error.message).toContain("bump");
		}),
	);

	it.effect("rejects a typo'd key instead of dropping it", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(resolveSyncConfig({ sync: { ...minimal.sync, flors: true } }));
			expect(error.message).toContain("flors");
		}),
	);
});

describe("resolveEvaluatedSync", () => {
	it.effect("names a file with no PnpmConfigPlugin call instead of a missing sync block", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(resolveEvaluatedSync({ config: null, errors: [] }, "/r/config.ts"));
			expect(error._tag).toBe("SyncConfigError");
			expect(error.message).toContain("no PnpmConfigPlugin(...) call found in /r/config.ts");
			expect(EXIT_CODES[error._tag]).toBe(64);
		}),
	);

	it.effect("names a parse failure with its errors", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(resolveEvaluatedSync({ config: null, errors: ["Unexpected token"] }, "/r/c.ts"));
			expect(error.message).toContain("cannot parse /r/c.ts");
			expect(error.message).toContain("Unexpected token");
		}),
	);

	it.effect("decodes the sync block of an evaluated config", () =>
		Effect.gen(function* () {
			const resolved = yield* resolveEvaluatedSync({ config: minimal, errors: [] }, "/r/c.ts");
			expect(resolved.catalog).toBe("effected");
		}),
	);
});

describe("freeze and the sync key", () => {
	it.effect("produces a base with no sync key", () =>
		Effect.gen(function* () {
			const out = yield* freeze({ name: "@test/cfg", catalogs: {}, ...minimal } as never);
			expect(Object.keys(out.base)).not.toContain("sync");
			expect(Object.keys(out.manifest)).not.toContain("sync");
		}),
	);
});
