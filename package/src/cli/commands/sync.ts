import { dirname } from "node:path";
import type { Block, Document } from "@effected/cli-kit";
import { CliDoc, CliFormat, CliMessage, Doc, Fmt } from "@effected/cli-kit";
import { AtomicFile } from "@effected/files";
import { Data, Effect, FileSystem, Option, Path, Result } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { evaluatePluginConfig } from "../evaluate.js";
import { failureDoc, warningDoc } from "../render/report.js";
import { RegistryResolver } from "../resolve.js";
import { applyEdits } from "../rewrite.js";
import { renderCommitMessage } from "../sync/commit-message.js";
import type { ResolvedSync } from "../sync/config.js";
import { SyncConfigError, resolveSyncConfig } from "../sync/config.js";
import { applyFloorEdits, planFloorEdits } from "../sync/floors.js";
import type { MembershipResult, SyncWorkspaceError } from "../sync/membership.js";
import { checkMembership, membershipMessage, pluginPackageName } from "../sync/membership.js";
import type { ReleasePlanError } from "../sync/release-plan.js";
import { readReleasePlan } from "../sync/release-plan.js";
import type { Ripple } from "../sync/ripples.js";
import { rippleEdits, rippleMismatches } from "../sync/ripples.js";
import type { CatalogMove } from "../sync/running-list.js";
import { mergeMoves, parseChangeset, renderChangeset, staleMoves } from "../sync/running-list.js";
import type { CatalogEntry } from "../types.js";
import type { WorkspaceResolver } from "../workspace-resolve.js";
import { findWorkspaceRoot, makeWorkspaceResolver } from "../workspace-resolve.js";
import type { Resolver } from "./upgrade.js";
import { UpgradeError, readCatalogSource, resolveTargetFile, runUpgrade } from "./upgrade.js";

/**
 * An invalid `sync` flag combination: a usage error, so it exits 64 (mapped by
 * tag in `EXIT_CODES`).
 *
 * @internal
 */
export class SyncUsageError extends Data.TaggedError("SyncUsageError")<{ readonly message: string }> {
	/** The failure report `CliRuntime.main` prints: the message, without the class name. */
	[CliDoc](): Document {
		return failureDoc(this.message);
	}
}

/**
 * Publishable workspace packages the sync catalog does not name. Raised before
 * any write: a sync that upgraded versions while a member was missing would
 * report "synced" for a catalog that is still incomplete. A finding, exit 1.
 *
 * @internal
 */
export class MembershipError extends Data.TaggedError("MembershipError")<{
	readonly message: string;
	readonly missing: readonly string[];
}> {
	/** The failure report: the `membershipMessage` text. */
	[CliDoc](): Document {
		return failureDoc(this.message);
	}
}

/**
 * Every way a write-mode sync can fail.
 *
 * @internal
 */
export type SyncFailure = SyncConfigError | UpgradeError | ReleasePlanError | MembershipError | SyncWorkspaceError;

/**
 * What a write-mode sync did.
 *
 * @internal
 */
export interface SyncWriteResult {
	/** This run's moves (upgrade and ripple alike), `to` and peer as the config now holds them. */
	readonly moves: readonly CatalogMove[];
	/** The ripples this run repaired. */
	readonly ripples: readonly Ripple[];
	/** How many breaking-floor changesets were written or deleted. */
	readonly floors: number;
	/** The membership comparison the run passed. */
	readonly membership: MembershipResult;
	/** Whether the run changed any file: the config, the running list, the commit message or a floor changeset. */
	readonly wrote: boolean;
	/** Whether the running list and commit message were written. False on a floors-only write. */
	readonly listWritten: boolean;
}

/** Read and decode the `sync` block of the config at `configFile`. */
function readSyncConfig(configFile: string) {
	return Effect.gen(function* () {
		const { source } = yield* readCatalogSource(configFile);
		const { config } = yield* Effect.try({
			try: () => evaluatePluginConfig(source, configFile),
			catch: (error) => new SyncConfigError({ message: `cannot evaluate ${configFile}: ${Fmt.errorText(error)}` }),
		});
		return yield* resolveSyncConfig(config ?? {});
	});
}

/** Write `content` to `file` atomically; a failure is the run's, like upgrade's own write. */
function writeFile(file: string, content: string) {
	return Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem;
		const path = yield* Path.Path;
		yield* fs.makeDirectory(path.dirname(file), { recursive: true });
		yield* AtomicFile.write(file, content);
	}).pipe(Effect.mapError(() => new UpgradeError({ message: `Cannot write ${file}` })));
}

/** The config's catalog entries by catalog name, then package. */
function currentCatalogs(entries: readonly CatalogEntry[]): (catalog: string) => ReadonlyMap<string, CatalogEntry> {
	const byCatalog = new Map<string, Map<string, CatalogEntry>>();
	for (const entry of entries) {
		const group = byCatalog.get(entry.catalog) ?? new Map<string, CatalogEntry>();
		group.set(entry.pkg, entry);
		byCatalog.set(entry.catalog, group);
	}
	return (catalog) => byCatalog.get(catalog) ?? new Map();
}

