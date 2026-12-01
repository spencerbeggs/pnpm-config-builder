import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { freeze } from "../../src/plugin/freeze.js";
import { catalogsOf } from "../utils/catalogs-of.js";

describe("freeze", () => {
	it.effect("produces base + manifest from a valid config", () =>
		Effect.gen(function* () {
			const out = yield* freeze({ name: "@test/cfg", catalogs: { silk: { packages: { a: "1.0.0" } } } });
			expect(out.base.catalogs).toEqual({ silk: { a: "1.0.0" } });
			expect(out.manifest.catalogs).toEqual({ strategy: "catalogs", enforcement: "warn" });
		}),
	);

	it.effect("records which catalogs carry a derived :exact variant in the catalogs manifest options", () =>
		Effect.gen(function* () {
			const out = yield* freeze({
				name: "@test/cfg",
				catalogs: {
					effected: { exact: true, packages: { a: "^1.0.0" } },
					plain: { packages: { b: "^1.0.0" } },
					// An authored name ending in `:exact` is not a derived variant.
					"legacy:exact": { packages: { c: "1.0.0" } },
				},
			});
			expect(out.manifest.catalogs).toEqual({
				strategy: "catalogs",
				enforcement: "warn",
				options: { exactCatalogs: ["effected"] },
			});
		}),
	);

	it.effect("derives peerDependencyRules.allowedVersions from a catalog directive and strips it", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze({
				name: "@test/cfg",
				catalogs: {
					effect: {
						packages: {
							effect: { dependency: "4.0.0-beta.99", peer: { value: "4.0.0-beta.99", strategy: "lock" } },
							"@effect/platform-node": {
								dependency: "4.0.0-beta.99",
								peer: { value: "4.0.0-beta.99", strategy: "lock" },
							},
						},
					},
				},
				peerDependencyRules: { allowedVersionsFromCatalogs: { catalog: "effect", peer: "effect" } },
			});
			// The directive is resolved into allowedVersions and removed (schema-clean value).
			expect(base.peerDependencyRules).toEqual({
				allowedVersions: { "@effect/platform-node@4.0.0-beta.99>effect": "4.0.0-beta.99" },
			});
		}),
	);

	it.effect("applies a prefix transform to the derived peer value", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze({
				name: "@test/cfg",
				catalogs: {
					effect: {
						packages: {
							effect: "4.0.0-beta.99",
							"@effect/platform-node": "4.0.0-beta.99",
						},
					},
				},
				peerDependencyRules: { allowedVersionsFromCatalogs: { catalog: "effect", peer: "effect", prefix: "^" } },
			});
			expect(base.peerDependencyRules).toEqual({
				allowedVersions: { "@effect/platform-node@4.0.0-beta.99>effect": "^4.0.0-beta.99" },
			});
		}),
	);

	it.effect("fails with a ConfigError when the directive names an undeclared catalog", () =>
		Effect.gen(function* () {
			const exit = yield* Effect.exit(
				freeze({
					name: "@test/cfg",
					catalogs: { effect: { packages: { effect: "4.0.0-beta.99" } } },
					peerDependencyRules: { allowedVersionsFromCatalogs: { catalog: "nope", peer: "effect" } },
				}),
			);
			expect(Exit.isFailure(exit)).toBe(true);
		}),
	);

	it.effect("refuses overridesFromCatalogs, naming families as its replacement", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(
				freeze({
					name: "@test/cfg",
					catalogs: { effect: { packages: { effect: "4.0.3" } } },
					overridesFromCatalogs: { catalog: "effect" },
				} as never),
			);
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toMatch(/overridesFromCatalogs.*families/);
		}),
	);

	it.effect("ships generated overrides under base.overrides, merged with the authored ones", () =>
		Effect.gen(function* () {
			const { base, manifest } = yield* freeze({
				name: "@test/cfg",
				catalogs: {
					effected: {
						packages: { effect: "4.1.7", "@effect/vitest": "4.1.7", "@effect/tsgo": "0.51.1" },
						families: [
							{ name: "effect", members: ["effect", "@effect/*"], exclude: ["@effect/tsgo"], owners: ["@effected/*"] },
						],
					},
				},
				overrides: { "tar@<1": ">=1" },
			});
			expect(base.overrides).toEqual({
				"@effected/*>effect": "4.1.7",
				"@effected/*>@effect/vitest": "4.1.7",
				"tar@<1": ">=1",
			});
			// `families` is not a managed field: it leaves no trace in base or manifest.
			expect(base).not.toHaveProperty("families");
			expect(manifest.overrides).toEqual({ strategy: "overrides", enforcement: "warn" });
		}),
	);

	it.effect("materializes overrides from families alone when none are authored", () =>
		Effect.gen(function* () {
			const { base, manifest } = yield* freeze({
				name: "@test/cfg",
				catalogs: {
					effected: {
						packages: { effect: "4.1.7" },
						families: [{ name: "effect", members: ["effect"], owners: ["own"] }],
					},
				},
			});
			expect(base.overrides).toEqual({ "own>effect": "4.1.7" });
			expect(manifest.overrides).toEqual({ strategy: "overrides", enforcement: "warn" });
		}),
	);

	it.effect("leaves overrides absent when no family has owners", () =>
		Effect.gen(function* () {
			const { base, manifest } = yield* freeze({
				name: "@test/cfg",
				catalogs: {
					effected: { packages: { "@effect/tsgo": "0.51.1" }, families: [{ name: "tsgo", members: ["@effect/tsgo"] }] },
				},
			});
			expect(base).not.toHaveProperty("overrides");
			expect(manifest).not.toHaveProperty("overrides");
		}),
	);

	it.effect("keeps an authored override over a generated one with the same canonical spelling", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze({
				name: "@test/cfg",
				catalogs: {
					effected: {
						packages: { effect: "4.1.7" },
						families: [{ name: "effect", members: ["effect"], owners: ["own"] }],
					},
				},
				overrides: { " own>effect": "4.1.5" },
			});
			expect(base.overrides).toEqual({ " own>effect": "4.1.5" });
		}),
	);

	it.effect("a family member's served catalog value is its exact version", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze({
				name: "@test/cfg",
				catalogs: {
					effected: {
						exact: true,
						packages: {
							effect: { dependency: "4.1.7", peer: { value: "^4.1.0", strategy: "lock-minor" } },
							"@effected/npm": "^0.34.0",
						},
						families: [{ name: "effect", members: ["effect"], owners: ["@effected/*"] }],
					},
				},
				// An authored override never rewrites a catalog value.
				overrides: { "@effected/*>effect": "4.1.5" },
			});
			expect(catalogsOf(base).effected).toEqual({ effect: "4.1.7", "@effected/npm": "^0.34.0" });
			expect(catalogsOf(base)["effected:exact"]).toEqual({ effect: "4.1.7", "@effected/npm": "0.34.0" });
			expect(catalogsOf(base)["effected:peers"]).toEqual({ effect: "^4.1.0" });
		}),
	);

	it.effect("resolves families declared on catalogs.default", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze({
				name: "@test/cfg",
				catalogs: {
					default: {
						packages: { effect: "4.1.7" },
						families: [{ name: "effect", members: ["effect"], owners: ["own"] }],
					},
				},
			});
			expect(base.overrides).toEqual({ "own>effect": "4.1.7" });
		}),
	);

	it.effect("fails with a ConfigError when a family member is not exact", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(
				freeze({
					name: "@test/cfg",
					catalogs: {
						effected: { packages: { effect: "~4.1.7" }, families: [{ name: "effect", members: ["effect"] }] },
					},
				}),
			);
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toMatch(/exact/);
		}),
	);

	it.effect("fails with a ConfigError when an exact catalog holds a range with no single version", () =>
		Effect.gen(function* () {
			// A typed failure, not a defect: the error channel carries it.
			const error = yield* Effect.flip(
				freeze({ name: "@test/cfg", catalogs: { c: { exact: true, packages: { wide: ">=1 <2" } } } }),
			);
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toMatch(/no single version/);
		}),
	);

	it.effect("treats a derived :exact catalog as undeclared to allowedVersionsFromCatalogs, like :peers", () =>
		Effect.gen(function* () {
			const allowed = yield* Effect.flip(
				freeze({
					name: "@test/cfg",
					catalogs: { effected: { exact: true, packages: { effect: "~4.1.3" } } },
					peerDependencyRules: { allowedVersionsFromCatalogs: { catalog: "effected:exact", peer: "effect" } },
				}),
			);
			expect(allowed.message).toMatch(/catalog "effected:exact" is not declared/);
		}),
	);

	it.effect("leaves catalogs verbatim without the overrides directive", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze({
				name: "@test/cfg",
				catalogs: { effect: { packages: { effect: "~4.1.2" } } },
			});
			expect(catalogsOf(base).effect).toEqual({ effect: "~4.1.2" });
		}),
	);

	it.effect("fails with ConfigError when catalogs are malformed", () =>
		Effect.gen(function* () {
			const bad = { name: "@test/cfg", catalogs: { silk: { packages: { a: 123 } } } } as unknown as Parameters<
				typeof freeze
			>[0];
			const exit = yield* Effect.exit(freeze(bad));
			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) {
				const err = exit.cause;
				expect(String(err)).toContain("ConfigError");
			}
		}),
	);

	it.effect("validates + freezes every declared field with its strategy and enforcement", () =>
		Effect.gen(function* () {
			const out = yield* freeze({
				name: "@test/cfg",
				catalogs: { silk: { packages: { a: "1.0.0" } } },
				overrides: { "tar@<1": ">=1" },
				strictDepBuilds: true,
				minimumReleaseAge: { value: 1440, enforcement: "warn" },
				publicHoistPattern: { value: ["@types/*"], excludeByRepo: { "my-repo": ["@x/cli"] } },
				allowBuilds: { esbuild: true },
				supportedArchitectures: { os: ["linux"] },
			});
			expect(out.base.overrides).toEqual({ "tar@<1": ">=1" });
			expect(out.base.minimumReleaseAge).toBe(1440);
			expect(out.base.publicHoistPattern).toEqual(["@types/*"]);
			expect(out.manifest.minimumReleaseAge).toEqual({ strategy: "securityMin", enforcement: "warn" });
			expect(out.manifest.strictDepBuilds).toEqual({ strategy: "securityFlag", enforcement: "warn" });
			expect(out.manifest.publicHoistPattern).toEqual({
				strategy: "arrayUnion",
				enforcement: "absent",
				options: { excludeByRepo: { "my-repo": ["@x/cli"] } },
			});
		}),
	);

	it.effect("treats a record field containing a `value` key as data, not the wrapped form", () =>
		Effect.gen(function* () {
			const out = yield* freeze({
				name: "@test/cfg",
				catalogs: { silk: { packages: { a: "1.0.0" } } },
				overrides: { value: ">=1", lodash: ">=4" },
			});
			expect(out.base.overrides).toEqual({ value: ">=1", lodash: ">=4" });
			expect(out.manifest.overrides).toEqual({ strategy: "overrides", enforcement: "warn" });
		}),
	);

	it.effect("fails with ConfigError naming the field when a field's value shape is wrong", () =>
		Effect.gen(function* () {
			const bad = {
				name: "@test/cfg",
				catalogs: { silk: { packages: { a: "1.0.0" } } },
				minimumReleaseAge: "soon" as unknown as number,
			};
			const exit = yield* Effect.exit(freeze(bad as unknown as Parameters<typeof freeze>[0]));
			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) {
				expect(String(exit.cause)).toContain("Invalid minimumReleaseAge");
			}
		}),
	);

	it.effect("freezes a materialized peer catalog verbatim", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze({
				name: "@test/cfg",
				catalogs: {
					silk: { packages: { vitest: { dependency: "^4.2.3", peer: { value: "^4.2.0", strategy: "lock-minor" } } } },
				},
			});
			expect(base.catalogs).toEqual({
				silk: { vitest: "^4.2.3" },
				"silk:peers": { vitest: "^4.2.0" },
			});
		}),
	);

	it.effect("returns the provided name", () =>
		Effect.gen(function* () {
			const cfg = { name: "@acme/cfg", catalogs: {} } as unknown as Parameters<typeof freeze>[0];
			const out = yield* freeze(cfg);
			expect(out.name).toBe("@acme/cfg");
			expect("name" in out.base).toBe(false);
			expect("name" in out.manifest).toBe(false);
		}),
	);

	it.effect("fails when name is missing or empty", () =>
		Effect.gen(function* () {
			const missing = { catalogs: {} } as unknown as Parameters<typeof freeze>[0];
			const empty = { name: "  ", catalogs: {} } as unknown as Parameters<typeof freeze>[0];
			expect((yield* Effect.exit(freeze(missing)))._tag).toBe("Failure");
			expect((yield* Effect.exit(freeze(empty)))._tag).toBe("Failure");
		}),
	);
});

