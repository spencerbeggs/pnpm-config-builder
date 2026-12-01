import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DiscoverError, discoverCatalogEntries } from "../../src/cli/discover.js";

const source = readFileSync(fileURLToPath(new URL("./fixtures/sample-config.ts.txt", import.meta.url)), "utf8");

describe("discoverCatalogEntries", () => {
	it("finds bare and object-form range literals with spans", () => {
		const { entries } = discoverCatalogEntries(source, "sample-config.ts");
		const ts = entries.find((e) => e.pkg === "typescript");
		expect(ts).toMatchObject({ catalog: "silk", currentRange: "^5.9.0", operator: "^" });
		// span points at the quoted literal
		expect(source.slice(ts?.rangeSpan[0], ts?.rangeSpan[1])).toBe('"^5.9.0"');

		const vitest = entries.find((e) => e.pkg === "vitest");
		expect(vitest).toMatchObject({ currentRange: "^4.0.0", strategy: "lock-minor" });
		expect(vitest?.peer).toBeDefined();
		expect(source.slice(vitest?.peer?.span[0], vitest?.peer?.span[1])).toBe('"^4.0.0"');
	});

	it("skips packages whose range is not a simple-operator literal", () => {
		const { entries, skipped } = discoverCatalogEntries(source, "sample-config.ts");
		expect(entries.find((e) => e.pkg === "effect")).toBeUndefined();
		expect(skipped).toContain("silk.effect");
	});

	it("discovers a flat catalog as default", () => {
		const src = `import { PnpmConfigPlugin } from "rolldown-pnpm-config"; export const p = PnpmConfigPlugin({ name: "x", catalogs: {}, catalog: { a: "^1.2.0" } });`;
		const { entries, catalogs } = discoverCatalogEntries(src, "x.ts");
		expect(entries).toHaveLength(1);
		expect(entries[0]).toMatchObject({ catalog: "default", pkg: "a", currentRange: "^1.2.0", operator: "^" });
		expect(src.slice(entries[0]?.rangeSpan[0], entries[0]?.rangeSpan[1])).toBe('"^1.2.0"');
		expect(catalogs).toContain("default");
	});

	it("discovers catalog.entries as default", () => {
		const src = `import { PnpmConfigPlugin } from "rolldown-pnpm-config"; export const p = PnpmConfigPlugin({ name: "x", catalogs: {}, catalog: { entries: { a: "^1.2.0" }, mode: "strict" } });`;
		const { entries, skipped } = discoverCatalogEntries(src, "x.ts");
		expect(entries).toHaveLength(1);
		expect(entries[0]).toMatchObject({ catalog: "default", pkg: "a", currentRange: "^1.2.0" });
		expect(src.slice(entries[0]?.rangeSpan[0], entries[0]?.rangeSpan[1])).toBe('"^1.2.0"');
		expect(skipped).toEqual([]);
	});

	it("reads a catalog whose entries key holds a range as a plain map, as the kit does", () => {
		const src = `import { PnpmConfigPlugin } from "rolldown-pnpm-config"; export const p = PnpmConfigPlugin({ name: "x", catalogs: {}, catalog: { entries: "^1.0.0", foo: "^2.0.0" } });`;
		const { entries } = discoverCatalogEntries(src, "x.ts");
		expect(entries.map((e) => e.pkg).sort()).toEqual(["entries", "foo"]);
	});

	it("skips a non-rewritable range under catalog", () => {
		const { entries, skipped } = discoverCatalogEntries(
			`import { PnpmConfigPlugin } from "rolldown-pnpm-config"; export const p = PnpmConfigPlugin({ name: "x", catalogs: {}, catalog: { a: "1.x || 2" } });`,
			"x.ts",
		);
		expect(entries).toEqual([]);
		expect(skipped).toContain("default.a");
	});

	it("reports catalog beside catalogs.default without throwing", () => {
		const { entries } = discoverCatalogEntries(
			`import { PnpmConfigPlugin } from "rolldown-pnpm-config"; export const p = PnpmConfigPlugin({ name: "x", catalogs: { default: { packages: { b: "^2.0.0" } } }, catalog: { a: "^1.0.0" } });`,
			"x.ts",
		);
		expect(entries.map((e) => e.pkg).sort()).toEqual(["a", "b"]);
	});

	it("discovers dependency and an object peer with its strategy and source", () => {
		const src = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
PnpmConfigPlugin({ name: "@test/cfg", catalogs: { c: { packages: {
 a: { dependency: "^1.2.0", peer: { value: "^1.0.0", strategy: "lock-minor" }, source: "workspace" },
} } } });`;
		const { entries } = discoverCatalogEntries(src, "c.ts");
		expect(entries).toHaveLength(1);
		const a = entries[0];
		expect(a).toMatchObject({ pkg: "a", currentRange: "^1.2.0", strategy: "lock-minor", source: "workspace" });
		expect(src.slice(a?.rangeSpan[0], a?.rangeSpan[1])).toBe('"^1.2.0"');
		// The peer span covers only the value literal, so a peer rewrite touches nothing else.
		expect(a?.peer?.value).toBe("^1.0.0");
		expect(src.slice(a?.peer?.span[0], a?.peer?.span[1])).toBe('"^1.0.0"');
	});

	it("discovers a string peer as hand-set", () => {
		const src = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
PnpmConfigPlugin({ name: "@test/cfg", catalogs: { c: { packages: {
 a: { dependency: "^1.2.0", peer: "^1.0.0", source: "npm" },
} } } });`;
		const { entries } = discoverCatalogEntries(src, "c.ts");
		const a = entries[0];
		expect(a).toMatchObject({ pkg: "a", currentRange: "^1.2.0", source: "npm" });
		expect(a?.strategy).toBeUndefined();
		expect(src.slice(a?.peer?.span[0], a?.peer?.span[1])).toBe('"^1.0.0"');
	});

	it("skips an entry whose peer has no string literal, so its strategy never reaches upgrade alone", () => {
		const src = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
const V = "^4.0.0";
PnpmConfigPlugin({ name: "@test/cfg", catalogs: { c: { packages: {
 typescript: { dependency: "^5.9.0", peer: { value: \`^5.9.0\`, strategy: "lock-minor" } },
 vitest: { dependency: "^4.0.0", peer: { value: V, strategy: "lock-minor" } },
 zod: { dependency: "^3.0.0", peer: V },
 ok: { dependency: "^1.0.0", peer: { value: "^1.0.0", strategy: "lock-minor" } },
} } } });`;
		const { entries, skipped } = discoverCatalogEntries(src, "c.ts");
		expect(entries.map((e) => e.pkg)).toEqual(["ok"]);
		expect(skipped).toEqual(["c.typescript", "c.vitest", "c.zod"]);
	});

	it("skips an entry still written with range", () => {
		const src = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
PnpmConfigPlugin({ name: "@test/cfg", catalogs: { c: { packages: { a: { range: "^1.2.0" } } } } });`;
		const { entries, skipped } = discoverCatalogEntries(src, "c.ts");
		expect(entries).toEqual([]);
		expect(skipped).toEqual(["c.a"]);
	});

	it("returns no entries when there is no PnpmConfigPlugin call", () => {
		const { entries } = discoverCatalogEntries("export const x = 1;", "x.ts");
		expect(entries).toEqual([]);
	});

	it("raises DiscoverError on a source that fails to parse", () => {
		expect(() => discoverCatalogEntries("const x = = = ;", "broken.ts")).toThrow(DiscoverError);
	});

	it("returns no entries when catalogs is not an object literal", () => {
		const { entries } = discoverCatalogEntries(
			`import { PnpmConfigPlugin } from "rolldown-pnpm-config"; const c = {}; export const p = PnpmConfigPlugin({ name: "@test/cfg", catalogs: c });`,
			"x.ts",
		);
		expect(entries).toEqual([]);
	});

	it("returns no entries when a catalog has no packages object", () => {
		const { entries } = discoverCatalogEntries(
			`import { PnpmConfigPlugin } from "rolldown-pnpm-config"; export const p = PnpmConfigPlugin({ name: "@test/cfg", catalogs: { silk: {} } });`,
			"x.ts",
		);
		expect(entries).toEqual([]);
	});

	it("recognizes the interop strategy", () => {
		const src = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
PnpmConfigPlugin({ name: "@test/cfg", catalogs: { effect: { packages: {
 effect: { dependency: "^3.17.0", peer: { value: "^3.17.0", strategy: "interop" } },
} } } });`;
		const { entries } = discoverCatalogEntries(src, "c.ts");
		expect(entries[0]?.strategy).toBe("interop");
	});

	it("reads an exact-opted catalog's ranges only, so the derived :exact catalog can never drift", () => {
		const src = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
PnpmConfigPlugin({ name: "@test/cfg", catalogs: { effected: { exact: true, packages: {
 effect: "~4.1.3",
 "@effected/npm": { dependency: "^0.34.0", peer: { value: "^0.34.0", strategy: "lock-minor" } },
 wide: { dependency: ">=1 <2", exact: "1.4.2" },
} } } });`;
		const { entries, catalogs, skipped } = discoverCatalogEntries(src, "c.ts");
		// Only the authored catalog is declared: upgrade rewrites `range`, and the
		// exact variant re-derives from it at build time.
		expect(catalogs).toEqual(["effected"]);
		expect(entries.map((e) => [e.pkg, e.currentRange])).toEqual([
			["effect", "~4.1.3"],
			["@effected/npm", "^0.34.0"],
		]);
		// A non-derivable range is skipped by upgrade as before; its explicit exact is the author's.
		expect(skipped).toEqual(["effected.wide"]);
	});
	it("reports each entry's family, read statically from families, with exclude winning", () => {
		const src = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
PnpmConfigPlugin({ name: "@test/cfg", catalogs: {
 fx: {
  packages: { effect: "4.1.7", "@effect/sql": "4.1.7", "@effect/tsgo": "0.1.0", typescript: "^5.9.0" },
  families: [
   { name: "effect", members: ["effect", "@effect/*"], exclude: ["@effect/tsgo"] },
   { name: "tsgo", members: ["@effect/tsgo"] },
  ],
 },
 other: { packages: { effect: "^4.0.0" } },
} });`;
		const { entries, families } = discoverCatalogEntries(src, "c.ts");
		expect(entries.map((e) => [e.catalog, e.pkg, e.family])).toEqual([
			["fx", "effect", "effect"],
			["fx", "@effect/sql", "effect"],
			["fx", "@effect/tsgo", "tsgo"],
			["fx", "typescript", undefined],
			// Membership is per catalog: the same name elsewhere is not locked.
			["other", "effect", undefined],
		]);
		expect(families).toEqual(["effect", "tsgo"]);
	});
});