/** Write the running list and the commit message for `moves`. */
function writeRunningList(rootDir: string, sync: ResolvedSync, pluginName: string, moves: readonly CatalogMove[]) {
	return Effect.gen(function* () {
		const path = yield* Path.Path;
		yield* writeFile(
			path.join(rootDir, sync.changesetPath),
			renderChangeset(pluginName, sync.bump, moves, sync.catalog),
		);
		yield* writeFile(path.join(rootDir, sync.messagePath), renderCommitMessage(sync.commitScope, moves));
	});
}

/**
 * Bring the sync catalog in the config at `configFile` to the next release
 * versions, and record the moves in the running-list changeset.
 *
 * @remarks
 * The order is the scripts' and each step has its reason:
 *
 * 1. Membership, before any write: a sync that upgrades versions while a
 *    member is missing would report success for an incomplete catalog.
 * 2. Floors, when `sync.floors` is on, before the plan is read: a raised
 *    package releases at a new minor, and the catalog must name that version.
 * 3. The release plan, read before anything is rewritten, so a plan that
 *    cannot be read fails the run with nothing changed.
 * 4. A snapshot of the config, which decides whether the catalog moved: the
 *    file cannot disagree with itself.
 * 5. The upgrade (`--yes`), scoped to the sync catalog.
 * 6. Ripples, read from the config the upgrade just wrote: a package bumped
 *    only as a dependency ripple has no changeset, so the upgrade cannot see it.
 * 7. If the config did not move, the running list is rewritten only when it is
 *    stale (hand-edited, or carried over a merge), so a sync repairs it.
 *    Otherwise this run's moves are merged into it: it lists every move since
 *    the last release, never just the latest.
 * 8. The commit message, written beside the running list.
 *
 * @internal
 */
export const runSyncWrite = Effect.fn("Sync.runSyncWrite")(function* (opts: {
	configFile: string;
	resolver: Resolver;
	workspaceResolver: WorkspaceResolver;
}): Effect.fn.Return<SyncWriteResult, SyncFailure, FileSystem.FileSystem | Path.Path> {
	const fs = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const file = opts.configFile;
	const sync = yield* readSyncConfig(file);
	const rootDir = findWorkspaceRoot(dirname(path.resolve(file)));

	// 1. Membership.
	const membership = yield* checkMembership(file, rootDir, sync);
	if (membership.missing.length > 0) {
		return yield* new MembershipError({
			message: membershipMessage(membership.missing, file),
			missing: membership.missing,
		});
	}
	const pluginName = yield* pluginPackageName(file);

	// 2. Floors.
	let floors = 0;
	if (sync.floors) {
		const { edits } = yield* planFloorEdits(rootDir);
		yield* applyFloorEdits(rootDir, edits).pipe(
			Effect.mapError(() => new UpgradeError({ message: `Cannot write the breaking-floor changesets in ${rootDir}` })),
		);
		floors = edits.length;
	}

	// 3. The plan, then 4. the snapshot.
	const plan = yield* readReleasePlan(rootDir);
	const before = (yield* readCatalogSource(file)).source;

	// 5. The upgrade, scoped to the sync catalog.
	const upgraded = yield* runUpgrade({
		file,
		resolver: opts.resolver,
		workspaceResolver: opts.workspaceResolver,
		catalog: sync.catalog,
	});

	// 6. Ripples, from the config as the upgrade left it.
	const { source: afterUpgrade, entries } = yield* readCatalogSource(file, sync.catalog);
	const ripples = yield* rippleMismatches(entries, plan);
	if (ripples.length > 0) {
		yield* writeFile(file, applyEdits(afterUpgrade, rippleEdits(entries, ripples)));
	}

	// 7. The running list.
	const after = yield* readCatalogSource(file);
	const current = currentCatalogs(after.entries);
	const changesetFile = path.join(rootDir, sync.changesetPath);
	const existing = yield* fs.readFileString(changesetFile).pipe(
		Effect.map(Option.some),
		Effect.catchTag("PlatformError", (error) =>
			error.reason._tag === "NotFound" ? Effect.succeed(Option.none<string>()) : Effect.fail(error),
		),
		Effect.mapError(() => new UpgradeError({ message: `Cannot read ${changesetFile}` })),
	);
	const pending = Option.match(existing, { onNone: () => [], onSome: parseChangeset });

	if (after.source === before) {
		// The config is current, but the list can still be stale; a sync repairs it.
		const stale = Option.isSome(existing) && staleMoves(pending, current).length > 0;
		// 8. The commit message, with the list.
		if (stale) yield* writeRunningList(rootDir, sync, pluginName, mergeMoves(pending, [], current));
		return { moves: [], ripples, floors, membership, wrote: stale || floors > 0, listWritten: stale };
	}

	// A peer-only row carries no `to`; `mergeMoves` settles every `to` and peer from the config.
	const fresh: CatalogMove[] = [
		...upgraded.changed.map((row) => ({
			catalog: row.catalog,
			pkg: row.pkg,
			from: row.from,
			to: row.to ?? row.from,
			peer: undefined,
		})),
		...ripples.map((r) => ({ catalog: r.catalog, pkg: r.pkg, from: r.from, to: r.to, peer: r.peer })),
	];
	// 8. The commit message, with the list.
	yield* writeRunningList(rootDir, sync, pluginName, mergeMoves(pending, fresh, current));
	return { moves: mergeMoves([], fresh, current), ripples, floors, membership, wrote: true, listWritten: true };
});

