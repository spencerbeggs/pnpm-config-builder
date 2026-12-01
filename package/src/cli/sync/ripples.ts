import { Effect } from "effect";
import { derivePeerRange } from "../peer-range.js";
import type { CatalogEntry, Edit } from "../types.js";
import type { ReleasePlanMap } from "./release-plan.js";

/**
 * A catalog entry whose range does not name the version the release plan would
 * release.
 *
 * @internal
 */
export interface Ripple {
	readonly catalog: string;
	readonly pkg: string;
	/** The entry's current range literal, unquoted. */
	readonly from: string;
	/** The range the plan calls for, operator preserved. */
	readonly to: string;
	/**
	 * The recomputed peer range; undefined when the entry derives none: no peer
	 * at all, or a hand-set string peer, which a ripple leaves as written.
	 */
	readonly peer: string | undefined;
	/**
	 * Present when the peer derivation degraded (`lock-minor` on a prerelease
	 * pins the exact version instead). A warning for the reader, never a failure.
	 */
	readonly warning?: string;
}

/**
 * Catalog entries whose range does not name the version the plan would release.
 *
 * @remarks
 * The peer follows the entry's strategy through `derivePeerRange`, so `lock`
 * pins it and `lock-minor` floors it. Only `peer: { value, strategy }` is
 * derived: a bare-string peer is hand-set, so it keeps its value, and an
 * entry with no peer keeps none.
 *
 * @internal
 */
export const rippleMismatches = Effect.fn("Sync.rippleMismatches")(function* (
	entries: readonly CatalogEntry[],
	plan: ReleasePlanMap,
) {
	const ripples: Ripple[] = [];
	for (const entry of entries) {
		const planned = plan.get(entry.pkg);
		if (planned === undefined) continue;
		const to = `${entry.operator}${planned}`;
		if (entry.currentRange === to) continue;
		// `to` is a plan version behind an operator the entry already parsed, so
		// derivation cannot reject it: a failure here is a defect, not input.
		const derived =
			entry.peer === undefined || entry.strategy === undefined
				? undefined
				: yield* Effect.orDie(derivePeerRange(to, entry.strategy, entry.peer.value));
		const warning = derived?.warning?.message;
		ripples.push({
			catalog: entry.catalog,
			pkg: entry.pkg,
			from: entry.currentRange,
			to,
			peer: derived?.range,
			...(warning !== undefined ? { warning } : {}),
		});
	}
	return ripples as readonly Ripple[];
});

/**
 * Span edits that bring each rippled entry's `range` and `peer` literals to the
 * planned values, quoted. Nothing else in the source is touched.
 *
 * @internal
 */
export function rippleEdits(entries: readonly CatalogEntry[], ripples: readonly Ripple[]): readonly Edit[] {
	const edits: Edit[] = [];
	for (const ripple of ripples) {
		const entry = entries.find((e) => e.catalog === ripple.catalog && e.pkg === ripple.pkg);
		if (entry === undefined) continue;
		edits.push({ span: entry.rangeSpan, text: JSON.stringify(ripple.to) });
		if (entry.peer !== undefined && ripple.peer !== undefined) {
			edits.push({ span: entry.peer.span, text: JSON.stringify(ripple.peer) });
		}
	}
	return edits;
}
