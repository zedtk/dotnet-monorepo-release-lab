# 8. Reverts and dependency updates

Reverting a released change, or updating a shared or third-party dependency, releases the right packages with the right bump. The rules for writing these commits are in [CONTRIBUTING](../../CONTRIBUTING.md#reverts); this page explains them.

## How it works

-   **Reverts.** `git revert` writes `Revert "<original subject>"` with the body `This reverts commit <sha>.` Nx turns a commit with that body into the type `revert`, which gives no bump. It does **not** remove the reverted commit: if both are unreleased, the original commit still bumps.
-   **Shared dependency versions.** `Directory.Packages.props` is an input of every project's `build:release` target, so a `fix:` that changes a version there releases every package, even if only one package uses the dependency. A scope does not narrow it: a commit counts for every project whose inputs it touches, and a scope that is not the project's name still gives it a patch.
-   **Dependabot.** Its `commit-message.prefix` sets the type of its PR titles:
    -   **NuGet, root entry: `prefix: chore`** (B33). The PRs are titled `chore: Bump <package> from <old> to <new>` and release nothing. `include: scope` adds **no** scope for NuGet.
    -   **Why not `fix`.** The entry used `prefix: fix` until B33: `Directory.Packages.props` being an input of every project, each `fix:` bump released every package (B15, B32), and a scope did not narrow it (B14, B33).
    -   **Test folders: `prefix: chore`.** The test-only versions (TUnit) are in `packages/project1/test/Directory.Packages.props`, which imports the root file (`<Import Project="$([MSBuild]::GetPathOfFileAbove('Directory.Packages.props', '$(MSBuildThisFileDirectory)..'))" />`) and counts only for the test project. That folder has its own entry with `allow: TUnit*`, and the root entry ignores `TUnit*`: Dependabot refuses two entries for one ecosystem whose directories overlap, so one directory cannot have both prefixes.
    -   **GitHub Actions: `prefix: fix`**, which gives `fix(deps):` (B27). It releases nothing, since `.github/workflows` belongs to no project, and gets the pull request check's scope warning.
    -   **Commands.** `@dependabot rebase` may go unanswered (B32), and does nothing on a PR already up to date (B33); `@dependabot recreate` rebuilds a PR within minutes, and overwrites any edit, the title included.
    -   **Grouped PRs.** When a grouped PR (TUnit, TUnit.Assertions, TUnit.Engine) is merged, Dependabot closes the single-package PRs it covers ("no longer updatable").

## Choices

-   **Keep `Directory.Packages.props` an input of every package.** Removing `{workspaceRoot}/Directory.Packages.props` from the `build:release` inputs in `nx.json` would make the file count for no project (verified locally), not even the one that uses the package, but Nx's cache would then no longer notice a version change, and could replay a build made with the old version: do not use it.
-   **An urgent bump for one package only.** A `VersionOverride` on that project's `PackageReference` would keep the change out of the root file, and so release only that package; this was not tested. Otherwise an urgent bump is a plain `fix:` that patches every package ([CONTRIBUTING](../../CONTRIBUTING.md#dependency-updates)).
-   **Tooling updates** (TUnit, Roslynator): with `fix`, each one releases every package; with `chore`, nothing. Analyzers run in the packages' own build, so they stay in the root file, and their updates are `chore` like the other root-file bumps. SourceLink needs no package: it is built into the .NET SDK since 8.0.
-   **Pin the .NET SDK.** With `rollForward: latestFeature`, the runner picked up SDK 11.0.101 the day it shipped, without any commit, and its build of the test project failed (`MSB3030` on the `net10.0` apphost; worked around with `UseAppHost=false` in `Project1.Tests.csproj`). `global.json` now pins the exact version with `rollForward: disable`: `setup-dotnet` installs next to the SDKs preinstalled on the runner image, so `latestPatch` would still let a newer preinstalled patch win. A Dependabot `dotnet-sdk` entry (`prefix: chore`, since `global.json` counts for every package) bumps it in a pull request, where the [pull request check](07-pull-request-and-merge-flow.md) builds and tests it. Developers need that exact SDK installed.

**[Proven here](../../release-lab-demo-plan.md#evidence-log)** (B13, B14, B15, B33): `git revert` of a released fix released nothing while `fix(Project1): revert ...` gave a new version, a `fix:` dependency bump in `Directory.Packages.props` released all four packages, scoped or not, and Dependabot's `chore:` bumps, at the root or in the test folder, released nothing.
