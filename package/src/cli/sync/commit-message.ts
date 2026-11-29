import type { CatalogMove } from "./running-list.js";
import { byCatalog } from "./running-list.js";

/**
 * The commit message for a set of moves: a conventional-commit headline, a
 * blank line, then one bullet per package.
 *
 * @remarks
 * With no moves the message is the headline alone. Package names are written
 * bare, never as inline code: commitlint presets such as
 * `@savvy-web/commitlint`'s `silk/body-no-markdown` reject a body with more
 * than a couple of code spans, and a sync can move dozens of packages.
 *
 * @internal
 */
export function renderCommitMessage(scope: string, moves: readonly CatalogMove[]): string {
	const headline = `chore(${scope}): sync catalog to the next release versions`;
	if (moves.length === 0) return `${headline}\n`;
	const bullets = byCatalog(moves).flatMap(([, group]) =>
		group.map((move) => `- ${move.pkg} ${move.from} -> ${move.to}`),
	);
	return `${headline}\n\n${bullets.join("\n")}\n`;
}
