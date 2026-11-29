import { expectTypeOf } from "vitest";
import type { LocalDirective, PluginConfig } from "../../src/define-plugin.js";

// LocalDirective is exported and all fields optional
expectTypeOf<LocalDirective<string[]>>().toMatchTypeOf<{ value?: string[] }>();

// local.overrides accepts BOTH a raw record and a directive
type Local = NonNullable<PluginConfig["local"]>;
expectTypeOf<{ overrides: Record<string, string> }>().toMatchTypeOf<Local>();
expectTypeOf<{ overrides: LocalDirective<Record<string, string>> }>().toMatchTypeOf<Local>();
expectTypeOf<{ publicHoistPattern: LocalDirective<string[]> }>().toMatchTypeOf<Local>();

// local admits only managed settings: the config's own name is not one
// @ts-expect-error -- `name` is plugin metadata, not a pnpm setting
const _localName: Local = { name: "x" };
