import { dirname } from "node:path";
import type { Document } from "@effected/cli-kit";
import { CliDoc, CliExit, CliFormat, CliMessage, Doc, Fmt } from "@effected/cli-kit";
import { AtomicFile } from "@effected/files";
import { PnpmWorkspaceFile } from "@effected/pnpm";
import { Data, Effect, FileSystem, Option, Path, Result } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { WorkingDirectory } from "../cwd.js";
import { evaluatePluginConfig } from "../evaluate.js";
import { failureDoc, warningDoc } from "../render/report.js";
import { RegistryResolver } from "../resolve.js";
import { applyEdits } from "../rewrite.js";
import { renderCommitMessage } from "../sync/commit-message.js";
import type { ResolvedSync } from "../sync/config.js";
import { SyncConfigError, resolveEvaluatedSync } from "../sync/config.js";
import { applyFloorEdits, describeFloorEdits, planFloorEdits } from "../sync/floors.js";
import { LocalGateError, exportDrift, exportedCatalogNames, readServedCatalogs } from "../sync/local-gate.js";
import type { MembershipResult, PairMembership, SyncWorkspaceError } from "../sync/membership.js";
import {
	checkSyncMembership,
	hasMembershipGap,
	membershipRemedies,
	notWorkspaceRow,
	pairsMembershipMessage,
	pluginManifest,
	pluginPackageName,
} from "../sync/membership.js";
import type { ReleasePlanError } from "../sync/release-plan.js";
import { readReleasePlan } from "../sync/release-plan.js";
import type { Ripple } from "../sync/ripples.js";
import { rippleEdits, rippleMismatches } from "../sync/ripples.js";
import type { CatalogMove } from "../sync/running-list.js";
import { currentCatalogs, mergeMoves, parseChangeset, renderChangeset, staleMoves } from "../sync/running-list.js";
import type { CatalogEntry } from "../types.js";
import type { WorkspaceResolver } from "../workspace-resolve.js";
import { findWorkspaceRoot, makeWorkspaceResolver } from "../workspace-resolve.js";
import type { CheckDriftRow, Resolver } from "./upgrade.js";
import {
	CHECK_FAILED_LABEL,
	UpgradeError,
	checkJsonOutcome,
	readCatalogSource,
	resolveTargetFile,
	runUpgrade,
} from "./upgrade.js";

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
 * Publishable workspace packages the sync catalog does not name, or names
 * without `source: "workspace"`, so sync would never move them. Raised before
 * any write: a sync that upgraded versions while a member was missing would
 * report "synced" for a catalog that is still incomplete. A finding, exit 1.
 *
 * @internal
 */
