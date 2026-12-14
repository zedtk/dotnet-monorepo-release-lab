# dotnet-monorepo-release-lab

A lab repository for **automated, independent semantic versioning and NuGet publishing of several .NET packages living in one repository**.

> **Not real packages.** The libraries in `packages/` (`Project1`, `Project2`, …) are placeholders. Nothing is published to nuget.org: packages only go to the NuGet test gallery (int.nugettest.org). Tags and releases here are disposable.

## Purpose

A repository that ships several NuGet packages has to handle the behaviors below. A single-package repository never meets the first five; the others make the pipeline fit for day-to-day work and production. Each page explains how the behavior works, the choices it leaves, and what proved it here.

1. [Independent versions](docs/behaviors/01-independent-versions.md): a package gets a new version only when its own code changed.
2. [No version stored in files](docs/behaviors/02-no-version-stored-in-files.md): a package's version is its latest git tag, and the next one comes from the commits since.
3. [Commit messages decide the bump](docs/behaviors/03-commit-messages-decide-the-bump.md): Conventional Commits types map to patch, minor and major bumps.
4. [Dependency cascade](docs/behaviors/04-dependency-cascade.md): a package's dependents are released with it, and declare its new version.
5. [Safe experiments](docs/behaviors/05-safe-experiments.md): real releases can run without ever reaching nuget.org, and dry runs write nothing.
6. [Adding a package](docs/behaviors/06-adding-a-package.md): a new package joins with a baseline tag and a published baseline, with no workflow change.
7. [Pull request and merge flow](docs/behaviors/07-pull-request-and-merge-flow.md): the merge method decides which messages count, and the PR check shows what a merge releases.
8. [Reverts and dependency updates](docs/behaviors/08-reverts-and-dependency-updates.md): a revert or a dependency bump releases the right packages with the right bump.
9. [Failure handling](docs/behaviors/09-failure-handling.md): a re-run, or a push to `main` during a release, never leaves it half-done without saying how to finish.
10. [Production protections](docs/behaviors/10-production-protections.md): trusted publishing, an isolated publish job, pinned and allowed actions, rulesets, immutable releases, a guard and a feed audit.
11. [Package quality](docs/behaviors/11-package-quality.md): API compatibility checked against the commit type, reproducible builds with symbols, multi-targeting, release notes.
12. [Consuming betas](docs/behaviors/12-consuming-betas.md): other branches release betas, which consumers get only when they ask for them.

The placeholder packages are named generically so that nothing ties the lab to a real library. `Project1` has no dependency, `Project2` and `Project4` depend on `Project1`, and `Project3` and `Project4` depend on `Project2`.

## Where to go

-   **Writing commits and PR titles, or adding a package**: [CONTRIBUTING.md](CONTRIBUTING.md).
-   **Setting the workflow up in another repository, or maintaining it**: [docs/adopting.md](docs/adopting.md): organization and repository settings, the steps, the maintainers' rules, the residual risks.
-   **How each behavior works, and what to choose**: [docs/behaviors/](docs/behaviors/).
-   **The experiments and their evidence**: [release-lab-demo-plan.md](release-lab-demo-plan.md).
