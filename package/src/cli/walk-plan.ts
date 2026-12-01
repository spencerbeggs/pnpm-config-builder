import { Effect } from "effect";
import { detectPeerDrift } from "./drift.js";
import type { PeerRangeError, PeerWarning } from "./peer-range.js";
import { derivePeerRange } from "./peer-range.js";
import { planEntry } from "./plan.js";
import type { CatalogEntry } from "./types.js";
import { versionKeyOf } from "./version-key.js";
import type { WalkItem } from "./walk-types.js";

/**
 * Build the interactive walk items: for each entry, its candidate list (from
 * planEntry against the resolved versions), an up-to-date flag (only the keep
 * candidate remains), any peer drift resync target, and any strategy/prerelease incompatibility warning.
 * A workspace entry is a read-only row: `sync` moves it, so it gets only its
 * keep candidate and no peer resync, whatever its versions say.
 *
 * @internal
 */
export function buildWalkItems(
	entries: readonly CatalogEntry[],
	versionsByPkg: ReadonlyMap<string, readonly string[]>,
): Effect.Effect<WalkItem[], PeerRangeError> {
	return Effect.gen(function* () {
		const items: WalkItem[] = [];
		for (const entry of entries) {
			if (entry.source === "workspace") {
				const [keep] = yield* planEntry(entry, []);
				items.push({ entry, candidates: [keep], upToDate: true, driftPeer: null, peerWarning: null, readOnly: true });
				continue;
			}
			// Route-aware lookup: the maps from resolveGatedVersions key each
			// (pkg × route) pair separately (see versionKeyOf).
			const versions = versionsByPkg.get(versionKeyOf(entry)) ?? [];
			const candidates = yield* planEntry(entry, [...versions]);
			const driftPeer = yield* detectPeerDrift(entry);
			let peerWarning: PeerWarning | null = null;
			if (entry.strategy && entry.strategy !== "interop") {
				peerWarning = (yield* derivePeerRange(entry.currentRange, entry.strategy, entry.peer?.value)).warning;
			}
			const upToDate = candidates.length === 1 && driftPeer === null;
			items.push({ entry, candidates, upToDate, driftPeer, peerWarning });
		}
		return items;
	});
}
