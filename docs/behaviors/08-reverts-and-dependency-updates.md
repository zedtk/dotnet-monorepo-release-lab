# 8. Reverts and dependency updates

## In short

Reverts and dependency updates release the right packages with the right bump. This page explains the rules of [CONTRIBUTING](../../CONTRIBUTING.md#reverts).

## How it works

-   **Reverts.** `git revert` writes `Revert "<original subject>"` with the body `This reverts commit <sha>.`, which Nx reads as the type `revert`: no bump. The reverted commit still counts, so if both commits are unreleased, the original one still bumps.
-   **Shared versions.** `Directory.Packages.props` is an input of every project's `build:release` target, so a `fix:` that changes a version there releases every package, even those that don't use the dependency. A scope doesn't narrow it: the commit still gives a patch to every project whose inputs it touches.
-   **Dependabot's `commit-message.prefix` sets the type of its titles.** NuGet, the SDK and npm use `chore`, so their PRs release nothing; `include: scope` adds no scope for NuGet. GitHub Actions uses `fix`, giving `fix(deps):`: those PRs release nothing either, since `.github/workflows` belongs to no project, but get the PR check's scope warning.
-   **Test-only versions** (TUnit) are in [the test folder's file](../../packages/project1/test/Directory.Packages.props), which imports the root file and counts only for the test project. That folder's entry has `allow: TUnit*`, and the root entry ignores `TUnit*`: Dependabot refuses two entries of one ecosystem with overlapping directories.
-   **npm** has one group for `nx` and `@nx/dotnet`, which must stay at one version, and ignores their majors: a new Nx major is done by hand. `package-lock.json` counts for every project, like a root file ([CONTRIBUTING](../../CONTRIBUTING.md#root-files)).
-   **Dependabot closes a PR as "no longer updatable"** when a merged grouped PR covers it, or when its version is still inside the cooldown at a recheck. Its commands are in [CONTRIBUTING](../../CONTRIBUTING.md#dependency-updates).
-   **A 7-day cooldown on every entry**, for version updates only. Dependabot proposes a version once it is 7 days old, and logs each skipped one with its publish date. Set it explicitly: without it, Dependabot proposed a NuGet version three hours after its release, although its docs give a 3-day default.
-   **Security updates need real versions in the dependency graph.** With central package management, static analysis reads only the `.csproj` files, and lists each dependency at `>= 0`. Automatic dependency submission restores the solution and submits the resolved versions, transitive ones included.
-   **Each security job runs for the vulnerable project's folder**, where no entry applies: no prefix, no ignore, no cooldown. Its untyped title gets retitled ([CONTRIBUTING](../../CONTRIBUTING.md#dependency-updates)); the PR check warns about it meanwhile.
-   **A transitive fix can change a published package's dependencies.** For a vulnerable transitive package, Dependabot added a direct `PackageReference` without `PrivateAssets`: a new `.nuspec` dependency. The parent package's PR fixed both alerts, and Dependabot closed the other.
-   **NuGet Audit.** Restore checks every package, transitive ones included (`NuGetAuditMode` `all`), against the GitHub Advisory Database, through nuget.org. `NU1900`, `NU1903` and `NU1904` are errors only in `pr.yml` (`LAB_NUGET_AUDIT_ERRORS`), which runs on every PR and every Monday on `main`, so a new advisory fails a visible run even with no Dependabot PR. Releases and Dependabot's own restore aren't blocked.

## Choices

-   **Keep `Directory.Packages.props` an input of every package.** Without it in `nx.json`'s `build:release` inputs, a change there would count for no project, not even the one using the package, and Nx's cache could replay a build made with the old version.
-   **An urgent bump for one package only**: a `VersionOverride` on that project's `PackageReference` would keep the change out of the root file, and release only that package (untested). Otherwise, a plain `fix:` patches every package ([CONTRIBUTING](../../CONTRIBUTING.md#dependency-updates)).
-   **Runtime dependencies get security updates only.** `open-pull-requests-limit: 0` on the `nuget` entry for `/` stops its version job. Version updates would keep them current, but each raises the minimum version consumers must take; security only keeps it low, but other fixes arrive only by hand. The analyzers (Roslynator) share the entry: they run in the packages' own build, so their versions stay in the root file.
-   **The .NET SDK is pinned exactly**, and Dependabot's `dotnet-sdk` entry bumps it as `chore`, since `global.json` counts for every package ([behavior 11](11-package-quality.md#choices)).
-   **Automatic dependency submission, kept**, although it runs on every branch with a write token. The alternative, not built, is a workflow of our own on `main` only ([residual risks](../residual-risks.md#4-the-build-can-tamper-with-its-packages-and-create-tags-and-releases), item 4 H).
-   **Not chosen: NuGet lock files in locked mode.** Dependabot doesn't update the lock files of the projects that get a package transitively, so each such bump would need a manual commit ([residual risks](../residual-risks.md#4-the-build-can-tamper-with-its-packages-and-create-tags-and-releases), item 4 B).

## Proven here

B13 to B15, B33, B38 to B40 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): `git revert` of a released fix released nothing while `fix(Project1): revert ...` did, a `fix:` bump in `Directory.Packages.props` released all four packages, scoped or not, and `chore:` bumps released nothing. The cooldown held back every TUnit version younger than 7 days. A vulnerable version on `main` got alerts in 31 s and a security PR in 3 minutes, failed the audit in the PR check, and its fix merged as `chore:`.