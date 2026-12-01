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
	const shown = new Set<string>();
	const lockedFor = (catalog: string): void => {
		if (shown.has(catalog)) return;
		shown.add(catalog);
		for (const f of lockedRows.filter((r) => r.catalog === catalog)) {
			lines.push(
				row(" ", 0, [
					tone(`▸ family: ${f.family}`, "plain"),
					tone(`  (${familyDetail(f.members, f.newer)})`, "unchanged"),
				]),
			);
		}
	};

	// The same geometry as the interactive table, so the summary mirrors it.
	const { pkgWidth, maxCells, blankCell, cellText } = tableLayout(decisions.map((d) => d.item));

	let lastCatalog: string | null = null;
	for (const { item, chosen } of decisions) {
		const { entry } = item;
		if (entry.catalog !== lastCatalog) {
			if (lastCatalog !== null) lockedFor(lastCatalog);
			lastCatalog = entry.catalog;
			lines.push(row(" ", 0, [tone(`── catalog: ${entry.catalog} ──`, "unchanged")]));
		}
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
	if (lastCatalog !== null) lockedFor(lastCatalog);
	// A catalog whose only rows are a locked family still gets its header.
	for (const catalog of new Set(lockedRows.map((r) => r.catalog))) {
		if (shown.has(catalog)) continue;
		lines.push(row(" ", 0, [tone(`── catalog: ${catalog} ──`, "unchanged")]));
		lockedFor(catalog);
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
