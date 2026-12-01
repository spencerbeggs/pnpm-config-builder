import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { derivePeerRange } from "../../../src/cli/peer-range.js";
import { applyEdits } from "../../../src/cli/rewrite.js";
import { rippleEdits, rippleMismatches } from "../../../src/cli/sync/ripples.js";
import type { CatalogEntry } from "../../../src/cli/types.js";

const SOURCE = `export const c = { packages: { "@x/a": { dependency: "^0.4.5", peer: "^0.4.0", source: "workspace" }, "@x/b": { dependency: "^1.0.0" } } };\n`;

/** A catalog entry for `@x/a` whose spans point into SOURCE. */
function entryA(over: Partial<CatalogEntry> = {}): CatalogEntry {
	const range = SOURCE.indexOf('"^0.4.5"');
	const peer = SOURCE.indexOf('"^0.4.0"');
	return {
		catalog: "x-y",
		pkg: "@x/a",
		currentRange: "^0.4.5",
		operator: "^",
		rangeSpan: [range, range + '"^0.4.5"'.length],
		peer: { value: "^0.4.0", span: [peer, peer + '"^0.4.0"'.length] },
		strategy: "lock-minor",
		...over,
	};
}

describe("rippleMismatches", () => {
	it.effect("lock-minor: rewrites the range to the planned version and floors the peer", () =>
		Effect.gen(function* () {
			const ripples = yield* rippleMismatches([entryA()], new Map([["@x/a", "0.5.0"]]));
			expect(ripples).toEqual([{ catalog: "x-y", pkg: "@x/a", from: "^0.4.5", to: "^0.5.0", peer: "^0.5.0" }]);
		}),
	);

	it.effect("lock: the peer is what derivePeerRange gives for that strategy, not the floor", () =>
		Effect.gen(function* () {
			const ripples = yield* rippleMismatches([entryA({ strategy: "lock" })], new Map([["@x/a", "0.5.3"]]));
			const expected = yield* derivePeerRange("^0.5.3", "lock");
			expect(ripples[0]?.peer).toBe(expected.range);
			expect(ripples[0]?.peer).toBe("^0.5.3");
		}),
	);

	// SOURCE's `@x/a` peer is the string "^0.4.0": hand-set, so never derived.
	it.effect("keeps a hand-set string peer: only `peer: { value, strategy }` is derived", () =>
		Effect.gen(function* () {
			const { strategy: _strategy, ...handSet } = entryA();
			const ripples = yield* rippleMismatches([handSet], new Map([["@x/a", "0.5.3"]]));
			expect(ripples).toEqual([{ catalog: "x-y", pkg: "@x/a", from: "^0.4.5", to: "^0.5.3", peer: undefined }]);
			const out = applyEdits(SOURCE, rippleEdits([handSet], ripples));
			expect(out).toBe(SOURCE.replace('"^0.4.5"', '"^0.5.3"'));
			expect(out).toContain('peer: "^0.4.0"');
		}),
	);

	it.effect("carries the derivation's warning when lock-minor meets a prerelease, and pins the exact version", () =>
		Effect.gen(function* () {
			const ripples = yield* rippleMismatches([entryA()], new Map([["@x/a", "0.5.0-next.1"]]));
			expect(ripples[0]?.peer).toBe("^0.5.0-next.1");
			expect(ripples[0]?.warning).toContain("lock-minor cannot floor the prerelease");
		}),
	);

	it.effect("carries no warning key when the derivation is clean", () =>
		Effect.gen(function* () {
			const ripples = yield* rippleMismatches([entryA()], new Map([["@x/a", "0.5.0"]]));
			expect(ripples[0] !== undefined && "warning" in ripples[0]).toBe(false);
		}),
	);

	it.effect("keeps the entry's operator", () =>
		Effect.gen(function* () {
			const ripples = yield* rippleMismatches(
				[entryA({ currentRange: "~0.4.5", operator: "~" })],
				new Map([["@x/a", "0.5.0"]]),
			);
			expect(ripples[0]?.to).toBe("~0.5.0");
		}),
	);

	it.effect("leaves peer undefined when the entry declares none", () =>
		Effect.gen(function* () {
			const { peer: _peer, ...bare } = entryA();
			const ripples = yield* rippleMismatches([bare], new Map([["@x/a", "0.5.0"]]));
			expect(ripples[0]?.peer).toBeUndefined();
		}),
	);

	it.effect("yields nothing for an entry absent from the plan or already matching", () =>
		Effect.gen(function* () {
			expect(yield* rippleMismatches([entryA()], new Map([["@x/other", "9.9.9"]]))).toEqual([]);
			expect(yield* rippleMismatches([entryA()], new Map([["@x/a", "0.4.5"]]))).toEqual([]);
		}),
	);
});

describe("rippleEdits", () => {
	it.effect("rewrites only the range and peer spans of that entry, leaving a quoted catalog key alone", () =>
		Effect.gen(function* () {
			const entries = [entryA()];
			const ripples = yield* rippleMismatches(entries, new Map([["@x/a", "0.5.0"]]));
			const out = applyEdits(SOURCE, rippleEdits(entries, ripples));
			expect(out).toBe(SOURCE.replace('"^0.4.5"', '"^0.5.0"').replace('"^0.4.0"', '"^0.5.0"'));
			expect(out).toContain('"@x/a": {');
			expect(out).toContain('"@x/b": { dependency: "^1.0.0" }');
		}),
	);

	it("edits only the range when the entry has no peer", () => {
		const { peer: _peer, ...bare } = entryA();
		const edits = rippleEdits([bare], [{ catalog: "x-y", pkg: "@x/a", from: "^0.4.5", to: "^0.5.0", peer: undefined }]);
		expect(edits).toHaveLength(1);
		expect(edits[0]?.text).toBe('"^0.5.0"');
	});
});
