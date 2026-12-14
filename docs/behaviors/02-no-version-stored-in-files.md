# 2. No version stored in files

A package's current version is its latest git tag, and the next one is computed from the commits since that tag. Nobody bumps a version by hand, and no version file is committed.

## How it works

-   **No file holds a package version.** The `.csproj` files have no `<Version>`, and there is no version file. The only version setting is in `Directory.Build.props`, and it reads the version from the environment (`LAB_VERSION_<Project>`). Without that variable, a local build falls back to the SDK default, 1.0.0.
-   **The tag is the current version.** Nx resolves each project's current version from its latest `{projectName}@v{version}` tag, and computes the next one from the commits since that tag. The [tag-only version actions](../../tools/nx-release/tag-only-version-actions.js) read no manifest.
-   **A release writes no file.** The version actions write nothing, and `release.git.commit` is `false`, so there is no release commit: a release adds only tags and GitHub releases.
-   **The build reads the tag.** The workflow resolves each project's highest tag reachable from the commit (`git tag --merged HEAD -l "<Project>@v*"`, compared as semver; see [Releases from other branches](12-consuming-betas.md#releases-from-other-branches) for which pre-releases count), and sets `LAB_VERSION_<Project>`. MSBuild derives the package version, `AssemblyVersion` and `FileVersion` from it. SourceLink appends the commit SHA to `InformationalVersion` (`3.0.1+245ef7b…`).

The setup (no stored version, the full history and the tags in CI) is in [Applying to another repository](../adopting.md#applying-to-another-repository), steps 2, 5 and 8.

## Choices

-   **Keep `release.git.commit` at `false`**, with version actions that write no file. With Nx's JS version actions, `nx release` would write versions into `package.json` files and commit them.
-   **To set a version by hand**, push an annotated `<Project>@v<version>` tag: there is no file to edit, and the next release continues from it. That tag has no package, so publish it like a baseline (`-f publish-tags=...`) if a dependent may be released before the next release of the package; otherwise, the dependent declares a version that is not on the feed.
-   **Avoid version tools that work between tags**, such as MinVer: on a commit after a tag, it gives a pre-release whose height counts every commit, not only those touching the project.

**[Proven here](../../release-lab-demo-plan.md#evidence-log)** (B4): five real runs committed nothing to `main`, and a hand-made `Project1@v3.0.0` tag followed by a `fix(Project1):` commit gave Project1 3.0.1 (assembly version 3.0.1.0), on which Project2 1.1.4 depends.
