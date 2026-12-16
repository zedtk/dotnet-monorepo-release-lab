# 1. Independent versions

## In short

A package gets a new version only when its own code changed. The other packages keep theirs. Each package has its own release tags.

## How it works

-   **Each package has its own release tags.** `release.projectsRelationship` is `independent`, and `release.releaseTag.pattern` is `{projectName}@v{version}`, such as `Project2@v1.1.0`.
-   **Nx assigns each commit to the projects whose files it changes**, with the same logic as `nx affected`. A project with no relevant commit since its latest release tag gets no new version.
-   **Only the run's new release tags are packed.** The workflow records `git tag --points-at HEAD` before `nx release`, then packs only the tags the run adds.
-   Packing every project would push unchanged packages again, and a push fails on an existing version. The steps are "Record existing tags on HEAD", "List the tags created by this run" and "Pack the packages of the released tags".
-   **Every package is built with its latest release tag's version**, whether the run releases it or not. "Read each package version from its latest tag" sets `LAB_VERSION_<Project>`, and `Directory.Build.props` reads it.
-   So a released package declares each dependency at a version already on the feed.

The setup is in [Applying to another repository](../adopting.md#applying-to-another-repository).

## Choices

-   **Publish every baseline.** A dependent released before its dependency was ever pushed declares a package that consumers cannot restore ([Adding a package](../../CONTRIBUTING.md#adding-a-package)).

## Proven here

B1, B6 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): a `feat:` in Project2 released only Project2 1.1.0, which still depends on Project1 1.0.0, and a run with nothing to release created nothing.
