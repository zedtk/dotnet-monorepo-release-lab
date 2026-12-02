# dotnet-monorepo-release-lab

A lab repository for **automated, independent semantic versioning and NuGet publishing of several .NET packages living in one repository**.

> **Not real packages.** The libraries in `packages/` (`Project1`, `Project2`, …) are placeholders. Nothing is published to nuget.org: packages only go to the NuGet test gallery (int.nugettest.org). Tags and releases here are disposable.

## Purpose

A repository that ships several NuGet packages has to handle five behaviors that a single-package repository never meets:

1. **Independent versions.** A package gets a new version only when its own code changed. The other packages keep theirs.
2. **No version stored in files.** A package's current version is its latest git tag. The next one is computed from the commit messages since that tag. Nobody bumps a version by hand, and no version file is committed.
3. **Commit messages decide the bump.** [Conventional Commits](https://www.conventionalcommits.org/) types map to patch, minor and major bumps.
4. **Dependency cascade.** When a package is released, the packages that depend on it are released too, and their `.nuspec` declares the new version of the dependency.
5. **Safe experiments.** Real releases (tags, GitHub releases, package pushes) can run without ever reaching nuget.org, and can be undone.

The placeholder packages are named generically so that nothing ties the lab to a real library. `Project1` has no dependency, and `Project2` depends on `Project1`.

## Adding a package

Two rules apply to every new package under `packages/`:

-   **The Nx project name must equal the `.csproj` file name** (`Project3` for `Project3.csproj`). The release tags (`{projectName}@v{version}`) use the Nx name, and `Directory.Build.props` reads the version from `LAB_VERSION_$(MSBuildProjectName)`, which uses the file name. If the two differ, the package is packed with the wrong version.
-   **Create a baseline tag by hand before its first release**, on the commit that adds the package:

    ```bash
    git tag -a Project3@v1.0.0 -m "Baseline 1.0.0" && git push origin Project3@v1.0.0
    ```

    `nx release` fails on a project that has no tag (`No git tags matching pattern "{projectName}@v{version}"`). `--first-release` fails too: it falls back to a version stored in a file, and the lab's version actions (`tools/nx-release/dotnet-version-actions.js`) have no such file.

-   **Publish the baseline package**, if another package depends on it:

    ```bash
    gh workflow run release.yml -f dry-run=false -f publish-tags="Project3@v1.0.0"
    ```

    A package that is not released in a run keeps the version of its latest tag, and its dependents declare that version. If the baseline was never pushed, a dependent released later points to a package that is not on the feed, and consumers cannot restore it.

## How each behavior is handled, and how to reproduce it

Each chapter is written once its behavior has been proven in this repository: how it works, then the commands to reproduce it and the expected result.

### 1. Independent versions

_Not proven yet._

### 2. No version stored in files

_Not proven yet._

### 3. Commit messages decide the bump

_Not proven yet._

### 4. Dependency cascade

_Not proven yet._

### 5. Safe experiments

_Not proven yet._
