import { describe, expect, it } from "vitest";
import { summaryDoc } from "../../src/cli/summary.js";
import type { Candidate, CatalogEntry } from "../../src/cli/types.js";
import type { Decision, WalkItem } from "../../src/cli/walk-types.js";
import { plainText } from "./utils/doc.js";

const entry = (o: Partial<CatalogEntry>): CatalogEntry => ({
	catalog: "silk",
	pkg: "typescript",
	currentRange: "^5.9.0",
	operator: "^",
	rangeSpan: [0, 8],
	...o,
});
const cand = (o: Partial<Candidate>): Candidate => ({
	kind: "in-range",
	range: "^5.9.3",
	version: "5.9.3",
	isMajor: false,
	...o,
});
const item = (e: CatalogEntry, over: Partial<WalkItem> = {}): WalkItem => ({
	entry: e,
	candidates: [],
	upToDate: false,
	driftPeer: null,
	peerWarning: null,
	...over,
});

const effectEntry = entry({ catalog: "default", pkg: "effect" });
const effectDecision: Decision = {
	item: item(effectEntry, {
		candidates: [
			cand({ kind: "keep", range: "^3.21.4", version: "3.21.4", isMajor: false }),
			cand({ kind: "in-range", range: "^3.21.9", version: "3.21.9", isMajor: false }),
		],
	}),
	chosen: cand({ kind: "in-range", range: "^3.21.9", version: "3.21.9", isMajor: false }),
};
const decisions: Decision[] = [effectDecision];

const warnEntry = entry({ catalog: "default", pkg: "silk-lock" });
const warnDecision: Decision = {
	item: item(warnEntry, {
		candidates: [
			cand({ kind: "keep", range: "^3.0.0", version: "3.0.0", isMajor: false }),
			cand({ kind: "in-range", range: "^3.1.0", version: "3.1.0", isMajor: false }),
		],
		peerWarning: { kind: "lock-minor-prerelease", message: "lock-minor cannot floor the prerelease" },
	}),
	chosen: cand({ kind: "keep", range: "^3.0.0", version: "3.0.0", isMajor: false }),
};
const warnDecisions: Decision[] = [warnDecision];

describe("summaryDoc", () => {
	it("lists a decision as a table row with its bubble filled and a tally", () => {
		const chosen = cand({});
		const d: Decision = {
			item: item(entry({}), {
				candidates: [cand({ kind: "keep", range: "^5.9.0", version: "5.9.0", isMajor: false }), chosen],
			}),
			chosen,
		};
		const out = plainText(summaryDoc([d]));
		expect(out).toContain("silk");
		expect(out).toContain("typescript");
		expect(out).toContain("● ^5.9.3");
		expect(out).toContain("1 to update");
	});

	it("renders resync and tallies keep+driftPeer as 1 resync, peer shown via the separator", () => {
		const e = entry({
			pkg: "vitest",
			currentRange: "^4.2.3",
			peer: { value: "^4.1.0", span: [20, 28] },
		});
		const keepCand = cand({ kind: "keep", range: "^4.2.3", version: "4.2.3", isMajor: false });
		const d: Decision = {
			item: item(e, { driftPeer: "^4.2.0", candidates: [keepCand] }),
			chosen: keepCand,
		};
		const out = plainText(summaryDoc([d]));
		expect(out).toContain("│ ^4.2.0");
		expect(out).toContain("1 resync");
	});

	it("renders interop conflicts", () => {
		const text = plainText(
			summaryDoc([], {
				conflicts: [{ pkg: "@effect/foo", ceiling: "1.2.0", blockedBy: "effect@^4.0.0" }],
			}),
		);
		expect(text).toContain("⚠ @effect/foo");
	});

	it("renders each decision as a table row with the chosen bubble filled", () => {
		const text = plainText(summaryDoc(decisions));
		expect(text).toContain("● ^3.21.9");
		expect(text).toContain("○ ^3.21.4");
	});

	it("groups rows by catalog", () => {
		expect(plainText(summaryDoc(decisions))).toContain("catalog: default");
	});

	it("reports a rejected edit", () => {
		const rejected = [
			{
				pkg: "@changesets/cli",
				kind: "peer" as const,
				value: "^3.0.0",
				reason: "no published version of @changesets/cli satisfies ^3.0.0",
			},
		];
		const text = plainText(summaryDoc(decisions, undefined, rejected));
		expect(text).toContain("^3.0.0");
		expect(text).toContain("no published version");
	});

	it("reports a peer warning", () => {
		const text = plainText(summaryDoc(warnDecisions));
		expect(text).toContain("lock-minor");
	});

	it("aligns the peer separator at the same column across rows with differing candidate counts", () => {
		// oneCandidate has 1 candidate (keep only), effect has 2, majorRow has 2 with
		// a major on its second — mixed cell counts that must still all land the "│"
		// separator in the same column.
		const oneCandidateEntry = entry({ catalog: "default", pkg: "oxc-parser" });
		const oneCandidateDecision: Decision = {
			item: item(oneCandidateEntry, {
				candidates: [cand({ kind: "keep", range: "0.139.0", version: "0.139.0", isMajor: false })],
				upToDate: true,
			}),
			chosen: cand({ kind: "keep", range: "0.139.0", version: "0.139.0", isMajor: false }),
		};
		const majorEntry = entry({ catalog: "default", pkg: "react" });
		const majorDecision: Decision = {
			item: item(majorEntry, {
				candidates: [
					cand({ kind: "keep", range: "^18.3.1", version: "18.3.1", isMajor: false }),
					cand({ kind: "latest", range: "^19.2.0", version: "19.2.0", isMajor: true }),
				],
			}),
			chosen: cand({ kind: "latest", range: "^19.2.0", version: "19.2.0", isMajor: true }),
		};
		const mixed: Decision[] = [oneCandidateDecision, effectDecision, majorDecision];
		const text = plainText(summaryDoc(mixed));
		const separatorColumns = text
			.split("\n")
			.filter((line) => line.includes("│"))
			.map((line) => line.indexOf("│"));

		expect(separatorColumns.length).toBeGreaterThan(1);
		expect(new Set(separatorColumns).size).toBe(1);
	});

	it("says how many up-to-date rows the display filter hid", () => {
		const text = plainText(
			summaryDoc([], undefined, undefined, {
				hidden: { upToDate: 4, workspace: 0, families: 0, members: 0 },
				locked: [],
			}),
		);
		expect(text).toContain("0 to update · 0 major · 0 resync · 4 up to date (hidden; --full shows them)");
	});

	it("keeps the tally byte-identical when nothing is hidden", () => {
		expect(plainText(summaryDoc(decisions))).toContain("1 to update · 0 major · 0 resync · 0 up to date");
		expect(plainText(summaryDoc(decisions))).not.toContain("hidden");
	});
});