export class MembershipError extends Data.TaggedError("MembershipError")<{
	readonly message: string;
	readonly missing: readonly string[];
	/** Publishable members a catalog names without `source: "workspace"`. */
	readonly notWorkspace: readonly string[];
}> {
	/** The failure report: the `pairsMembershipMessage` text. */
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

/** Every synced catalog, in pair order: what the upgrade, ripple and running-list steps act on. */
function syncedCatalogs(sync: ResolvedSync): readonly string[] {
	return sync.pairs.map((pair) => pair.catalog);
}

/**
 * The entries `sync` owns: workspace-sourced ones. An npm entry in a synced
 * catalog is `upgrade`'s, so a ripple never moves it, even when it names a
 * workspace package the release plan bumps.
 */
function workspaceEntries(entries: readonly CatalogEntry[]): CatalogEntry[] {
	return entries.filter((entry) => entry.source === "workspace");
}

/**
 * Every pair's membership as one comparison, in pair order: the write-mode
 * result and its JSON document. The failure message and `--check` keep the
 * pairs apart.
 */
function mergeMembership(pairs: readonly PairMembership[]): MembershipResult {
	return {
		missing: pairs.flatMap((p) => p.result.missing),
		notWorkspace: pairs.flatMap((p) => p.result.notWorkspace),
		publishable: pairs.flatMap((p) => p.result.publishable),
		catalogued: pairs.flatMap((p) => p.result.catalogued),
	};
}

/** Read and decode the `sync` block of the config at `configFile`. */
function readSyncConfig(configFile: string) {
	return Effect.gen(function* () {
		const { source } = yield* readCatalogSource(configFile);
		const evaluated = yield* Effect.try({
			try: () => evaluatePluginConfig(source, configFile),
			catch: (error) => new SyncConfigError({ message: `cannot evaluate ${configFile}: ${Fmt.errorText(error)}` }),
		});
		return yield* resolveEvaluatedSync(evaluated, configFile);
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

/** The running-list changeset at `file`, or none when there is none yet. */
function readRunningList(file: string) {
	return Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem;
		return yield* fs.readFileString(file).pipe(
			Effect.map(Option.some),
			Effect.catchTag("PlatformError", (error) =>
				error.reason._tag === "NotFound" ? Effect.succeed(Option.none<string>()) : Effect.fail(error),
			),
			Effect.mapError(() => new UpgradeError({ message: `Cannot read ${file}` })),
		);
	});
}

/** Write the running list and the commit message for `moves`. */
function writeListAndMessage(rootDir: string, sync: ResolvedSync, pluginName: string, moves: readonly CatalogMove[]) {
	return Effect.gen(function* () {
		const path = yield* Path.Path;
		const file = path.join(rootDir, sync.changesetPath);
		// One changeset for every pair: `renderChangeset` gives each moved catalog its heading.
		const content = yield* Effect.fromResult(renderChangeset(pluginName, sync.bump, moves, syncedCatalogs(sync))).pipe(
			Effect.mapError((error) => new UpgradeError({ message: `Cannot render ${file}: ${error.message}` })),
		);
		yield* writeFile(file, content);
		yield* writeFile(
			path.join(rootDir, sync.messagePath),
			renderCommitMessage(sync.commitScope, moves, sync.pairs.length),
		);
	});
}

/**
 * Bring every sync pair's catalog in the config at `configFile` to the next
 * release versions, and record the moves in one running-list changeset.
 *
 * @remarks
 * The order is the scripts' and each step has its reason:
 *
 * 1. Membership, per pair, before any write: a sync that upgrades versions
 *    while a member is missing would report success for an incomplete catalog.
 * 2. Floors, when `sync.floors` is on, before the plan is read: a raised
 *    package releases at a new minor, and the catalog must name that version.
 * 3. The release plan, read before the config is rewritten, so a plan that
 *    cannot be read fails the run with the config, the running list and the
 *    commit message unchanged (step 2 may already have written floors).
 * 4. A snapshot of the config, which decides whether the catalog moved: the
 *    file cannot disagree with itself.
 * 5. The upgrade (`--yes`), one run over every pair's catalog, moving only
 *    workspace entries: npm entries in a synced catalog are `upgrade`'s.
 * 6. Ripples, read from the config the upgrade just wrote: a package bumped
 *    only as a dependency ripple has no changeset, so the upgrade cannot see it.
 *    Only workspace entries ripple.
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
	const path = yield* Path.Path;
	const file = opts.configFile;
	const sync = yield* readSyncConfig(file);
	const rootDir = findWorkspaceRoot(dirname(path.resolve(file)));

	// 1. Membership, per pair.
	const pairs = yield* checkSyncMembership(file, rootDir, sync);
	const membership = mergeMembership(pairs);
	if (hasMembershipGap(membership)) {
		const gaps = pairs.filter((pair) => hasMembershipGap(pair.result));
		return yield* new MembershipError({
			message: pairsMembershipMessage(gaps, file, sync.pairs.length > 1),
			missing: membership.missing,
			notWorkspace: membership.notWorkspace,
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

	// 5. One upgrade over every pair's catalog, so it writes all or nothing.
	const catalogs = syncedCatalogs(sync);
	const upgraded = yield* runUpgrade({
		file,
		resolver: opts.resolver,
		workspaceResolver: opts.workspaceResolver,
		catalog: catalogs,
		// sync moves workspace entries only; npm entries are upgrade's.
		owns: "workspace",
	});

	// 6. Ripples, from the config as the upgrade left it.
	const { source: afterUpgrade, entries } = yield* readCatalogSource(file, catalogs);
	const ripples = yield* rippleMismatches(workspaceEntries(entries), plan);
	if (ripples.length > 0) {
		yield* writeFile(file, applyEdits(afterUpgrade, rippleEdits(entries, ripples)));
	}

	// 7. The running list.
	const after = yield* readCatalogSource(file);
	const current = currentCatalogs(after.entries);
	const existing = yield* readRunningList(path.join(rootDir, sync.changesetPath));
	const pending = Option.match(existing, { onNone: () => [], onSome: parseChangeset });

	if (after.source === before) {
		// The config is current, but the list can still be stale; a sync repairs it.
		const stale = Option.isSome(existing) && staleMoves(pending, current).length > 0;
		// 8. The commit message, with the list.
		if (stale) yield* writeListAndMessage(rootDir, sync, pluginName, mergeMoves(pending, [], current));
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
	yield* writeListAndMessage(rootDir, sync, pluginName, mergeMoves(pending, fresh, current));
	return { moves: mergeMoves([], fresh, current), ripples, floors, membership, wrote: true, listWritten: true };
});

/**
 * One `--check` / `--local` section, in report order: versions, membership,
 * floors, running-list, ripples; `--local` reports membership and export.
 *
 * @internal
 */
export type SectionName = "versions" | "membership" | "floors" | "running-list" | "ripples" | "export";

/**
 * A section's verdict: in sync, findings with the remedy that clears them, or
 * an error when the section could not be evaluated at all.
 *
 * @remarks
 * `error` is not a finding. A gate that read every non-zero exit as drift
 * would blame drift for an auth failure or a typo'd package, so the document
 * keeps the two apart and the human view labels an error with upgrade's
 * `CHECK_FAILED_LABEL` wording.
 *
 * @internal
 */
export type SectionResult =
	| { readonly section: SectionName; readonly catalog?: string; readonly status: "ok" }
	| {
			readonly section: SectionName;
			readonly catalog?: string;
			readonly status: "findings";
			readonly rows: readonly string[];
			readonly remedy: string;
	  }
	| {
			readonly section: SectionName;
			readonly catalog?: string;
			readonly status: "error";
			readonly kind: string;
			readonly message: string;
	  };

/**
 * The report of a `sync --check` or `sync --local` run; also its
 * `--format json` document. `evaluated` is false when any section errored.
 *
 * @internal
 */
export interface SyncCheckDoc {
	readonly command: "sync";
	readonly mode: "check" | "local";
	readonly evaluated: boolean;
	readonly sections: readonly SectionResult[];
}

/**
 * The remedy for everything a plain `sync` repairs. `displayFile` is the
 * config path as the reader should type it (the command passes it relative to
 * the working directory), never an absolute path that leaks the machine's
 * layout into CI logs.
 */
const syncRemedy = (displayFile: string): string => `Run \`rolldown-pnpm-config sync ${displayFile}\`.`;

/** The remedy for export drift: the export writes the yaml, the rebuild serves what it wrote. */
const EXPORT_REMEDY = "Run `pnpm pnpm:export`, then rebuild the plugin.";

/** A section with nothing to report; `catalog` names the pair a per-catalog section covers. */
const ok = (section: SectionName, catalog?: string): SectionResult => ({
	section,
	...(catalog === undefined ? {} : { catalog }),
	status: "ok",
});

/** `rows` as findings, or ok when there are none. */
const findings = (section: SectionName, rows: readonly string[], remedy: string, catalog?: string): SectionResult =>
	rows.length === 0
		? ok(section, catalog)
		: { section, ...(catalog === undefined ? {} : { catalog }), status: "findings", rows, remedy };

/** A typed failure as a section's `error` status. */
const errorSection = (
	section: SectionName,
	error: { readonly _tag: string; readonly message: string },
): SectionResult => ({
	section,
	status: "error",
	kind: error._tag,
	message: error.message,
});

/**
 * Evaluate one section. A typed failure becomes its `error` status, so one
 * section that cannot be read never hides the verdict of the next.
 */
function evaluate<E extends { readonly _tag: string; readonly message: string }, R>(
	section: SectionName,
	effect: Effect.Effect<SectionResult, E, R>,
): Effect.Effect<SectionResult, never, R> {
	return effect.pipe(Effect.catch((error) => Effect.succeed(errorSection(section, error))));
}

/**
 * Evaluate a section reported per catalog. A failure that no one pair owns
 * (an unreadable workspace or release plan) is one `error` section with no
 * catalog, since it says nothing about any pair in particular.
 */
function evaluatePerCatalog<E extends { readonly _tag: string; readonly message: string }, R>(
	section: SectionName,
	effect: Effect.Effect<readonly SectionResult[], E, R>,
): Effect.Effect<readonly SectionResult[], never, R> {
	return effect.pipe(Effect.catch((error) => Effect.succeed([errorSection(section, error)])));
}

/** One drift row: `catalog.pkg  from -> to  (source)`; a peer-only resync keeps its range. */
function driftRow(row: CheckDriftRow): string {
	const move = row.to === undefined ? `${row.from} (peer only)` : `${row.from} -> ${row.to}`;
	return `  ${row.catalog}.${row.pkg}  ${move}  (${row.source})`;
}

/**
 * Versions: the upgrade's own check, a dry run per sync pair, so a resolver
 * failure is reported against the catalog it belongs to. Also returns the rows
 * the upgrades would move (none from a pair that errored), which the ripples
 * section lays over the config.
 */
function versionsSections(
	opts: { configFile: string; resolver: Resolver; workspaceResolver: WorkspaceResolver },
	sync: ResolvedSync,
	remedy: string,
) {
	return Effect.forEach(syncedCatalogs(sync), (catalog) =>
		runUpgrade({
			file: opts.configFile,
			resolver: opts.resolver,
			workspaceResolver: opts.workspaceResolver,
			catalog,
			owns: "workspace",
			dryRun: true,
		}).pipe(
			Effect.result,
			Effect.map((result): { section: SectionResult; changed: readonly CheckDriftRow[] } => {
				// `checkJsonOutcome` decides what counts as a resolution failure, so the
				// two gates can never disagree about it.
				const { failure } = checkJsonOutcome(result);
				if (failure !== undefined) {
					const kind = failure.kind ?? "resolution";
					return {
						section: { section: "versions", catalog, status: "error", kind, message: failure.message },
						changed: [],
					};
				}
				const changed = Result.isSuccess(result) ? result.success.changed : [];
				return { section: findings("versions", changed.map(driftRow), remedy, catalog), changed };
			}),
		),
	).pipe(Effect.map((pairs) => ({ sections: pairs.map((p) => p.section), changed: pairs.flatMap((p) => p.changed) })));
}

/** Membership, per pair: publishable workspace members the pair's catalog does not name, or names without `source: "workspace"`. */
function membershipSections(configFile: string, rootDir: string, sync: ResolvedSync) {
	return evaluatePerCatalog(
		"membership",
		checkSyncMembership(configFile, rootDir, sync).pipe(
			Effect.map((pairs) =>
				pairs.map((pair) =>
					findings(
						"membership",
						[...pair.result.missing.map((name) => `  - ${name}`), ...pair.result.notWorkspace.map(notWorkspaceRow)],
						membershipRemedies([pair.result]).join(" "),
						pair.catalog,
					),
				),
			),
		),
	);
}

/** Floors: the breaking-floor changesets on disk differ from the ones the plan derives. */
function floorsSection(rootDir: string, remedy: string) {
	return evaluate(
		"floors",
		planFloorEdits(rootDir).pipe(
			Effect.map(({ raised, edits }) =>
				findings(
					"floors",
					describeFloorEdits(raised, edits)
						.split("\n")
						.filter((line) => line !== ""),
					remedy,
				),
			),
		),
	);
}

/** The running list: a pending list whose moves disagree with the config. Absent is in sync. */
function runningListSection(configFile: string, rootDir: string, sync: ResolvedSync, remedy: string) {
	return evaluate(
		"running-list",
		Effect.gen(function* () {
			const path = yield* Path.Path;
			const existing = yield* readRunningList(path.join(rootDir, sync.changesetPath));
			if (Option.isNone(existing)) return ok("running-list");
			const { entries } = yield* readCatalogSource(configFile);
			const stale = staleMoves(parseChangeset(existing.value), currentCatalogs(entries));
			return findings("running-list", stale, remedy);
		}),
	);
}

/**
 * Ripples, per pair: workspace entries behind the version the release plan
 * would release, which the upgrade cannot see.
 *
 * @remarks
 * Write mode looks for ripples after the upgrade has run, so `upgraded` (the
 * versions sections' drift rows) is laid over the config first: a package the
 * upgrade moves is a versions row, never a ripple too. A pair whose versions
 * errored contributes no rows, so its ripples are unfiltered. With
 * `floors: true`, the targets come from the plan before any floor is raised
 * (write mode raises floors first), so a row can differ from what a sync would
 * write.
 */
function ripplesSections(
	configFile: string,
	rootDir: string,
	sync: ResolvedSync,
	upgraded: readonly CheckDriftRow[],
	remedy: string,
) {
	return evaluatePerCatalog(
		"ripples",
		Effect.gen(function* () {
			const plan = yield* readReleasePlan(rootDir);
			const catalogs = syncedCatalogs(sync);
			const { entries } = yield* readCatalogSource(configFile, catalogs);
			const moved = new Map(upgraded.map((row) => [`${row.catalog}\0${row.pkg}`, row.to]));
			const afterUpgrade = workspaceEntries(entries).map((entry) => {
				const to = moved.get(`${entry.catalog}\0${entry.pkg}`);
				return to === undefined ? entry : { ...entry, currentRange: to };
			});
			const ripples = yield* rippleMismatches(afterUpgrade, plan);
			return catalogs.map((catalog) =>
				findings(
					"ripples",
					ripples.filter((r) => r.catalog === catalog).map((r) => `  ${r.catalog}.${r.pkg}  ${r.from} -> ${r.to}`),
					remedy,
					catalog,
				),
			);
		}),
	);
}

/**
 * Export parity: the exported catalogs in `pnpm-workspace.yaml` against what
 * the built pnpmfile serves. A missing build is a finding (build it), not an
 * error: nothing is wrong with the tree that a build does not fix.
 */
function exportSection(configFile: string, rootDir: string, sync: ResolvedSync) {
	return evaluate(
		"export",
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const pnpmfile = path.resolve(path.dirname(yield* pluginManifest(configFile)), sync.pnpmfile);
			const served = yield* readServedCatalogs(pnpmfile).pipe(Effect.result);
			if (Result.isFailure(served)) {
				if (yield* fs.exists(pnpmfile)) return yield* Effect.fail(served.failure);
				return findings("export", [`  ${pnpmfile}: not built`], served.failure.message);
			}
			const source = yield* fs.readFileString(path.join(rootDir, "pnpm-workspace.yaml"));
			const workspace = yield* PnpmWorkspaceFile.parse(source);
			const names = exportedCatalogNames(served.success, sync);
			// The desugar throws on a second-form conflict in the file; report it, never a defect.
			const rows = yield* Effect.try({
				try: () => exportDrift(served.success, names, { ...workspace.value }),
				catch: (cause) => new LocalGateError({ message: Fmt.errorText(cause) }),
			});
			return findings("export", rows, EXPORT_REMEDY);
		}),
	);
}

