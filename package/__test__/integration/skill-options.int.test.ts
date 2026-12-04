/**
 * @module-tag int
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { PluginConfig, SyncConfig, SyncMembers } from "../../src/define-plugin.js";
import type { ManagedField } from "../../src/registry.js";
import { FIELD_REGISTRY, MANAGED_FIELDS } from "../../src/registry.js";
import { STRATEGY_TABLE } from "../../src/runtime/strategies/table.js";
import { relativeLinks } from "./utils/skill-markdown.js";

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const skillDir = join(pkgRoot, "skills", "rolldown-pnpm-config");
const optionsFile = join(skillDir, "references", "options.md");
const built = join(pkgRoot, "dist", "prod", "npm", "pkg", "skills", "rolldown-pnpm-config", "references", "options.md");
const distRoot = join(pkgRoot, "dist", "prod", "npm", "pkg");

/** Top-level keys that are not managed pnpm settings. A new `PluginConfig` key breaks typecheck here. */
const PLUGIN_KEYS = {
	name: true,
	sync: true,
	local: true,
} as const satisfies Record<Exclude<keyof PluginConfig, ManagedField>, true>;

/** Every `SyncConfig` key, top level then nested. A new key breaks typecheck here. */
const SYNC_TOP = {
	catalogs: true,
	catalog: true,
	members: true,
	changeset: true,
	commit: true,
	floors: true,
	local: true,
} as const satisfies Record<keyof SyncConfig, true>;
// `SyncConfig` is a union whose catalogs form declares `members?: never`, so
// `keyof SyncConfig["members"]` is `never` and would accept any object: key on `SyncMembers`.
const SYNC_MEMBERS = { scope: true, packages: true, exclude: true } as const satisfies Record<keyof SyncMembers, true>;
// The guards must refuse an extra key, or they check nothing.
// @ts-expect-error bogus is not a SyncMembers key
void ({ scope: true, packages: true, exclude: true, bogus: true } as const satisfies Record<keyof SyncMembers, true>);
// @ts-expect-error bogus is not a SyncConfig key
void ({ ...SYNC_TOP, bogus: true } as const satisfies Record<keyof SyncConfig, true>);
const SYNC_CHANGESET = { path: true, bump: true } as const satisfies Record<
	keyof NonNullable<SyncConfig["changeset"]>,
	true
>;
const SYNC_COMMIT = { scope: true, messagePath: true } as const satisfies Record<
	keyof NonNullable<SyncConfig["commit"]>,
	true
>;
const SYNC_LOCAL = { pnpmfile: true, catalogs: true } as const satisfies Record<
	keyof NonNullable<SyncConfig["local"]>,
	true
>;

const text = existsSync(optionsFile) ? readFileSync(optionsFile, "utf8") : "";

/** The registry table: one row per managed field, `| \`key\` | strategy | enforcement | meaning |`. */
function tableRows(): Map<string, { strategy: string; enforcement: string }> {
	const rows = new Map<string, { strategy: string; enforcement: string }>();
	const table = text.split(/^## Managed settings$/m)[1] ?? "";
	for (const line of table.split("\n")) {
		const match = /^\|\s*`([A-Za-z]+)`\s*\|\s*`([A-Za-z]+)`\s*\|\s*`([A-Za-z]+)`\s*\|/.exec(line);
		if (match) rows.set(match[1] ?? "", { strategy: match[2] ?? "", enforcement: match[3] ?? "" });
	}
	return rows;
}

describe("skill options reference", () => {
	it("exists beside the other references", () => {
		expect(existsSync(optionsFile)).toBe(true);
	});

	it("SKILL.md links it", () => {
		const links = relativeLinks(readFileSync(join(skillDir, "SKILL.md"), "utf8"));
		expect(links).toContain("references/options.md");
	});

	it("lists every FIELD_REGISTRY key with its strategy and default enforcement", () => {
		const rows = tableRows();
		for (const field of MANAGED_FIELDS) {
			expect(rows.get(field), `table row for ${field}`).toEqual(FIELD_REGISTRY[field]);
		}
		expect(rows.size).toBe(MANAGED_FIELDS.length);
	});

	it("lists every runtime strategy in the Strategies table", () => {
		const section = text.split(/^## Strategies$/m)[1]?.split(/^## /m)[0] ?? "";
		const names = new Set<string>();
		for (const line of section.split("\n")) {
			const match = /^\|\s*`([A-Za-z]+)`\s*\|/.exec(line);
			if (match) names.add(match[1] ?? "");
		}
		for (const name of Object.keys(STRATEGY_TABLE)) expect(names.has(name), `strategy ${name}`).toBe(true);
	});

	it("names every non-managed top-level key", () => {
		for (const key of Object.keys(PLUGIN_KEYS)) expect(text, key).toContain(`\`${key}\``);
	});

	it("names every sync key, nested ones by dotted path", () => {
		for (const key of Object.keys(SYNC_TOP)) expect(text, key).toContain(`\`${key}\``);
		const nested: Array<[string, object]> = [
			["members", SYNC_MEMBERS],
			["changeset", SYNC_CHANGESET],
			["commit", SYNC_COMMIT],
			["local", SYNC_LOCAL],
		];
		for (const [parent, keys] of nested) {
			for (const key of Object.keys(keys)) expect(text, `${parent}.${key}`).toContain(`\`${parent}.${key}\``);
		}
	});

	it("names every enforcement level and local directive strategy", () => {
		for (const word of ["absent", "warn", "error", "union", "difference", "merge", "rewrite", "preserve"]) {
			expect(text, word).toMatch(new RegExp(`[\`"]${word}[\`"]`));
		}
	});

	it("has no links to other references", () => {
		expect(relativeLinks(text)).toEqual([]);
	});
});

describe.skipIf(!existsSync(distRoot))("options reference in the built package", () => {
	it("ships references/options.md", () => {
		expect(existsSync(built)).toBe(true);
	});
});
