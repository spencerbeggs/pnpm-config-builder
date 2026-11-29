import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Yaml } from "@effected/yaml";
import { Result } from "effect";
import { describe, expect, it } from "vitest";
import { frontmatter, relativeLinks, scalar, skillMarkdown } from "./utils/skill-markdown.js";

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const built = join(pkgRoot, "dist", "prod", "npm", "pkg");
const sourceSkills = join(pkgRoot, "skills");
const SKILLS = ["rolldown-pnpm-config"];
const REFERENCES = ["wiring.md", "catalogs.md", "options.md", "sync.md"];
const ASSETS = ["catalog-sync.yml", "pre-push.sh"];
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

describe("skill assets in source", () => {
	const assets = join(sourceSkills, "rolldown-pnpm-config", "assets");

	it("holds the workflow and the pre-push gate", () => {
		for (const file of ASSETS) expect(existsSync(join(assets, file)), file).toBe(true);
	});

	it("catalog-sync.yml parses as YAML through @effected/yaml", () => {
		const result = Yaml.parseResult(readFileSync(join(assets, "catalog-sync.yml"), "utf8"));
		expect(Result.isSuccess(result)).toBe(true);
		const doc = Result.getOrThrow(result) as { name?: string; jobs?: Record<string, unknown> };
		expect(doc.name).toBe("Catalog Sync");
		expect(Object.keys(doc.jobs ?? {})).toContain("catalog-sync");
	});

	it("pre-push.sh passes bash -n", () => {
		const run = spawnSync("bash", ["-n", join(assets, "pre-push.sh")], { encoding: "utf8" });
		expect(run.stderr).toBe("");
		expect(run.status).toBe(0);
	});

	it("pre-push.sh runs sync --local directly, never --check (the pair is a usage error)", () => {
		const text = readFileSync(join(assets, "pre-push.sh"), "utf8");
		expect(text).toMatch(/rolldown-pnpm-config sync --local /);
		expect(text).not.toContain("--check");
		expect(text).not.toContain("catalog:check");
	});

	it("the workflow derives drift from the JSON, not from the check step's exit", () => {
		const text = readFileSync(join(assets, "catalog-sync.yml"), "utf8");
		const doc = Result.getOrThrow(Yaml.parseResult(text)) as {
			jobs: {
				"catalog-sync": { steps: Array<{ id?: string; name?: string; shell?: string; if?: string; run?: string }> };
			};
		};
		const steps = doc.jobs["catalog-sync"].steps;
		const check = steps.find((step) => step.id === "catalog-check");
		const gate = steps.find((step) => step.id === "gate");
		const report = steps.find((step) => step.name?.startsWith("Report the catalog check run"));
		expect(check?.shell === "bash" || /set -o pipefail/.test(check?.run ?? "")).toBe(true);
		expect(check?.run).toContain("--format json");
		expect(gate?.run).toContain(".evaluated");
		expect(gate?.run).toContain("findings");
		expect(gate?.run).toContain("drift=");
		expect(report?.if).toBe("always()");
		expect(report?.run).not.toContain("catalog-check.outcome");
		expect(report).toBeDefined();
		expect(JSON.stringify(report)).not.toContain("catalog-check.outcome");
		expect(text.match(/\/check-runs/g)).toHaveLength(1);
		const sync = steps.find((step) => step.id === "catalog-sync");
		expect(sync?.if).toContain("steps.gate.outputs.drift");
	});
});

describe.skipIf(!hasBuild)("agent skills in the built package", () => {
	it("ships the skill assets", () => {
		for (const file of ASSETS) {
			expect(existsSync(join(built, "skills", "rolldown-pnpm-config", "assets", file)), file).toBe(true);
		}
	});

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
