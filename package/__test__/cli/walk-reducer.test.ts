import { Fmt } from "@effected/cli-kit";
import { describe, expect, it } from "vitest";
import type { Candidate, CatalogEntry } from "../../src/cli/types.js";
import {
	cellTone,
	displayCandidates,
	initTable,
	tableDecisions,
	tableLayout,
	tableRows,
	tableStep,
} from "../../src/cli/walk-reducer.js";
import type { WalkItem } from "../../src/cli/walk-types.js";

const entry = (pkg: string): CatalogEntry => ({
	catalog: "default",
	pkg,
	currentRange: "^1.0.0",
	operator: "^",
	rangeSpan: [0, 8],
});

const keep: Candidate = { kind: "keep", range: "^1.0.0", version: "1.0.0", isMajor: false };
const inRange: Candidate = { kind: "in-range", range: "^1.2.0", version: "1.2.0", isMajor: false };
const minor: Candidate = { kind: "minor", range: "^1.9.0", version: "1.9.0", isMajor: false };
const latest: Candidate = { kind: "latest", range: "^2.0.0", version: "2.0.0", isMajor: true };

const item = (pkg: string, candidates: readonly Candidate[]): WalkItem => ({
	entry: entry(pkg),
	candidates,
	upToDate: candidates.length === 1,
	driftPeer: null,
	peerWarning: null,
});

describe("displayCandidates", () => {
	it("puts keep first, then in-range, then latest", () => {
		const kinds = displayCandidates(item("a", [inRange, latest, keep])).map((c) => c.kind);
		expect(kinds).toEqual(["keep", "in-range", "latest"]);
	});

	it("returns a single keep for an up-to-date row", () => {
		expect(displayCandidates(item("a", [keep])).map((c) => c.kind)).toEqual(["keep"]);
	});

	it("orders keep, in-range, minor, latest", () => {
		const kinds = displayCandidates(item("a", [latest, minor, keep, inRange])).map((c) => c.kind);
		expect(kinds).toEqual(["keep", "in-range", "minor", "latest"]);
	});
});

describe("tableLayout", () => {
	// A range with a wide (two-column) character: the cell must pad to the same
	// terminal column as an ASCII one, or every later column shears.
	const wide: Candidate = { kind: "in-range", range: "^1.0.0-漢字", version: "1.0.0-漢字", isMajor: false };

	it("measures and pads cells in terminal columns", () => {
		const layout = tableLayout([item("a", [keep, wide]), item("b", [keep, inRange])]);
		expect(layout.cellWidth).toBe(Fmt.width("^1.0.0-漢字"));
		const widths = [keep, wide, inRange].map((c) => Fmt.width(layout.cellText(c, false)));
		expect(new Set(widths).size).toBe(1);
		expect(Fmt.width(layout.blankCell)).toBe(widths[0]);
	});

	it("measures the package column in terminal columns", () => {
		expect(tableLayout([item("漢字", [keep]), item("ab", [keep])]).pkgWidth).toBe(4);
	});
});

describe("initTable", () => {
	it("selects keep on every row and starts the cursor at the first row", () => {
		const items = [item("a", [inRange, keep]), item("b", [inRange, latest, keep])];
		const state = initTable(items);
		expect(state).toEqual({ cursor: 0, picks: [0, 0], open: [], done: false });
	});

	it("starts the cursor on the first actionable row when earlier rows are up to date", () => {
		// All rows are shown (up-to-date included), so the cursor should skip past
		// inert keep-only rows and land where the user can actually act.
		const items = [item("a", [keep]), item("b", [keep]), item("c", [inRange, keep])];
		expect(initTable(items).cursor).toBe(2);
	});

	it("starts the cursor at row 0 when every row is up to date", () => {
		const items = [item("a", [keep]), item("b", [keep])];
		expect(initTable(items).cursor).toBe(0);
	});
});

describe("tableStep", () => {
	const items = [item("a", [inRange, keep]), item("b", [inRange, latest, keep])];

	it("down and up move the cursor between rows, clamped at the ends", () => {
		let s = initTable(items);
		s = tableStep(s, items, "down");
		expect(s.cursor).toBe(1);
		s = tableStep(s, items, "down");
		expect(s.cursor).toBe(1);
		s = tableStep(s, items, "up");
		expect(s.cursor).toBe(0);
		s = tableStep(s, items, "up");
		expect(s.cursor).toBe(0);
	});

	it("right and left move the selection within a row, clamped at the ends", () => {
		let s = initTable(items);
		s = tableStep(s, items, "right");
		expect(s.picks[0]).toBe(1);
		s = tableStep(s, items, "right");
		expect(s.picks[0]).toBe(1); // row "a" has only keep + in-range
		s = tableStep(s, items, "left");
		expect(s.picks[0]).toBe(0);
		s = tableStep(s, items, "left");
		expect(s.picks[0]).toBe(0);
	});

	it("moves only the row under the cursor", () => {
		let s = initTable(items);
		s = tableStep(s, items, "down");
		s = tableStep(s, items, "right");
		expect(s.picks).toEqual([0, 1]);
	});

	it("submit ends the walk", () => {
		const s = tableStep(initTable(items), items, "submit");
		expect(s.done).toBe(true);
	});

	it("ignores further keys once done", () => {
		const done = tableStep(initTable(items), items, "submit");
		expect(tableStep(done, items, "down")).toBe(done);
	});
});