/** What both gates start from: the decoded `sync` block and the workspace root. */
function gateContext(configFile: string) {
	return Effect.gen(function* () {
		const path = yield* Path.Path;
		const sync = yield* readSyncConfig(configFile);
		return { sync, rootDir: findWorkspaceRoot(dirname(path.resolve(configFile))) };
	});
}

/** The document over `sections`, `evaluated` derived from them. */
function checkDoc(mode: SyncCheckDoc["mode"], sections: readonly SectionResult[]): SyncCheckDoc {
	return { command: "sync", mode, evaluated: sections.every((s) => s.status !== "error"), sections };
}

/**
 * Report whether a plain `sync` would change anything, and why. Never writes.
 *
 * @remarks
 * Every section is evaluated, in the order versions, membership, floors (when
 * `sync.floors` is on), running-list, ripples, and none short-circuits.
 * Versions, membership and ripples come once per sync pair, in pair order,
 * each naming its `catalog`. The scripts this ports stop at the first
 * failure, but a red check that lists everything saves a round trip. Only an unreadable or invalid config fails
 * the run; a section that cannot be evaluated is an `error` section.
 *
 * @internal
 */
export const runSyncCheck = Effect.fn("Sync.runSyncCheck")(function* (opts: {
	configFile: string;
	/** The config path the remedy names; defaults to `configFile`. */
	displayFile?: string;
	resolver: Resolver;
	workspaceResolver: WorkspaceResolver;
}): Effect.fn.Return<SyncCheckDoc, SyncConfigError | UpgradeError, FileSystem.FileSystem | Path.Path> {
	const file = opts.configFile;
	const remedy = syncRemedy(opts.displayFile ?? file);
	const { sync, rootDir } = yield* gateContext(file);
	const versions = yield* versionsSections(opts, sync, remedy);
	const membership = yield* membershipSections(file, rootDir, sync);
	const shared = yield* Effect.all([
		...(sync.floors ? [floorsSection(rootDir, remedy)] : []),
		runningListSection(file, rootDir, sync, remedy),
	]);
	const ripples = yield* ripplesSections(file, rootDir, sync, versions.changed, remedy);
	return checkDoc("check", [...versions.sections, ...membership, ...shared, ...ripples]);
});

