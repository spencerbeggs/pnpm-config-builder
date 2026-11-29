import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Yaml } from "@effected/yaml";
import { Result } from "effect";

/** One step of a parsed workflow job. */
export interface WorkflowStep {
	readonly id?: string;
	readonly name?: string;
	readonly shell?: string;
	readonly if?: string;
	readonly run?: string;
	readonly env?: Record<string, string>;
}

/** The steps of `job` in the workflow file at `file`. */
export function workflowSteps(file: string, job: string): readonly WorkflowStep[] {
	const doc = Result.getOrThrow(Yaml.parseResult(readFileSync(file, "utf8"))) as {
		jobs: Record<string, { steps: WorkflowStep[] }>;
	};
	const steps = doc.jobs[job]?.steps;
	if (steps === undefined) throw new Error(`no job ${job} in ${file}`);
	return steps;
}

/** Whether `jq` is on the PATH: the gate and report scripts need it. */
export const hasJq = spawnSync("jq", ["--version"]).status === 0;

/** What a step script left behind: its exit status, its `$GITHUB_OUTPUT` pairs and the `gh` arguments it passed. */
export interface StepRun {
	readonly status: number | null;
	readonly stderr: string;
	readonly outputs: Record<string, string>;
	/** The `key=value` `-f` fields of the last `gh` call, or empty when `gh` was never called. */
	readonly ghFields: Record<string, string>;
}

/** `key=value` as `[key, value]`, split at the first `=`. */
const splitPair = (pair: string): [string, string] => {
	const at = pair.indexOf("=");
	return [pair.slice(0, at), pair.slice(at + 1)];
};

/**
 * Run a step's `run` script under bash in a scratch `RUNNER_TEMP`, with `env`
 * set and a fake `gh` on the PATH that records its arguments instead of
 * calling GitHub. `files` are written into `RUNNER_TEMP` first.
 */
export function runStep(script: string, env: Record<string, string>, files: Record<string, string> = {}): StepRun {
	const temp = mkdtempSync(join(tmpdir(), "workflow-step-"));
	const bin = mkdtempSync(join(tmpdir(), "workflow-bin-"));
	const output = join(temp, "github-output");
	const ghArgs = join(temp, "gh-args");
	writeFileSync(output, "");
	writeFileSync(join(bin, "gh"), `#!/usr/bin/env bash\nprintf '%s\\n' "$@" > "$GH_ARGS_FILE"\n`);
	chmodSync(join(bin, "gh"), 0o755);
	for (const [name, content] of Object.entries(files)) writeFileSync(join(temp, name), content);
	const run = spawnSync("bash", ["-e", "-c", script], {
		encoding: "utf8",
		env: {
			PATH: `${bin}:${process.env.PATH ?? ""}`,
			RUNNER_TEMP: temp,
			GITHUB_OUTPUT: output,
			GH_ARGS_FILE: ghArgs,
			...env,
		},
	});
	const outputs = Object.fromEntries(
		readFileSync(output, "utf8")
			.split("\n")
			.filter((line) => line.includes("="))
			.map(splitPair),
	);
	// No args file means `gh` was never called.
	const args = existsSync(ghArgs) ? readFileSync(ghArgs, "utf8").split("\n") : [];
	const ghFields = Object.fromEntries(
		args.filter((arg, i) => args[i - 1] === "-f" && arg.includes("=")).map(splitPair),
	);
	return { status: run.status, stderr: run.stderr, outputs, ghFields };
}