describe("freeze on the pnpm 12 settings catalog", () => {
	const base = { name: "@test/cfg", catalogs: {} };

	const REFUSED: ReadonlyArray<readonly [string, unknown, string]> = [
		["allowNonAppliedPatches", true, "no pnpm reads it"],
		["ignoreDepScripts", true, "ignoreScripts or allowBuilds"],
		["ignorePatchFailures", true, "no pnpm reads it"],
		["managePackageManagerVersions", true, "pmOnFail"],
		["packageManagerStrict", true, "pmOnFail"],
		["packageManagerStrictVersion", true, "pmOnFail"],
		["useNodeVersion", "22.0.0", "devEngines.runtime"],
		["onlyBuiltDependencies", ["esbuild"], "allowBuilds"],
		["onlyBuiltDependenciesFile", "allow.json", "allowBuilds"],
		["neverBuiltDependencies", ["esbuild"], "allowBuilds with false"],
		["ignoredBuiltDependencies", ["esbuild"], "allowBuilds with false"],
		["executionEnv", { nodeVersion: "22" }, "devEngines.runtime"],
		["confirmModulesPurge", false, "pnpm 11 setting"],
	];

	for (const [field, value, hint] of REFUSED) {
		it.effect(`refuses ${field}, which pnpm 12 does not read, naming what to use instead`, () =>
			Effect.gen(function* () {
				const error = yield* Effect.flip(freeze({ ...base, [field]: value } as never));
				expect(error._tag).toBe("ConfigError");
				expect(error.message).toContain(`\`${field}\` is not a pnpm 12 setting`);
				expect(error.message).toContain(hint);
			}),
		);
	}

	it("refuses exactly the settings the table lists", () => {
		expect(REFUSED).toHaveLength(13);
	});

	it.effect("ignores a removed setting written as undefined, like any absent field", () =>
		Effect.gen(function* () {
			const out = yield* freeze({ ...base, onlyBuiltDependencies: undefined } as never);
			expect(out.base).not.toHaveProperty("onlyBuiltDependencies");
		}),
	);

	it.effect("refuses a pnpm 12 setting the plugin does not manage, instead of dropping it", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(freeze({ ...base, registry: "https://npm.example.test/" } as never));
			expect(error.message).toBe("`registry` is a pnpm 12 setting this plugin does not manage");
			// An unknown key that is no pnpm setting at all is still left to the type checker.
			const out = yield* freeze({ ...base, notASetting: 1 } as never);
			expect(out.base).not.toHaveProperty("notASetting");
		}),
	);

	it.effect("manages audit and update, the sections that supersede auditConfig and updateConfig", () =>
		Effect.gen(function* () {
			const out = yield* freeze({
				...base,
				audit: { level: "high", ignore: ["GHSA-x"] },
				update: { ignoreDeps: ["typescript"] },
			});
			expect(out.base.audit).toEqual({ level: "high", ignore: ["GHSA-x"] });
			expect(out.manifest.audit).toEqual({ strategy: "sectionMerge", enforcement: "absent" });
			expect(out.base.update).toEqual({ ignoreDeps: ["typescript"] });
		}),
	);

	it.effect("refuses a key a closed setting does not declare (auditConfig takes ignoreGhsas only)", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(freeze({ ...base, auditConfig: { ignoreCves: ["CVE-1"] } } as never));
			expect(error.message).toContain("Invalid auditConfig");
			expect(error.message).toContain("audit.ignore");
			const ok = yield* freeze({ ...base, auditConfig: { ignoreGhsas: ["GHSA-x"] } });
			expect(ok.base.auditConfig).toEqual({ ignoreGhsas: ["GHSA-x"] });
		}),
	);

	it.effect("accepts the shapes pnpm 12 added (nodeLinker loaded, lockfile object form)", () =>
		Effect.gen(function* () {
			const out = yield* freeze({ ...base, nodeLinker: "loaded", lockfile: { format: "v13" } });
			expect(out.base.nodeLinker).toBe("loaded");
			expect(out.base.lockfile).toEqual({ format: "v13" });
		}),
	);

	it.effect("ships the value pnpm reads: a coerced word becomes its boolean", () =>
		Effect.gen(function* () {
			const out = yield* freeze({ ...base, hoist: "yes" } as never);
			expect(out.base.hoist).toBe(true);
		}),
	);

	it.effect("ships peerDependencyRules as plain data, not a class instance", () =>
		Effect.gen(function* () {
			const out = yield* freeze({ ...base, peerDependencyRules: { ignoreMissing: ["@types/*"] } });
			expect(Object.getPrototypeOf(out.base.peerDependencyRules)).toBe(Object.prototype);
			expect(out.base.peerDependencyRules).toEqual({ ignoreMissing: ["@types/*"] });
		}),
	);

	it.effect("refuses an overrides key pnpm cannot parse", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(freeze({ ...base, overrides: { "a>b>c": "1.0.0" } }));
			expect(error.message).toContain("Invalid overrides");
		}),
	);
});

