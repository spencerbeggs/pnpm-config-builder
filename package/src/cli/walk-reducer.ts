import { Fmt } from "@effected/cli-kit";
import type { Candidate } from "./types.js";
import type { Decision, WalkItem } from "./walk-types.js";

/** The note on a workspace row, which `upgrade` shows as context and `sync` moves. @internal */
export const WORKSPACE_ROW_NOTE = "(workspace; sync moves it)";

/**
 * The detail of a locked family's row: how many members it holds and how many
 * have a newer version on offer. The dialog and `--preview --full` both print it.
 *
 * @internal
 */
export function familyDetail(memberCount: number, newer: number): string {
	return `${Fmt.plural(memberCount, "member")}, locked${newer > 0 ? `, ${newer} newer` : ""}`;
}

/** State of the interactive table: one radio-group selection per row. */
export interface TableState {
	/** Index into `tableRows(items, open)` of the row under the cursor. */
	readonly cursor: number;
	/** Selected index into `displayCandidates(items[i])`, per item. 0 is always keep. */
	readonly picks: readonly number[];
	/** The family groups the user opened; a closed group's members are hidden and unpicked. */
	readonly open: readonly string[];
	readonly done: boolean;
}

/**
 * One line of the table: an item, or the header of a locked family whose
 * members (indexes into `items`) follow it while it is open.
 *
 * @internal
 */
export type TableRow =
	| { readonly kind: "item"; readonly index: number }
	| { readonly kind: "group"; readonly family: string; readonly catalog: string; readonly members: readonly number[] };

/**
 * A key the table responds to. There is no cancel: Esc and Ctrl-C belong to
 * the screen host (`CliUi`), which ends the screen as `Cancelled`. `toggle`
 * opens or closes the family group under the cursor.
 */
export type TableKey = "up" | "down" | "left" | "right" | "toggle" | "submit";

const ORDER: Record<Candidate["kind"], number> = { keep: 0, "in-range": 1, minor: 2, latest: 3 };

/** Trailing annotation appended to a major candidate's cell, e.g. " ⚠ major". @internal */
export const MAJOR_SUFFIX = " ⚠ major";
/** Filled / hollow radio glyphs, matching `pnpm up -i`. @internal */
export const SELECTED = "●";
/** @internal */
export const UNSELECTED = "○";
/** "● " / "○ " glyph-plus-space prefix width, common to every cell. */
const BUBBLE_WIDTH = 2;

/** The column geometry shared by the interactive table and its summary mirror. @internal */
export interface TableLayout {
	/** Widest package name in terminal columns (`Fmt.width`); the name column is padded to this plus two. */
	readonly pkgWidth: number;
	/** Widest candidate cell in terminal columns (range text plus the major suffix when present). */
	readonly cellWidth: number;
	/** Cells per row — every row emits this many, blank-padded. */
	readonly maxCells: number;
	/** A blank placeholder cell of the same width as a real one. */
	readonly blankCell: string;
	/** A candidate's cell text: bubble, padded range (+ major suffix), two-space gutter. */
	readonly cellText: (c: Candidate, selected: boolean) => string;
}

/**
 * Compute the table geometry once for a set of rows. The range and the major
 * suffix are padded TOGETHER so a major annotation never shifts a later
 * column, and every row emits `maxCells` cells so the peer separator lands
 * in the same column regardless of how many candidates a row has. Widths are
 * terminal columns (`Fmt.width`) and padding is `Fmt.pad`, so a wide character
 * in a name or range keeps every later column aligned.
 *
 * @internal
 */
export function tableLayout(items: readonly WalkItem[]): TableLayout {
	const cells = items.map(displayCandidates);
	const pkgWidth = items.length ? Math.max(...items.map((i) => Fmt.width(i.entry.pkg))) : 0;
	const cellWidth = items.length
		? Math.max(...cells.flatMap((cs) => cs.map((c) => Fmt.width(`${c.range}${c.isMajor ? MAJOR_SUFFIX : ""}`))))
		: 0;
	const maxCells = items.length ? Math.max(...cells.map((cs) => cs.length)) : 0;
	return {
		pkgWidth,
		cellWidth,
		maxCells,
		blankCell: `${" ".repeat(BUBBLE_WIDTH + cellWidth)}  `,
		cellText: (c, selected) =>
			`${selected ? SELECTED : UNSELECTED} ${Fmt.pad(`${c.range}${c.isMajor ? MAJOR_SUFFIX : ""}`, cellWidth)}  `,
	};
}

/**
 * The row's options in display order: keep first (always index 0, always the
 * default), then the in-range bump, then the latest-overall bump. `planEntry`
 * emits them in the opposite order, with keep last.
 *
 * @internal
 */
export function displayCandidates(item: WalkItem): readonly Candidate[] {
	return [...item.candidates].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
}

/**
 * The table's rows in display order. Items keep their order, except that a
 * family's members gather under one group header placed where its first
 * member was; the members are listed only while the group is open.
 *
 * @internal
 */
