# 8. Reverts and dependency updates

## In short

Reverting a released change, or updating a dependency, releases the right packages with the right bump. The rules are in [CONTRIBUTING](../../CONTRIBUTING.md#reverts). This page explains them.

## How it works

-   **Reverts.** `git revert` writes `Revert "<original subject>"`, with the body `This reverts commit <sha>.` Nx turns a commit with that body into the type `revert`, which gives no bump.
-   A revert commit does **not** remove the reverted commit from the count. If both commits are unreleased, the original commit still bumps.
-   **Shared dependency versions.** `Directory.Packages.props` is an input of every project's `build:release` target. So a `fix:` that changes a version there releases every package, even if only one package uses the dependency.
-   A scope does not narrow that release. A commit counts for every project whose inputs it touches, and still gives a project a patch when its scope is not that project's name.
-   **Dependabot's `commit-message.prefix` sets the type of its PR titles:**
    -   **NuGet, root entry: `prefix: chore`** (B33). Its PR titles are `chore: Bump <package> from <old> to <new>`, and these PRs release nothing. `include: scope` adds **no** scope for NuGet.
    -   **Why not `fix`.** The entry used `prefix: fix` until B33. Since `Directory.Packages.props` is an input of every project, each `fix:` bump released every package (B15, B32), scoped or not (B14, B33).
    -   **Test folders: `prefix: chore`.** The test-only versions (TUnit) are in [the test folder's file](../../packages/project1/test/Directory.Packages.props). That file's `Import` of the root file keeps the central versions, and that file counts only for the test project.
    -   The test folder has its own entry with `allow: TUnit*`, and the root entry ignores `TUnit*`. Dependabot refuses two entries of one ecosystem with overlapping directories, so one directory cannot have both prefixes.
    -   **GitHub Actions: `prefix: fix`**, which gives `fix(deps):` (B27). These PRs release nothing, since `.github/workflows` belongs to no project. Their titles get the PR check's scope warning.
    -   **Commands.** `@dependabot rebase` may go unanswered (B32), and does nothing on a PR already up to date (B33). `@dependabot recreate` rebuilds a PR within minutes, and overwrites any edit, the title included.
    -   **Grouped PRs.** When a grouped PR (TUnit, TUnit.Assertions, TUnit.Engine) is merged, Dependabot closes the single-package PRs that the grouped PR covers, as "no longer updatable".
    -   **npm: `prefix: chore`** (B38), with one group for `nx` and `@nx/dotnet`, which must stay at one version, and their majors ignored: a new Nx major is done by hand.
    -   `package.json` counts for no project, but `package-lock.json` counts for every one, like a root file. A `fix:` npm bump would patch every package.
-   **A 7-day cooldown on every entry** (B38). Dependabot proposes a version only once it is 7 days old, and logs each skipped one with its publish date. When it rechecks an open PR whose version is still inside the cooldown, it closes the PR as "no longer updatable" (B39).
-   Set the cooldown explicitly. Without it, Dependabot proposed a NuGet version three hours after its release, although its docs give a 3-day default.

## Choices

-   **Keep `Directory.Packages.props` an input of every package.** Without `{workspaceRoot}/Directory.Packages.props` in `nx.json`'s `build:release` inputs, a change to that file would count for no project, not even the one using the package (verified locally).
-   But Nx's cache would then miss a version change, and could replay a build made with the old version. Do not remove that input.
-   **An urgent bump for one package only**: a `VersionOverride` on that project's `PackageReference` would keep the change out of the root file, and release only that package. This is not tested. Otherwise, a plain `fix:` patches every package ([CONTRIBUTING](../../CONTRIBUTING.md#dependency-updates)).
-   **Tooling updates** (TUnit, Roslynator): with `fix`, each one releases every package, and with `chore`, each one releases nothing. Analyzers run in the packages' own build, so their versions stay in the root file, with `chore` bumps.
-   SourceLink needs no package: the .NET SDK includes it since 8.0.
-   **Pin the exact .NET SDK, with `rollForward: disable`.** With `latestFeature`, the runner took SDK 11.0.101 the day it shipped, with no commit. The test project's build failed (`MSB3030` on the `net10.0` apphost). `UseAppHost=false` in `Project1.Tests.csproj` worked around it.
-   `latestPatch` is not enough: `setup-dotnet` installs next to the runner's preinstalled SDKs, and a newer preinstalled patch would win.
-   **Let Dependabot's `dotnet-sdk` entry bump the pinned SDK**, with `prefix: chore`, since `global.json` counts for every package. The [PR check](07-pull-request-and-merge-flow.md) builds and tests the bump. Developers need that exact SDK.
-   **Not chosen: NuGet lock files in locked mode** (B39). Dependabot doesn't update the lock files of the projects that get a package transitively, so each such bump would need a manual commit ([residual risks](../residual-risks.md#4-the-build-can-tamper-with-its-packages-and-create-tags-and-releases), item 4 B).

## Proven here

B13, B14, B15, B33, B38, B39 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): `git revert` of a released fix released nothing while `fix(Project1): revert ...` did, a `fix:` bump in `Directory.Packages.props` released all four packages, scoped or not, and `chore:` bumps released nothing. The cooldown held back every TUnit version younger than 7 days.