describe("freeze on pnpm 12's second forms", () => {
	const cfg = (extra: Record<string, unknown>) => ({ name: "@test/cfg", catalogs: {}, ...extra }) as never;

	it.effect("ships the same base for either overrides form", () =>
		Effect.gen(function* () {
			const flat = yield* freeze(cfg({ overrides: { a: "1" } }));
			const nested = yield* freeze(cfg({ overrides: { rules: { a: "1" } } }));
			expect(nested.base.overrides).toEqual(flat.base.overrides);
		}),
	);

	it.effect("maps overrides.unused to warnUnusedOverrides", () =>
		Effect.gen(function* () {
			const { base, manifest } = yield* freeze(cfg({ overrides: { rules: { a: "1" }, unused: "ignore" } }));
			expect(base.warnUnusedOverrides).toBe(false);
			expect(manifest.warnUnusedOverrides).toEqual({ strategy: "scalar", enforcement: "absent" });
		}),
	);

	it.effect("folds catalog into catalogs.default", () =>
		Effect.gen(function* () {
			const { base, manifest } = yield* freeze(cfg({ catalog: { a: "^1.2.0" } }));
			expect(catalogsOf(base).default).toEqual({ a: "^1.2.0" });
			expect("catalog" in base).toBe(false);
			expect("catalog" in manifest).toBe(false);
		}),
	);

	it.effect("folds a nested catalog and sets its twins", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze(cfg({ catalog: { entries: { a: "^1.2.0" }, mode: "strict" } }));
			expect(base.catalogMode).toBe("strict");
			expect(catalogsOf(base).default).toEqual({ a: "^1.2.0" });
		}),
	);

	it.effect("drops an empty nested catalog but keeps its twins", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze(cfg({ catalog: { entries: {}, mode: "strict" } }));
			expect(catalogsOf(base).default).toBeUndefined();
			expect(base.catalogMode).toBe("strict");
		}),
	);

	it.effect("keeps a wrapper's enforcement on overrides, not on warnUnusedOverrides", () =>
		Effect.gen(function* () {
			const { manifest } = yield* freeze(
				cfg({ overrides: { value: { rules: { a: "1" }, unused: "ignore" }, enforcement: "error" } }),
			);
			expect(manifest.overrides?.enforcement).toBe("error");
			expect(manifest.warnUnusedOverrides?.enforcement).toBe("absent");
		}),
	);

	it.effect("refuses catalog beside catalogs.default", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(
				freeze(cfg({ catalog: { a: "1" }, catalogs: { default: { packages: { b: "1" } } } })),
			);
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toMatch(/catalog and catalogs\.default/);
		}),
	);

	it.effect("refuses a wrapper on catalog", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(freeze(cfg({ catalog: { value: { a: "1" }, enforcement: "error" } })));
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toMatch(/catalog does not take value, enforcement or excludeByRepo/);
		}),
	);
});