/**
 * The offline push-time gate: membership, and that the exported catalogs in
 * `pnpm-workspace.yaml` match what the built plugin serves. No registry, no
 * release plan, no version drift; writes nothing.
 *
 * @remarks
 * The synced catalogs and their `:peers` and `:exact` twins are not exported by
 * default, so a lagging synced catalog in the yaml is not reported: that is `--check`'s
 * versions question, and it needs the network.
 *
 * @internal
 */
export const runSyncLocal = Effect.fn("Sync.runSyncLocal")(function* (opts: {
	configFile: string;
}): Effect.fn.Return<SyncCheckDoc, SyncConfigError | UpgradeError, FileSystem.FileSystem | Path.Path> {
	const file = opts.configFile;
	const { sync, rootDir } = yield* gateContext(file);
	const membership = yield* membershipSections(file, rootDir, sync);
	const exported = yield* exportSection(file, rootDir, sync);
	return checkDoc("local", [...membership, exported]);
});

/**
 * Fail unless the `sync` block manages breaking floors: `--floors-only` on a
 * config with `floors: false` would otherwise write or pass on files this
 * config never asked `sync` to own.
 */
function requireFloors(sync: ResolvedSync, configFile: string) {
	return sync.floors
		? Effect.void
		: Effect.fail(
				new SyncConfigError({
					message: `--floors-only needs \`sync.floors: true\` in ${configFile}; this config does not manage breaking floors`,
				}),
			);
}

