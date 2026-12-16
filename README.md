# dotnet-monorepo-release-lab

This is a lab repository for **automated, independent semantic versioning and NuGet publishing of several .NET packages living in one repository**.

> **Not real packages.** The libraries in `packages/` (`Project1`, `Project2`, …) are placeholders. Nothing goes to nuget.org: the feed is the NuGet test gallery, int.nugettest.org. Tags and releases here are disposable.

## Purpose

A repository that ships several NuGet packages has to handle the behaviors below. A single-package repository never meets the first five. The others make the pipeline fit for daily work and production. Each page says how the behavior works, which choices it leaves, and what proved it here.

1. [Independent versions](docs/behaviors/01-independent-versions.md): a package gets a new version only when its own code changed.
2. [No version stored in files](docs/behaviors/02-no-version-stored-in-files.md): a package's version is its latest release tag. The next one comes from the commits since.
3. [Commit messages decide the bump](docs/behaviors/03-commit-messages-decide-the-bump.md): Conventional Commits types map to patch, minor and major bumps.
4. [Dependency cascade](docs/behaviors/04-dependency-cascade.md): a package's dependents are released with it, and declare its new version.
5. [Safe experiments](docs/behaviors/05-safe-experiments.md): real releases can run without reaching nuget.org, and dry runs write nothing.
6. [Adding a package](docs/behaviors/06-adding-a-package.md): a new package joins with a baseline, with no workflow change.
7. [Pull request and merge flow](docs/behaviors/07-pull-request-and-merge-flow.md): the merge method decides which messages count. The PR check shows what a merge releases.
8. [Reverts and dependency updates](docs/behaviors/08-reverts-and-dependency-updates.md): a revert or a dependency bump releases the right packages with the right bump.
9. [Failure handling](docs/behaviors/09-failure-handling.md): a re-run, or a push to `main` during a release, never leaves a release half-done without saying how to finish it.
10. [Production protections](docs/behaviors/10-production-protections.md): the policy, an isolated publish job, pinned and allowed actions, rulesets, immutable releases, a branch guard and a feed audit protect what gets published.
11. [Package quality](docs/behaviors/11-package-quality.md): each release checks API compatibility against the commit type, and ships reproducible builds with symbols, several target frameworks and release notes.
12. [Consuming betas](docs/behaviors/12-consuming-betas.md): other branches release betas, which consumers get only when they ask. Forks publish snapshots.

The placeholder packages have generic names, so nothing ties the lab to a real library. `Project1` has no dependency. `Project2` and `Project4` depend on `Project1`. `Project3` and `Project4` depend on `Project2`. `Project5` depends on `Project1`.

## Glossary

Every page uses these words with these meanings.

-   **Release tag**: an annotated git tag `<Project>@v<version>`, such as `Project2@v1.1.0`. A package's latest release tag is its current version.
-   **Baseline**: a package's first release tag, pushed by hand, and the package published for it. A release is also checked against a **validation baseline**: the highest stable version below it with the same major.
-   **Dry run**: a Release run with `dry-run=true`, the default. It computes and validates the versions, and writes nothing.
-   **Publish-only run**: a Release run with `publish-tags`. It packs and pushes the versions of existing release tags, and creates no tag.
-   **Beta** and **preid**: a beta is a pre-release version from a branch other than `main`, such as `3.1.0-beta-feature-beta-lab.0`. Its preid, `beta-<branch slug>`, names the branch.
-   **Snapshot**: a pre-release that a fork publishes under its own package IDs, such as `1.1.5-fork-contoso.3`. It has no release tag.
-   **Feed**: the NuGet gallery that packages are pushed to and restored from. Here it is the NuGet test gallery, int.nugettest.org. In production it is nuget.org.
-   **Policy**: the NuGet trusted publishing policy on the feed. It names the repository, the workflow file and a package ID glob. It gives that workflow a one-hour API key: the publish key.

## Where to go

-   **Writing commits and PR titles, or adding a package**: [CONTRIBUTING.md](CONTRIBUTING.md).
-   **Publishing your own build from a fork**: [docs/publishing-from-a-fork.md](docs/publishing-from-a-fork.md).
-   **Setting up the workflow in another repository, or maintaining it**: [docs/adopting.md](docs/adopting.md). It has the settings, the steps, the maintainers' rules and the residual risks.
-   **How each behavior works, and what to choose**: [docs/behaviors/](docs/behaviors/).
-   **The experiments and their evidence**: [release-lab-demo-plan.md](release-lab-demo-plan.md).