describe("freeze on the catalog entry shape", () => {
	const withEntry = (entry: Record<string, unknown>) =>
		({ name: "@test/cfg", catalogs: { c: { packages: { a: entry } } } }) as unknown as Parameters<typeof freeze>[0];

	it.effect("refuses range", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(freeze(withEntry({ range: "^1.0.0" })));
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toMatch(/range.*dependency/);
		}),
	);

	it.effect("refuses a top-level strategy", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(
				freeze(withEntry({ dependency: "^1.0.0", peer: "^1.0.0", strategy: "lock-minor" })),
			);
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toMatch(/strategy.*peer\.strategy/);
		}),
	);

	it.effect("refuses source registry", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(freeze(withEntry({ dependency: "^1.0.0", source: "registry" })));
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toMatch(/registry.*npm/);
		}),
	);

	it.effect("refuses range beside dependency", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(freeze(withEntry({ dependency: "^1.0.0", range: "^2.0.0" })));
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toMatch(/range/);
		}),
	);

	it.effect("refuses an unknown entry key, naming it, its entry and catalog, and the nearest key", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(freeze(withEntry({ dependency: "^1.2.0", soruce: "workspace" })));
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toContain('"soruce"');
			expect(error.message).toContain('"a" in catalog "c"');
			expect(error.message).toContain('did you mean "source"');
		}),
	);

	it.effect("refuses an unknown object peer key, naming the nearest key", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(
				freeze(withEntry({ dependency: "^1.2.0", peer: { value: "^1.2.0", stratgy: "lock" } })),
			);
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toContain('"stratgy"');
			expect(error.message).toContain('"a" in catalog "c"');
			expect(error.message).toContain('did you mean "strategy"');
		}),
	);

	it.effect("refuses an unknown family key, naming the family and catalog", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(
				freeze({
					name: "@test/cfg",
					catalogs: {
						c: { packages: { a: "1.0.0" }, families: [{ name: "f", members: ["a"], owner: ["x"] }] },
					},
				} as unknown as Parameters<typeof freeze>[0]),
			);
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toContain('"owner"');
			expect(error.message).toContain('family "f" in catalog "c"');
			expect(error.message).toContain('did you mean "owners"');
		}),
	);

	it.effect("refuses an unknown catalog declaration key, listing the valid keys when none is near", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(
				freeze({
					name: "@test/cfg",
					catalogs: { c: { packages: { a: "1.0.0" }, lockedFamilies: [] } },
				} as unknown as Parameters<typeof freeze>[0]),
			);
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toContain('"lockedFamilies"');
			expect(error.message).toContain('catalog "c"');
			expect(error.message).toContain("packages, exact, families");
		}),
	);

	it.effect("reports a removed key with its own message, not as an unknown key", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(freeze(withEntry({ range: "^1.0.0", soruce: "npm" })));
			expect(error.message).toMatch(/range.*dependency/);
			expect(error.message).not.toContain("soruce");
		}),
	);

	it.effect("serves dependency and an object peer's value", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze(
				withEntry({ dependency: "^1.2.0", peer: { value: "^1.2.0", strategy: "lock-minor" }, source: "npm" }),
			);
			expect(base.catalogs).toEqual({ c: { a: "^1.2.0" }, "c:peers": { a: "^1.2.0" } });
		}),
	);
});

