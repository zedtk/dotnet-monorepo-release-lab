# 12. Consuming betas

Branches other than `main` release betas. Consumers get stable versions by default, and a pinned beta of a dependent resolves the matching beta of its dependencies.

## Releases from other branches

Stable releases come only from `main`. A run started on any other branch (`gh workflow run release.yml --ref <branch> -f dry-run=false`) releases betas.

-   **Version format.** `<next version>-beta-<slug>.<counter>`, for example `Project1@v3.1.0-beta-feature-beta-lab.0` from the branch `feature/beta-lab`. The slug is the branch name lowercased, with every character outside `[a-z0-9]` replaced by `-`, repeated `-` collapsed, leading and trailing `-` trimmed, and cut to 20 characters. The workflow passes `--preid beta-<slug>` to `nx release`. Two branches whose slugs are equal share their betas. The first beta's base version comes from the commits since the latest stable tag, as on `main`: from 3.0.2, `feat(Project1):` gives `3.1.0-beta-feature-beta-lab.0`.
-   **Dependents get a beta too.** With `release.version.applyPreidToDependents` set to `true`, the patch given to a dependent by the cascade becomes a prepatch with the same preid: Project2 `1.1.6-beta-feature-beta-lab.0`, which depends on the Project1 beta. Without it, the cascade gives a stable patch, so a stable package could depend on a beta. Nx marks the GitHub releases of these versions as pre-releases, and NuGet lists the packages as pre-release versions.
-   **The counter rule.** After a branch's first beta, Nx resolves the current version from that branch's latest beta tag (`release.releaseTag.strictPreid`, `true` by default), and every later release only increments the counter, whatever the commits: a `feat(Project1)!:` after `3.1.0-beta-feature-beta-lab.0` gives `3.1.0-beta-feature-beta-lab.1`, not a new major.
-   **The stable bump is decided on `main`.** Without a preid, Nx ignores the beta tags and computes from the latest stable tag, with every commit since it, the merged branch's included. After merging the branch above, `main` releases Project1 4.0.0 (because of the `!`), whatever the beta counter reached.
-   **Package versions.** The version step takes, for each project, the tags reachable from `HEAD` and keeps the highest by semver. On `main`, only stable versions count, so merged beta tags are ignored. On a branch, stable versions and the branch's own betas (`-<preid>.`) count, never another branch's.
-   **Retry from the same branch.** Publish-only mode computes the preid from the branch the run was started on, so a retry of beta tags must start on that branch: the job summary's command includes `--ref <branch>`.

## Consuming them

NuGet ignores pre-release versions unless asked: `dotnet add package` without `--prerelease` takes the latest stable version. With `--prerelease`, it takes the highest version, which is a beta only if one is above the latest stable. A dependent's beta declares the matching beta of its dependencies (`applyPreidToDependents`, above), so pinning a dependent's beta brings the dependency's beta too.

## Snapshots from a fork

A fork cannot publish under this repository's IDs or through its policy. [fork-snapshot.yml](../../.github/workflows/fork-snapshot.yml) publishes from a fork, under the fork's own ID prefix, to the fork owner's feed, through their own trusted publishing policy; the setup is in [CONTRIBUTING](../../CONTRIBUTING.md#publishing-from-a-fork).

-   **Why snapshots.** A fork inherits this repository's tags, but none of the packages exist under its prefix. Released the normal way, dependents would declare versions its feed does not have, and package validation would have no baseline. So every package is published on every run, and nothing is tagged or validated.
-   **Version format.** `<version>-fork-<owner slug>.<run number>`, the slug computed like a beta's. `versions.js snapshot` takes `<version>` from a stable `nx release` dry run of the commit: the planned version, otherwise the latest stable tag's. Every package is packed in the same run, so each declares its dependencies at this run's versions.
-   **Ordering.** The run number keeps every version unique. Versions only increase if the fork's history does: after a reset to an older base, `<version>` can go down.
-   **The package IDs.** [Directory.Build.targets](../../Directory.Build.targets), imported after each `.csproj`, replaces `<PackageId>` with `<prefix><Project>`, and points `RepositoryUrl` and `PackageProjectUrl` to the fork, only when `LAB_PACKAGE_ID_PREFIX` is set. Only `fork-snapshot.yml` sets it. Without it, every property is the same as before the file existed.
-   **The guard.** Both jobs run only when `github.repository` is not `zedtk/dotnet-monorepo-release-lab`. In a fork, the prefix comes from `FORK_PACKAGE_PREFIX`, and must end with a dot and not be the upstream prefix; the feed, the policy user, the token service URL and the audience come from the other `FORK_*` variables. A missing variable fails the job before the checkout. `publish` computes the prefix and the suffix again, and checks the artifact against them before the login. Every ID must start with the prefix and every version end with this run's suffix. Every dependency on a fork package must be in the artifact at that version, and none may be on an upstream package. The push uses `--skip-duplicate`, so a re-run, with the same run number, finishes a partial push.
-   **Consuming them.** They are pre-releases, under another ID: map the fork's prefix to its feed in `nuget.config`, and pin `--version <snapshot>`.

## Choices

-   **Tell consumers to pin a beta explicitly** (`--version <beta>`): `--prerelease` alone may give another branch's beta, or a stable version once `main` has released past it.
-   **Which branches release betas.** Here, any branch; with an environment restricting publishing to `main` and a protected `next` branch, only `next` would ([behavior 10](10-production-protections.md)).

**[Proven here](../../release-lab-demo-plan.md#evidence-log)** (B8, B24, B36): a `feat(Project1):` on `feature/beta-lab` released Project1 3.1.0-beta-feature-beta-lab.0 and a Project2 beta depending on it, a `feat(Project1)!:` there only moved the counter, and `main` then released Project1 4.0.0; a `net11.0` console app got Project2 1.4.1 without `--prerelease`, 1.4.2-beta-feature-b24.0 with it, and, pinned to that beta, Project1 8.3.0-beta-feature-b24.0 as a transitive dependency. A fork, `GuyLescalier/dotnet-monorepo-release-lab`, published the five packages as `GuyLescalier.ReleaseLab.*` `-fork-guylescalier.3` to the test gallery, each depending on the same run's versions, with no tag or release; a console app pinned to the Project4 snapshot restored the Project1 and Project2 snapshots.
