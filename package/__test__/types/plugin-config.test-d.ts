// package/__test__/types/plugin-config.test-d.ts

import type { PnpmSettingType } from "@effected/pnpm/settings";
import type { FieldInput, PluginConfig } from "../../src/define-plugin.js";
import type { FIELD_REGISTRY } from "../../src/registry.js";

// The managed fields are the policy table's keys; their value types are the
// pnpm settings catalog's.
type Descriptors = typeof FIELD_REGISTRY;
type SchemaType<K extends keyof Descriptors> = PnpmSettingType<K>;

// Keys checked for key-coverage only (value type intentionally not compared):
// catalogs (authored as inline declarations), publicHoistPattern (carries the
// excludeByRepo refine), and peerDependencyRules (carries the build-time
// allowedVersionsFromCatalogs directive), and patchedDependencies (also takes
// `{ strategy: "rewrite" }`) — none of which the schema models — and catalog,
// which is folded into catalogs.default and so takes no FieldInput wrapper.
type ValueExcluded = "catalogs" | "catalog" | "publicHoistPattern" | "peerDependencyRules" | "patchedDependencies";

// Derived authoring surface for the value-checked keys.
type DerivedPluginConfig = {
	[K in Exclude<keyof Descriptors, ValueExcluded>]?: FieldInput<SchemaType<K>>;
};

type Expect<T extends true> = T;

// Recursively normalize purely cosmetic shape differences between the authored
// config and the Effect-schema-decoded types, WITHOUT touching element/value
// types — so real widening such as `string` vs a `Schema.Literal(...)` union,
// or a structurally different shape, still shows through:
//   - `readonly T[]` -> `T[]`           (Effect `Schema.Array` decodes readonly)
//   - `{ readonly [x: string]: T }`     <-> `Record<string, T>` (strip readonly)
//   - optional-property `| undefined`    (Effect `Schema.optional` adds `| undefined`
//     to the value type; the authored `?:` omits it under
//     exactOptionalPropertyTypes). Stripped via `Exclude<…, undefined>` while the
//     `?` modifier is preserved by the homomorphic mapped type.
type DeepMutable<T> =
	T extends ReadonlyArray<infer U>
		? Array<DeepMutable<U>>
		: T extends object
			? { -readonly [K in keyof T]: Exclude<DeepMutable<T[K]>, undefined> }
			: T;

// Mutual assignability after mutability normalization: true iff A and B are
// assignable to each other. Tolerant of readonly / Record-vs-index-signature
// differences; catches real widening.
type Mutual<A, B> = MutualExact<DeepMutable<A>, DeepMutable<B>>;
type MutualExact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

// 1) Key coverage: PluginConfig's keys (minus catalogs, the export-only
//    `local` key, the metadata-only `name` key, and the build-time
//    `overridesFromCatalogs` directive and the CLI-only `sync` block, which are folded under `overrides` and is
//    not a pnpm field) exactly equal the value-checked descriptor keys plus
//    publicHoistPattern.
type AuthoredKeys = Exclude<keyof PluginConfig, "catalogs" | "local" | "name" | "overridesFromCatalogs" | "sync">;
type DerivedKeys =
	| keyof DerivedPluginConfig
	| "catalog"
	| "publicHoistPattern"
	| "peerDependencyRules"
	| "patchedDependencies";
type _AssertKeyCoverage = Expect<Mutual<AuthoredKeys, DerivedKeys>>;

// 2) Value-level: for each value-checked key, authored and derived value types
//    are mutually assignable. A `string` authored against a literal union, or a
//    missing field, yields `false` for that key — which the aggregate below
//    surfaces as a failed assertion.
type ValueDrift = {
	[K in Exclude<keyof Descriptors, ValueExcluded>]: K extends keyof PluginConfig
		? Mutual<NonNullable<PluginConfig[K]>, NonNullable<DerivedPluginConfig[K]>>
		: false;
};
// Aggregate the union of every per-key result. If all keys are `true`, the
// union collapses to `true`. If any key is `false`, the union widens to
// `boolean` (true | false), which does NOT extend `true` and the assertion
// fails. (Mapping failures to `never` — as a naive aggregate would — is unsound:
// `never` is absorbed by unions and `never extends true` is `true`, so such a
// guard can never bite.)
type _AssertNoValueDrift = Expect<ValueDrift[keyof ValueDrift] extends true ? true : false>;

// 3) The export-only `local` key accepts a Partial<PluginConfig> and is optional.
//    This `satisfies` fails to compile if `local` is removed from the type.
const _localAccepted = {
	name: "@test/drift-guard",
	catalogs: {},
	local: { strictDepBuilds: false, publicHoistPattern: ["@override/*"] },
} satisfies PluginConfig;
void _localAccepted;

// 4) catalog is the bare setting value: freeze refuses the wrapper form.
type _CatalogIsBare = Expect<Mutual<NonNullable<PluginConfig["catalog"]>, PnpmSettingType<"catalog">>>;
const _catalogWrapper = {
	name: "@test/drift-guard",
	catalogs: {},
	// @ts-expect-error: catalog takes no { value, enforcement } wrapper
	catalog: { value: { a: "^1" }, enforcement: "error" },
} satisfies PluginConfig;
void _catalogWrapper;

// 5) local.catalog still admits a LocalDirective.
const _localCatalogDirective = {
	name: "@test/drift-guard",
	catalogs: {},
	local: { catalog: { strategy: "difference", value: { a: "^1" } } },
} satisfies PluginConfig;
void _localCatalogDirective;