describe("freeze and the orphan rule", () => {
	const workspaceEntry = { dependency: "^1.0.0", source: "workspace" } as const;

	it.effect("a workspace entry outside every sync pair fails, naming the entry and its catalog", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(
				freeze({
					name: "@test/cfg",
					catalogs: {
						rspress: { packages: { "rspress-plugin-x": workspaceEntry } },
						vitepress: { packages: { "vitepress-plugin-x": workspaceEntry } },
					},
					sync: { catalog: "rspress", members: { scope: "rspress-plugin-*" } },
				}),
			);
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toContain('"vitepress-plugin-x"');
			expect(error.message).toContain('catalog "vitepress"');
			expect(error.message).toContain("sync");
		}),
	);

	it.effect("a workspace entry in any pair of sync.catalogs passes", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze({
				name: "@test/cfg",
				catalogs: {
					rspress: { packages: { "rspress-plugin-x": workspaceEntry } },
					vitepress: { packages: { "vitepress-plugin-x": workspaceEntry, vitepress: "^2.0.0" } },
				},
				sync: {
					catalogs: [
						{ catalog: "rspress", members: { scope: "rspress-plugin-*" } },
						{ catalog: "vitepress", members: { scope: "vitepress-plugin-*" } },
					],
					commit: { scope: "tsdoctor" },
				},
			});
			expect(catalogsOf(base).vitepress).toEqual({ "vitepress-plugin-x": "^1.0.0", vitepress: "^2.0.0" });
		}),
	);

	it.effect("a workspace entry with no sync block fails", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(
				freeze({ name: "@test/cfg", catalogs: { rspress: { packages: { "rspress-plugin-x": workspaceEntry } } } }),
			);
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toContain('"rspress-plugin-x"');
			expect(error.message).toContain('catalog "rspress"');
			expect(error.message).toContain("no `sync` block");
		}),
	);

	it.effect("npm entries need no sync block", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze({
				name: "@test/cfg",
				catalogs: { silk: { packages: { a: "^1.0.0", b: { dependency: "^2.0.0", source: "npm" } } } },
			});
			expect(catalogsOf(base).silk).toEqual({ a: "^1.0.0", b: "^2.0.0" });
		}),
	);

	it.effect("catalogs.default works as a sync pair and a family host", () =>
		Effect.gen(function* () {
			// Written through pnpm's `catalog` setting, which folds into catalogs.default.
			const folded = yield* freeze({
				name: "@test/cfg",
				catalogs: {},
				catalog: { "@x/a": workspaceEntry, effect: "4.1.7" },
				sync: { catalog: "default", members: { scope: "@x/*" } },
			} as never);
			expect(catalogsOf(folded.base).default).toEqual({ "@x/a": "^1.0.0", effect: "4.1.7" });
			// The same folded entry with no pair naming `default` is an orphan.
			const orphan = yield* Effect.flip(
				freeze({
					name: "@test/cfg",
					catalogs: { other: { packages: {} } },
					catalog: { "@x/a": workspaceEntry },
					sync: { catalog: "other", members: { scope: "@x/*" } },
				} as never),
			);
			expect(orphan.message).toContain('catalog "default"');
			// Families reach the default catalog only through catalogs.default.
			const hosted = yield* freeze({
				name: "@test/cfg",
				catalogs: {
					default: {
						packages: { "@x/a": workspaceEntry, effect: "4.1.7" },
						families: [{ name: "effect", members: ["effect"], owners: ["@x/*"] }],
					},
				},
				sync: { catalogs: [{ catalog: "default", members: { scope: "@x/*" } }] },
			});
			expect(hosted.base.overrides).toEqual({ "@x/*>effect": "4.1.7" });
			expect(catalogsOf(hosted.base).default).toEqual({ "@x/a": "^1.0.0", effect: "4.1.7" });
		}),
	);
});

