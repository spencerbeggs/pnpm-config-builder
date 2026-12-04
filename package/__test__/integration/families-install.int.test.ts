/**
 * @module-tag int
 */
// Needs the network: it resolves is-number from the npm registry (like the other install
// tests, which fetch pnpm 12.24). A file: dependency has no version range for an override to
// pin, so the pinned/unpinned difference has to be a real registry version.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { PluginConfig } from "../../src/define-plugin.js";
import { createHookWorkspace } from "./utils/hook-workspace.js";

const roots: string[] = [];
afterAll(() => {
	for (const root of roots) rmSync(root, { recursive: true, force: true });
});

/** A `file:` package whose `dependencies` / `peerDependencies` ask for `is-number >=6.0.0`. */
function writePackage(root: string, name: string, kind: "dependencies" | "peerDependencies"): void {
	const dir = join(root, "vendor", name);
	mkdirSync(dir, { recursive: true });
	writeFileSync(
		join(dir, "package.json"),
		JSON.stringify({ name, version: "1.0.0", [kind]: { "is-number": ">=6.0.0" } }),
	);
}

/** The body of the `snapshots:` entry (`dependencies:`) for a vendored package (read from the last snapshots section: the first YAML document is pnpm itself). */
function snapshotOf(lock: string, name: string): string {
	const snapshots = lock.slice(lock.lastIndexOf("\nsnapshots:"));
	const match = snapshots.match(new RegExp(`^ {2}${name}@file:vendor/${name}[^\\n]*:\\n((?: {4}.*\\n?)*)`, "m"));
	if (!match) throw new Error(`no snapshot for ${name} in:\n${snapshots}`);
	return match[1] ?? "";
}

function config(owners: string[]): PluginConfig {
	return {
		name: "probe",
		catalogs: {
			fam: {
				packages: { "is-number": "6.0.0" },
				families: [{ name: "f", members: ["is-number"], owners }],
			},
		},
	} as unknown as PluginConfig;
}

async function install(owners: string[], direct: string) {
	const ws = await createHookWorkspace(
		config(owners),
		{
			dependencies: {
				own: "file:./vendor/own",
				other: "file:./vendor/other",
				peerer: "file:./vendor/peerer",
				"is-number": direct,
			},
		},
		"12.24.0",
	);
	roots.push(ws.root);
	writePackage(ws.root, "own", "dependencies");
	writePackage(ws.root, "other", "dependencies");
	writePackage(ws.root, "peerer", "peerDependencies");
	const result = ws.install();
	return { ...result, lock: ws.lockfile() };
}

describe("family overrides under a real install", () => {
	it("pins an owner's dependency edge to the member version", async () => {
		const { status, output, lock } = await install(["own", "peerer"], "catalog:fam");
		expect(status, output).toBe(0);
		// The owner's regular edge is pinned to the member's exact version...
		expect(snapshotOf(lock, "own")).toMatch(/is-number: 6\.0\.0/);
		// The importer's own catalog edge is the member's version.
		expect(lock).toMatch(/is-number:\s+specifier: catalog:fam\s+version: 6\.0\.0/);
		// No peer assertion here: the consumer's copy is the pinned 6.0.0 too, so
		// it could not tell a rewritten peer edge from one left alone. The next
		// case, with a direct 7.0.0, is the one that does.
	}, 180_000);

	it("pins only the owner's dependency edge, not a non-owner or a peer edge", async () => {
		const { status, output, lock } = await install(["own", "peerer"], "7.0.0");
		expect(status, output).toBe(0);
		// The owner is pinned to 6.0.0 although 7.0.0 is already in the graph...
		expect(snapshotOf(lock, "own")).toMatch(/is-number: 6\.0\.0/);
		// ...a non-owner is not pinned: it takes 7.0.0, not the pin...
		expect(snapshotOf(lock, "other")).toMatch(/is-number: 7\.0\.0/);
		// The override would say 6.0.0; the peer takes the consumer's 7.0.0 instead.
		expect(snapshotOf(lock, "peerer")).toMatch(/is-number: 7\.0\.0/);
	}, 180_000);

	// pnpm matches a glob parent selector against the parent's name, so an owner
	// glob is written into the override as authored, never expanded.
	it("pins the dependency edge of an owner a glob matches, and not of a name it misses", async () => {
		const { status, output, lock } = await install(["ow*"], "7.0.0");
		expect(status, output).toBe(0);
		expect(snapshotOf(lock, "own")).toMatch(/is-number: 6\.0\.0/);
		expect(snapshotOf(lock, "other")).toMatch(/is-number: 7\.0\.0/);
	}, 180_000);
});
