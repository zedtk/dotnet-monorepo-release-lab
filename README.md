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
