import { readFileSync } from "node:fs";
import { Result } from "effect";
import { describe, expect, it } from "vitest";
import type { CatalogMove } from "../../../src/cli/sync/running-list.js";
import { mergeMoves, parseChangeset, renderChangeset, staleMoves } from "../../../src/cli/sync/running-list.js";
import type { CatalogEntry } from "../../../src/cli/types.js";
import { renderChangesetText } from "../../utils/render-changeset.js";

const move = (pkg: string, from: string, to: string, peer?: string, catalog = "effected"): CatalogMove => ({
	catalog,
	pkg,
	from,
	to,
	peer,
});

function entry(pkg: string, range: string, peer?: string, catalog = "effected"): CatalogEntry {
	return {
		catalog,
		pkg,
		currentRange: range,
		operator: "^",
		rangeSpan: [0, 0],
		...(peer === undefined ? {} : { peer: { value: peer, span: [0, 0] as const } }),
	};
}

const current =
	(...entries: CatalogEntry[]) =>
	(catalog: string): ReadonlyMap<string, CatalogEntry> =>
		new Map(entries.filter((e) => e.catalog === catalog).map((e) => [e.pkg, e]));

describe("renderChangeset", () => {
	it("refuses a plugin name the changeset parser would not read back", () => {
		const result = renderChangeset("", "patch", [], ["effected"]);
		expect(Result.isFailure(result) && result.failure._tag).toBe("ChangesetRenderError");
	});

	it("pins the exact text, sorted by package", () => {
		const text = renderChangesetText(
			"@effected/pnpm-plugin-effected",
			"patch",
			[move("@effected/b", "^0.2.0", "^0.3.0", "^0.3.0"), move("@effected/a", "^0.1.0", "^0.1.1", "^0.1.0")],
			["effected"],
		);
		expect(text).toBe(
			[
				"---",
				'"@effected/pnpm-plugin-effected": patch',
				"---",
				"",
				"## Maintenance",
				"",
				"### Updates 2 catalog:effected versions",
				"",
				"- `@effected/a` ^0.1.0 -> ^0.1.1 (peer ^0.1.0)",
				"- `@effected/b` ^0.2.0 -> ^0.3.0 (peer ^0.3.0)",
				"",
			].join("\n"),
		);
	});

	it("uses the singular for one move and drops an unknown peer", () => {
		const text = renderChangesetText("p", "minor", [move("@x/a", "^1.0.0", "^1.1.0")], ["effected"]);
		expect(text).toContain('"p": minor');
		expect(text).toContain("### Updates 1 catalog:effected version\n");
		expect(text).toContain("- `@x/a` ^1.0.0 -> ^1.1.0\n");
	});

	it("gives the fallback body for no moves", () => {
		const text = renderChangesetText("p", "patch", [], ["effected"]);
		expect(text).toBe(
			'---\n"p": patch\n---\n\n## Maintenance\n\n- Synced the `effected` catalog to the current release versions\n',
		);
		expect(parseChangeset(text)).toEqual([]);
	});

	it("names every synced catalog in the fallback body", () => {
		const text = renderChangesetText("p", "patch", [], ["rspress", "vitepress"]);
		expect(text).toContain("- Synced the `rspress` and `vitepress` catalogs to the current release versions\n");
		expect(parseChangeset(text)).toEqual([]);
	});

	it("round-trips through parseChangeset, across catalogs and spaced ranges", () => {
		const moves = [
			move("@x/a", "^0.33.0 || ^0.34.0", "^0.35.0", "^0.35.0"),
			move("@x/b", ">=0.1.0 <1", "^1.0.0"),
			move("@x/c", "^1.0.0", "^1.1.0", "^1.0.0", "other"),
		];
		const parsed = parseChangeset(renderChangesetText("p", "patch", moves, ["effected"]));
		expect(parsed).toEqual(moves);
	});
});

describe("parseChangeset", () => {
	it("parses effected's real running-list format", () => {
		const text = readFileSync(new URL("../fixtures/sync/running-list/catalog-sync.md", import.meta.url), "utf8");
		const moves = parseChangeset(text);
		expect(moves).toHaveLength(16);
		expect(moves[0]).toEqual(move("@effected/bundler", "^0.7.5", "^0.7.6", "^0.7.0"));
		expect(moves[15]).toEqual(move("@effected/templates", "^0.20.0", "^0.20.1", "^0.20.0"));
	});

	it("parses a list checked out with CRLF line endings", () => {
		const moves = [move("@x/a", "^0.1.0", "^0.2.0", "^0.2.0"), move("@x/b", "^1.0.0", "^1.1.0")];
		const crlf = renderChangesetText("p", "patch", moves, ["effected"]).replaceAll("\n", "\r\n");
		expect(parseChangeset(crlf)).toEqual(moves);
	});
});

describe("mergeMoves", () => {
	it("keeps the original from of a package moved twice and takes to/peer from current", () => {
		const merged = mergeMoves(
			[move("@x/a", "^0.1.0", "^0.2.0", "^0.2.0")],
			[move("@x/a", "^0.2.0", "^0.3.0", "^0.3.0")],
			current(entry("@x/a", "^0.4.0", "^0.4.0")),
		);
		expect(merged).toEqual([move("@x/a", "^0.1.0", "^0.4.0", "^0.4.0")]);
	});

	it("drops a move whose to now equals its from, and one whose package left the catalog", () => {
		const merged = mergeMoves(
			[move("@x/a", "^0.1.0", "^0.2.0", "^0.2.0"), move("@x/gone", "^1.0.0", "^1.1.0")],
			[],
			current(entry("@x/a", "^0.1.0", "^0.1.0")),
		);
		expect(merged).toEqual([]);
	});

	it("adds fresh moves alongside pending ones", () => {
		const merged = mergeMoves(
			[move("@x/a", "^0.1.0", "^0.2.0", "^0.2.0")],
			[move("@x/b", "^1.0.0", "^1.1.0")],
			current(entry("@x/a", "^0.2.0", "^0.2.0"), entry("@x/b", "^1.1.0")),
		);
		expect(merged.map((m) => m.pkg)).toEqual(["@x/a", "@x/b"]);
		expect(merged[1]?.peer).toBeUndefined();
	});
});

describe("staleMoves", () => {
	it("reports a pending move whose to disagrees with the config", () => {
		const stale = staleMoves([move("@x/a", "^0.1.0", "^0.2.0", "^0.2.0")], current(entry("@x/a", "^0.3.0", "^0.3.0")));
		expect(stale).toHaveLength(1);
		expect(stale[0]).toContain("effected.@x/a");
		expect(stale[0]).toContain("config ^0.3.0 (peer ^0.3.0)");
	});

	it("reports a peer disagreement and an absent package, and passes a matching list", () => {
		expect(
			staleMoves([move("@x/a", "^0.1.0", "^0.2.0", "^0.1.0")], current(entry("@x/a", "^0.2.0", "^0.2.0"))),
		).toHaveLength(1);
		expect(staleMoves([move("@x/z", "^0.1.0", "^0.2.0")], current())[0]).toContain("(absent)");
		expect(
			staleMoves([move("@x/a", "^0.1.0", "^0.2.0", "^0.2.0")], current(entry("@x/a", "^0.2.0", "^0.2.0"))),
		).toEqual([]);
	});
});