describe("freeze and authored overrides over a family member", () => {
	const withOverrides = (overrides: Record<string, string>) =>
		({
			name: "@test/cfg",
			catalogs: {
				c: {
					packages: { effect: "4.1.7", "@effect/platform-node": "4.1.7" },
					families: [{ name: "effect", members: ["effect", "@effect/*"], owners: ["@x/*"] }],
				},
			},
			overrides,
		}) as unknown as Parameters<typeof freeze>[0];

	it.effect("a global override that contradicts a member's exact version fails, naming both", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(freeze(withOverrides({ effect: "4.1.6" })));
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toContain('"effect": "4.1.6"');
			expect(error.message).toContain('family "effect"');
			expect(error.message).toContain("4.1.7");
		}),
	);

	it.effect("a global override with a range on the target still counts as global", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(freeze(withOverrides({ "effect@4": "4.1.6" })));
			expect(error._tag).toBe("ConfigError");
		}),
	);

	it.effect("a version-scoped override whose range excludes the locked version passes", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze(
				withOverrides({ "effect@3": "3.19.0", "@effect/platform-node@4.0.0-rc.118": "4.0.0-rc.118" }),
			);
			expect(base.overrides).toMatchObject({ "effect@3": "3.19.0" });
		}),
	);

	it.effect("a version-scoped override whose range includes the locked version still fails", () =>
		Effect.gen(function* () {
			for (const key of ["effect@4", "effect@^4.1.0"]) {
				const error = yield* Effect.flip(freeze(withOverrides({ [key]: "4.1.6" })));
				expect(error._tag).toBe("ConfigError");
			}
		}),
	);

	it.effect("a global override equal to the member's exact version passes", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze(withOverrides({ effect: "4.1.7" }));
			expect(base.overrides).toMatchObject({ effect: "4.1.7" });
		}),
	);

	it.effect("a scoped override on a member passes", () =>
		Effect.gen(function* () {
			const scoped = "@effect/platform-node@4.0.0-rc.118>@effect/platform-node-shared";
			const { base } = yield* freeze(withOverrides({ [scoped]: "4.0.0-rc.118", "@y/a>effect": "4.1.6" }));
			expect(base.overrides).toMatchObject({ [scoped]: "4.0.0-rc.118", "@y/a>effect": "4.1.6" });
		}),
	);
});

