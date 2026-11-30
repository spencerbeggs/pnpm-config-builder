import { expectTypeOf } from "vitest";
import type { PluginConfig, SyncConfig } from "../../src/define-plugin.js";

// A minimal sync block is valid.
expectTypeOf<{
	name: string;
	catalogs: Record<string, never>;
	sync: { catalog: "effected"; members: { scope: "@effected/*" } };
}>().toMatchTypeOf<PluginConfig>();

// The full block is valid.
expectTypeOf<{
	catalog: string;
	members: { scope: string; packages: string[]; exclude: string[] };
	changeset: { path: string; bump: "minor" };
	commit: { scope: string; messagePath: string };
	floors: boolean;
	local: { pnpmfile: string; catalogs: string[] };
}>().toMatchTypeOf<SyncConfig>();

// sync.catalogs lists the pairs, with the shared settings beside it.
expectTypeOf<{
	catalogs: [{ catalog: "rspress"; members: { scope: "r-*" } }, { catalog: "vitepress"; members: { scope: "v-*" } }];
	commit: { scope: string };
}>().toMatchTypeOf<SyncConfig>();

// Setting both forms, or neither, is a type error.
expectTypeOf<{
	catalog: "a";
	members: { scope: "b" };
	catalogs: [{ catalog: "c"; members: { scope: "d" } }];
}>().not.toMatchTypeOf<SyncConfig>();
expectTypeOf<{ commit: { scope: "c" } }>().not.toMatchTypeOf<SyncConfig>();
// An empty pair list is a type error.
expectTypeOf<{ catalogs: [] }>().not.toMatchTypeOf<SyncConfig>();

// bump is patch | minor only.
expectTypeOf<{ catalog: "a"; members: { scope: "b" }; changeset: { bump: "major" } }>().not.toMatchTypeOf<SyncConfig>();

// sync is not a local directive key.
type Local = NonNullable<PluginConfig["local"]>;
expectTypeOf<Local>().not.toHaveProperty("sync");
// @ts-expect-error sync is read statically by the CLI; it cannot be overridden under local
const bad: Local = { sync: { catalog: "a", members: { scope: "b" } } };
void bad;
