# 8. Reverts and dependency updates

## In short

Reverts and dependency updates release the right packages with the right bump. The rules are in [CONTRIBUTING](../../CONTRIBUTING.md#reverts). This page explains them.

## How it works

-   **Reverts.** `git revert` writes `Revert "<original subject>"`, with the body `This reverts commit <sha>.` Nx reads a commit with that body as the type `revert`, which gives no bump.
-   The reverted commit still counts. If both commits are unreleased, the original commit still bumps.
-   **Versions in each project file.** There is no central package management. A runtime dependency's version is in the `.csproj` of each package that uses it. A `fix:` bump there changes only those files, so it releases those packages and their dependents.
-   A scope doesn't narrow that release. The commit still gives a patch to every project whose inputs it touches.
-   **Build-only tools** (Roslynator, TUnit) are in `Directory.Build.props`, with `PrivateAssets="all"`. TUnit is under a condition limiting it to test projects. The file counts for every package, so a `chore:` bump releases nothing, and a `fix:` bump releases them all. A tool that changes the compiled output, such as a source generator or an IL weaver, gets `fix:` bumps.
-   **One version per package along `ProjectReference` chains.** The PR check fails when a package has two versions in one project, in projects that reference each other (even through other projects), or between a `.csproj` and `Directory.Build.props`. It also fails when a root `.props` or `.targets` file has a `PackageReference` that is neither private nor limited to test projects. It also packs every package, and fails when a `.nuspec` depends on anything but its project's own references.
-   Projects that can't reach each other may use different versions. A security PR changes one project at a time, so it merges alone. NuGet's `NU1605` catches a downgrade along non-private references only. The script covers the private ones too.
-   **An open alert on one project fails no PR check.** For a package that several projects use directly, Dependabot opens one security PR, for one project, and the other alerts stay open. The PR check stops the build only for a high or critical advisory, so a low or moderate one left open passes it. The Monday run catches it (see NuGet Audit below). Look at the open Dependabot alerts regularly too, like the audit log ([residual risks](../residual-risks.md)).
-   **Dependabot's `commit-message.prefix` sets the type of its PR titles.** NuGet, the SDK and npm use `chore`, so their PRs release nothing. `include: scope` adds no scope for NuGet.
-   GitHub Actions uses `fix`, which gives `fix(deps):`. Those PRs release nothing either, since `.github/workflows` belongs to no project. Their titles get the PR check's scope warning.
-   **The `nuget` entry for `/` covers the build tools only.** Its `allow` lists `Roslynator*` and `TUnit*`, and every version it proposes comes from `Directory.Build.props`. There is one NuGet entry: Dependabot refuses two entries of one ecosystem with overlapping directories.
-   **npm** has one group for `nx` and `@nx/dotnet`, which must stay at one version. The entry ignores their majors: a new Nx major is done by hand. `package-lock.json` counts for every project, like a root file ([CONTRIBUTING](../../CONTRIBUTING.md#root-files)).
-   **Dependabot closes a PR as "no longer updatable"** in two cases. A merged grouped PR covers it. Or its version is still inside the cooldown when Dependabot rechecks it. Dependabot's commands are in [CONTRIBUTING](../../CONTRIBUTING.md#dependency-updates).
-   **A 7-day cooldown on every entry**, for version updates only. Dependabot proposes a version only once it is 7 days old. It logs each version it skips, with its publish date.
-   Set the cooldown explicitly. Without it, Dependabot proposed a NuGet version three hours after its release, although its docs give a 3-day default.
-   **Security updates need real versions in the dependency graph.** With central package management, static analysis reads only the `.csproj` files. It lists each dependency at `>= 0`. Automatic dependency submission restores the solution, and submits the resolved versions, transitive ones included.
-   **Each security job runs for the vulnerable project's folder.** No entry applies there: no prefix, no ignore, no cooldown. So the PR's title has no type, and gets retitled ([CONTRIBUTING](../../CONTRIBUTING.md#dependency-updates)). The PR check warns about the title meanwhile.
-   **A transitive fix can change a published package's dependencies.** For a vulnerable transitive package, Dependabot added a direct `PackageReference` without `PrivateAssets`. That would have added a dependency to the `.nuspec`. The PR for the parent package fixed both alerts, and Dependabot then closed the other PR.
-   **NuGet Audit.** Restore checks every package against the GitHub Advisory Database, through nuget.org. It checks transitive packages too (`NuGetAuditMode` `all`).
-   `NU1900`, `NU1903` and `NU1904` are errors only in `pr.yml`, which sets `LAB_NUGET_AUDIT_ERRORS`. `pr.yml` runs on every PR, and every Monday on `main`. So a new advisory fails a visible run, even with no Dependabot PR. Releases and Dependabot's own restore aren't blocked.
-   **The Monday and manual runs are stricter.** They also set `LAB_NUGET_AUDIT_STRICT`, which makes `NU1901` and `NU1902` errors too. A low or moderate advisory left open on one project then fails that run, not the PRs.
-   **Accepting an advisory with no fix:** a `NuGetAuditSuppress` item in `Directory.Build.props`, with the advisory URL and a dated comment. Microsoft's docs call it "a last resort", and it "would completely suppress the advisories, even for packages that share the advisory that may not be part of your project". The file is an owned path, so every suppression goes through a reviewed PR ([CONTRIBUTING](../../CONTRIBUTING.md#dependency-updates)).

## Choices

-   **Root files are inputs without any entry in `nx.json`.** `@nx/dotnet` adds `Directory.Build.props`, `Directory.Build.targets`, `global.json`, `nuget.config` and `.editorconfig` to the inputs of its `build:release` and `pack` targets by itself, for each of them that exists. A change to one of them counts for every project, and Nx's cache can't replay a build made with the old file.
-   **An urgent bump for one package** is a `fix:` that changes only that project's `.csproj`: it releases that package and its dependents ([CONTRIBUTING](../../CONTRIBUTING.md#dependency-updates)).
-   **Runtime dependencies get security updates only.** The entry's `allow` lists the build tools, so Dependabot proposes no version update for a runtime dependency.
-   Version updates would keep the runtime dependencies current. But each one raises the minimum version that consumers must take at the next release. Security updates only keep that minimum low. The trade-off: fixes that aren't security fixes arrive only by hand.
-   **Build tools stay central, and get version updates.** They run in the packages' own build, or in the tests, and reach no `.nuspec`. Their PRs edit `Directory.Build.props`, an owned path, so they wait for the team ([CONTRIBUTING](../../CONTRIBUTING.md#reviews)).
-   **The .NET SDK is pinned exactly.** Dependabot's `dotnet-sdk` entry bumps it as `chore`, since `global.json` counts for every package ([behavior 11](11-package-quality.md#choices)).
-   **Automatic dependency submission, kept.** It runs on every branch, with a write token. The alternative is a workflow of our own, on `main` only, which is not built ([residual risks](../residual-risks.md#4-the-build-can-tamper-with-its-packages-and-create-tags-and-releases), item 4 H).
-   **Not chosen: NuGet lock files in locked mode.** Dependabot doesn't update the lock files of the projects that get a package transitively. So each such bump would need a manual commit ([residual risks](../residual-risks.md#4-the-build-can-tamper-with-its-packages-and-create-tags-and-releases), item 4 B).

## Proven here

B13 to B15, B33, B38 to B40 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): `git revert` of a released fix released nothing, while `fix(Project1): revert ...` did. A `fix:` bump in `Directory.Packages.props` released all four packages, scoped or not. `chore:` bumps released nothing. The cooldown held back every TUnit version younger than 7 days. A vulnerable version on `main` got alerts in 31 s and a security PR in 3 minutes. It failed the audit in the PR check, and its fix merged as `chore:`.