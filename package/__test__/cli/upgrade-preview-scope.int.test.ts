import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { runUpgradePreview } from "../../src/cli/commands/upgrade.js";
import { plainText } from "./utils/doc.js";
import { provideNodeFs } from "./utils/fs.js";
import { makeStubResolver } from "./utils/stub-resolver.js";
import { writeTmpConfig } from "./utils/tmp-config.js";

// One catalog: two up-to-date npm entries, a workspace entry sync owns, and a
// locked family of two members with newer versions on offer.
const SOURCE = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: {
  fx: {
   packages: {
    effect: "4.1.7",
    "@effect/platform-node": "4.1.5",
    typescript: "^5.9.3",
    vitest: "^4.2.3",
    "@fix/bumped": { dependency: "^0.2.0", source: "workspace" },
   },
   families: [{ name: "effect", members: ["effect", "@effect/*"] }],
  },
 },
});
`;

const resolver = makeStubResolver({
	versions: {
		effect: ["4.1.7", "4.1.9"],
		"@effect/platform-node": ["4.1.5", "4.1.8"],
		typescript: ["5.9.3"],
		vitest: ["4.2.3"],
	},
});

const preview = (full: boolean) =>
	Effect.gen(function* () {
		const file = writeTmpConfig(SOURCE);
		return plainText((yield* runUpgradePreview({ file, resolver, full })).doc);
	}).pipe(provideNodeFs);

describe("runUpgradePreview counts every evaluated entry", () => {
	it.effect("without --full: hidden rows are counted and the summary says they are hidden", () =>
		Effect.gen(function* () {
			const text = yield* preview(false);
			expect(text).toContain("2 up to date (hidden; --full shows them)");
			expect(text).toContain("1 workspace (hidden; --full shows them)");
			expect(text).toContain("1 locked family (2 members) (hidden; --full shows them)");
			expect(text).not.toContain("(workspace; sync moves it)");
			expect(text).not.toContain("family: effect");
		}),
	);

	it.effect("with --full: the workspace row and the locked family row are printed as the dialog prints them", () =>
		Effect.gen(function* () {
			const text = yield* preview(true);
			expect(text).toMatch(/@fix\/bumped\s+\^0\.2\.0\s+\(workspace; sync moves it\)/);
			expect(text).toContain("family: effect");
			expect(text).toContain("(2 members, locked, 2 newer)");
			expect(text).toContain("2 up to date");
			expect(text).not.toContain("hidden");
		}),
	);
});