describe("tableDecisions", () => {
	const items = [item("a", [inRange, keep]), item("b", [inRange, latest, keep])];

	it("maps each row's pick to its chosen candidate", () => {
		let s = initTable(items);
		s = tableStep(s, items, "right"); // row a → in-range
		s = tableStep(s, items, "down");
		s = tableStep(s, items, "right");
		s = tableStep(s, items, "right"); // row b → latest
		const decisions = tableDecisions(s, items);
		expect(decisions.map((d) => d.chosen.kind)).toEqual(["in-range", "latest"]);
		expect(decisions.map((d) => d.item.entry.pkg)).toEqual(["a", "b"]);
	});

	it("defaults every row to keep", () => {
		const decisions = tableDecisions(initTable(items), items);
		expect(decisions.map((d) => d.chosen.kind)).toEqual(["keep", "keep"]);
	});
});

describe("cellTone", () => {
	// A selected KEEP must NOT be toned. It is the current value, not a change,
	// and dimming it made the leftmost column — the one the eye lands on first —
	// read as disabled. Regression guard: this returned "gray" before.
	it("leaves a selected keep untoned", () => {
		expect(cellTone(keep, true)).toBeNull();
	});

	it("tones a selected in-range upgrade as added and a selected major as changed", () => {
		expect(cellTone(inRange, true)).toBe("added");
		expect(cellTone(latest, true)).toBe("changed");
	});

	it("leaves every unselected candidate untoned", () => {
		expect(cellTone(keep, false)).toBeNull();
		expect(cellTone(inRange, false)).toBeNull();
		expect(cellTone(latest, false)).toBeNull();
	});
});

describe("read-only workspace rows", () => {
	const workspace = (pkg: string): WalkItem => ({
		...item(pkg, [keep]),
		entry: { ...entry(pkg), source: "workspace" },
		readOnly: true,
	});
	const items = [item("a", [inRange, keep]), workspace("w"), item("b", [inRange, keep])];

	it("workspace rows are read-only and navigation skips them", () => {
		let s = initTable(items);
		expect(s.cursor).toBe(0);
		s = tableStep(s, items, "down");
		expect(s.cursor).toBe(2);
		s = tableStep(s, items, "up");
		expect(s.cursor).toBe(0);
		expect(tableDecisions(s, items)[1].chosen.kind).toBe("keep");
	});

	it("never starts the cursor on a read-only row", () => {
		expect(initTable([workspace("w"), item("a", [keep])]).cursor).toBe(1);
	});
});

describe("family groups", () => {
	const member = (pkg: string): WalkItem => ({
		...item(pkg, [inRange, keep]),
		entry: { ...entry(pkg), family: "effect" },
	});
	// Members interleave with other entries in source order; the group gathers them.
	const items = [item("x", [inRange, keep]), member("effect"), item("y", [inRange, keep]), member("@effect/sql")];

	it("family rows sit under one group and are selectable once the group is opened", () => {
		expect(tableRows(items, []).map((r) => (r.kind === "group" ? `group:${r.family}` : r.index))).toEqual([
			0,
			"group:effect",
			2,
		]);
		let s = initTable(items);
		s = tableStep(s, items, "down"); // onto the closed group
		expect(s.cursor).toBe(1);
		// While closed, left/right cannot pick a member.
		s = tableStep(s, items, "left");
		expect(s.picks).toEqual([0, 0, 0, 0]);
		s = tableStep(s, items, "toggle"); // open it
		expect(s.open).toEqual(["effect"]);
		expect(tableRows(items, s.open).map((r) => (r.kind === "group" ? `group:${r.family}` : r.index))).toEqual([
			0,
			"group:effect",
			1,
			3,
			2,
		]);
		s = tableStep(s, items, "down"); // onto "effect"
		s = tableStep(s, items, "right");
		const decisions = tableDecisions(s, items);
		expect(decisions.map((d) => d.chosen.kind)).toEqual(["keep", "in-range", "keep", "keep"]);
	});

	it("right on a closed group opens it and closing resets its members to keep", () => {
		let s = initTable(items);
		s = tableStep(s, items, "down");
		s = tableStep(s, items, "right");
		expect(s.open).toEqual(["effect"]);
		s = tableStep(s, items, "down");
		s = tableStep(s, items, "right");
		expect(s.picks[1]).toBe(1);
		s = tableStep(s, items, "up"); // back to the header
		s = tableStep(s, items, "left"); // close
		expect(s.open).toEqual([]);
		expect(s.picks).toEqual([0, 0, 0, 0]);
	});

	it("opens the groups it is given", () => {
		expect(initTable(items, ["effect"]).open).toEqual(["effect"]);
	});
});