// #373: a plugin serving its own name bumps itself on every catalog rewrite.
describe("freeze and a catalog entry naming the plugin itself", () => {
	it.effect("fails, naming the catalog and the entry", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(
				freeze({
					name: "@acme/pnpm-plugin-acme",
					catalogs: {
						silk: { packages: { typescript: "^5.9.0" } },
						rspress: { packages: { "@acme/pnpm-plugin-acme": "^1.0.0" } },
					},
				}),
			);
			expect(error._tag).toBe("ConfigError");
			expect(error.message).toBe(
				'catalogs: "@acme/pnpm-plugin-acme" in catalog "rspress" is the plugin itself; a plugin must never serve its own name (every catalog rewrite would bump it, a release loop with no end). Remove the entry.',
			);
		}),
	);

	it.effect("fails whatever the entry's source, peer or exact twin", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(
				freeze({
					name: "@acme/cfg",
					catalogs: {
						kit: {
							exact: true,
							packages: {
								"@acme/cfg": { dependency: "^1.0.0", peer: "^1.0.0", source: "workspace" },
							},
						},
					},
					sync: { catalog: "kit", members: { scope: "@acme/*" } },
				}),
			);
			expect(error.message).toContain('"@acme/cfg" in catalog "kit" is the plugin itself');
		}),
	);

	it.effect("fails for the default catalog written as `catalog`", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(
				freeze({ name: "@acme/cfg", catalogs: {}, catalog: { "@acme/cfg": "^1.0.0" } } as never),
			);
			expect(error.message).toContain('"@acme/cfg" in catalog "default" is the plugin itself');
		}),
	);

	it.effect("control: a different name in the same scope passes", () =>
		Effect.gen(function* () {
			const { base } = yield* freeze({
				name: "@acme/cfg",
				catalogs: { kit: { packages: { "@acme/cfg-helpers": "^1.0.0" } } },
			});
			expect(catalogsOf(base).kit).toEqual({ "@acme/cfg-helpers": "^1.0.0" });
		}),
	);
});
