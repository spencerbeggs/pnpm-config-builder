import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { derivePeerRange } from "../../src/cli/peer-range.js";

const run = (range: string, strategy: "lock" | "lock-minor") => derivePeerRange(range, strategy);

describe("derivePeerRange", () => {
	it.effect("lock pins to the exact version, keeping the operator", () =>
		Effect.gen(function* () {
			expect(yield* run("^6.5.1", "lock")).toEqual({ range: "^6.5.1", warning: null });
			expect(yield* run("~6.5.1", "lock")).toEqual({ range: "~6.5.1", warning: null });
			expect(yield* run("6.5.1", "lock")).toEqual({ range: "6.5.1", warning: null });
		}),
	);

	it.effect("lock-minor floors the patch to .0, keeping the operator", () =>
		Effect.gen(function* () {
			expect(yield* run("^6.5.1", "lock-minor")).toEqual({ range: "^6.5.0", warning: null });
			expect(yield* run("~4.2.9", "lock-minor")).toEqual({ range: "~4.2.0", warning: null });
		}),
	);

	it.effect("lock preserves prerelease identifiers", () =>
		Effect.gen(function* () {
			expect(yield* run("^3.0.0-next.8", "lock")).toEqual({ range: "^3.0.0-next.8", warning: null });
			expect(yield* run("^1.0.0-beta.2", "lock")).toEqual({ range: "^1.0.0-beta.2", warning: null });
		}),
	);

	it.effect("lock preserves build metadata", () =>
		Effect.gen(function* () {
			expect(yield* run("^6.5.1+build.7", "lock")).toEqual({ range: "^6.5.1+build.7", warning: null });
		}),
	);

	it.effect("lock-minor floors a stable version and drops build metadata without warning", () =>
		Effect.gen(function* () {
			const result = yield* run("^6.5.1+build.7", "lock-minor");
			expect(result).toEqual({ range: "^6.5.0", warning: null });
		}),
	);

	it.effect("lock-minor degrades to lock on a prerelease and warns", () =>
		Effect.gen(function* () {
			const result = yield* run("^3.0.0-next.8", "lock-minor");
			expect(result.range).toBe("^3.0.0-next.8");
			expect(result.warning?.kind).toBe("lock-minor-prerelease");
			expect(result.warning?.message).toContain("3.0.0-next.8");
		}),
	);

	it.effect("fails on a range it cannot parse", () =>
		Effect.gen(function* () {
			expect((yield* Effect.exit(run(">=5 <6", "lock")))._tag).toBe("Failure");
		}),
	);

	// #375: a locked-family member is exact, so it has no operator to hand on.
	it.effect("lock-minor on an exact dependency keeps the peer's own operator", () =>
		Effect.gen(function* () {
			expect(yield* derivePeerRange("4.1.7", "lock-minor", "~4.1.0")).toEqual({ range: "~4.1.0", warning: null });
			expect(yield* derivePeerRange("4.2.3", "lock-minor", "^4.1.0")).toEqual({ range: "^4.2.0", warning: null });
			expect(yield* derivePeerRange("0.74.1", "lock-minor", "^0.74.0")).toEqual({ range: "^0.74.0", warning: null });
		}),
	);

	it.effect("lock-minor on an exact dependency never derives a bare floor version", () =>
		Effect.gen(function* () {
			// No peer to read, and a peer already stripped to the bare floor: both repair to a range.
			expect(yield* derivePeerRange("4.1.7", "lock-minor")).toEqual({ range: "~4.1.0", warning: null });
			expect(yield* derivePeerRange("4.1.7", "lock-minor", "4.1.0")).toEqual({ range: "~4.1.0", warning: null });
			expect(yield* derivePeerRange("0.74.1", "lock-minor", "0.74.0")).toEqual({ range: "~0.74.0", warning: null });
			// A caret on a 0.0.x floor would admit only 0.0.0, usually unpublished.
			expect(yield* derivePeerRange("0.0.5", "lock-minor")).toEqual({ range: "~0.0.0", warning: null });
			expect(yield* derivePeerRange("0.0.5", "lock-minor", "0.0.0")).toEqual({ range: "~0.0.0", warning: null });
			expect(yield* derivePeerRange("4.1.7", "lock-minor", ">=4 <5")).toEqual({ range: "~4.1.0", warning: null });
		}),
	);

	it.effect("lock on an exact dependency keeps the peer's own operator, and stays exact without one", () =>
		Effect.gen(function* () {
			expect(yield* derivePeerRange("4.1.7", "lock", "^4.1.5")).toEqual({ range: "^4.1.7", warning: null });
			expect(yield* derivePeerRange("4.1.7", "lock", "4.1.5")).toEqual({ range: "4.1.7", warning: null });
			expect(yield* derivePeerRange("4.1.7", "lock")).toEqual({ range: "4.1.7", warning: null });
		}),
	);

	it.effect("the dependency's operator still wins over the peer's", () =>
		Effect.gen(function* () {
			expect(yield* derivePeerRange("^6.5.1", "lock-minor", "~6.4.0")).toEqual({ range: "^6.5.0", warning: null });
			expect(yield* derivePeerRange("~6.5.1", "lock", "^6.4.0")).toEqual({ range: "~6.5.1", warning: null });
		}),
	);

	it.effect("lock-minor on an exact prerelease keeps the peer's operator and still warns", () =>
		Effect.gen(function* () {
			const result = yield* derivePeerRange("3.0.0-next.8", "lock-minor", "^3.0.0-next.7");
			expect(result.range).toBe("^3.0.0-next.8");
			expect(result.warning?.kind).toBe("lock-minor-prerelease");
		}),
	);
});
