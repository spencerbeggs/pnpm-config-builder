#!/usr/bin/env bash
# Pre-push gate for a rolldown-pnpm-config plugin repository.
#
# Put this in .husky/pre-push OUTSIDE any section a tool manages (for example a
# block delimited by "managed by ..." markers): a tool regenerating its section
# would delete it. Replace every placeholder:
#
#   <PLUGIN_PACKAGE>  the plugin's package name (for example @acme/pnpm-plugin-acme)
#   <PLUGIN_DIR>      the plugin package directory (for example packages/pnpm-plugin-acme)
#   <CONFIG_PATH>     the config file, relative to <PLUGIN_DIR>
#                     (for example lib/configs/pnpm-config.plugin.ts)
#
# `sync --local` compares pnpm-workspace.yaml with what the BUILT pnpmfile
# serves, so the plugin is built first. It never touches the network. It calls
# the CLI directly: the check gate and --local are mutually exclusive, so
# routing it through the check script is a usage error (exit 64).

# The body runs in a subshell, so its `exit 0`, `set -e` and `cd` stay inside
# it when this is pasted into an existing hook; `|| exit $?` still fails the
# push when the gate fails.
(
	# CI runs the same gate through the Catalog Sync workflow.
	if [ -n "${CI:-}" ]; then
		exit 0
	fi

	set -e

	pnpm exec turbo run build --filter="<PLUGIN_PACKAGE>"

	cd "<PLUGIN_DIR>"
	pnpm exec rolldown-pnpm-config sync --local "<CONFIG_PATH>"
) || exit $?
