import type { BlockOf } from "@effected/cli-kit";
import { PnpmWorkspaceFile } from "@effected/pnpm";
import { WORKSPACE_FIELDS } from "../registry.js";
import type { Manifest } from "../runtime/types.js";
import { buildDiff } from "./diff/build.js";
import { renderExportDiff } from "./diff/render.js";
import type { DiffMeta } from "./diff/types.js";
import { effectiveManaged, vanillaManaged } from "./effective.js";
import { respellForFile } from "./respell.js";
import { renderSimulated } from "./simulated-view.js";
import { overlayWorkspace } from "./workspace-overlay.js";

/** The three preview views, each a `Lines` block. @internal */
export interface PreviewViews {
	readonly changes: BlockOf<"Lines">;
	readonly full: BlockOf<"Lines">;
	readonly simulated: BlockOf<"Lines">;
}

/**
 * Build the three preview views as `Doc` blocks: Changes (parsed→merged diff,
 * with local + preserve + excludeByRepo), Full (same tree, full verbosity), and
 * Simulated (the fresh-consumer output rendered as a plain calculated file — not
 * a diff — with per-field merge/overwrite + enforcement annotations).
 *
 * @internal
 */
export function buildPreviewViews(input: {
	managed: Record<string, unknown>;
	local?: Record<string, unknown>;
	parsed: Record<string, unknown>;
	manifest: Manifest;
	rootName: string | undefined;
}): PreviewViews {
	const meta: DiffMeta = {
		localKeys: new Set(Object.keys(input.local ?? {}).filter((k) => WORKSPACE_FIELDS.has(k))),
		managedKeys: WORKSPACE_FIELDS,
	};
	const effective = effectiveManaged(input.managed, input.local, input.parsed, input.manifest, input.rootName);
	// The default catalog and the nested forms go back in the file's own spelling.
	const { effective: spelled, parsed: fileBase } = respellForFile(effective, input.parsed);
	const merged = overlayWorkspace(spelled, fileBase);
	const vanilla = vanillaManaged(input.managed, input.manifest, input.rootName);

	const before = PnpmWorkspaceFile.canonicalize(input.parsed) as Record<string, unknown>;
	const changesTree = buildDiff(before, PnpmWorkspaceFile.canonicalize(merged) as Record<string, unknown>, meta);

	return {
		changes: renderExportDiff(changesTree, { full: false }),
		full: renderExportDiff(changesTree, { full: true }),
		// Not a diff: the calculated fresh-consumer file with rule annotations.
		simulated: renderSimulated(vanilla, input.manifest),
	};
}
