import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** The frontmatter block of a markdown file, tolerating CRLF line endings. */
export function frontmatter(text: string): string | undefined {
	return /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text)?.[1];
}

/** One top-level scalar from a frontmatter block, unquoted when single- or double-quoted. */
export function scalar(front: string, key: string): string | undefined {
	const raw = new RegExp(`^${key}:[ \\t]*(.+?)[ \\t]*\\r?$`, "m").exec(front)?.[1];
	if (raw === undefined) return undefined;
	const quoted = /^"(.*)"$/.exec(raw) ?? /^'(.*)'$/.exec(raw);
	return quoted ? quoted[1] : raw;
}

/** Every markdown file in a skill directory: SKILL.md plus anything under references/. */
export function skillMarkdown(dir: string): string[] {
	const files = [join(dir, "SKILL.md")];
	const refs = join(dir, "references");
	if (existsSync(refs)) {
		for (const name of readdirSync(refs)) if (name.endsWith(".md")) files.push(join(refs, name));
	}
	return files;
}

/** Relative link targets in a markdown file, outside fenced code blocks, anchors stripped. */
export function relativeLinks(text: string): string[] {
	const prose = text.replace(/^(```|~~~)[\s\S]*?^\1/gm, "");
	const targets: string[] = [];
	for (const match of prose.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
		const target = match[1] ?? "";
		if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) continue;
		targets.push(target.split("#")[0] ?? "");
	}
	return targets;
}
