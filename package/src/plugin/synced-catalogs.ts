/**
 * The catalogs a raw `sync` block owns. Pure and free of Effect, so the build
 * (`freeze`, for the orphan rule) and the CLI (`sync`'s config) read the block
 * the same way.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The catalog of every sync pair in `sync`, in source order: each
 * `sync.catalogs[].catalog`, after the shorthand `sync.catalog` when it is
 * set. `undefined` when there is no `sync` block at all.
 *
 * @remarks
 * Total over any input. A block it cannot read owns nothing (`[]`), so the
 * build refuses its workspace entries rather than trusting a typo; the CLI's
 * decode names the malformed key. Both forms set at once read as their
 * union here, and the CLI refuses them.
 *
 * @internal
 */
export function syncedCatalogNames(sync: unknown): readonly string[] | undefined {
	if (sync === undefined) return undefined;
	if (!isRecord(sync)) return [];
	const names: string[] = [];
	if (typeof sync.catalog === "string") names.push(sync.catalog);
	if (Array.isArray(sync.catalogs)) {
		for (const pair of sync.catalogs) {
			if (isRecord(pair) && typeof pair.catalog === "string") names.push(pair.catalog);
		}
	}
	return names;
}
