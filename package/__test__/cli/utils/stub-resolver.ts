import type { PartialReleaseAgeGate } from "@effected/pnpm";
import { Effect, Layer } from "effect";
import { RegistryResolver, ResolveError } from "../../../src/cli/resolve.js";

export interface StubSpec {
	readonly versions?: Record<string, string[]>;
	readonly times?: Record<string, Record<string, string>>;
	readonly peerDependencies?: Record<string, Record<string, Record<string, string>>>; // pkg -> version -> peerDeps
	/** The release-age gate pnpm's own settings contribute (default: none). */
	readonly pnpmReleaseAge?: PartialReleaseAgeGate | null;
	/** Packages whose versions fetch FAILS outright (registry error / no such package). */
	readonly failVersions?: readonly string[];
}

/** Build a RegistryResolver-shaped stub for integration tests. */
export function makeStubResolver(spec: StubSpec) {
	return {
		versions: (pkg: string) =>
			spec.failVersions?.includes(pkg)
				? Effect.fail(new Error(`404 Not Found - GET https://registry.npmjs.org/${pkg}`))
				: Effect.succeed(spec.versions?.[pkg] ?? []),
		times: (pkg: string) => Effect.succeed(spec.times?.[pkg] ?? {}),
		peerDependencies: (pkg: string, version: string) => Effect.succeed(spec.peerDependencies?.[pkg]?.[version] ?? {}),
		pnpmReleaseAge: () => Effect.succeed(spec.pnpmReleaseAge ?? null),
	};
}

/**
 * {@link makeStubResolver} as a `RegistryResolver` layer, for driving a whole
 * command: a failing fetch is the resolver's own typed `ResolveError`.
 */
export function stubResolverLayer(spec: StubSpec): Layer.Layer<RegistryResolver> {
	const stub = makeStubResolver(spec);
	return Layer.succeed(RegistryResolver, {
		...stub,
		versions: (pkg) =>
			spec.failVersions?.includes(pkg)
				? Effect.fail(new ResolveError({ pkg, message: `404 Not Found - GET https://registry.npmjs.org/${pkg}` }))
				: Effect.succeed(spec.versions?.[pkg] ?? []),
	});
}

/**
 * A `RegistryResolver` every method of which dies: proves an offline path never
 * reads the registry, since a call fails the run as a defect no handler absorbs.
 */
export const untouchableResolverLayer: Layer.Layer<RegistryResolver> = Layer.succeed(RegistryResolver, {
	versions: (pkg) => Effect.die(new Error(`registry read for ${pkg}: this run must stay offline`)),
	times: (pkg) => Effect.die(new Error(`registry read for ${pkg}: this run must stay offline`)),
	peerDependencies: (pkg) => Effect.die(new Error(`registry read for ${pkg}: this run must stay offline`)),
	pnpmReleaseAge: () => Effect.die(new Error("registry settings read: this run must stay offline")),
});
