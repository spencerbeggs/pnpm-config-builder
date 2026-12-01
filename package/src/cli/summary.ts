import type { Document, Inline } from "@effected/cli-kit";
import { Doc, Fmt } from "@effected/cli-kit";
import { row, tone } from "./render/tone.js";
import type { RejectedEdit } from "./validate.js";
import { WORKSPACE_ROW_NOTE, cellTone, displayCandidates, familyDetail, peerFor, tableLayout } from "./walk-reducer.js";
import type { Decision } from "./walk-types.js";

/** The interop section of an interactive summary: the unresolved conflicts. @internal */
export interface InteropSummary {
	readonly conflicts: readonly { readonly pkg: string; readonly ceiling: string; readonly blockedBy: string }[];
}

/** A locked family as `--preview --full` prints it: the dialog's group row, without its toggle. @internal */
export interface LockedFamilyRow {
	readonly catalog: string;
	readonly family: string;
	readonly members: number;
	readonly newer: number;
}

/**
 * What the display filter left out of a summary, so its tally still covers
 * every evaluated entry: counts of the hidden rows, and the locked family rows
 * a `--full` run prints in their catalogs.
 *
 * @internal
 */
export interface SummaryScope {
	readonly hidden: {
		readonly upToDate: number;
		readonly workspace: number;
		readonly families: number;
		readonly members: number;
	};
	readonly locked: readonly LockedFamilyRow[];
	/**
	 * The table's rows in config order: an index into the summary's decisions,
	 * or a locked family row, which sits where the family's first member does,
	 * as in the dialog. Absent, the decisions print in their own order.
	 */
	readonly order?: ReadonlyArray<number | LockedFamilyRow>;
}

const HIDDEN = " (hidden; --full shows them)";

/**
 * Build the pending-decisions summary as a document: one table row per
 * decision — mirroring the interactive selection table, catalog headers,
 * chosen bubble filled — then a dim tally, interop conflicts, and any
 * rejected edits. Pure; the renderer the audience picks decides colour.
 *
 * @internal
 */
export function summaryDoc(
	decisions: readonly Decision[],
	interop?: InteropSummary,
	rejected?: readonly RejectedEdit[],
	scope?: SummaryScope,
): Document {
	const lines: Array<ReadonlyArray<Inline>> = [];
	let toUpdate = 0;
	let major = 0;
	let resync = 0;
	let upToDate = 0;
	let workspace = 0;
	const hidden = scope?.hidden ?? { upToDate: 0, workspace: 0, families: 0, members: 0 };
	const lockedRows = [...(scope?.locked ?? [])];
	// Rows in config order, a family row where its first member sits. With no
	// order given, the decisions come first and each family row closes its catalog.
	const slots: ReadonlyArray<number | LockedFamilyRow> = scope?.order ?? [...decisions.keys(), ...lockedRows];

	// The same geometry as the interactive table, so the summary mirrors it.
	const { pkgWidth, maxCells, blankCell, cellText } = tableLayout(decisions.map((d) => d.item));

	let lastCatalog: string | null = null;
	const header = (catalog: string): void => {
		if (catalog === lastCatalog) return;
		lastCatalog = catalog;
		lines.push(row(" ", 0, [tone(`── catalog: ${catalog} ──`, "unchanged")]));
	};
	for (const slot of slots) {
		if (typeof slot !== "number") {
			// A catalog whose only rows are a locked family still gets its header.
			header(slot.catalog);
			lines.push(
				row(" ", 0, [
					tone(`▸ family: ${slot.family}`, "plain"),
					tone(`  (${familyDetail(slot.members, slot.newer)})`, "unchanged"),
				]),
			);
			continue;
		}
		const decision = decisions[slot];
		if (decision === undefined) continue;
		const { item, chosen } = decision;
		const { entry } = item;
		header(entry.catalog);
		if (item.readOnly === true) {
			// Context only, as in the dialog: its current version, never a candidate.
			workspace++;
			lines.push(
				row(" ", 0, [
					tone(`${Fmt.pad(entry.pkg, pkgWidth + 2)}${entry.currentRange}  ${WORKSPACE_ROW_NOTE}`, "unchanged"),
				]),
			);
			continue;
		}
		const cells = displayCandidates(item);
		const content: Inline[] = [tone(Fmt.pad(entry.pkg, pkgWidth + 2), "plain")];
		for (const c of cells) {
			const selected = c.kind === chosen.kind;
			content.push(tone(cellText(c, selected), cellTone(c, selected) ?? "unchanged"));
		}
		for (let ci = cells.length; ci < maxCells; ci++) {
			content.push(tone(blankCell, "plain"));
		}
		content.push(tone(`│ ${peerFor(item, chosen)}`, "unchanged"));
		lines.push(row(chosen.kind === "keep" ? " " : "~", 0, content));
		if (item.peerWarning) {
			lines.push(row("⚠", 1, [tone(item.peerWarning.message, "warn")]));
		}
		if (chosen.kind !== "keep") {
			toUpdate++;
			if (chosen.isMajor) major++;
		} else if (entry.peer && item.driftPeer) {
			resync++;
		} else {
			upToDate++;
		}
	}
	// Every evaluated entry is counted, whatever the display filter hid.
	const tally = [
		`${toUpdate} to update`,
		`${major} major`,
		`${resync} resync`,
		`${upToDate + hidden.upToDate} up to date${hidden.upToDate > 0 ? HIDDEN : ""}`,
	];
	if (workspace + hidden.workspace > 0) {
		tally.push(`${workspace + hidden.workspace} workspace${hidden.workspace > 0 ? HIDDEN : ""}`);
	}
	const families = lockedRows.length + hidden.families;
	if (families > 0) {
		const members = lockedRows.reduce((n, r) => n + r.members, 0) + hidden.members;
		tally.push(
			`${families} locked ${families === 1 ? "family" : "families"} (${Fmt.plural(members, "member")})${hidden.families > 0 ? HIDDEN : ""}`,
		);
	}
	lines.push(row(" ", 0, [tone(tally.join(" · "), "unchanged")]));
	if (interop) {
		for (const c of interop.conflicts) {
			lines.push(row("⚠", 0, [tone(`${c.pkg} (kept ${c.ceiling}) blocked by ${c.blockedBy}`, "warn")]));
		}
	}
	// Table rows: each kept whole on one line at any width, as the table is.
	return Doc.concat(
		Doc.lines(lines, { wrap: false }),
		rejected !== undefined &&
			rejected.length > 0 && [
				Doc.line(""),
				Doc.lines(
					[
						row("⚠", 0, [tone("Rejected (no published version satisfies these):", "warn")]),
						...rejected.map((r) => row("⚠", 1, [tone(`${r.pkg} ${r.kind} ${r.value} — ${r.reason}`, "warn")])),
					],
					{ wrap: false },
				),
			],
	);
}
