import { describe, expect, it } from "vitest";
import type { CatalogDeclaration } from "../../src/catalogs.js";
import { mergeOverrides, resolveFamilies } from "../../src/plugin/families.js";

const effected = (families: CatalogDeclaration["families"]): Record<string, CatalogDeclaration> => ({
	effected: {
		packages: {
			effect: "4.1.7",
			"@effect/a": { dependency: "4.1.7", peer: { value: "^4.1.0", strategy: "lock-minor" } },
			"@effect/tsgo": "0.51.1",
		},
		...(families === undefined ? {} : { families }),
	},
});

describe("resolveFamilies", () => {
	it("expands a member glob and applies exclude", () => {
		const { members } = resolveFamilies(
			effected([{ name: "effect", members: ["effect", "@effect/*"], exclude: ["@effect/tsgo"] }]),
		);
		expect([...members.keys()].sort()).toEqual(["@effect/a", "effect"]);
		expect(members.get("effect")).toEqual({ catalog: "effected", family: "effect", version: "4.1.7" });
	});

	it("a glob matching nothing fails", () => {
		expect(() => resolveFamilies(effected([{ name: "effect", members: ["@nope/*"] }]))).toThrow(/matches no entry/);
	});

	it("an exclude glob matching nothing fails", () => {
		expect(() => resolveFamilies(effected([{ name: "effect", members: ["effect"], exclude: ["@nope/*"] }]))).toThrow(
			/matches no entry/,
		);
	});

	it("an unknown exact member fails", () => {
		expect(() => resolveFamilies(effected([{ name: "effect", members: ["efect"] }]))).toThrow(
			/"efect".*not an entry of catalog "effected"/,
		);
	});

	it("a package in two families fails, naming both families", () => {
		expect(() =>
			resolveFamilies(
				effected([
					{ name: "core", members: ["effect"] },
					{ name: "all", members: ["effect", "@effect/a"] },
				]),
			),
		).toThrow(/"effect".*family "core".*family "all"/);
	});

	it("a package in families of two catalogs fails", () => {
		expect(() =>
			resolveFamilies({
				...effected([{ name: "core", members: ["effect"] }]),
				other: { packages: { effect: "4.1.7" }, families: [{ name: "again", members: ["effect"] }] },
			}),
		).toThrow(/family "core".*family "again"/);
	});

	it("a family name repeated in one catalog fails", () => {
		expect(() =>
			resolveFamilies(
				effected([
					{ name: "effect", members: ["effect"] },
					{ name: "effect", members: ["@effect/a"] },
				]),
			),
		).toThrow(/family "effect" is declared twice/);
	});

	it("a family name repeated across catalogs fails", () => {
		expect(() =>
			resolveFamilies({
				a: { packages: { x: "1.0.0" }, families: [{ name: "f", members: ["x"] }] },
				b: { packages: { y: "1.0.0" }, families: [{ name: "f", members: ["y"] }] },
			}),
		).toThrow(/family "f".*catalog "a".*catalog "b"/);
	});

	it("a string owners fails instead of emitting one override per character", () => {
		expect(() =>
			resolveFamilies(effected([{ name: "effect", members: ["effect"], owners: "own-*" as never }])),
		).toThrow(/family "effect" in catalog "effected": owners is not a list/);
	});

	it("a string exclude fails", () => {
		expect(() =>
			resolveFamilies(effected([{ name: "effect", members: ["effect"], exclude: "effect" as never }])),
		).toThrow(/family "effect" in catalog "effected": exclude is not a list/);
	});

	it("a family whose exclude removes every member fails", () => {
		expect(() => resolveFamilies(effected([{ name: "effect", members: ["effect"], exclude: ["effect"] }]))).toThrow(
			/no members/,
		);
	});

	it("a non-exact member fails", () => {
		expect(() =>
			resolveFamilies({
				effected: {
					packages: { effect: { dependency: "~4.1.7" } },
					families: [{ name: "effect", members: ["effect"] }],
				},
			}),
		).toThrow(/"effect".*"~4\.1\.7".*exact/);
	});

	it("a workspace member fails, naming the entry", () => {
		expect(() =>
			resolveFamilies({
				kit: {
					packages: { "@effected/semver": { dependency: "0.4.1", source: "workspace" } },
					families: [{ name: "kit", members: ["@effected/*"] }],
				},
			}),
		).toThrow(/"@effected\/semver" in catalog "kit".*workspace/);
	});

	it("generates owner-scoped overrides", () => {
		const { overrides } = resolveFamilies(effected([{ name: "effect", members: ["effect"], owners: ["@effected/*"] }]));
		expect(overrides).toEqual({ "@effected/*>effect": "4.1.7" });
	});

	it("generates one override per owner and member", () => {
		const { overrides } = resolveFamilies(
			effected([{ name: "effect", members: ["effect", "@effect/a"], owners: ["@effected/*", "own-tool"] }]),
		);
		expect(overrides).toEqual({
			"@effected/*>effect": "4.1.7",
			"@effected/*>@effect/a": "4.1.7",
			"own-tool>effect": "4.1.7",
			"own-tool>@effect/a": "4.1.7",
		});
	});

	it("a family without owners emits nothing", () => {
		const { members, overrides } = resolveFamilies(effected([{ name: "tsgo", members: ["@effect/tsgo"] }]));
		expect(members.has("@effect/tsgo")).toBe(true);
		expect(overrides).toEqual({});
	});

	it("a config without families resolves to nothing", () => {
		const { members, overrides } = resolveFamilies(effected(undefined));
		expect(members.size).toBe(0);
		expect(overrides).toEqual({});
	});
});

describe("mergeOverrides", () => {
	it("keeps an authored selector over a generated one", () => {
		expect(
			mergeOverrides({ "@effected/*>effect": "4.1.5", "tar@<1": ">=1" }, { "@effected/*>effect": "4.1.7" }),
		).toEqual({ "@effected/*>effect": "4.1.5", "tar@<1": ">=1" });
	});

	it("keeps an authored selector that spells the generated one differently, leaving one entry", () => {
		expect(mergeOverrides({ " @effected/*>effect ": "4.1.5" }, { "@effected/*>effect": "4.1.7" })).toEqual({
			" @effected/*>effect ": "4.1.5",
		});
	});

	it("adds the generated selectors no authored one collides with", () => {
		expect(mergeOverrides({ "tar@<1": ">=1" }, { "own>effect": "4.1.7" })).toEqual({
			"own>effect": "4.1.7",
			"tar@<1": ">=1",
		});
	});
});
