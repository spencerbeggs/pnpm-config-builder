import type { Block, BlockOf, CliLinks } from "@effected/cli-kit";
import { CliTheme, Doc } from "@effected/cli-kit";
import type { TerminalEnv } from "@effected/env";
import { Audience } from "@effected/env";
import { Effect } from "effect";

/**
 * Whether stdout is painted for a person: a human audience at a colour level
 * above `none`. A legend is only worth printing then — without colour its
 * swatches are indistinguishable.
 *
 * @internal
 */
export const coloured: Effect.Effect<boolean, never, CliTheme | Audience> = Effect.gen(function* () {
	const theme = yield* CliTheme;
	const audience = yield* Audience;
	return audience.kind === "human" && theme.color !== "none";
});

/**
 * Print a diff-shaped view to stdout: an optional heading line, the legend
 * when the output is coloured, then the view's rows, each kept whole on one
 * line whatever the width (the heading may wrap at a person's terminal). The
 * audience picks the renderer (ANSI for a person, plain for an agent, the
 * GitHub log under Actions).
 *
 * @internal
 */
export function printView(
	view: BlockOf<"Lines">,
	options: { readonly legend?: Block; readonly heading?: string } = {},
): Effect.Effect<void, never, CliTheme | Audience | TerminalEnv | CliLinks> {
	return Effect.gen(function* () {
		const legend = options.legend !== undefined && (yield* coloured) ? options.legend : undefined;
		yield* Doc.print(
			Doc.concat(
				options.heading !== undefined && [Doc.line(options.heading), Doc.line("")],
				legend !== undefined && [legend, Doc.line("")],
				// Rows stay whole at any width; the heading above is prose and may wrap.
				Doc.lines(view.lines, { wrap: false }),
			),
		);
	});
}