/**
 * What a `--floors-only` write did: the breaking-floor changesets it wrote or
 * deleted, as paths relative to the workspace root.
 *
 * @internal
 */
export interface SyncFloorsResult {
	readonly edits: readonly { readonly path: string; readonly deleted: boolean }[];
}

/**
 * `sync --floors-only`: raise the breaking-floor changesets and stop. No
 * registry, no upgrade, no running list or commit message: the floors step
 * of {@link runSyncWrite} alone, for a repository that keeps a separate
 * floors script or hook.
 *
 * @internal
 */
export const runSyncFloors = Effect.fn("Sync.runSyncFloors")(function* (opts: {
	configFile: string;
}): Effect.fn.Return<
	SyncFloorsResult,
	SyncConfigError | UpgradeError | ReleasePlanError,
	FileSystem.FileSystem | Path.Path
> {
	const { sync, rootDir } = yield* gateContext(opts.configFile);
	yield* requireFloors(sync, opts.configFile);
	const { edits } = yield* planFloorEdits(rootDir);
	yield* applyFloorEdits(rootDir, edits).pipe(
		Effect.mapError(() => new UpgradeError({ message: `Cannot write the breaking-floor changesets in ${rootDir}` })),
	);
	return { edits: edits.map((edit) => ({ path: edit.path, deleted: edit.content === null })) };
});

