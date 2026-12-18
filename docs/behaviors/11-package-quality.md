# 11. Package quality

## In short

Each release is checked for API compatibility against its commit type, before any release tag. Packages are reproducible, and have SourceLink and symbols. They target several frameworks, and link to their release notes.

## How it works

-   **API compatibility.** The version step sets `LAB_BASELINE_<Project>` to the validation baseline: the highest stable release tag below the version, with the same major. `Directory.Build.props` then sets `EnablePackageValidation`, and uses that variable as `PackageValidationBaselineVersion`.
-   Packing fails with `CP0002`, or another `CP` error, when a `fix` or a `feat` breaks the public API. A new major has no validation baseline, so a new major may break the API.
-   The validation baseline is restored from the feed: `nuget.config` maps `<Prefix>*` to the feed. So the Build step restores again after the version step, and every baseline must be on the feed ([CONTRIBUTING](../../CONTRIBUTING.md#adding-a-package)).
-   **Tests before tagging.** The step "Build and test" builds the solution in Release and runs `dotnet test --no-build` on every framework, in dry runs, real runs and publish-only runs alike, before "Validate before tagging".
-   `global.json` declares Microsoft.Testing.Platform as the test runner, so `dotnet test`, and Nx's inferred `test` target, run each target framework.
-   **Planned versions.** The `plan` command of [versions.js](../../tools/nx-release/versions.js) uses Nx's programmatic dry run, so it plans the same versions as `nx release --dry-run`, with their validation baselines. The workflow runs the script's `self-check` first.
-   Projects not released keep their latest tag's version. The `tags` mode, used after tagging, applies the same rule, so both steps agree.
-   **Validate before tagging.** Before `nx release`, in dry runs too, this step builds and packs each project to release at its planned version.
-   The step first waits for the validation baseline on the feed ([behavior 9](09-failure-handling.md)). The step creates no tag and changes no file.
-   The step fails with `missing: <file>` unless each planned version has its `.nupkg` and `.snupkg`. Without this check, the `publish` job's own check would fail after tagging.
-   **Reproducibility.** `ContinuousIntegrationBuild` is `true` on GitHub Actions, so builds are deterministic, and the PDBs carry `/_/` paths, not the runner's. Every package has a `.snupkg`.
-   SourceLink is built into the .NET SDK since 8.0, so no `Microsoft.SourceLink.GitHub` package is needed.
-   **Multi-targeting.** `TargetFrameworks` is set in `Directory.Build.props`. Each `.nuspec` gets one dependency group per framework, each declaring the dependencies' new versions.
-   The SDK prunes a dependency that the framework already provides: `Microsoft.Extensions.Logging.Abstractions` appears only under `net10.0`. Adding a target framework is a `feat:` on a root file, so every package gets a minor.
-   **Release notes.** `release.changelog.projectChangelogs` creates a GitHub release per release tag, and writes no changelog file. `PackageReleaseNotes` is set to the URL of that release, only when the version comes from a tag.
-   A dependent released by the cascade alone gets a short release: "Updated Project1 to 8.2.1".

## Choices

-   **Validate before tagging, not only at pack time.** A failure after tagging leaves release tags for versions that cannot be packed. A publish-only run rebuilds the same commit and fails again, and immutable releases keep the tags.
-   **Check a published package with [dotnet-validate](https://www.nuget.org/packages/dotnet-validate)**, and keep the `.snupkg` next to the `.nupkg`. Otherwise every check reports "Missing Symbols".

    ```bash
    dotnet validate package local <file>.nupkg
    ```

-   **Pin the exact .NET SDK in `global.json`, with `rollForward: disable`.** With `latestFeature`, the runner took a new SDK the day it shipped, with no commit. The test project's build then failed, with `MSB3030` on the `net10.0` apphost. `UseAppHost=false` worked around it.
-   `latestPatch` isn't enough. `setup-dotnet` installs next to the runner's preinstalled SDKs, and a newer preinstalled patch would win.
-   **Let Dependabot's `dotnet-sdk` entry bump the pinned SDK**, as `chore`, since `global.json` counts for every package. The [PR check](07-pull-request-and-merge-flow.md) builds and tests the bump. Developers need that exact SDK.

## Proven here

B20 to B23, B31 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): a `fix:` removing a public member failed with `CP0002`, and a missing `.snupkg` failed a dry run, both before any tag, and CI packages were deterministic, with SourceLink, symbols, per-framework groups and release links.
