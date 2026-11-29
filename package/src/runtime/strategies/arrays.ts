import type { Strategy } from "../types.js";

/** Code-unit order: locale-independent, so the render is the same on every machine. */
const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Union `managed` with `local` (when present), deduped and sorted for a stable render. @internal */
export function unionSort(managed: readonly string[], local: readonly string[] | undefined): string[] {
	const set = new Set(managed);
	for (const item of local ?? []) set.add(item);
	return [...set].sort(byCodeUnit);
}

/**
 * Union + sort string arrays; child entries are added to the managed set. Quiet.
 *
 * @internal
 */
export const arrayUnion: Strategy = (base, local) => ({
	merged: unionSort((base ?? []) as string[], local as string[] | undefined),
	divergences: [],
});

/**
 * Per-axis union of two records of string arrays, sorted by key; drops empty
 * axes. Shared by the strategy and by `export`'s keep-the-file merge.
 *
 * @internal
 */
export function unionRecord(
	managed: Record<string, readonly string[] | undefined>,
	child: Record<string, readonly string[] | undefined>,
): Record<string, string[]> {
	const keys = new Set([...Object.keys(managed), ...Object.keys(child)]);
	const result: Record<string, string[]> = {};
	for (const key of [...keys].sort(byCodeUnit)) {
		const merged = unionSort(managed[key] ?? [], child[key]);
		if (merged.length > 0) result[key] = merged;
	}
	return result;
}

/**
 * Per-axis union of a record of string arrays; drops empty axes. Quiet.
 *
 * @internal
 */
export const arrayRecordUnion: Strategy = (base, local) => ({
	merged: unionRecord(
		(base ?? {}) as Record<string, readonly string[] | undefined>,
		(local ?? {}) as Record<string, readonly string[] | undefined>,
	),
	divergences: [],
});

/**
 * A settings section with list and scalar keys (`audit`, `update`): a key whose
 * managed or local value is a string list is unioned like `arrayUnion`, so a
 * consumer's `audit.ignore` adds to the managed advisories instead of replacing
 * them; any other key is `child ?? managed`. Quiet.
 *
 * @internal
 */
export const sectionMerge: Strategy = (base, local) => {
	const managed = (base ?? {}) as Record<string, unknown>;
	const child = (local ?? {}) as Record<string, unknown>;
	const result: Record<string, unknown> = {};
	for (const key of [...new Set([...Object.keys(managed), ...Object.keys(child)])].sort(byCodeUnit)) {
		const m = managed[key];
		const c = child[key];
		if (Array.isArray(m) || Array.isArray(c)) {
			result[key] = unionSort(Array.isArray(m) ? (m as string[]) : [], Array.isArray(c) ? (c as string[]) : undefined);
		} else {
			const value = c ?? m;
			if (value !== undefined) result[key] = value;
		}
	}
	return { merged: result, divergences: [] };
};
