import { CliDoc } from "@effected/cli-kit";
import { describe, expect, it } from "vitest";
import { SyncConfigError } from "../../../src/cli/sync/config.js";
import { SyncWorkspaceError } from "../../../src/cli/sync/membership.js";
import { ReleasePlanError } from "../../../src/cli/sync/release-plan.js";
import { plainText } from "../utils/doc.js";

describe("sync error reports", () => {
	it.each([
		["SyncConfigError", new SyncConfigError({ message: "no `sync` block\ndetail line" })],
		["SyncWorkspaceError", new SyncWorkspaceError({ message: "no `sync` block\ndetail line" })],
		["ReleasePlanError", new ReleasePlanError({ message: "no `sync` block\ndetail line" })],
	])("%s draws its message without the class name", (tag, error) => {
		const report = plainText(error[CliDoc]());
		expect(report).toContain("no `sync` block");
		expect(report).toContain("detail line");
		expect(report).not.toContain(tag);
	});
});
