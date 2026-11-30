import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeServices } from "@effect/platform-node";
import { CliEnv, CliExit, CliLinks } from "@effected/cli-kit";
import { CliUiTest } from "@effected/cli-kit/ui/testing";
import type { Exit } from "effect";
import { Cause, Effect, Fiber, Layer, MutableRef, Option } from "effect";
import { Command } from "effect/cli";
import { onTestFinished } from "vitest";
import { syncCommand } from "../../../src/cli/commands/sync.js";
import { WorkingDirectory } from "../../../src/cli/cwd.js";
import { EXIT_CODES } from "../../../src/cli/exit-codes.js";
import type { RegistryResolver } from "../../../src/cli/resolve.js";
import { stubResolverLayer } from "./stub-resolver.js";

/** The sync write fixture: `@x/a` has a minor changeset, `@x/b` depends on it. */
export const SYNC_FIXTURE = fileURLToPath(new URL("../fixtures/sync/write/", import.meta.url));

/** Where {@link scratch} writes the plugin config, relative to the workspace root. */
export const SYNC_CONFIG_PATH = "packages/plugin/lib/configs/pnpm-config.plugin.ts";

/** Options for {@link configSource}. */
export interface SyncConfigOptions {
	readonly sync?: string | null;
	readonly floors?: boolean;
	readonly withB?: boolean;
	/** `@x/b`'s range and peer literal. */
	readonly bRange?: string;
	/** Resolve `@x/b` from the registry instead of the workspace. */
	readonly bFromRegistry?: boolean;
}

/**
 * The plugin config. `@x/a` has a minor changeset, so the workspace resolver
 * moves it (an upgrade move); `@x/b` depends on it and is bumped only as a
 * ripple, which the upgrade cannot see.
 */
export function configSource(opts: SyncConfigOptions = {}): string {
	const sync =
		opts.sync === null
			? ""
			: (opts.sync ?? `sync: { catalog: "x", members: { scope: "@x/*" }, floors: ${opts.floors ?? false} },\n`);
	const b =
		opts.withB === false
			? ""
			: `   "@x/b": { dependency: "${opts.bRange ?? "^1.0.0"}", peer: { value: "${opts.bRange ?? "^1.0.0"}", strategy: "lock-minor" }${opts.bFromRegistry ? "" : ', source: "workspace"'} },\n`;
	return `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@x/pnpm-plugin",
 ${sync} catalogs: {
  x: { packages: {
   "@x/a": { dependency: "^0.23.1", source: "workspace" },
${b}  } },
 },
});
`;
}

/** A scratch copy of `fixture` with `source` as the plugin config; returns the workspace root. */
export function scratch(source: string, fixture = SYNC_FIXTURE): string {
	const dir = mkdtempSync(join(tmpdir(), "sync-"));
	onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
	cpSync(fixture, dir, { recursive: true });
	const file = join(dir, SYNC_CONFIG_PATH);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, source, "utf8");
	return dir;
}

const presentation = Layer.mergeAll(
	CliEnv.layerTest({ tty: false, columns: 100, audience: "agent" }),
	CliLinks.layerTest("off"),
);

/**
 * `rolldown-pnpm-config sync <args>` under a non-interactive session; resolves
 * to its exit, stdout, stderr and the exit code `CliExit` recorded.
 */
export const syncCli = (
	args: ReadonlyArray<string>,
	resolver: Layer.Layer<RegistryResolver> = stubResolverLayer({}),
	cwd = "/",
) =>
	Effect.gen(function* () {
		const session = yield* CliUiTest.session({ color: "none", interactive: false });
		const run = Effect.gen(function* () {
			const exit = yield* Command.runWith(syncCommand, { version: "0.0.0" })(args).pipe(Effect.exit);
			const code = MutableRef.get((yield* CliExit).code);
			return { exit, code };
		});
		const { exit, code } = yield* run.pipe(
			Effect.provide(session.layer),
			Effect.provide(presentation),
			Effect.provide(resolver),
			Effect.provide(CliExit.layer),
			Effect.provideService(WorkingDirectory, cwd),
			Effect.provide(NodeServices.layer),
			Effect.forkScoped,
			Effect.flatMap(Fiber.join),
		);
		return { exit, code, stdout: yield* session.stdout, stderr: yield* session.stderr };
	});

/** The typed failure of a failed exit, else undefined. */
export const failureOf = (exit: Exit.Exit<unknown, unknown>): unknown =>
	exit._tag === "Failure" ? Option.getOrUndefined(Cause.findErrorOption(exit.cause)) : undefined;

/** The exit code `CliRuntime.main` maps a typed failure to: `EXIT_CODES` by tag, else 1. */
export const exitCodeOf = (error: unknown): number =>
	error !== null && typeof error === "object" && "_tag" in error && typeof error._tag === "string"
		? (EXIT_CODES[error._tag] ?? 1)
		: 1;

/** One hash over every file under `root`, path and content alike: equal hashes mean nothing was written. */
export function treeHash(root: string): string {
	const hash = createHash("sha256");
	const files = readdirSync(root, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name))
		.sort();
	for (const file of files)
		hash
			.update(`${relative(root, file)}\0`)
			.update(readFileSync(file))
			.update("\0");
	return hash.digest("hex");
}

/** The built pnpmfile under the scratch plugin package, serving `catalogs` to an empty config. */
export function writeBuiltPnpmfile(root: string, catalogs: Record<string, Record<string, string>>): void {
	const file = join(root, "packages/plugin/dist/prod/npm/pkg/pnpmfile.mjs");
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(
		file,
		`export const hooks = { updateConfig: (c) => ({ ...c, catalogs: ${JSON.stringify(catalogs)} }) };\n`,
		"utf8",
	);
}

/** A publishable workspace member at `packages/<dir>` that no catalog names: a membership gap. */
export function addPublishableMember(root: string, dir: string, name: string): void {
	mkdirSync(join(root, "packages", dir), { recursive: true });
	writeFileSync(
		join(root, "packages", dir, "package.json"),
		`${JSON.stringify({ name, version: "1.0.0", publishConfig: { access: "public" } }, null, 2)}\n`,
		"utf8",
	);
}
