import { describe, expect, it } from "vitest";
import { renderCommitMessage } from "../../../src/cli/sync/commit-message.js";

describe("renderCommitMessage", () => {
	it("writes the headline, a blank line, then one bullet per move", () => {
		const text = renderCommitMessage("effected", [
			{ catalog: "effected", pkg: "@x/b", from: "^0.2.0", to: "^0.3.0", peer: "^0.3.0" },
			{ catalog: "effected", pkg: "@x/a", from: "^0.1.0", to: "^0.1.1", peer: undefined },
		]);
		expect(text).toBe(
			"chore(effected): sync catalog to the next release versions\n\n- @x/a ^0.1.0 -> ^0.1.1\n- @x/b ^0.2.0 -> ^0.3.0\n",
		);
	});

	it("writes no inline code, so a body of many moves passes markdown-averse commitlint presets", () => {
		const moves = Array.from({ length: 5 }, (_, i) => ({
			catalog: "effected",
			pkg: `@x/p${i}`,
			from: "^0.1.0",
			to: "^0.2.0",
			peer: undefined,
		}));
		expect(renderCommitMessage("effected", moves)).not.toContain("`");
	});

	it("is the headline alone when there are no moves", () => {
		expect(renderCommitMessage("effected", [])).toBe("chore(effected): sync catalog to the next release versions\n");
	});

	it("names catalogs in the plural when the sync owns several", () => {
		const text = renderCommitMessage(
			"plugin",
			[
				{ catalog: "y", pkg: "@y/c", from: "^2.0.0", to: "^2.0.1", peer: undefined },
				{ catalog: "x", pkg: "@x/a", from: "^0.1.0", to: "^0.2.0", peer: undefined },
			],
			2,
		);
		expect(text).toBe(
			"chore(plugin): sync catalogs to the next release versions\n\n- @x/a ^0.1.0 -> ^0.2.0\n- @y/c ^2.0.0 -> ^2.0.1\n",
		);
	});
});
