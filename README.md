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

These rules apply to every new package under `packages/`:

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

Each chapter is written once its behavior has been proven in this repository: how it works, then the commands to reproduce it and the expected result. The runs behind each chapter are listed in the evidence log of [release-lab-demo-plan.md](release-lab-demo-plan.md).

To reproduce any of them, commit, push, then compare a local dry run with a real run:

```bash
git fetch --tags origin                       # the workflow creates tags on the remote only
npm run release:dry-run                       # nx release --skip-publish --dry-run
gh workflow run release.yml -f dry-run=false  # real run: tags, GitHub releases, packages
```

Without `git fetch --tags`, a local dry run computes from the previous release and shows the wrong versions.

### 1. Independent versions

**How it works.**

-   `nx.json` sets `release.projectsRelationship` to `independent`, and `release.releaseTag.pattern` to `{projectName}@v{version}`: each package has its own tags, such as `Project2@v1.1.0`.
-   Nx assigns each commit to projects from the files it changes, with the same logic as `nx affected`. A project with no relevant commit since its latest tag gets no new version.
-   The workflow records `git tag --points-at HEAD` before `nx release` and packs only the tags added by the run. A package that is not released is not packed or pushed.
-   Every package, released or not, is built with the version of its own latest tag (`LAB_VERSION_<Project>`, read by `Directory.Build.props`). So a released package declares the version of each dependency that is already on the feed.

**Reproduce.** Change Project2 only (Project2 depends on Project1, not the other way round):

```bash
echo "// lab" >> packages/project2/src/Lab.cs
git add packages/project2/src/Lab.cs && git commit -m "feat: change Project2 only" && git push
```

**Expected.**

-   The dry run gives Project2 its next minor version, and reports `No changes were detected` for Project1.
-   The real run creates one tag and one GitHub release, for Project2, and pushes only `ZeDTK.ReleaseLab.Project2`.
-   Its `.nuspec` depends on Project1's current version. Proven in B1: Project2 1.0.0 → 1.1.0, Project1 stayed at 1.0.0, and Project2 1.1.0 depends on Project1 1.0.0.

That dependency must exist on the feed: publish the baseline of each package (see [Adding a package](#adding-a-package)).

### 2. No version stored in files

_Not proven yet._

### 3. Commit messages decide the bump

**How it works.** `nx.json` sets `release.version.conventionalCommits` to `true`. Nx reads the commits since the project's latest tag, maps each type to a bump, and applies the **highest** one, once:

| Commit                                                          | Bump  |
| --------------------------------------------------------------- | ----- |
| `fix:`                                                          | patch |
| `feat:`                                                         | minor |
| `!` after the type (`feat!:`), or a `BREAKING CHANGE:` footer   | major |
| `docs:`, `chore:`, `ci:`, `test:`, and also `perf:` and `refactor:` | none  |

The **scope** decides which projects a commit counts for directly:

-   **No scope**, or a scope **exactly equal** to the Nx project name, case included (`feat(Project1):`): the commit counts fully for the project.
-   **Any other scope**, including `project1` in lower case: the commit is indirect for every project, and gives at most a patch.
-   A commit counts for every project it affects, dependents included (see [Dependency cascade](#4-dependency-cascade)). Scope a commit that changes one project with that project's name.

**Root files count for every project.** `nx.json` lists `Directory.Build.props` in `sharedGlobals`, which every project's inputs include. A `chore:` commit there releases nothing, but a `fix:` commit there releases every package.

**Reproduce.** Add these commits to Project1, one at a time, with a dry run after each:

```bash
echo "Doc change." >> packages/project1/src/README.md
git commit -am "docs(Project1): edit the readme"         # no change
echo "// lab" >> packages/project1/src/Lab.cs
git commit -am "fix(Project1): a fix"                     # next patch
echo "// lab" >> packages/project1/src/Lab.cs
git commit -am "feat(Project1): a feature"                # next minor (highest bump wins)
echo "// lab" >> packages/project1/src/Lab.cs
git commit -am "feat(Project1)!: a breaking change"       # next major
```

**Expected.** Proven in B3, starting from Project1 1.0.1: no change, then 1.0.2, 1.1.0 and 2.0.0. The real run released Project1 2.0.0 and flagged the breaking change with ⚠️ in its GitHub release.

### 4. Dependency cascade

**How it works.**

-   **Who is released.** Nx finds dependents from the project graph, where `@nx/dotnet` turns each `ProjectReference` into an edge. With `release.version.updateDependents` at its default, `always`, a dependent is released whenever one of its dependencies is, even if its own code did not change.
-   **Bump size.** A dependent gets **one** bump, the highest of its reasons. Those reasons are "a dependency was bumped" (a patch), plus the commits that affect it. A commit in Project1 also affects Project2, so the commit scope matters:

    | Commit in Project1 only | Project1 | Project2                      |
    | ----------------------- | -------- | ----------------------------- |
    | `feat!:` (no scope)     | major    | **major**: same type as Project1 |
    | `feat(Project1)!:`      | major    | **patch**: the cascade only   |

    Without a scope, Nx counts the commit fully for every project it affects, so dependents follow the dependency's bump type. That is the more conservative choice: with the scope, Project2 1.1.2 is a patch that requires Project1 2.0.0, so a consumer that also references Project1 1.x directly moves to a new major version.

-   **Declared version.** The workflow sets `LAB_VERSION_<Project>` for every package from its latest tag. `dotnet pack` turns each `ProjectReference` into a dependency on that version (`>=`). The workflow passes no `-p:Version`: that global property would flow into referenced projects, and give the dependency the dependent's version.

**Reproduce.**

```bash
echo "// lab" >> packages/project1/src/Lab.cs
git add packages/project1/src/Lab.cs && git commit -m "fix: change Project1 only" && git push
```

**Expected.**

-   Both packages get a patch release, and both are pushed. The new Project2 `.nuspec` depends on the new Project1 version.
-   Once the feed has indexed both packages (about four minutes), a consumer outside the repository, whose `nuget.config` points to `https://apiint.nugettest.org/v3/index.json`, gets the new Project1 through Project2:

    ```bash
    dotnet add package ZeDTK.ReleaseLab.Project2 --version <new Project2 version>
    dotnet list package --include-transitive    # Project1 at its new version
    ```

-   Proven in B2: Project1 1.0.1 and Project2 1.1.1 (depending on Project1 1.0.1), and the consumer resolved Project1 1.0.1. In B3, `feat(Project1)!:` gave Project1 2.0.0 and Project2 1.1.2. A `fix:` touching both projects gave Project1 2.0.1 and Project2 1.1.3: Project2's own change and the cascade gave one bump, not two.

### 5. Safe experiments

_Not proven yet._
