# 3. Commit messages decide the bump

## In short

[Conventional Commits](https://www.conventionalcommits.org/) types map to patch, minor and major bumps. A package gets one bump: the highest bump among its commits since its latest release tag. The rules for writing commit messages are in [CONTRIBUTING](../../CONTRIBUTING.md). This page explains why.

## How it works

-   **Types.** `release.version.conventionalCommits` is `true`. Nx reads the commits since a project's latest release tag, maps each type to a bump ([the table](../../CONTRIBUTING.md#pull-request-titles)), and applies the **highest** one, once.
-   **Scopes.** A commit counts fully for a project when it has no scope, or a scope equal to the project's Nx name, with the same case. A scope can list several names, separated by commas, and each name counts.
-   Any other scope makes the commit indirect for every project, so the commit gives at most a patch.
-   **Dependents.** A commit counts for every project it affects, dependents included ([behavior 4](04-dependency-cascade.md)).
-   **Root files.** Nx counts a commit for every project whose task inputs include one of the files the commit changes. `@nx/dotnet` adds `Directory.Build.props`, `Directory.Build.targets`, `global.json`, `nuget.config` and `.editorconfig` to its build targets' inputs, for each of them that exists.
-   `nx.json` adds `Directory.Build.props` again through `sharedGlobals`. `Directory.Build.targets` and `nx.json` itself count for every project too. So a `fix:` in any of these root files releases every package ([the rule](../../CONTRIBUTING.md#root-files)).
-   **Breaking changes.** Nx reads the type, the scope and the `!` from a commit's first line only. Nx also marks a commit breaking when the commit's body contains the exact text `BREAKING CHANGE:`, anywhere.
-   **Squash merges with GitHub's default message.** The squash commit's body then lists every branch commit, each with its own body. So:
    -   A `BREAKING CHANGE:` footer on any branch commit makes the squash commit breaking, whatever the title. A `fix(Project1):` PR gave Project1 a major.
    -   A `!` on a branch commit is ignored, because the squash body shows that commit as `* feat(Project1)!: ...`. The PR title alone decides.
    -   `BREAKING-CHANGE:` is ignored, although the specification accepts it as a synonym.
-   **With "Pull request title" as the squash message** ([Repository settings](../adopting.md#repository-settings)), the squash commit is the PR title plus `(#<number>)`. The squash commit's body then lists no branch commit, so the title decides. A body typed when merging still counts.

## Choices

-   **Enforce the convention if warnings are not enough.** The PR check warns on a non-conventional title, or a scope that is not a project name ([behavior 7](07-pull-request-and-merge-flow.md)). commitlint, with the Nx project names as scopes, would reject such titles.
-   **Change a type's bump in `nx.json`.** `perf:` and `refactor:` give no bump by default. Set `release.conventionalCommits.types`, such as `"perf": { "semverBump": "patch" }`.
-   **Start at 1.0.0, not 0.x.** Below 1.0.0, Nx shifts every bump down one level when `release.version.adjustSemverBumpsForZeroMajorVersion` is at its default, `true`:

    | Commit | From 1.2.3 | From 0.2.3 |
    | --- | --- | --- |
    | `feat!:` or a `BREAKING CHANGE:` footer | 2.0.0 | **0.3.0** |
    | `feat:` | 1.3.0 | **0.2.4** |
    | `fix:` | 1.2.4 | 0.2.4 |

-   This shift follows the 0.x convention that a minor may break. But a 0.x package then never reaches 1.0.0 from commits alone. To leave 0.x, push a `<Project>@v1.0.0` tag by hand ([behavior 2](02-no-version-stored-in-files.md)), or set the option to `false`.
-   Nx logs the bump type before the shift: "major" for 0.2.3 → 0.3.0. The lab starts every package at 1.0.0, so a breaking change always gives a major.
-   **Mind the shared files.** A file outside the project folders counts for every project whose task inputs include it: the root files above, and any file you add to `sharedGlobals` or a target's `inputs`. To list a file's projects:

    ```bash
    npx nx show projects --affected --files=<file>
    ```

## Proven here

B3, B12 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): `docs:`, `fix:`, `feat:` and `feat!:` in Project1 gave nothing, a patch, a minor and a major. In squash merges, any `BREAKING CHANGE:` footer gave a major, `BREAKING-CHANGE:` or a branch `!` did not, and the "Pull request title" setting kept branch commits out of the squash commit's body.
