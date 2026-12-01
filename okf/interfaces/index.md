# Interface

* [CLI output, audience and exit codes](cli-output.md) - What every rolldown-pnpm-config subcommand promises a script, an agent or a person about who its output is for, which stream each line lands on, colour, and its exit code.
* [Catalog entry, peer strategy, and version source](catalog-peer-strategy.md) - The catalog entry shape an author writes ({ dependency, peer, source, exact }), the PeerStrategy/VersionSource authoring fields, and the colon-only \<name>:peers catalog naming.
* [LocalDirective](local-directive.md) - The per-field export-time override contract authors write under \`local\` in a \`PnpmConfigPlugin({...})\` call.
* [Managed pnpm fields](managed-pnpm-fields.md) - The 113 pnpm settings fields this library manages, grouped by category, plus the keys deliberately excluded from coverage.
* [PnpmConfigPlugin authoring surface](plugin-config.md) - The single canonical, statically analyzable PnpmConfigPlugin({...}) call a plugin author writes against.
* [Virtual module specifiers](virtual-modules.md) - The two virtual module specifiers PnpmConfigPlugin serves and the ambient types a consumer opts into to type-check imports from them.
* [export and preview commands](export-preview-commands.md) - The consumer-facing contract of \`rolldown-pnpm-config export \[path\]\` and \`rolldown-pnpm-config preview \[path\]\`.
* [patch distribution](patch-distribution.md) - The authoring convention a plugin uses to distribute pnpm dependency patches through its config-dependency package.
* [sync command](sync-command.md) - The consumer-facing contract of \`rolldown-pnpm-config sync \[config\]\` — write, \`--check\` and \`--local\` modes, the \`sync\` config block, the JSON document and the exit codes.
* [upgrade command](upgrade-command.md) - The consumer-facing contract of \`rolldown-pnpm-config upgrade \[file\]\`.
* [{ base, manifest, name } contract](base-manifest-name.md) - The plain-data payload that crosses from build time into the bundled zero-dependency runtime.
