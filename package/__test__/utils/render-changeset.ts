import { Result } from "effect";
import { renderChangeset } from "../../src/cli/sync/running-list.js";

/** The running-list changeset's text; a refused render throws, failing the test. */
export function renderChangesetText(...args: Parameters<typeof renderChangeset>): string {
	return Result.getOrThrow(renderChangeset(...args));
}
