import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { frontmatter, relativeLinks, scalar, skillMarkdown } from "./utils/skill-markdown.js";

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const built = join(pkgRoot, "dist", "prod", "npm", "pkg");
const sourceSkills = join(pkgRoot, "skills");
const SKILLS = ["rolldown-pnpm-config-wiring", "rolldown-pnpm-config-catalogs", "rolldown-pnpm-config-sync"];
const hasBuild = existsSync(built);
if (!hasBuild) {
	console.warn("skills-shipped: dist/prod/npm/pkg is absent; run `pnpm run build` to exercise this test");
}

describe("agent skills in source", () => {
	for (const name of SKILLS) {
		const dir = join(sourceSkills, name);

		it(`skills/${name}/SKILL.md names itself and says when to load it`, () => {
			const front = frontmatter(readFileSync(join(dir, "SKILL.md"), "utf8"));
			expect(front).toBeDefined();
			expect(scalar(front ?? "", "name")).toBe(name);
			expect(scalar(front ?? "", "description")).toMatch(/^Use when /);
		});

		it(`every relative link in skills/${name} resolves to a file`, () => {
			for (const file of skillMarkdown(dir)) {
				for (const target of relativeLinks(readFileSync(file, "utf8"))) {
					expect(existsSync(resolve(dirname(file), target)), `${file} links to ${target}`).toBe(true);
				}
			}
		});
	}
});

describe.skipIf(!hasBuild)("agent skills in the built package", () => {
	for (const name of SKILLS) {
		it(`ships skills/${name}/SKILL.md with matching frontmatter`, () => {
			const file = join(built, "skills", name, "SKILL.md");
			expect(existsSync(file)).toBe(true);
			const front = frontmatter(readFileSync(file, "utf8"));
			expect(front).toBeDefined();
			expect(scalar(front ?? "", "name")).toBe(name);
			expect((scalar(front ?? "", "description") ?? "").trim().length).toBeGreaterThan(0);
		});
	}
});
