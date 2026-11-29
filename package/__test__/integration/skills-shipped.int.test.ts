import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { frontmatter, relativeLinks, scalar, skillMarkdown } from "./utils/skill-markdown.js";

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const built = join(pkgRoot, "dist", "prod", "npm", "pkg");
const sourceSkills = join(pkgRoot, "skills");
const SKILLS = ["rolldown-pnpm-config"];
const REFERENCES = ["wiring.md", "catalogs.md", "sync.md"];
const hasBuild = existsSync(built);
if (!hasBuild) {
	console.warn("skills-shipped: dist/prod/npm/pkg is absent; run `pnpm run build` to exercise this test");
}

describe("relativeLinks", () => {
	it("extracts a relative link with its fragment stripped", () => {
		expect(relativeLinks("See [a](references/x.md#part).")).toEqual(["references/x.md"]);
	});

	it("skips URLs, pure anchors and links inside fenced code", () => {
		const text = [
			"[u](https://example.com/a.md)",
			"[m](mailto:a@b.c)",
			"[h](#top)",
			"```md",
			"[f](nope.md)",
			"```",
		].join("\n");
		expect(relativeLinks(text)).toEqual([]);
	});
});

describe("agent skills in source", () => {
	for (const name of SKILLS) {
		const dir = join(sourceSkills, name);

		it(`skills/${name}/SKILL.md names itself and says when to load it`, () => {
			const front = frontmatter(readFileSync(join(dir, "SKILL.md"), "utf8"));
			expect(front).toBeDefined();
			expect(scalar(front ?? "", "name")).toBe(name);
			const description = scalar(front ?? "", "description") ?? "";
			expect(description).toMatch(/^Use when /);
			expect(description.length).toBeLessThanOrEqual(1024);
		});

		it(`skills/${name}/SKILL.md links every reference`, () => {
			const links = relativeLinks(readFileSync(join(dir, "SKILL.md"), "utf8"));
			expect(links).toEqual(expect.arrayContaining(REFERENCES.map((file) => `references/${file}`)));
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

		it(`ships skills/${name}/references beside SKILL.md`, () => {
			for (const file of REFERENCES) expect(existsSync(join(built, "skills", name, "references", file))).toBe(true);
		});
	}
});