/**
 * `sync --check --floors-only`: the floors section of the gate alone. Offline;
 * writes nothing.
 *
 * @internal
 */
export const runSyncFloorsCheck = Effect.fn("Sync.runSyncFloorsCheck")(function* (opts: {
	configFile: string;
	/** The config path the remedy names; defaults to `configFile`. */
	displayFile?: string;
}): Effect.fn.Return<SyncCheckDoc, SyncConfigError | UpgradeError, FileSystem.FileSystem | Path.Path> {
	const { sync, rootDir } = yield* gateContext(opts.configFile);
	yield* requireFloors(sync, opts.configFile);
	const display = opts.displayFile ?? opts.configFile;
	const floors = yield* floorsSection(rootDir, `Run \`rolldown-pnpm-config sync --floors-only ${display}\`.`);
	return checkDoc("check", [floors]);
});

/** The human view of a `--floors-only` write. @internal */
export function syncFloorsDoc(result: SyncFloorsResult): Document {
	if (result.edits.length === 0) return [Doc.line("Breaking floors are current; nothing written.")];
	return [
		Doc.line(`Updated ${Fmt.plural(result.edits.length, "breaking-floor changeset")}:`),
		Doc.lines(
			result.edits.map((edit) => `  ${edit.path}${edit.deleted ? "  (deleted)" : ""}`),
			{ wrap: false },
		),
	];
}

