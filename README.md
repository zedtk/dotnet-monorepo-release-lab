# dotnet-monorepo-release-lab

A lab repository for **automated, independent semantic versioning and NuGet publishing of several .NET packages living in one repository**.

> **Not real packages.** The libraries in `packages/` (`Project1`, `Project2`, …) are placeholders. Nothing is published to nuget.org: packages only go to the NuGet test gallery (int.nugettest.org). Tags and releases here are disposable.

## Purpose

A repository that ships several NuGet packages has to handle the behaviors below. A single-package repository never meets the first five. The others make the pipeline fit for day-to-day work and production:

1. **Independent versions.** A package gets a new version only when its own code changed. The other packages keep theirs.
2. **No version stored in files.** A package's current version is its latest git tag. The next one is computed from the commit messages since that tag. Nobody bumps a version by hand, and no version file is committed.
3. **Commit messages decide the bump.** [Conventional Commits](https://www.conventionalcommits.org/) types map to patch, minor and major bumps.
4. **Dependency cascade.** When a package is released, the packages that depend on it are released too, and their `.nuspec` declares the new version of the dependency.
5. **Safe experiments.** Real releases (tags, GitHub releases, package pushes) can run without ever reaching nuget.org, and can be undone.
6. **Adding a package.** A new package joins the releases with a baseline tag and a published baseline package, without any change to the workflow.
7. **Pull request and merge flow.** The bump comes from the commits that reach `main`, so the merge method (squash or merge commit) decides which commit messages count.
8. **Reverts and dependency updates.** Reverting a released change, or updating a shared or third-party dependency, releases the right packages with the right bump.
9. **Failure handling.** A re-run of a failed job, or a push to `main` during a release, never leaves a release half-done without saying how to finish it.
10. **Production protections.** The trusted publishing policy, repository rulesets, immutable releases and an approval gate on stable releases limit who can publish and what can change afterwards.
11. **Package quality.** Packages are checked for API compatibility against the commit type, are reproducible with SourceLink and symbols, can target several frameworks, and link to their release notes.
12. **Consuming betas.** Consumers get stable versions by default, and a pinned beta of a dependent resolves the matching beta of its dependencies.

The placeholder packages are named generically so that nothing ties the lab to a real library. `Project1` has no dependency, and `Project2` depends on `Project1`.

## Adding a package

These rules apply to every new package under `packages/`:

-   **The Nx project name must equal the `.csproj` file name** (`Project3` for `Project3.csproj`). The release tags (`{projectName}@v{version}`) use the Nx name, and `Directory.Build.props` reads the version from `LAB_VERSION_$(MSBuildProjectName)`, which uses the file name. If the two differ, the package is packed with the wrong version.
-   **Create a baseline tag by hand before its first release**, on the commit that adds the package:

    ```bash
    git tag -a Project3@v1.0.0 -m "Baseline 1.0.0" && git push origin Project3@v1.0.0
    ```

    `nx release` fails on a project that has no tag (`No git tags matching pattern "{projectName}@v{version}"`). `--first-release` fails too: it falls back to a version stored in a file, and the lab's version actions (`tools/nx-release/tag-only-version-actions.js`) have no such file.

-   **Publish the baseline package**, if another package depends on it:

    ```bash
    gh workflow run release.yml -f dry-run=false -f publish-tags="Project3@v1.0.0"
    ```

    A package that is not released in a run keeps the version of its latest tag, and its dependents declare that version. If the baseline was never pushed, a dependent released later points to a package that is not on the feed, and consumers cannot restore it.

## Conventions

These are the rules a repository must follow to reproduce this workflow. Each one links to the chapter that explains and proves it. Experiments still to run add their rules here: the merge method (B11), the revert convention (B13) and how tooling updates are released (B15).

-   **The Nx project name equals the `.csproj` file name** ([Adding a package](#adding-a-package)).
-   **A new package needs a baseline tag `<Project>@v1.0.0` before its first release** ([Adding a package](#adding-a-package)).
-   **A commit scope is the exact Nx project name**, case-sensitive, with commas between several (`fix(Project1,Project2):`). Without a scope, every package the commit affects, dependents included, takes the full bump ([chapter 3](#3-commit-messages-decide-the-bump), [chapter 4](#4-dependency-cascade)).
-   **Root files count for every package** (`Directory.Build.props`, `Directory.Build.targets`, `Directory.Packages.props`, `global.json`, `nuget.config`, `.editorconfig`, `nx.json`). Commit them as `chore:`, `ci:` or `docs:` unless every package should be released ([chapter 3](#3-commit-messages-decide-the-bump)).
-   **With squash merges, the PR title decides the bump: mark a breaking change with `!` in the PR title.** Set the repository's default squash commit message to "Pull request title" (`squash_merge_commit_title=PR_TITLE`, `squash_merge_commit_message=BLANK`), so that the messages of the branch commits never reach `main`. _To confirm by B12 in the [demo plan](release-lab-demo-plan.md)_ ([chapter 3](#3-commit-messages-decide-the-bump)).
-   **Stable versions are released only from `main`.** Any other branch releases betas ([Releases from other branches](#releases-from-other-branches)).

## How each behavior is handled, and how to reproduce it

Each chapter is written once its behavior has been proven in this repository. It explains how the behavior works, then what to set up to get the same behavior in another repository. The runs that prove it are listed in the evidence log of [release-lab-demo-plan.md](release-lab-demo-plan.md).

### Common setup

Every behavior below rests on this setup. To reproduce any of them in another .NET repository:

1. **Make it an Nx workspace with the .NET plugin.** Install the `devDependencies` of [package.json](package.json) (`nx`, `@nx/dotnet` and `@nx/js`, at the same version), and add `"plugins": ["@nx/dotnet"]` to `nx.json`. `@nx/dotnet` turns each `.csproj` into an Nx project, and each `ProjectReference` into a dependency edge.
2. **Name each Nx project like its `.csproj` file** (see [Adding a package](#adding-a-package)).
3. **Copy [tools/nx-release/tag-only-version-actions.js](tools/nx-release/tag-only-version-actions.js).** Nx ships version actions only for `package.json` and Docker, and `@nx/dotnet` has none. The default ones fail on .NET projects (`Cannot find ... package.json`). These read and write no file: versions come from the tags. Nothing in them is .NET-specific, so they suit any project whose build injects the version. Do not put the file in a folder named `release`: the Visual Studio `.gitignore` ignores `[Rr]elease/`.
4. **Add the `release` section of [nx.json](nx.json):**

    ```json
    "release": {
      "projects": ["packages/**", "!**/*.Tests"],
      "projectsRelationship": "independent",
      "version": {
        "conventionalCommits": true,
        "applyPreidToDependents": true,
        "versionActions": "./tools/nx-release/tag-only-version-actions.js"
      },
      "changelog": { "projectChangelogs": { "createRelease": "github", "file": false } },
      "git": { "commit": false, "tag": true, "tagMessage": "Release {version}" },
      "releaseTag": { "pattern": "{projectName}@v{version}" }
    }
    ```

    Also set `defaultBase` to the real default branch (`main` here).

5. **Read the package version from the environment** in `Directory.Build.props`:

    ```xml
    <PropertyGroup>
      <LabTagVersion>$([System.Environment]::GetEnvironmentVariable('LAB_VERSION_$(MSBuildProjectName)'))</LabTagVersion>
      <Version Condition="'$(LabTagVersion)' != ''">$(LabTagVersion)</Version>
    </PropertyGroup>
    ```

6. **Copy [.github/workflows/release.yml](.github/workflows/release.yml)** and adapt `NUGET_SOURCE` and the `NuGet/login` inputs (`user`, `token-service-url`, `audience`) to your feed. On nuget.org, create a [Trusted Publishing](https://learn.microsoft.com/en-us/nuget/nuget-org/trusted-publishing) policy for the workflow, and drop `token-service-url` and `audience`, whose defaults point at nuget.org. The workflow needs `fetch-depth: 0` (Nx reads the whole history and the tags), and `contents: write` and `id-token: write` permissions. It also needs a git identity: the tags are annotated, and without the "Configure git identity" step, tagging fails with `Committer identity unknown`, because the runner's account has no name.
7. **Create and publish a baseline tag for each package** (see [Adding a package](#adding-a-package)).

To check the setup, run `git fetch --tags origin`, then `npx nx release --skip-publish --dry-run`. Without the fetch, a local dry run misses the tags created by the workflow, and computes from an older release.

### 1. Independent versions

**How it works.**

-   `release.projectsRelationship` is `independent`, and `release.releaseTag.pattern` is `{projectName}@v{version}`: each package has its own tags, such as `Project2@v1.1.0`.
-   Nx assigns each commit to projects from the files it changes, with the same logic as `nx affected`. A project with no relevant commit since its latest tag gets no new version.
-   The workflow records `git tag --points-at HEAD` before `nx release`, and packs only the tags added by the run. A package that is not released is not packed or pushed.
-   Every package, released or not, is built with the version of its own latest tag: the workflow sets `LAB_VERSION_<Project>` for each one, and `Directory.Build.props` reads it. A released package therefore declares the version of each dependency that is already on the feed.

**In another repository.** Use the [common setup](#common-setup). Two points matter for this behavior:

-   **Pack only the released tags.** Packing every project would push again the versions of the packages that did not change, and the push fails on a version that already exists. Keep the workflow's "Record existing tags on HEAD", "List the tags created by this run" and "Pack the packages of the released tags" steps.
-   **Publish each baseline.** A dependent released before its dependency was ever pushed declares a package that is not on the feed, and its consumers cannot restore it.

**Proven here** (B1, B6): a `feat:` commit in Project2 only released Project2 1.1.0. Project1 stayed at 1.0.0 and was not packed, and Project2 1.1.0 depends on Project1 1.0.0. A run with nothing to release created no tag, release or package, even when started on a commit that already carried the previous run's tags.

### 2. No version stored in files

**How it works.**

-   **No file holds a package version.** The `.csproj` files have no `<Version>`, and there is no version file. The only version setting is in `Directory.Build.props`, and it reads the version from the environment (`LAB_VERSION_<Project>`). Without that variable, a local build falls back to the SDK default, 1.0.0.
-   **The tag is the current version.** Nx resolves each project's current version from its latest `{projectName}@v{version}` tag, and computes the next one from the commits since that tag. The [tag-only version actions](tools/nx-release/tag-only-version-actions.js) read no manifest.
-   **A release writes no file.** The version actions write nothing, so Nx logs `No files changed as a result of running versioning`. `release.git.commit` is `false`, so there is no release commit: a release adds only tags and GitHub releases.
-   **The build reads the tag.** The workflow resolves each project's highest tag reachable from the commit (`git tag --merged HEAD -l "<Project>@v*"`, compared as semver; see [Releases from other branches](#releases-from-other-branches) for which pre-releases count), and sets `LAB_VERSION_<Project>`. MSBuild derives the package version, `AssemblyVersion` and `FileVersion` from it. SourceLink appends the commit SHA to `InformationalVersion` (`3.0.1+245ef7b…`).

**In another repository.** Use the [common setup](#common-setup), and:

-   **Remove every stored version**: `<Version>`, `<VersionPrefix>` and `<PackageVersion>` (the property, not the Central Package Management item) in the projects and `Directory.Build.*` files, plus any version file. Keep only the environment-based `<Version>`.
-   **Keep `release.git.commit` at `false`**, with version actions that write no file. With Nx's JS version actions, `nx release` would write versions into `package.json` files and commit them.
-   **Check out the full history and the tags** in CI (`fetch-depth: 0`): both Nx and the version step need them. Before a local dry run, run `git fetch --tags`.
-   **To set a version by hand**, push an annotated `<Project>@v<version>` tag: there is no file to edit. The next release continues from it. That tag has no package, so publish it like a baseline (`-f publish-tags=...`) if a dependent may be released before the next release of the package. Otherwise, the dependent declares a version that is not on the feed.
-   **Avoid version tools that work between tags**, such as MinVer: on a commit after a tag, it gives a pre-release whose height counts every commit, not only those touching the project.

**Proven here** (B4):

-   No `<Version>` under `packages/`, and no version file in the repository.
-   No workflow commit on `main` after five real runs, each logging `No files changed as a result of running versioning`.
-   A hand-made `Project1@v3.0.0` tag, followed by a `fix(Project1):` commit, gave Project1 3.0.1. Its package is version 3.0.1, with assembly version 3.0.1.0, and Project2 1.1.4 depends on it.

### 3. Commit messages decide the bump

**How it works.** `release.version.conventionalCommits` is `true`. Nx reads the commits since a project's latest tag, maps each type to a bump, and applies the **highest** one, once:

| Commit                                                              | Bump  |
| ------------------------------------------------------------------- | ----- |
| `fix:`                                                              | patch |
| `feat:`                                                             | minor |
| `!` after the type (`feat!:`), or a `BREAKING CHANGE:` footer       | major |
| `docs:`, `chore:`, `ci:`, `test:`, and also `perf:` and `refactor:` | none  |

The **scope** decides which projects a commit counts for directly:

-   **No scope**, or a scope **exactly equal** to the Nx project name, case included (`feat(Project1):`): the commit counts fully for the project.
-   **Any other scope**, including `project1` in lower case: the commit is indirect for every project, and gives at most a patch.
-   **Several projects:** separate their exact names with commas (`fix(Project1,Project2):`). Nx 24.1.0 splits the scope on commas and matches each name (`getCommitsRelevantToProjects` in `nx/dist/src/command-line/release/utils/shared.js`). This comes from the source, not from a run.
-   A commit counts for every project it affects, dependents included (see [Dependency cascade](#4-dependency-cascade)).

**Root files count for every project.** Nx counts a commit for every project whose task inputs include one of its files. `@nx/dotnet` adds `Directory.Build.props`, `Directory.Packages.props`, `global.json`, `nuget.config` and `.editorconfig` to the inputs of its build targets, and `nx.json` adds `Directory.Build.props` again through `sharedGlobals`. `Directory.Build.targets` and `nx.json` itself count for every project too (`npx nx show projects --affected --files=<file>`). A `chore:` commit in one of these files releases nothing, but a `fix:` commit there releases every package. Other root files, such as this README, count for no project.

**In another repository.** Use the [common setup](#common-setup), then decide:

-   **The commit convention.** Write release-relevant commits as Conventional Commits, and scope a commit that changes one project with that project's **exact** Nx name. A tool such as commitlint, with the Nx project names as the allowed scopes, enforces it. A lower-case or misspelled scope silently caps the bump at a patch.
-   **The types.** `perf:` and `refactor:` give no bump by default. To change that, set `release.conventionalCommits.types` in `nx.json` (for example `"perf": { "semverBump": "patch" }`).
-   **The baseline: 1.0.0, or 0.x.** Below 1.0.0, Nx shifts every bump down one level by default (`release.version.adjustSemverBumpsForZeroMajorVersion`, `true`):

    | Commit                                  | From 1.2.3 | From 0.2.3 |
    | --------------------------------------- | ---------- | ---------- |
    | `feat!:` or a `BREAKING CHANGE:` footer | 2.0.0      | **0.3.0**  |
    | `feat:`                                 | 1.3.0      | **0.2.4**  |
    | `fix:`                                  | 1.2.4      | 0.2.4      |

    This follows the 0.x convention that a minor version may break, but a 0.x package then never reaches 1.0.0 from commits alone. To leave 0.x, push a `<Project>@v1.0.0` tag by hand (see [No version stored in files](#2-no-version-stored-in-files)), or set the option to `false`. Nx logs the bump type before the shift ("major" for 0.2.3 → 0.3.0). The lab starts every package at 1.0.0, so that a breaking change always gives a major bump.
-   **The shared files.** A file outside the project folders counts as a change to every project whose task inputs include it: the root files listed above, plus any file you add to `sharedGlobals` or to a target's `inputs`. Run `npx nx show projects --affected --files=<file>` to see which projects a file counts for.

**Proven here** (B3): `docs(Project1):`, `fix(Project1):`, `feat(Project1):` then `feat(Project1)!:` gave Project1 no change, then 1.0.2, 1.1.0 and 2.0.0, starting from 1.0.1. Its GitHub release flags the breaking change with ⚠️.

#### Releases from other branches

Stable releases come only from `main`. A run started on any other branch (`gh workflow run release.yml --ref <branch> -f dry-run=false`) releases betas.

-   **Version format.** `<next version>-beta-<slug>.<counter>`, for example `Project1@v3.1.0-beta-feature-beta-lab.0` from the branch `feature/beta-lab`. The slug is the branch name lowercased, with every character outside `[a-z0-9]` replaced by `-`, repeated `-` collapsed, leading and trailing `-` trimmed, and cut to 20 characters. The workflow passes `--preid beta-<slug>` to `nx release`. Two branches whose slugs are equal share their betas. The first beta's base version comes from the commits since the latest stable tag, as on `main`: from 3.0.2, `feat(Project1):` gives `3.1.0-beta-feature-beta-lab.0`.
-   **Dependents get a beta too.** With `release.version.applyPreidToDependents` set to `true`, the patch given to a dependent by the cascade becomes a prepatch with the same preid: Project2 `1.1.6-beta-feature-beta-lab.0`, which depends on the Project1 beta. Without it, the cascade gives a stable patch (a local dry run logged 1.1.6 for "a dependency was bumped"), so a stable package could depend on a beta. In that dry run, the commit also reached Project2 through the project graph, which gave the beta anyway; the setting covers the cascade itself. Nx marks the GitHub releases of these versions as pre-releases, and NuGet lists the packages as pre-release versions.
-   **The counter rule.** After a branch's first beta, Nx resolves the current version from that branch's latest beta tag (`release.releaseTag.strictPreid`, `true` by default), and every later release only increments the counter, whatever the commits: a `feat(Project1)!:` after `3.1.0-beta-feature-beta-lab.0` gives `3.1.0-beta-feature-beta-lab.1`, not a new major.
-   **The stable bump is decided on `main`.** Without a preid, Nx ignores the beta tags and computes from the latest stable tag, with every commit since it, the merged branch's included. After merging the branch above, `main` releases Project1 4.0.0 (because of the `!`), whatever the beta counter reached.
-   **Package versions.** The version step takes, for each project, the tags reachable from `HEAD` and keeps the highest by semver. On `main`, only stable versions count, so merged beta tags are ignored. On a branch, stable versions and the branch's own betas (`-<preid>.`) count, never another branch's.
-   **Retry from the same branch.** Publish-only mode computes the preid from the branch the run was started on, so a retry of beta tags must start on that branch: the job summary's command includes `--ref <branch>`.

### 4. Dependency cascade

**How it works.**

-   **Who is released.** Nx finds dependents from the project graph, built from the `ProjectReference` items. With `release.version.updateDependents` at its default, `always`, a dependent is released whenever one of its dependencies is, even if its own code did not change.
-   **Bump size.** A dependent gets **one** bump, the highest of its reasons. Those reasons are "a dependency was bumped" (a patch), plus the commits that affect it. A commit in Project1 also affects Project2, so the commit scope matters:

    | Commit in Project1 only | Project1 | Project2                         |
    | ----------------------- | -------- | -------------------------------- |
    | `feat!:` (no scope)     | major    | **major**: same type as Project1 |
    | `feat(Project1)!:`      | major    | **patch**: the cascade only      |

    Without a scope, Nx counts the commit fully for every project it affects, so dependents follow the dependency's bump type. That is the more conservative choice: with the scope, Project2 1.1.2 is a patch that requires Project1 2.0.0, so a consumer that also references Project1 1.x directly moves to a new major version.

-   **Declared version.** `dotnet pack` turns each `ProjectReference` into a dependency on the referenced project's version (`>=`), which `Directory.Build.props` reads from `LAB_VERSION_<Project>`.

**In another repository.** Use the [common setup](#common-setup), and:

-   **Use `ProjectReference` between the packages**, not `PackageReference`: the project graph, and so the cascade, comes from it.
-   **Never pass `-p:Version` to `dotnet build` or `dotnet pack`.** It is a global property: it flows into referenced projects, so the dependent would declare a dependency on its own version, which may not exist.
-   **Set a version for every package**, not only the released ones: the workflow's "Read each package version from its latest tag" step does it from the tags reachable from the commit.
-   **Choose the bump of dependents** with the commit scope (see the table above). To stop releasing dependents, set `release.version.updateDependents` to `never`; their next release then picks up the new dependency version.

**Proven here** (B2, B3): a `fix:` in Project1 only released Project1 1.0.1 and Project2 1.1.1, which depends on Project1 1.0.1. A consumer app installing Project2 1.1.1 from the feed resolved Project1 1.0.1. `feat(Project1)!:` gave Project1 2.0.0 and Project2 1.1.2. A `fix:` touching both projects gave Project1 2.0.1 and Project2 1.1.3: one bump each, not two.

### 5. Safe experiments

**How it works.**

-   **The feed is the NuGet test gallery, hard-coded.** The workflow's only push uses `NUGET_SOURCE`, set to `https://apiint.nugettest.org/v3/index.json`, and both login steps ask int.nugettest.org for a key. The Trusted Publishing policy exists only on that gallery, so the workflow cannot get a key for nuget.org.
-   **No stored key.** The `NuGet/login` step trades the job's GitHub OIDC token (`id-token: write`) for a NuGet API key valid for one hour. The policy only accepts tokens from this repository's `release.yml`, matched by the GitHub IDs of the owner and the repository. The repository has no secret, and the workflow reads none besides `GITHUB_TOKEN`.
-   **Fail before tagging.** The login runs before `nx release`, so a login failure stops the run before any tag or GitHub release exists. `concurrency: release` queues a second run instead of letting two runs tag at once.
-   **Tags first, then packages, with a retry.** A failure after `nx release`, at build, pack or push, leaves tags and GitHub releases without packages, never packages without tags. The job summary then lists the tags that reached GitHub, and the command that finishes the publish:

    ```bash
    gh workflow run release.yml -f dry-run=false -f publish-tags="Project1@v3.0.2 Project2@v1.1.5"
    ```

    This publish-only mode skips `nx release`. It checks out the commit the tags point to (all the tags must point to one commit), then builds, packs and pushes those versions. It pushes with `--skip-duplicate`, so it can finish a partial push and be run again safely. With `-f dry-run=true`, it packs without logging in, and uploads the packages as a run artifact.
-   **Dry run by default.** The `dry-run` input defaults to `true`. It runs `nx release --skip-publish --dry-run`, and skips the login, build, pack and push steps. The run computes and logs the versions, and creates nothing.
-   **Undo.** `gh release delete <tag> --cleanup-tag --yes` deletes a GitHub release and its tag. This works because the repository's immutable releases setting is off. Running the workflow again recreates them.
-   **Limits of the undo.**
    -   **The feed keeps its packages:** a version already pushed cannot be replaced, so the replayed push fails with 409. The workflow pushes without `--skip-duplicate`, so that a duplicate fails loudly.
    -   **Tags move:** Nx tags the current `HEAD`, so a replayed tag points to a later commit than the one its package was built from.
    -   **Cascaded tags are part of the run:** undo a run by deleting **all** its tags. If a cascaded tag stays, the replay creates a new version of that dependent instead.

**In another repository.** Use the [common setup](#common-setup), and:

-   **Start on the test gallery.** Create an account and a Trusted Publishing policy on int.nugettest.org, and point `NUGET_SOURCE`, `token-service-url` and `audience` at it. The login `user` is the profile name of the policy's creator, even when an organization owns the policy. The organization must have a confirmed email address, otherwise the login fails with HTTP 400.
-   **Go live by changing the target, not the workflow.** Create the same policy on nuget.org, set `NUGET_SOURCE` to `https://api.nuget.org/v3/index.json`, and drop `token-service-url` and `audience` (their defaults point at nuget.org). Keep the policy restricted to the workflow file and the package ID prefix.
-   **Keep `dry-run` defaulting to `true`**, and keep the login before `nx release`.
-   **Recover from a failed publish with publish-only mode, not by deleting tags.** Copy the workflow's `publish-tags` input and its steps: "Check the tags to publish and check out their commit", the publish-only login, and "Explain how to finish the publish". Deleting the tags instead would release the next run from a different commit, and lose the GitHub releases. If the tagged commit itself cannot be built, fix it in a new commit and release the next version. The `fail-before-push` input only exists to test this path, and can be dropped.
-   **Decide on immutable releases.** Leave them off while experimenting, so that tags and releases can be deleted and replayed. Turn them on for production releases: a published version then can never be retagged. `gh api repos/<owner>/<repo>/immutable-releases` shows the setting.
-   **On the feed, move forward instead of replaying.** To fix a bad version, release the next one, and unlist the bad one on the gallery if needed.

**Proven here** (B5, B7):

-   The only push source is the test gallery, the repository has no secret, and nuget.org has no `ZeDTK.ReleaseLab` package.
-   With two releases deleted, a workflow dry run computed their versions again, and left the 20 tag refs, the 7 releases and the feed unchanged.
-   The real replay recreated both tags and releases, on the current `HEAD`. The push failed with 409 on the existing Project2 1.1.4.
-   A run stopped on purpose right after `nx release` left `Project1@v3.0.2` and `Project2@v1.1.5`, with their GitHub releases, and no package. The publish-only retry built the tagged commit and pushed both: Project2 1.1.5 declares Project1 3.0.2, and records the tagged commit as its source. Running the retry again succeeded, with both pushes skipped as duplicates.

### 6. Adding a package

_Not proven yet._

### 7. Pull request and merge flow

_Not proven yet._

### 8. Reverts and dependency updates

_Not proven yet._

### 9. Failure handling

_Not proven yet._

### 10. Production protections

_Not proven yet._

### 11. Package quality

_Not proven yet._

### 12. Consuming betas

_Not proven yet._
