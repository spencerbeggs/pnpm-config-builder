/** @jsxRuntime automatic */
import { Fmt } from "@effected/cli-kit";
import type { Screen } from "@effected/cli-kit/ui";
import { KeyHelp, KeyTable, Styled, useKeys, useTerminalSize } from "@effected/cli-kit/ui";
import { Box, Text } from "ink";
import type { ReactElement } from "react";
import { useRef, useState } from "react";
import type { GroupModel, GroupPeers } from "../interop-live.js";
import { computeGroupPeers } from "../interop-live.js";
import { TONES } from "../render/tone.js";
import type { TableKey, TableState } from "../walk-reducer.js";
import {
	cellTone,
	displayCandidates,
	initTable,
	peerFor,
	tableDecisions,
	tableLayout,
	tableRows,
	tableStep,
} from "../walk-reducer.js";
import type { Decision, WalkItem } from "../walk-types.js";

/** What the upgrade table is drawn from. @internal */
export interface WalkScreenProps {
	readonly items: readonly WalkItem[];
	/** Draw the dry-run banner: the walk behaves identically but nothing is written. */
	readonly dryRun: boolean;
	/** Packages the registry could not resolve — surfaced so a typo is never silently dropped. */
	readonly unresolved: readonly string[];
	/** Per-catalog interop models: enable live peer-floor + conflict recompute as picks change. */
	readonly interopModels: ReadonlyMap<string, GroupModel>;
	/** Family groups to show opened at the start (`upgrade --family`). */
	readonly open?: readonly string[];
}

/**
 * The table's keys: arrows (or vim keys) to move and pick, Enter to finish,
 * and space to open a family group, listed only when a group exists so the
 * help line keeps its width. Esc and Ctrl-C are the host's.
 */
function walkKeys(dryRun: boolean, families: boolean): KeyTable<TableKey> {
	return KeyTable.make<TableKey>([
		{ keys: ["up", { char: "k" }], action: "up", help: "previous" },
		{ keys: ["down", { char: "j" }], action: "down", help: "next" },
		{ keys: ["left", { char: "h" }], action: "left", help: "older" },
		{ keys: ["right", { char: "l" }], action: "right", help: "newer" },
		{ keys: ["enter"], action: "submit", help: dryRun ? "preview" : "update" },
		...(families ? [{ keys: ["space" as const], action: "toggle" as const, help: "family" }] : []),
	]);
}

/**
 * Lines the table's chrome takes besides its rows: title, banners, spacer, key
 * help — plus one, because Ink treats a frame as tall as the terminal as
 * fullscreen and clears the screen and its scrollback on every redraw.
 */
function chromeHeight(props: WalkScreenProps): number {
	return 4 + (props.dryRun ? 1 : 0) + (props.unresolved.length > 0 ? 1 : 0);
}

/**
 * The interactive upgrade table. Every package is one row; each row is a radio
 * group over its candidates with keep (index 0) preselected, so the default
 * state of the table applies nothing. A workspace entry is a read-only row
 * showing its current version, which the cursor skips (`sync` moves it). A
 * locked family is one group row; its members are listed, and selectable,
 * only once the group is opened (space, or right; left closes it). Enter resolves the screen with one
 * decision per row; Esc and Ctrl-C cancel it (the host's `Cancelled`).
 *
 * @internal
 */
