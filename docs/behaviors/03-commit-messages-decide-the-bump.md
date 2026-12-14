# 3. Commit messages decide the bump

[Conventional Commits](https://www.conventionalcommits.org/) types map to patch, minor and major bumps. The rules for writing them are in [CONTRIBUTING](../../CONTRIBUTING.md); this page explains why they are what they are.

## How it works

-   **Types.** `release.version.conventionalCommits` is `true`. Nx reads the commits since a project's latest tag, maps each type to a bump ([the table](../../CONTRIBUTING.md#pull-request-titles)), and applies the **highest** one, once.
-   **Scopes.** A commit counts fully for a project when it has no scope, or a scope exactly equal to the project's Nx name, case included. Any other scope makes the commit indirect for every project, which gives at most a patch. Several names separated by commas each count. A commit counts for every project it affects, dependents included ([behavior 4](04-dependency-cascade.md)).
-   **Root files.** Nx counts a commit for every project whose task inputs include one of its files. `@nx/dotnet` adds `Directory.Build.props`, `Directory.Packages.props`, `global.json`, `nuget.config` and `.editorconfig` to the inputs of its build targets, and `nx.json` adds `Directory.Build.props` again through `sharedGlobals`; `Directory.Build.targets` and `nx.json` itself count for every project too. So a `fix:` commit in one of them releases every package ([the rule](../../CONTRIBUTING.md#root-files)).
-   **Breaking changes and squash merges.** Nx reads the type, the scope and the `!` from the first line of a commit only, and marks it breaking if its body contains the exact text `BREAKING CHANGE:`, anywhere. With GitHub's default squash message, the body lists every branch commit with its own body, so:
    -   a `BREAKING CHANGE:` footer on any branch commit makes the squash commit breaking, whatever the PR title says: a `fix(Project1):` PR gave Project1 a major;
    -   a `!` on a branch commit (`* feat(Project1)!: ...` in the body) is ignored: the PR title alone decides;
    -   `BREAKING-CHANGE:`, which the Conventional Commits specification accepts as a synonym, is ignored.

    With the default squash commit message set to "Pull request title" ([Repository settings](../adopting.md#repository-settings)), the squash commit is the PR title plus `(#<number>)`, with no branch commit in its body: the PR title decides the bump. A body typed when merging still counts.

## Choices

-   **Enforcing the convention.** The pull request check warns on a title that is not a Conventional Commit or whose scope is not a project name ([behavior 7](07-pull-request-and-merge-flow.md)). A tool such as commitlint, with the Nx project names as the allowed scopes, would reject them instead.
-   **The types.** `perf:` and `refactor:` give no bump by default. To change that, set `release.conventionalCommits.types` in `nx.json` (for example `"perf": { "semverBump": "patch" }`).
-   **The baseline: 1.0.0, or 0.x.** Below 1.0.0, Nx shifts every bump down one level by default (`release.version.adjustSemverBumpsForZeroMajorVersion`, `true`):

    | Commit                                  | From 1.2.3 | From 0.2.3 |
    | --------------------------------------- | ---------- | ---------- |
    | `feat!:` or a `BREAKING CHANGE:` footer | 2.0.0      | **0.3.0**  |
    | `feat:`                                 | 1.3.0      | **0.2.4**  |
    | `fix:`                                  | 1.2.4      | 0.2.4      |

    This follows the 0.x convention that a minor version may break, but a 0.x package then never reaches 1.0.0 from commits alone. To leave 0.x, push a `<Project>@v1.0.0` tag by hand ([behavior 2](02-no-version-stored-in-files.md)), or set the option to `false`. Nx logs the bump type before the shift ("major" for 0.2.3 → 0.3.0). The lab starts every package at 1.0.0, so that a breaking change always gives a major bump.
-   **The shared files.** A file outside the project folders counts as a change to every project whose task inputs include it: the root files above, plus any file you add to `sharedGlobals` or to a target's `inputs`. `npx nx show projects --affected --files=<file>` shows which projects a file counts for.

**[Proven here](../../release-lab-demo-plan.md#evidence-log)** (B3, B12): `docs:`, `fix:`, `feat:` and `feat!:` commits in Project1 gave no change, a patch, a minor and a major; in squash merges, a `BREAKING CHANGE:` footer anywhere in the body gave a major, even a branch commit's, but `BREAKING-CHANGE:` or a `!` on a branch commit did not, and the "Pull request title" setting kept the branch commits out.
