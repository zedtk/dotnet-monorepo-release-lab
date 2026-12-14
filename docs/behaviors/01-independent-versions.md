# 1. Independent versions

A package gets a new version only when its own code changed; the other packages keep theirs.

## How it works

-   `release.projectsRelationship` is `independent`, and `release.releaseTag.pattern` is `{projectName}@v{version}`: each package has its own tags, such as `Project2@v1.1.0`.
-   Nx assigns each commit to projects from the files it changes, with the same logic as `nx affected`. A project with no relevant commit since its latest tag gets no new version.
-   The workflow records `git tag --points-at HEAD` before `nx release`, and packs only the tags the run adds ("Record existing tags on HEAD", "List the tags created by this run", "Pack the packages of the released tags"). Packing every project would push the unchanged packages again, and the push fails on a version that already exists.
-   Every package, released or not, is built with the version of its own latest tag: the workflow's "Read each package version from its latest tag" step sets `LAB_VERSION_<Project>` for each one, and `Directory.Build.props` reads it. A released package therefore declares the version of each dependency that is already on the feed, as long as each baseline was published: a dependent released before its dependency was ever pushed declares a package consumers cannot restore ([CONTRIBUTING](../../CONTRIBUTING.md#adding-a-package)).

The setup is in [Applying to another repository](../adopting.md#applying-to-another-repository).

**[Proven here](../../release-lab-demo-plan.md#evidence-log)** (B1, B6): a `feat:` commit in Project2 released only Project2 1.1.0, still depending on Project1 1.0.0, and a run with nothing to release created no tag, release or package.
