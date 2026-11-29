import { Array as Arr, Predicate } from "effect";
import { FIELD_REGISTRY } from "../registry.js";
import { unionRecord } from "../runtime/strategies/arrays.js";

/** Default protocols whose existing-file override entries are preserved. @internal */
export const DEFAULT_PRESERVE: readonly string[] = ["file", "link", "workspace", "portal"];

/**
 * Fields whose runtime strategy unions the file with the managed value, derived
 * from `FIELD_REGISTRY` so `export` keeps hand-added entries as install does.
 * `local: { strategy: "rewrite" }` opts a field back into overwrite.
 *
 * @internal
 */
export const UNION_EXPORT_FIELDS: ReadonlySet<string> = new Set(
	Object.entries(FIELD_REGISTRY)
		.filter(([, p]) => p.strategy === "arrayUnion" || p.strategy === "arrayRecordUnion")
		.map(([name]) => name),
);

const DIRECTIVE_KEYS = new Set(["preserve", "value", "strategy"]);

/**
 * True when `v` is the `{ preserve?, value?, strategy? }` directive form: a
 * non-array object whose keys are a non-empty subset of the directive keys.
 * A record with any foreign key (e.g. a real override entry) is a bare value.
 *
 * @internal
 */
export function isLocalDirective(v: unknown): boolean {
	if (!Predicate.isObject(v)) return false;
	const keys = Object.keys(v);
	return keys.length > 0 && keys.every((k) => DIRECTIVE_KEYS.has(k));
}

/** Union/difference two records or two arrays; managed is the left operand. */
function combine(managed: unknown, value: unknown, strategy: "union" | "difference"): unknown {
	if (Array.isArray(managed) || Array.isArray(value)) {
		const m = Array.isArray(managed) ? managed : [];
		const v = Array.isArray(value) ? value : [];
		// Elements compare structurally (Equal), so equal objects dedupe and match whatever their key order.
		return strategy === "union" ? Arr.dedupe(Arr.appendAll(m, v)) : Arr.difference(m, v);
	}
	const m = Predicate.isObject(managed) ? managed : {};
	const v = Predicate.isObject(value) ? value : {};
	if (strategy === "union") return { ...m, ...v };
	const out: Record<string, unknown> = { ...m };
	for (const k of Object.keys(v)) delete out[k];
	return out;
}

/** Union the file's value into `value`; records of string arrays union per key, as the runtime does. */
function unionFile(value: unknown, parsed: unknown): unknown {
	if (
		Predicate.isObject(parsed) &&
		!Array.isArray(parsed) &&
		(value === undefined || (Predicate.isObject(value) && !Array.isArray(value)))
	) {
		return unionRecord((value ?? {}) as Record<string, readonly string[]>, parsed as Record<string, readonly string[]>);
	}
	return combine(value, parsed, "union");
}

/**
 * Compute the effective value of one field from the managed value, the
 * `config.local[field]` directive (or bare value / undefined), and the parsed
 * existing-file value. For `overrides`, file-protocol entries are preserved
 * from `parsed` (default list unless the directive sets `preserve`).
 *
 * @internal
 */
export function applyLocalDirective(managed: unknown, raw: unknown, parsed: unknown, field: string): unknown {
	const directive = isLocalDirective(raw)
		? (raw as {
				preserve?: readonly string[];
				value?: unknown;
				strategy?: "union" | "difference" | "merge" | "rewrite";
			})
		: { value: raw };

	// 1. base value: overwrite / union / difference / merge / rewrite-passthrough
	let result: unknown;
	const strat = directive.strategy === "merge" ? "union" : directive.strategy;
	if (strat && strat !== "rewrite" && directive.value !== undefined) {
		result = combine(managed, directive.value, strat);
	} else if (directive.value !== undefined && directive.strategy !== "rewrite") {
		result = directive.value; // overwrite
	} else {
		result = managed; // passthrough (rewrite, or default preserve only)
	}

	// 1b. union fields keep the existing file's entries. A difference subtracts from
	// (managed ∪ file), so a subtracted entry does not reappear from the file.
	if (UNION_EXPORT_FIELDS.has(field) && directive.strategy !== "rewrite" && parsed !== undefined) {
		if (directive.strategy === "difference" && directive.value !== undefined) {
			result = combine(unionFile(managed, parsed), directive.value, "difference");
		} else {
			result = unionFile(result, parsed);
		}
	}

	// 2. preserve (overrides only)
	if (field === "overrides") {
		const protocols = directive.preserve ?? DEFAULT_PRESERVE;
		const base: Record<string, unknown> = Predicate.isObject(result) ? { ...result } : {};
		if (Predicate.isObject(parsed)) {
			for (const [k, val] of Object.entries(parsed)) {
				if (typeof val === "string" && protocols.some((p) => val.startsWith(`${p}:`))) base[k] = val;
			}
		}
		if (Object.keys(base).length === 0 && managed === undefined) return undefined;
		return base;
	}

	return result;
}
