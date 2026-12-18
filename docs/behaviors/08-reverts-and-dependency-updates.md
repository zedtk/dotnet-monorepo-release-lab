# 8. Reverts and dependency updates

## In short

Reverts and dependency updates release the right packages with the right bump. The rules are in [CONTRIBUTING](../../CONTRIBUTING.md#reverts). This page explains them.

## How it works

-   **Reverts.** `git revert` writes `Revert "<original subject>"`, with the body `This reverts commit <sha>.` Nx reads a commit with that body as the type `revert`, which gives no bump.
-   The reverted commit still counts. If both commits are unreleased, the original commit still bumps.
-   **Shared versions.** `Directory.Packages.props` is an input of every project's `build:release` target. So a `fix:` that changes a version there releases every package, even the packages that don't use the dependency.
-   A scope doesn't narrow that release. The commit still gives a patch to every project whose inputs it touches.
-   **Dependabot's `commit-message.prefix` sets the type of its PR titles.** NuGet, the SDK and npm use `chore`, so their PRs release nothing. `include: scope` adds no scope for NuGet.
-   GitHub Actions uses `fix`, which gives `fix(deps):`. Those PRs release nothing either, since `.github/workflows` belongs to no project. Their titles get the PR check's scope warning.
-   **Test-only versions** (TUnit) are in [the test folder's file](../../packages/project1/test/Directory.Packages.props). That file imports the root file, and counts only for the test project.
-   The test folder has its own entry, with `allow: TUnit*`, and the root entry ignores `TUnit*`. Dependabot refuses two entries of one ecosystem with overlapping directories.
-   **npm** has one group for `nx` and `@nx/dotnet`, which must stay at one version. The entry ignores their majors: a new Nx major is done by hand. `package-lock.json` counts for every project, like a root file ([CONTRIBUTING](../../CONTRIBUTING.md#root-files)).
-   **Dependabot closes a PR as "no longer updatable"** in two cases. A merged grouped PR covers it. Or its version is still inside the cooldown when Dependabot rechecks it. Dependabot's commands are in [CONTRIBUTING](../../CONTRIBUTING.md#dependency-updates).
-   **A 7-day cooldown on every entry**, for version updates only. Dependabot proposes a version only once it is 7 days old. It logs each version it skips, with its publish date.
-   Set the cooldown explicitly. Without it, Dependabot proposed a NuGet version three hours after its release, although its docs give a 3-day default.
-   **Security updates need real versions in the dependency graph.** With central package management, static analysis reads only the `.csproj` files. It lists each dependency at `>= 0`. Automatic dependency submission restores the solution, and submits the resolved versions, transitive ones included.
-   **Each security job runs for the vulnerable project's folder.** No entry applies there: no prefix, no ignore, no cooldown. So the PR's title has no type, and gets retitled ([CONTRIBUTING](../../CONTRIBUTING.md#dependency-updates)). The PR check warns about the title meanwhile.
-   **A transitive fix can change a published package's dependencies.** For a vulnerable transitive package, Dependabot added a direct `PackageReference` without `PrivateAssets`. That would have added a dependency to the `.nuspec`. The PR for the parent package fixed both alerts, and Dependabot then closed the other PR.
-   **NuGet Audit.** Restore checks every package against the GitHub Advisory Database, through nuget.org. It checks transitive packages too (`NuGetAuditMode` `all`).
-   `NU1900`, `NU1903` and `NU1904` are errors only in `pr.yml`, which sets `LAB_NUGET_AUDIT_ERRORS`. `pr.yml` runs on every PR, and every Monday on `main`. So a new advisory fails a visible run, even with no Dependabot PR. Releases and Dependabot's own restore aren't blocked.

## Choices

-   **Keep `Directory.Packages.props` an input of every package.** Without it in `nx.json`'s `build:release` inputs, a change to that file would count for no project, not even the one using the package. And Nx's cache could replay a build made with the old version.
-   **An urgent bump for one package only**: a `VersionOverride` on that project's `PackageReference` would keep the change out of the root file. It would then release only that package. This is not tested. Otherwise, a plain `fix:` patches every package ([CONTRIBUTING](../../CONTRIBUTING.md#dependency-updates)).
-   **Runtime dependencies get security updates only.** `open-pull-requests-limit: 0` on the `nuget` entry for `/` stops that entry's version job.
-   Version updates would keep the runtime dependencies current. But each one raises the minimum version that consumers must take at the next release. Security updates only keep that minimum low. The trade-off: fixes that aren't security fixes arrive only by hand.
-   The analyzers (Roslynator) share that entry, so they are bumped by hand too. They run in the packages' own build, so their versions stay in the root file.
-   **The .NET SDK is pinned exactly.** Dependabot's `dotnet-sdk` entry bumps it as `chore`, since `global.json` counts for every package ([behavior 11](11-package-quality.md#choices)).
-   **Automatic dependency submission, kept.** It runs on every branch, with a write token. The alternative is a workflow of our own, on `main` only, which is not built ([residual risks](../residual-risks.md#4-the-build-can-tamper-with-its-packages-and-create-tags-and-releases), item 4 H).
-   **Not chosen: NuGet lock files in locked mode.** Dependabot doesn't update the lock files of the projects that get a package transitively. So each such bump would need a manual commit ([residual risks](../residual-risks.md#4-the-build-can-tamper-with-its-packages-and-create-tags-and-releases), item 4 B).

## Proven here

B13 to B15, B33, B38 to B40 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): `git revert` of a released fix released nothing, while `fix(Project1): revert ...` did. A `fix:` bump in `Directory.Packages.props` released all four packages, scoped or not. `chore:` bumps released nothing. The cooldown held back every TUnit version younger than 7 days. A vulnerable version on `main` got alerts in 31 s and a security PR in 3 minutes. It failed the audit in the PR check, and its fix merged as `chore:`.