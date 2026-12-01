import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import type { CatalogEntry } from "../../src/cli/types.js";
import { buildWalkItems } from "../../src/cli/walk-plan.js";

const entry = (over: Partial<CatalogEntry>): CatalogEntry => ({
	catalog: "silk",
	pkg: "typescript",
	currentRange: "^5.9.0",
	operator: "^",
	rangeSpan: [0, 8],
	...over,
});

const run = (entries: CatalogEntry[], v: Record<string, string[]>) =>
	buildWalkItems(entries, new Map(Object.entries(v)));

describe("buildWalkItems", () => {
	it.effect("attaches candidates, upToDate, and drift per entry", () =>
		Effect.gen(function* () {
			const items = yield* run(
				[
					entry({ pkg: "typescript", currentRange: "^5.9.0", rangeSpan: [0, 8] }),
					entry({
						pkg: "vitest",
						currentRange: "^4.2.3",
						rangeSpan: [10, 18],
						strategy: "lock-minor",
						peer: { value: "^4.1.0", span: [20, 28] },
					}),
					// Truly up-to-date: only keep candidate, no drift.
					entry({ pkg: "zod", currentRange: "^3.24.0", rangeSpan: [30, 40] }),
				],
				{ typescript: ["5.9.0", "5.9.3", "7.1.0"], vitest: ["4.2.3"], zod: ["3.24.0"] },
			);
			const ts = items.find((i) => i.entry.pkg === "typescript")!;
			expect(ts.candidates.map((c) => c.kind)).toEqual(["in-range", "latest", "keep"]);
			expect(ts.upToDate).toBe(false);

			// Has drift: newest but peer drifted → NOT up-to-date.
			const vitest = items.find((i) => i.entry.pkg === "vitest")!;
			expect(vitest.upToDate).toBe(false); // peer drifted — must be actionable
			expect(vitest.driftPeer).toBe("^4.2.0"); // peer ^4.1.0 drifted from lock-minor of ^4.2.3

			// Truly up-to-date: no drift, only keep candidate.
			const zod = items.find((i) => i.entry.pkg === "zod")!;
			expect(zod.upToDate).toBe(true);
			expect(zod.driftPeer).toBeNull();
		}),
	);
});

describe("buildWalkItems read-only rows", () => {
	it.effect("marks a workspace entry read-only with only its current version", () =>
		Effect.gen(function* () {
			const [item] = yield* run(
				[
					entry({
						pkg: "@fix/bumped",
						currentRange: "^0.2.0",
						source: "workspace",
						strategy: "lock-minor",
						peer: { value: "^0.1.0", span: [20, 28] },
					}),
				],
				{ "workspace:@fix/bumped": ["0.3.0"], "@fix/bumped": ["0.3.0"] },
			);
			expect(item.readOnly).toBe(true);
			expect(item.candidates.map((c) => c.kind)).toEqual(["keep"]);
			expect(item.driftPeer).toBeNull();
			expect(item.upToDate).toBe(true);
		}),
	);
});
