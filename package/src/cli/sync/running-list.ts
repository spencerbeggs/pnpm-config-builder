import type { ChangesetRenderError } from "@effected/changesets";
import { ChangesetFile } from "@effected/changesets";
import type { Result } from "effect";
import type { CatalogEntry } from "../types.js";

/**
 * One catalogued version move, with the peer range the rewrite settled on.
 *
 * @internal
 */
export interface CatalogMove {
	readonly catalog: string;
	readonly pkg: string;
	readonly from: string;
	readonly to: string;
	/** Absent only when the entry declares no peer. */
	readonly peer: string | undefined;
}

/**
 * The live catalog entries by package, for one catalog name.
 *
 * @internal
 */
export type CurrentCatalog = (catalog: string) => ReadonlyMap<string, CatalogEntry>;

/**
 * The config's catalog entries by catalog name, then package: the
 * {@link CurrentCatalog} that {@link mergeMoves} and {@link staleMoves} read.
 *
 * @internal
 */
export function currentCatalogs(entries: readonly CatalogEntry[]): CurrentCatalog {
	const byCatalog = new Map<string, Map<string, CatalogEntry>>();
	for (const entry of entries) {
		const group = byCatalog.get(entry.catalog) ?? new Map<string, CatalogEntry>();
		group.set(entry.pkg, entry);
		byCatalog.set(entry.catalog, group);
	}
	return (catalog) => byCatalog.get(catalog) ?? new Map();
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** `4 catalog:effected versions`, pluralized. */
function moveSummary(catalog: string, count: number): string {
	return `${count} catalog:${catalog} version${count === 1 ? "" : "s"}`;
}

/** Moves grouped by catalog, each group sorted by package name. */
export function byCatalog(moves: readonly CatalogMove[]): [string, CatalogMove[]][] {
	const groups = new Map<string, CatalogMove[]>();
	for (const move of moves) {
		const group = groups.get(move.catalog) ?? [];
		group.push(move);
		groups.set(move.catalog, group);
	}
	return [...groups.entries()]
		.sort(([a], [b]) => compare(a, b))
		.map(([catalog, group]) => [catalog, group.sort((a, b) => compare(a.pkg, b.pkg))]);
}

/** `^0.13.0 -> ^0.13.1 (peer ^0.13.0)`; the peer parenthetical is dropped when unknown. */
function moveText(move: CatalogMove): string {
	const peer = move.peer === undefined ? "" : ` (peer ${move.peer})`;
	return `${move.from} -> ${move.to}${peer}`;
}

/**
 * The running-list changeset for a set of moves.
 *
 * @remarks
 * Names every package and both of its ranges: consumers take their ranges from
 * the catalog, so which packages moved and to what IS the release note. Moves
 * are grouped under one heading per catalog, so a catalog with no moves has
 * none. With no moves at all the body falls back to a one-line statement naming
 * every synced catalog in `catalogs`. The text format is byte-compatible with
 * the scripts this ports.
 *
 * @internal
 */
export function renderChangeset(
	pluginName: string,
	bump: "patch" | "minor",
	moves: readonly CatalogMove[],
	catalogs: readonly string[],
): Result.Result<string, ChangesetRenderError> {
	const names = catalogs.map((name) => `\`${name}\``);
	const synced =
		names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)} catalogs` : `${names[0] ?? ""} catalog`;
	const body =
		moves.length === 0
			? `- Synced the ${synced} to the current release versions`
			: byCatalog(moves)
					.map(([name, group]) => {
						const lines = group.map((move) => `- \`${move.pkg}\` ${moveText(move)}`);
						return `### Updates ${moveSummary(name, group.length)}\n\n${lines.join("\n")}`;
					})
					.join("\n\n");
	return ChangesetFile.renderResult({ releases: { [pluginName]: bump }, summary: `## Maintenance\n\n${body}` });
}

/** One `### Updates … catalog:<catalog> …` heading, capturing the catalog. */
const SECTION = /^### Updates \d+ catalog:(\S+) versions?$/;

/**
 * One move line as {@link renderChangeset} writes it.
 *
 * @remarks
 * Ranges may hold spaces (`^0.33.0 || ^0.34.0`), so none is matched as `\S+`: a
 * skipped line would drop that move on the next sync with no warning. The
 * ` -> ` and ` (peer ` separators split them; a semver range holds neither.
 */
const MOVE_LINE = /^- `([^`]+)` (.+?) -> (.+?)(?: \(peer (.+)\))?$/;

/**
 * The moves an existing running-list changeset records, read back from its body.
 *
 * @remarks
 * The inverse of {@link renderChangeset}. The fallback body, and any line that
 * is not a move under an `### Updates` heading, contributes nothing.
 *
 * @internal
 */
export function parseChangeset(text: string): CatalogMove[] {
	const moves: CatalogMove[] = [];
	let catalog: string | undefined;
	for (const line of text.split(/\r?\n/)) {
		const section = SECTION.exec(line);
		if (section !== null) {
			catalog = section[1];
			continue;
		}
		const move = MOVE_LINE.exec(line);
		if (move === null || catalog === undefined) continue;
		const [, pkg, from, to, peer] = move;
		if (pkg === undefined || from === undefined || to === undefined) continue;
		moves.push({ catalog, pkg, from, to, peer });
	}
	return moves;
}

/**
 * The moves the pending changeset should list once `fresh` lands on top of `pending`.
 *
 * @remarks
 * The changeset is the release's running list: a sync before the release adds to
 * it, never replaces it. A package already listed keeps its first `from`, the
 * range the last release published. Every listed package takes its `to` and peer
 * from `current`, so the list can never disagree with what ships. A move that
 * `current` has returned to its `from` drops out, and so does one whose package
 * left the catalog.
 *
 * @internal
 */
export function mergeMoves(
	pending: readonly CatalogMove[],
	fresh: readonly CatalogMove[],
	current: CurrentCatalog,
): CatalogMove[] {
	const merged = new Map<string, CatalogMove>();
	for (const move of [...pending, ...fresh]) {
		const key = `${move.catalog}\0${move.pkg}`;
		const first = merged.get(key);
		merged.set(key, first === undefined ? move : { ...move, from: first.from });
	}
	const out: CatalogMove[] = [];
	for (const move of merged.values()) {
		const entry = current(move.catalog).get(move.pkg);
		if (entry === undefined) continue;
		if (entry.currentRange === move.from) continue;
		out.push({ ...move, to: entry.currentRange, peer: entry.peer?.value });
	}
	return out;
}

/**
 * The listed moves whose `to` or peer no longer match the config, one line each.
 *
 * @remarks
 * A stale list fails the gate the way a stale config does: a changeset whose
 * ranges disagree with the config it ships beside describes a different release.
 *
 * @internal
 */
export function staleMoves(pending: readonly CatalogMove[], current: CurrentCatalog): string[] {
	const stale: string[] = [];
	for (const move of pending) {
		const entry = current(move.catalog).get(move.pkg);
		const range = entry?.currentRange;
		const peer = entry?.peer?.value;
		if (range !== move.to || peer !== move.peer) {
			stale.push(
				`  ${move.catalog}.${move.pkg}  listed ${moveText(move)}, config ${range ?? "(absent)"}${peer === undefined ? "" : ` (peer ${peer})`}`,
			);
		}
	}
	return stale;
}