/** The gate's exit code: 0 when every section is ok, 1 for any finding or error. @internal */
export function syncCheckExit(doc: SyncCheckDoc): 0 | 1 {
	return doc.sections.every((s) => s.status === "ok") ? 0 : 1;
}

/** A finding section's heading. */
function findingsHeading(section: SectionName, count: number): string {
	switch (section) {
		case "versions":
			return `Catalog drift detected in ${Fmt.plural(count, "package")}:`;
		case "membership":
			return "Publishable packages missing from the catalog:";
		case "floors":
			return `Breaking floors are out of date in ${Fmt.plural(count, "changeset")}:`;
		case "running-list":
			return `The running list disagrees with the catalog config on ${Fmt.plural(count, "package")}:`;
		case "ripples":
			return `Catalog is behind on ${Fmt.plural(count, "dependency-ripple bump")}:`;
		case "export":
			return "pnpm-workspace.yaml does not match the catalogs the built plugin serves:";
	}
}

/** The human view of a gate run: every section that is not ok, in order. @internal */
export function syncCheckView(doc: SyncCheckDoc): Document {
	const failing = doc.sections.filter((s): s is Exclude<SectionResult, { readonly status: "ok" }> => s.status !== "ok");
	if (failing.length === 0) {
		return [
			Doc.line(
				doc.mode === "check" ? "Catalogs are in sync." : "Catalog membership and the exported catalogs are in sync.",
			),
		];
	}
	// Name the catalog only when the report covers more than one: a one-pair
	// sync reads as it always has.
	const catalogs = new Set(doc.sections.flatMap((s) => (s.catalog === undefined ? [] : [s.catalog])));
	const named = (heading: string, catalog: string | undefined): string =>
		catalogs.size > 1 && catalog !== undefined ? heading.replace(/:$/, ` (catalog ${catalog}):`) : heading;
	// One run of the remedy repairs every pair, so a report over several
	// catalogs prints each distinct remedy once, after all of them.
	const remedyAtEnd = catalogs.size > 1;
	const blocks = failing.map((s) => {
		if (s.status === "findings") {
			return Doc.section(undefined, [
				Doc.line(named(findingsHeading(s.section, s.rows.length), s.catalog)),
				Doc.lines(s.rows, { wrap: false }),
				...(remedyAtEnd ? [] : [Doc.line(s.remedy)]),
			]);
		}
		const heading =
			s.section === "versions"
				? CHECK_FAILED_LABEL
				: `The ${s.section} section could not be evaluated (${s.kind}, not a finding):`;
		return Doc.section(undefined, [
			Doc.line(named(heading, s.catalog)),
			Doc.lines(
				s.message.split("\n").map((line) => `  ${line}`),
				{ wrap: false },
			),
		]);
	});
	if (!remedyAtEnd) return blocks;
	const remedies = [...new Set(failing.flatMap((s) => (s.status === "findings" ? [s.remedy] : [])))];
	// One untitled section spaces the catalogs' blocks and the closing remedy
	// apart: top-level blocks would otherwise be joined with no blank line.
	return [Doc.section(undefined, [...blocks, ...remedies.map((r) => Doc.line(r))])];
}

/** One move as a report line: `catalog.pkg  from -> to`. */
function moveLine(move: CatalogMove, note = ""): string {
	return `  ${move.catalog}.${move.pkg}  ${move.from} -> ${move.to}${note}`;
}

/** The human view of a write-mode run. @internal */
export function syncWriteDoc(result: SyncWriteResult): Document {
	if (!result.wrote) return [Doc.line("The sync catalog is current; nothing written.")];
	const rippled = new Set(result.ripples.map((r) => `${r.catalog}\0${r.pkg}`));
	return Doc.concat(
		result.moves.length > 0
			? [
					Doc.line(`Synced ${Fmt.plural(result.moves.length, "catalog entry", "catalog entries")}:`),
					Doc.lines(
						result.moves.map((m) => moveLine(m, rippled.has(`${m.catalog}\0${m.pkg}`) ? "  (ripple)" : "")),
						{ wrap: false },
					),
				]
			: Doc.line(
					result.listWritten
						? "The catalog was current; rewrote the stale running list."
						: "The catalog was current; the running list was left as it was.",
				),
		result.floors > 0 && Doc.line(`Updated ${Fmt.plural(result.floors, "breaking-floor changeset")}.`),
	);
}

