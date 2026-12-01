import { assert, describe, it } from "@effect/vitest";
import { syncedCatalogNames } from "../../src/plugin/synced-catalogs.js";

describe("syncedCatalogNames", () => {
	it("is undefined with no sync block", () => {
		assert.isUndefined(syncedCatalogNames(undefined));
	});
	it("reads the single-catalog form", () => {
		assert.deepStrictEqual(syncedCatalogNames({ catalog: "a", members: { scope: "x" } }), ["a"]);
	});
	it("reads every pair of sync.catalogs, in order", () => {
		assert.deepStrictEqual(syncedCatalogNames({ catalogs: [{ catalog: "b" }, { catalog: "a" }, { members: {} }, 7] }), [
			"b",
			"a",
		]);
	});
	it("reads both forms when both are set", () => {
		assert.deepStrictEqual(syncedCatalogNames({ catalog: "a", catalogs: [{ catalog: "b" }] }), ["a", "b"]);
	});
	it("owns nothing for a sync block it cannot read", () => {
		assert.deepStrictEqual(syncedCatalogNames(5), []);
		assert.deepStrictEqual(syncedCatalogNames({ catalogs: "a" }), []);
	});
});