/** One move as a report line: `catalog.pkg  from -> to`. */
function moveLine(move: CatalogMove, note = ""): string {
	return `  ${move.catalog}.${move.pkg}  ${move.from} -> ${move.to}${note}`;
}

/** The human view of a write-mode run. @internal */
export function syncWriteDoc(result: SyncWriteResult): Document {
	if (!result.wrote) return [Doc.line("The sync catalog is current; nothing written.")];
	const rippled = new Set(result.ripples.map((r) => `${r.catalog}\0${r.pkg}`));
	const blocks: Block[] = [];
	if (result.moves.length > 0) {
		blocks.push(Doc.line(`Synced ${Fmt.plural(result.moves.length, "catalog entry", "catalog entries")}:`));
		blocks.push(
			Doc.lines(
				result.moves.map((m) => moveLine(m, rippled.has(`${m.catalog}\0${m.pkg}`) ? "  (ripple)" : "")),
				{ wrap: false },
			),
		);
	} else if (result.listWritten) {
		blocks.push(Doc.line("The catalog was current; rewrote the stale running list."));
	} else {
		blocks.push(Doc.line("The catalog was current; the running list was left as it was."));
	}
	if (result.floors > 0) blocks.push(Doc.line(`Updated ${Fmt.plural(result.floors, "breaking-floor changeset")}.`));
	return blocks;
}

/** The `--format json` document of a write-mode run. @internal */
export function syncWriteJson(result: Result.Result<SyncWriteResult, SyncFailure>): Record<string, unknown> {
	if (Result.isFailure(result)) {
		const { _tag, message } = result.failure;
		return { command: "sync", mode: "write", wrote: false, listWritten: false, error: { kind: _tag, message } };
	}
	const { moves, ripples, membership, wrote, listWritten } = result.success;
	return { command: "sync", mode: "write", moves, ripples, membership, wrote, listWritten };
}

// No `mustExist`, as upgrade: a missing file fails in the run, so `--format json` still prints a document.
const configArg = Argument.File("config").pipe(
	Argument.withDescription(
		"The plugin config holding the `sync` block (autodetected in the current directory when omitted)",
	),
	Argument.optional,
);
const checkFlag = Flag.Boolean("check").pipe(
	Flag.withDescription("Report whether a sync would change anything, and why (a gate; never writes)"),
	Flag.withDefault(false),
);
const localFlag = Flag.Boolean("local").pipe(
	Flag.withDescription("Compare the built pnpmfile's catalogs with pnpm-workspace.yaml (offline; never writes)"),
	Flag.withDefault(false),
);
const formatFlag = CliFormat.flag(["json"], {
	aliases: { text: "auto" },
	default: "text",
	description: "Output format: text (for whoever is reading) or json (one JSON document on stdout)",
});

/** JSON mode writes one single-line document, so a bash gate can pipe it straight into jq. */
const ONE_LINE = { indent: 0 } as const;

/**
 * The "sync" command. Plain mode brings the `sync` block's catalog to the next
 * release versions and records the moves in the running-list changeset.
 * `--check` and `--local` are the gates, and are mutually exclusive.
 *
 * @internal
 */
export const syncCommand = Command.make(
	"sync",
	{ config: configArg, check: checkFlag, local: localFlag, format: formatFlag },
	({ config, check, local, format }) =>
		Effect.gen(function* () {
			if (check && local) {
				return yield* new SyncUsageError({ message: "--check and --local cannot be combined; pass one" });
			}
			if (check || local) {
				return yield* new SyncUsageError({ message: `sync ${check ? "--check" : "--local"} is not implemented yet` });
			}
			const resolver = yield* RegistryResolver;
			const result = yield* resolveTargetFile(config).pipe(
				Effect.flatMap((file) =>
					runSyncWrite({
						configFile: file,
						resolver,
						workspaceResolver: makeWorkspaceResolver(findWorkspaceRoot(dirname(file))),
					}),
				),
				Effect.result,
			);
			if (format === "json") {
				yield* CliFormat.print("json", { doc: () => [], json: () => syncWriteJson(result) }, ONE_LINE);
			}
			if (Result.isFailure(result)) return yield* Effect.fail(result.failure);
			const success = result.success;
			for (const ripple of success.ripples) {
				if (ripple.warning !== undefined) {
					yield* Doc.print(warningDoc(`${ripple.catalog}.${ripple.pkg}: ${ripple.warning}`), { stream: "stderr" });
				}
			}
			if (format === "json") return;
			yield* Doc.print(syncWriteDoc(success));
			if (success.wrote) yield* CliMessage.success("Sync written.");
		}),
).pipe(Command.withDescription("Sync the plugin's own catalog to the next release versions"));