export function tableRows(items: readonly WalkItem[], open: readonly string[]): TableRow[] {
	const rows: TableRow[] = [];
	const grouped = new Set<string>();
	items.forEach((item, index) => {
		const family = item.entry.family;
		if (family === undefined) {
			rows.push({ kind: "item", index });
			return;
		}
		if (grouped.has(family)) return;
		grouped.add(family);
		const members = items.flatMap((it, i) => (it.entry.family === family ? [i] : []));
		rows.push({ kind: "group", family, catalog: item.entry.catalog, members });
		if (open.includes(family)) for (const i of members) rows.push({ kind: "item", index: i });
	});
	return rows;
}

/** Whether the cursor may rest on a row: a group header, or any item but a read-only one. */
function navigable(row: TableRow, items: readonly WalkItem[]): boolean {
	return row.kind === "group" || items[row.index]?.readOnly !== true;
}

/** Whether a row has something to apply: an item not up to date, or a group with such a member. */
function actionable(row: TableRow, items: readonly WalkItem[]): boolean {
	const indexes = row.kind === "group" ? row.members : [row.index];
	return indexes.some((i) => items[i] !== undefined && !items[i].upToDate && items[i].readOnly !== true);
}

/**
 * Initialize the table: keep selected on every row (so the default state applies
 * nothing), and the cursor on the first actionable row. Since every discovered
 * row is shown — up-to-date rows included, as context — the cursor skips past any
 * leading inert keep-only rows to land where the user can act; it falls back to
 * the first row it may rest on (never a read-only one), then to row 0.
 * `open` names the family groups to show opened (`upgrade --family`).
 *
 * @internal
 */
export function initTable(items: readonly WalkItem[], open: readonly string[] = []): TableState {
	const rows = tableRows(items, open);
	const first = rows.findIndex((r) => actionable(r, items));
	const resting = rows.findIndex((r) => navigable(r, items));
	return {
		cursor: first !== -1 ? first : resting !== -1 ? resting : 0,
		picks: items.map(() => 0),
		open: [...open],
		done: false,
	};
}

const clamp = (n: number, max: number) => (n < 0 ? 0 : Math.min(n, max));

/** The next row from `from` in direction `step` the cursor may rest on, or `from` when there is none. */
function moveCursor(rows: readonly TableRow[], items: readonly WalkItem[], from: number, step: 1 | -1): number {
	for (let i = from + step; i >= 0 && i < rows.length; i += step) {
		if (navigable(rows[i], items)) return i;
	}
	return from;
}

/**
 * Advance the table by a key. up/down move between the rows the cursor may
 * rest on, skipping read-only ones; left/right move the radio selection
 * within the item under the cursor, and on a group header close and open
 * it, as `toggle` does. Closing a group resets its members to keep, so a
 * hidden row never applies a change. Both axes clamp at their ends rather
 * than wrapping.
 *
 * @internal
 */
export function tableStep(state: TableState, items: readonly WalkItem[], key: TableKey): TableState {
	if (state.done) return state;
	if (key === "submit") return { ...state, done: true };
	if (items.length === 0) return state;
	const rows = tableRows(items, state.open);
	if (key === "up" || key === "down") {
		return { ...state, cursor: moveCursor(rows, items, state.cursor, key === "down" ? 1 : -1) };
	}
	const row = rows[state.cursor];
	if (row === undefined) return state;
	if (row.kind === "group") {
		const isOpen = state.open.includes(row.family);
		const wantOpen = key === "toggle" ? !isOpen : key === "right";
		if (wantOpen === isOpen) return state;
		if (wantOpen) return { ...state, open: [...state.open, row.family] };
		const picks = state.picks.map((p, i) => (row.members.includes(i) ? 0 : p));
		return { ...state, open: state.open.filter((f) => f !== row.family), picks };
	}
	if (key === "toggle" || items[row.index]?.readOnly === true) return state;
	const count = displayCandidates(items[row.index]).length;
	const delta = key === "right" ? 1 : -1;
	const picks = [...state.picks];
	picks[row.index] = clamp(picks[row.index] + delta, count - 1);
	return { ...state, picks };
}

/**
 * Project the table's selections into decisions, one per row.
 *
 * @internal
 */
export function tableDecisions(state: TableState, items: readonly WalkItem[]): Decision[] {
	return items.map((item, i) => ({ item, chosen: displayCandidates(item)[state.picks[i] ?? 0] }));
}

/**
 * The peer range that would be written for a row's currently chosen candidate.
 * Non-keep candidates carry their own recomputed `peerRange`; keep reuses
 * whichever peer source the item already resolved (a drift resync or the
 * entry's existing literal), falling back to an
 * em dash placeholder when none applies.
 *
 * @internal
 */
export function peerFor(item: WalkItem, chosen: Candidate): string {
	if (chosen.kind !== "keep") return chosen.peerRange ?? "—";
	if (item.driftPeer) return item.driftPeer;
	return item.entry.peer?.value ?? "—";
}

/**
 * The tone of one candidate cell, or null for the default (untoned) text.
 *
 * Only a SELECTED UPGRADE is toned — `added` for in-range, `changed` for a
 * major. A selected KEEP is deliberately left untoned in the interactive
 * table: it is the current value, not a change, and dimming it made the column
 * the eye lands on first read as disabled. Unselected cells are always
 * default. Shared by the table and its summary mirror so the two agree.
 *
 * @internal
 */
export function cellTone(candidate: Candidate, selected: boolean): "added" | "changed" | null {
	if (!selected || candidate.kind === "keep") return null;
	return candidate.isMajor ? "changed" : "added";
}
