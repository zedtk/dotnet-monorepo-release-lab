# 12. Consuming betas

## In short

Branches other than `main` release betas. Consumers get stable versions by default, and a pinned beta of a dependent brings its dependencies' matching betas. Forks publish snapshots under their own package IDs.

## How it works

### Releases from other branches

Stable releases come only from `main`. Any other branch releases betas:

```bash
gh workflow run release.yml --ref <branch> -f dry-run=false
```

-   **Version format.** A beta's version is `<next version>-beta-<slug>.<counter>`, such as `Project1@v3.1.0-beta-feature-beta-lab.0` from `feature/beta-lab`. The workflow passes `--preid beta-<slug>` to `nx release`.
-   **The slug** is the branch name, lowercased, with each character outside `[a-z0-9]` replaced by `-`. Runs of `-` are collapsed and trimmed, and the slug is cut to 20 characters. Two branches with equal slugs share their betas.
-   **The first beta's base version** comes from the commits since the latest stable release tag, as on `main`. From 3.0.2, `feat(Project1):` gives `3.1.0-beta-feature-beta-lab.0`.
-   **Dependents get a beta too.** With `release.version.applyPreidToDependents` at `true`, a dependent's cascade patch becomes a prepatch with the same preid: Project2 `1.1.6-beta-feature-beta-lab.0`. Without that setting, a stable package could depend on a beta.
-   The GitHub releases and NuGet packages of betas are marked pre-release.
-   **The counter rule.** After a branch's first beta, Nx resolves the current version from that branch's latest beta tag (`release.releaseTag.strictPreid`, `true` by default). Each later release only increments the counter: `feat(Project1)!:` gave `.1`, not a new major.
-   **`main` decides the stable bump.** Without a preid, Nx ignores beta tags, and counts every commit since the latest stable release tag, including the branch's commits. After the merge, `main` released Project1 4.0.0 for the `!`, whatever the counter.
-   **Package versions.** The version step keeps each project's highest release tag reachable from `HEAD`. On `main`, only stable versions count. On a branch, stable versions and the branch's own betas (`-<preid>.`) count, never another branch's betas.
-   **Retry from the same branch.** A publish-only run computes the preid from its branch, so start the retry of beta tags from the branch that released them. The summary's command has `--ref <branch>`.

### Consuming betas

NuGet ignores pre-release versions unless asked. Without `--prerelease`, `dotnet add package` takes the latest stable version. With `--prerelease`, the command takes the highest version, which is a beta only if a beta is above the latest stable version. A dependent's beta declares its dependencies' matching betas, so pinning it brings them.

### Snapshots from a fork

A fork cannot use this repository's IDs or policy. [fork-snapshot.yml](../../.github/workflows/fork-snapshot.yml) publishes under the fork's prefix, to its owner's feed, through their policy ([setup](../publishing-from-a-fork.md)).

-   **Why snapshots.** A fork inherits the tags, but no package exists under its prefix. Normal releases would declare dependency versions missing under that prefix, with no validation baseline. So every snapshot run publishes every package, untagged and unvalidated.
-   **Version format.** A snapshot's version is `<version>-fork-<owner slug>.<run number>`, and the owner slug is computed like a beta's slug. `versions.js snapshot` takes `<version>` from a stable `nx release` dry run: the planned version, otherwise the latest stable tag's version.
-   Every package is packed in one run, so each package declares its dependencies at this run's versions. The run number keeps versions unique. The versions only increase as long as the fork's history moves forward.
-   **Package IDs.** [Directory.Build.targets](../../Directory.Build.targets), imported after each `.csproj`, sets `<PackageId>` to `<prefix><Project>`, and points `RepositoryUrl` and `PackageProjectUrl` to the fork. The file does so only when `LAB_PACKAGE_ID_PREFIX` is set, and only `fork-snapshot.yml` sets it.
-   **The guard.** Both jobs of `fork-snapshot.yml` run only when `github.repository` is not `zedtk/dotnet-monorepo-release-lab`. The `FORK_*` variables give the prefix, feed, policy user, token service URL and audience. A missing variable fails the job before the checkout.
-   The guard also fails the job unless the prefix ends with a dot and differs from the upstream prefix.
-   **`publish` checks the artifact** against the prefix and suffix that it computes itself. Every ID must start with the prefix, and every version must end with the run's suffix.
-   Every fork dependency must be in the artifact at that version, and none may be an upstream package.
-   The push uses `--skip-duplicate`, so a re-run, which keeps the same run number, finishes a partial push.

## Choices

-   **Tell consumers to pin a beta** (`--version <beta>`). `--prerelease` alone may give another branch's beta, or a stable version once `main` has released past that beta.
-   **Choose which branches release betas.** Here, any branch releases betas. With an environment restricting publishing to `main` and a protected `next`, only `next` would release betas ([behavior 10](10-production-protections.md)).

## Proven here

B8, B24, B36 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): a branch's `!` only moved the counter and `main` then released 4.0.0, a console app got a beta only when asked, and a fork published five snapshots.