export function makeWalkScreen(props: WalkScreenProps): Screen<Decision[]> {
	const { items, dryRun, unresolved, interopModels, open = [] } = props;
	const keys = walkKeys(
		dryRun,
		items.some((i) => i.entry.family !== undefined),
	);
	return ({ resolve }) => {
		const Walk = (): ReactElement => {
			// The ref is the table's current state; `state` only drives the render.
			// Ink hands every key of one stdin read to the handler before React
			// re-renders, so stepping from the ref (not a render closure) keeps a
			// pasted or fast-typed burst correct — and resolving here, outside a state
			// updater, keeps the host's update out of React's render.
			const table = useRef<TableState>(initTable(items, open));
			const [state, setState] = useState<TableState>(table.current);
			const { columns, rows: termRows } = useTerminalSize();

			useKeys(keys, (key) => {
				const current = table.current;
				const next = tableStep(current, items, key);
				table.current = next;
				setState(next);
				if (next.done && !current.done) resolve(tableDecisions(next, items));
			});

			if (state.done) return <Text>Done.</Text>;

			const { pkgWidth, cellWidth, maxCells, blankCell, cellText } = tableLayout(items);
			// Columns consumed by everything left of a row's trailing annotation, so a long
			// peer-conflict message is truncated to the terminal width instead of wrapping
			// and shearing the column alignment. Each cell is `bubble+space+cell+2`.
			const fixedPrefix = 2 + (pkgWidth + 2) + maxCells * (cellWidth + 4) + 2;

			// Scroll the window to keep the cursor visible. Catalog headers share the
			// window, so reserve a line for each catalog; never fewer than three rows.
			const tableRowsNow = tableRows(items, state.open);
			const catalogs = new Set(items.map((i) => i.entry.catalog)).size;
			const height = Math.max(3, Math.min(tableRowsNow.length, termRows - chromeHeight(props) - catalogs));
			const start = Math.max(0, Math.min(state.cursor - Math.floor(height / 2), tableRowsNow.length - height));
			const visible = tableRowsNow.slice(start, start + height);

			// Live interop peer floors + conflicts, recomputed from the CURRENT picks so
			// changing any member's version instantly updates every dependent's peer and
			// surfaces combos that no longer satisfy an in-group peer.
			const interopPeers = new Map<string, GroupPeers>();
			for (const [catalog, model] of interopModels) {
				const selected = new Map<string, string>();
				items.forEach((it, idx) => {
					if (it.entry.catalog !== catalog) return;
					const cand = displayCandidates(it)[state.picks[idx] ?? 0];
					if (cand) selected.set(it.entry.pkg, cand.version);
				});
				interopPeers.set(catalog, computeGroupPeers(model, selected));
			}

			const rows: ReactElement[] = [];
			let lastCatalog: string | null = null;
			visible.forEach((row, offset) => {
				const onCursor = start + offset === state.cursor;
				const rowCatalog = row.kind === "group" ? row.catalog : items[row.index].entry.catalog;
				if (rowCatalog !== lastCatalog) {
					lastCatalog = rowCatalog;
					rows.push(
						<Text key={`cat-${lastCatalog}`}>
							<Styled token="muted">{`  ── catalog: ${Fmt.sanitize(lastCatalog)} ──`}</Styled>
						</Text>,
					);
				}
				const cursorMark = onCursor ? <Styled token="accent">❯ </Styled> : "  ";
				if (row.kind === "group") {
					const isOpen = state.open.includes(row.family);
					const newer = row.members.filter((m) => !items[m].upToDate).length;
					const detail = `${Fmt.plural(row.members.length, "member")}, locked${newer > 0 ? `, ${newer} newer` : ""}`;
					rows.push(
						<Text key={`fam-${row.family}`} wrap="truncate-end">
							{cursorMark}
							<Text bold={onCursor}>{`${isOpen ? "▾" : "▸"} family: ${Fmt.sanitize(row.family)}`}</Text>
							<Styled token="muted">{`  (${detail}${isOpen ? "" : "; space opens"})`}</Styled>
						</Text>,
					);
					return;
				}
				const i = row.index;
				const item = items[i];
				if (item.readOnly === true) {
					// Context only: its current version, never a candidate to pick.
					rows.push(
						<Text key={`${item.entry.catalog}/${item.entry.pkg}`} wrap="truncate-end">
							{"  "}
							<Styled token="muted">
								{`${Fmt.pad(Fmt.sanitize(item.entry.pkg), pkgWidth + 2)}${Fmt.sanitize(item.entry.currentRange)}  (workspace; sync moves it)`}
							</Styled>
						</Text>,
					);
					return;
				}
				const pick = state.picks[i] ?? 0;
				const candidates = displayCandidates(item);
				const chosen = candidates[pick];
				// Interop rows show the live group-derived floor; everything else uses the
				// entry's own recomputed/keep peer.
				const gp = interopPeers.get(item.entry.catalog);
				const peerText = gp?.peer.get(item.entry.pkg) ?? (chosen === undefined ? "—" : peerFor(item, chosen));
				const conflict = gp?.conflict.get(item.entry.pkg);
				// Room left on the line for the trailing ⚠ annotation, after the peer cell.
				const room = Math.max(8, columns - fixedPrefix - Fmt.width(peerText) - 3);
				// One Text per row: its spans never shrink apart, so the columns stay
				// aligned, and a row wider than the terminal is cut at the end, not wrapped.
				rows.push(
					<Text key={`${item.entry.catalog}/${item.entry.pkg}`} wrap="truncate-end">
						{cursorMark}
						<Text bold={onCursor}>{Fmt.pad(Fmt.sanitize(item.entry.pkg), pkgWidth + 2)}</Text>
						{candidates.map((c, ci) => {
							const t = cellTone(c, ci === pick);
							const text = cellText(c, ci === pick);
							return t === null ? (
								text
							) : (
								<Styled key={c.kind} token={TONES[t]}>
									{text}
								</Styled>
							);
						})}
						{blankCell.repeat(maxCells - candidates.length)}
						<Styled token="muted">{`│ ${peerText}`}</Styled>
						{conflict ? (
							<Styled token="failure">{Fmt.truncate(`  ⚠ needs ${Fmt.sanitize(conflict)}`, room)}</Styled>
						) : null}
						{item.peerWarning ? (
							<Styled token="failure">{Fmt.truncate(`  ⚠ ${Fmt.sanitize(item.peerWarning.message)}`, room)}</Styled>
						) : null}
					</Text>,
				);
			});

			return (
				<Box flexDirection="column">
					<Text bold wrap="truncate-end">
						{dryRun ? "Choose versions to preview" : "Choose versions to update"}
					</Text>
					{dryRun ? (
						<Text wrap="truncate-end">
							<Styled token="warning">DRY RUN — nothing will be written to the config</Styled>
						</Text>
					) : null}
					{
						// An unresolvable package has no row of its own — it plans to keep-only and is
						// filtered out as "up to date". Without this banner the author would never learn
						// that a name in their config does not exist in the registry.
						unresolved.length > 0 ? (
							<Text wrap="truncate-end">
								<Styled token="failure">
									{`⚠ Could not resolve from the registry — check for a typo: ${unresolved.map(Fmt.sanitize).join(", ")}`}
								</Styled>
							</Text>
						) : null
					}
					<Box height={1} />
					{rows}
					<KeyHelp tables={[keys]} />
				</Box>
			);
		};
		return <Walk />;
	};
}