/**
 * The `--format json` document of a write-mode run.
 *
 * @remarks
 * On failure `wrote` and `listWritten` are `false` and make no claim about
 * what the run wrote before it failed: a run that failed after its floors
 * step or its upgrade may already have written floor changesets or the
 * config. The documents say so; tracking each write is not worth the state.
 *
 * @internal
 */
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
const floorsOnlyFlag = Flag.Boolean("floors-only").pipe(
	Flag.withDescription(
		"Only the breaking-floor changesets: raise them, or with --check report them (offline; needs sync.floors)",
	),
	Flag.withDefault(false),
);
const formatFlag = CliFormat.flag(["json"], {
	aliases: { text: "auto" },
	default: "text",
	description: "Output format: text (for whoever is reading) or json (one JSON document on stdout)",
});

/**
 * `file` as the reader should type it: relative to the working directory. A
 * contributor copies the remedy from a CI log or a terminal, and an absolute
 * path is neither portable nor private.
 */
function displayPath(file: string): Effect.Effect<string, never, WorkingDirectory | Path.Path> {
	return Effect.gen(function* () {
		const cwd = yield* WorkingDirectory;
		const path = yield* Path.Path;
		const relative = path.relative(cwd, path.resolve(cwd, file));
		return relative === "" ? file : relative;
	});
}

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
	{ config: configArg, check: checkFlag, local: localFlag, floorsOnly: floorsOnlyFlag, format: formatFlag },
	({ config, check, local, floorsOnly, format }) =>
		Effect.gen(function* () {
			if (check && local) {
				return yield* new SyncUsageError({ message: "--check and --local cannot be combined; pass one" });
			}
			if (floorsOnly && local) {
				return yield* new SyncUsageError({
					message: "--floors-only cannot be combined with --local; pass it alone or with --check",
				});
			}
			if (floorsOnly && !check) {
				const result = yield* resolveTargetFile(config).pipe(
					Effect.flatMap((file) => runSyncFloors({ configFile: file })),
					Effect.result,
				);
				if (format === "json") {
					const json = Result.isFailure(result)
						? {
								command: "sync",
								mode: "floors",
								wrote: false,
								error: { kind: result.failure._tag, message: result.failure.message },
							}
						: { command: "sync", mode: "floors", wrote: result.success.edits.length > 0, edits: result.success.edits };
					yield* CliFormat.print("json", { doc: () => [], json: () => json }, ONE_LINE);
				}
				if (Result.isFailure(result)) return yield* Effect.fail(result.failure);
				if (format === "json") return;
				yield* Doc.print(syncFloorsDoc(result.success));
				return;
			}
			if (check || local) {
				const mode = check ? "check" : "local";
				const result = yield* resolveTargetFile(config).pipe(
					Effect.flatMap((file) =>
						floorsOnly
							? // `--check --floors-only` is offline: the floors section needs only the release plan.
								Effect.flatMap(displayPath(file), (displayFile) =>
									runSyncFloorsCheck({ configFile: file, displayFile }),
								)
							: check
								? // Only `--check` reads the registry; `--local` never yields the resolver.
									Effect.flatMap(Effect.all([RegistryResolver, displayPath(file)]), ([resolver, displayFile]) =>
										runSyncCheck({
											configFile: file,
											displayFile,
											resolver,
											workspaceResolver: makeWorkspaceResolver(findWorkspaceRoot(dirname(file))),
										}),
									)
								: runSyncLocal({ configFile: file }),
					),
					Effect.result,
				);
				if (Result.isFailure(result)) {
					if (format === "json") {
						const { _tag, message } = result.failure;
						const json = { command: "sync", mode, evaluated: false, sections: [], error: { kind: _tag, message } };
						yield* CliFormat.print("json", { doc: () => [], json: () => json }, ONE_LINE);
					}
					return yield* Effect.fail(result.failure);
				}
				const doc = result.success;
				// The gate report is the product: stdout, in every outcome, exit by `CliExit`.
				yield* CliFormat.print(format, { doc: () => syncCheckView(doc), json: () => doc }, ONE_LINE);
				return yield* CliExit.set(syncCheckExit(doc));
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
