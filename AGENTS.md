- Before choosing a commit type or scope, follow CONTRIBUTING.md.
- Release dry runs (dry-run=true, the default) may be started without asking. Never start a real run (dry-run=false), including publish-only, push a tag, or merge without asking.
- PRs touching an owned path (the `file_patterns` of `required_reviewers` in `tools/rulesets/main.json`) stay BLOCKED until a `release-maintainers` approval. For the user's own PRs: ask, then `gh pr merge --squash --admin`. For Dependabot PRs: ask, then approve via the API and merge without the bypass.
- The owned paths are listed only in those `file_patterns`. To change them, edit `main.json`, then apply it to the live ruleset with the lab's bypass added (ask first).
- Dependabot security PRs have untyped titles and no dependabot.yml settings: follow CONTRIBUTING.md, "Dependency updates" (retitle, check the .nuspec, prefer the parent package's PR).
- Agent files (.github/skills, the nx section of AGENTS.md) change only through a reviewed PR. Don't run `nx configure-ai-agents`, and don't accept Nx Console's prompt to update them.

<!-- nx configuration start-->
<!-- Leave the start & end comments to automatically receive updates. -->

# General Guidelines for working with Nx

- For navigating/exploring the workspace, invoke the `nx-workspace` skill first - it has patterns for querying projects, targets, and dependencies
- When running tasks (for example build, lint, test, e2e, etc.), always prefer running the task through `nx` (i.e. `nx run`, `nx run-many`, `nx affected`) instead of using the underlying tooling directly
- Prefix nx commands with the workspace's package manager (e.g., `pnpm nx build`, `npm exec nx test`) - avoids using globally installed CLI
- You have access to the Nx MCP server and its tools, use them to help the user
- For Nx plugin best practices, check `node_modules/@nx/<plugin>/PLUGIN.md`. Not all plugins have this file - proceed without it if unavailable.
- NEVER guess CLI flags - always check nx_docs or `--help` first when unsure

## Scaffolding & Generators

- For scaffolding tasks (creating apps, libs, project structure, setup), ALWAYS invoke the `nx-generate` skill FIRST before exploring or calling MCP tools

## When to use nx_docs

- USE for: advanced config options, unfamiliar flags, migration guides, plugin configuration, edge cases
- DON'T USE for: basic generator syntax (`nx g @nx/react:app`), standard commands, things you already know
- The `nx-generate` skill handles generator discovery internally - don't call nx_docs just to look up generator syntax


<!-- nx configuration end-->