import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const built = join(pkgRoot, "dist", "prod", "npm", "pkg");
const SKILLS = ["rolldown-pnpm-config-wiring", "rolldown-pnpm-config-catalogs", "rolldown-pnpm-config-sync"];
const hasBuild = existsSync(built);
if (!hasBuild) {
	console.warn("skills-shipped: dist/prod/npm/pkg is absent; run `pnpm run build` to exercise this test");
}

describe.skipIf(!hasBuild)("agent skills in the built package", () => {
	for (const name of SKILLS) {
		it(`ships skills/${name}/SKILL.md with matching frontmatter`, () => {
			const file = join(built, "skills", name, "SKILL.md");
			expect(existsSync(file)).toBe(true);
			const match = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(file, "utf8"));
			expect(match).not.toBeNull();
			const front = match?.[1] ?? "";
			expect(/^name: (.+)$/m.exec(front)?.[1]).toBe(name);
			expect((/^description: (.+)$/m.exec(front)?.[1] ?? "").trim().length).toBeGreaterThan(0);
		});
	}
});
