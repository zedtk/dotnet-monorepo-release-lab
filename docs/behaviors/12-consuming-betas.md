# 12. Consuming betas

## In short

Branches other than `main` release betas. Consumers get stable versions by default, and a pinned beta of a dependent brings its dependencies' matching betas. Forks publish snapshots under their own package IDs.

## How it works

### Releases from other branches

Stable releases come only from `main`. Any other branch releases betas:

```bash
gh workflow run release.yml --ref <branch> -f dry-run=false
```

-   **Version format.** `<next version>-beta-<slug>.<counter>`, such as `Project1@v3.1.0-beta-feature-beta-lab.0` from `feature/beta-lab`. The workflow passes `--preid beta-<slug>` to `nx release`.
-   **The slug** is the branch name lowercased, each character outside `[a-z0-9]` replaced by `-`, runs of `-` collapsed and trimmed, cut to 20 characters. Two branches with equal slugs share their betas.
-   **The first beta's base version** comes from the commits since the latest stable release tag, as on `main`. From 3.0.2, `feat(Project1):` gives `3.1.0-beta-feature-beta-lab.0`.
-   **Dependents get a beta too.** With `release.version.applyPreidToDependents` at `true`, a dependent's cascade patch becomes a prepatch with the same preid: Project2 `1.1.6-beta-feature-beta-lab.0`. Without it, a stable package could depend on a beta.
-   Their GitHub releases and NuGet packages are marked pre-release.
-   **The counter rule.** After a branch's first beta, Nx resolves the current version from that branch's latest beta tag (`release.releaseTag.strictPreid`, `true` by default). Each later release only increments the counter: `feat(Project1)!:` gave `.1`, not a new major.
-   **`main` decides the stable bump.** Without a preid, Nx ignores beta tags, and counts every commit since the latest stable release tag, the branch's included. After the merge, `main` released Project1 4.0.0 for the `!`, whatever the counter.
-   **Package versions.** The version step keeps each project's highest release tag reachable from `HEAD`. On `main`, only stable versions count. On a branch, stable versions and the branch's own betas (`-<preid>.`) count, never another branch's.
-   **Retry from the same branch.** A publish-only run computes the preid from its branch, so retry beta tags from there. The summary's command has `--ref <branch>`.

### Consuming betas

NuGet ignores pre-release versions unless asked. Without `--prerelease`, `dotnet add package` takes the latest stable version. With it, it takes the highest version: a beta only if one is above the latest stable. A dependent's beta declares its dependencies' matching betas, so pinning it brings them.

### Snapshots from a fork

A fork cannot use this repository's IDs or policy. [fork-snapshot.yml](../../.github/workflows/fork-snapshot.yml) publishes under the fork's prefix, to its owner's feed, through their policy ([setup](../publishing-from-a-fork.md)).

-   **Why snapshots.** A fork inherits the tags, but no package exists under its prefix. Normal releases would declare missing versions, with no validation baseline. So every run publishes every package, untagged and unvalidated.
-   **Version format.** `<version>-fork-<owner slug>.<run number>`, the slug computed like a beta's. `versions.js snapshot` takes `<version>` from a stable `nx release` dry run: the planned version, otherwise the latest stable tag's.
-   Every package is packed in one run, so each declares its dependencies at this run's versions. The run number keeps versions unique. They only increase if the fork's history does.
-   **Package IDs.** [Directory.Build.targets](../../Directory.Build.targets), imported after each `.csproj`, sets `<PackageId>` to `<prefix><Project>`, and points `RepositoryUrl` and `PackageProjectUrl` to the fork. It does so only when `LAB_PACKAGE_ID_PREFIX` is set, which only `fork-snapshot.yml` does.
-   **The guard.** Both jobs run only when `github.repository` is not `zedtk/dotnet-monorepo-release-lab`. The `FORK_*` variables give the prefix, feed, policy user, token service URL and audience. A missing one fails the job before the checkout.
-   The prefix must end with a dot, and differ from the upstream prefix.
-   **`publish` checks the artifact** against the prefix and suffix it computes itself. Every ID starts with the prefix, and every version ends with the run's suffix. Every fork dependency is in the artifact at that version, and none is upstream.
-   The push uses `--skip-duplicate`, so a re-run, with the same run number, finishes a partial push.

## Choices

-   **Tell consumers to pin a beta** (`--version <beta>`). `--prerelease` alone may give another branch's beta, or a stable version once `main` has released past it.
-   **Choose which branches release betas.** Here, any branch. With an environment restricting publishing to `main` and a protected `next`, only `next` would ([behavior 10](10-production-protections.md)).

## Proven here

B8, B24, B36 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): a branch's `!` only moved the counter and `main` then released 4.0.0, a console app got a beta only when asked, and a fork published five snapshots.
