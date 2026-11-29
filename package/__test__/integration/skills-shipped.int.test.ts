import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Yaml } from "@effected/yaml";
import { Result } from "effect";
import { describe, expect, it } from "vitest";
import { frontmatter, relativeLinks, scalar, skillMarkdown } from "./utils/skill-markdown.js";
import { hasJq, runStep, workflowSteps } from "./utils/workflow-steps.js";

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
if (!hasJq) {
	console.warn("skills-shipped: jq is not on the PATH; the workflow step scripts are not exercised");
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

	it("pre-push.sh runs its body in a subshell that fails the hook when the gate fails", () => {
		const text = readFileSync(join(assets, "pre-push.sh"), "utf8");
		const lines = text.trimEnd().split("\n");
		const open = lines.indexOf("(");
		expect(open).toBeGreaterThan(0);
		// Nothing but the shebang, comments and blank lines outside the subshell.
		for (const line of lines.slice(0, open)) expect(line === "" || line.startsWith("#"), line).toBe(true);
		expect(lines.at(-1)).toBe(") || exit $?");
		const body = lines.slice(open + 1, -1).join("\n");
		for (const statement of ["exit 0", "set -e", "cd "]) expect(body).toContain(statement);
	});

	it("every `git diff --cached` in the workflow passes --no-renames", () => {
		const text = readFileSync(join(assets, "catalog-sync.yml"), "utf8");
		const diffs = text.match(/git diff --cached[^\n)]*/g) ?? [];
		expect(diffs.length).toBeGreaterThanOrEqual(2);
		for (const diff of diffs) expect(diff).toContain("--no-renames");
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
		expect(report?.if).toMatch(/^\$\{\{ !cancelled\(\) \}\}$/);
		expect(report?.run).not.toContain("catalog-check.outcome");
		expect(report).toBeDefined();
		expect(JSON.stringify(report)).not.toContain("catalog-check.outcome");
		expect(text.match(/\/check-runs/g)).toHaveLength(1);
		const sync = steps.find((step) => step.id === "catalog-sync");
		expect(sync?.if).toContain("steps.gate.outputs.drift");
	});
});

describe.skipIf(!hasJq)("the workflow's gate and report scripts", () => {
	const steps = workflowSteps(join(sourceSkills, "rolldown-pnpm-config", "assets", "catalog-sync.yml"), "catalog-sync");
	const gateScript = steps.find((step) => step.id === "gate")?.run ?? "";
	const reportScript = steps.find((step) => step.name?.startsWith("Report the catalog check run"))?.run ?? "";

	const gate = (report?: string) =>
		runStep(gateScript, {}, report === undefined ? {} : { "catalog-check.json": report }).outputs;

	/** The check run's conclusion and title, given the gate outputs and the rest of the job. */
	const report = (
		outputs: Record<string, string>,
		job: { status?: string; sync?: string; changed?: string; commitUrl?: string } = {},
	) => {
		const run = runStep(reportScript, {
			GH_TOKEN: "t",
			REPO: "o/r",
			HEAD_SHA: "abc",
			JOB_STATUS: job.status ?? "success",
			EVALUATED: outputs.evaluated ?? "",
			DRIFT: outputs.drift ?? "",
			SYNC: job.sync ?? "",
			CHANGED: job.changed ?? "",
			COMMIT_URL: job.commitUrl ?? "",
			RUN_URL: "https://example.test/run",
		});
		return { status: run.status, conclusion: run.ghFields.conclusion, title: run.ghFields["output[title]"] };
	};

	const sections = (...statuses: string[]) =>
		statuses.map((status, i) =>
			status === "error"
				? { section: `s${i}`, status, kind: "resolution", message: "boom" }
				: status === "findings"
					? { section: `s${i}`, status, rows: ["  x"], remedy: "r" }
					: { section: `s${i}`, status },
		);
	const doc = (evaluated: boolean, ...statuses: string[]) =>
		JSON.stringify({ command: "sync", mode: "check", evaluated, sections: sections(...statuses) });

	it("all ok: evaluated, no drift, and the check run succeeds", () => {
		const outputs = gate(doc(true, "ok", "ok", "ok"));
		expect(outputs).toEqual({ evaluated: "true", drift: "false" });
		expect(report(outputs)).toEqual({ status: 0, conclusion: "success", title: "Catalog is up to date" });
	});

	it("findings: drift, synced and committed reports failure with the commit", () => {
		const outputs = gate(doc(true, "ok", "findings"));
		expect(outputs).toEqual({ evaluated: "true", drift: "true" });
		expect(report(outputs, { sync: "success", changed: "true", commitUrl: "https://c" })).toMatchObject({
			status: 1,
			conclusion: "failure",
			title: "Catalog was out of date, synced",
		});
		expect(report(outputs, { sync: "success", changed: "false" }).title).toBe("Catalog check and sync disagree");
		expect(report(outputs, { status: "failure", sync: "failure" }).title).toBe(
			"Catalog is out of date and the sync did not complete",
		);
	});

	it("an error section is unevaluated, even beside a finding", () => {
		const outputs = gate(doc(false, "findings", "error"));
		expect(outputs.evaluated).toBe("false");
		expect(report(outputs)).toMatchObject({ conclusion: "failure", title: "Catalog check could not be evaluated" });
	});

	it("a config error (evaluated: false, no sections) is unevaluated with no drift", () => {
		const outputs = gate(
			JSON.stringify({
				command: "sync",
				mode: "check",
				evaluated: false,
				sections: [],
				error: { kind: "SyncConfigError", message: "no `sync` block" },
			}),
		);
		expect(outputs).toEqual({ evaluated: "false", drift: "false" });
		expect(report(outputs).title).toBe("Catalog check could not be evaluated");
	});

	it.each([
		["an empty report", ""],
		["an unparseable report", "not json"],
		["a missing report", undefined],
	])("%s is unevaluated with no drift", (_, content) => {
		const outputs = gate(content);
		expect(outputs).toEqual({ evaluated: "false", drift: "false" });
		expect(report(outputs).title).toBe("Catalog check could not be evaluated");
	});

	it("a setup failure (no gate outputs at all) is reported as unevaluated", () => {
		expect(report({}, { status: "failure" })).toMatchObject({
			conclusion: "failure",
			title: "Catalog check could not be evaluated",
		});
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
