# 2. No version stored in files

## In short

A package's current version is its latest release tag. The next version comes from the commits since that tag. Nobody bumps a version by hand, and no file holds one.

## How it works

-   **No file holds a package version.** The `.csproj` files have no `<Version>`, and there is no version file. `Directory.Build.props` reads the version from `LAB_VERSION_<Project>`. Without that variable, a local build gets the SDK default, 1.0.0.
-   **The latest release tag is the current version.** Nx finds that tag among the `{projectName}@v{version}` tags, and computes the next version from the commits since that tag. The [tag-only version actions](../../tools/nx-release/tag-only-version-actions.js), set as `release.version.versionActions`, read no manifest.
-   **A release writes no file.** The version actions write nothing, and `release.git.commit` is `false`, so there is no release commit. A release adds only GitHub releases and release tags, annotated with `release.git.tagMessage`.
-   **The build reads the tag.** The workflow takes each project's highest release tag reachable from the commit, compared as semver, and sets `LAB_VERSION_<Project>`. [Releases from other branches](12-consuming-betas.md#releases-from-other-branches) says which betas count.
-   The workflow lists the reachable release tags with `git tag --merged HEAD -l "<Project>@v*"`.
-   **MSBuild derives every version from that variable**: the package version, `AssemblyVersion` and `FileVersion`. SourceLink appends the commit SHA to `InformationalVersion`, such as `3.0.1+245ef7b…`.

Steps 2, 5 and 8 of [Applying to another repository](../adopting.md#applying-to-another-repository) give the setup: no stored version, and the full history and tags in CI.

## Choices

-   **Keep `release.git.commit` at `false`, with version actions that write no file.** With Nx's JS version actions, `nx release` would write versions into `package.json` files and commit them.
-   **To set a version by hand, push an annotated `<Project>@v<version>` tag.** There is no file to edit, and the next release continues from that tag.
-   **Publish the version of a hand-made tag with a publish-only run, as for a baseline**, if a dependent may be released before the package's next release. Otherwise the dependent declares a version that is not on the feed.
-   **Avoid version tools that compute a version for commits between tags, such as MinVer.** On a commit after a tag, MinVer gives a pre-release whose height counts every commit, not only those touching the project.

## Proven here

B4 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): five real runs committed nothing to `main`, and after a hand-made `Project1@v3.0.0` tag, a `fix(Project1):` gave Project1 3.0.1 (assembly 3.0.1.0), which Project2 1.1.4 depends on.
