# Contributing

Each package in `packages/` gets its version from git tags and commit messages: nobody edits a version, and no file holds one. Pull requests are squash-merged, so a pull request's title becomes the commit on `main`, and that commit decides which packages are released, and with which bump. These rules keep that working.

## Pull request titles

The commit a squash merge puts on `main` is the PR title plus ` (#<number>)`: the messages of the branch commits never reach `main`. Write the title as a [Conventional Commit](https://www.conventionalcommits.org/), `<type>(<scope>): <subject>`:

| Title                                                                          | Bump of the packages it touches |
| ------------------------------------------------------------------------------ | ------------------------------- |
| `fix:`                                                                         | patch                           |
| `feat:`                                                                        | minor                           |
| `!` after the type or scope (`feat(Project1)!:`), or a `BREAKING CHANGE:` footer | major                           |
| `docs:`, `chore:`, `ci:`, `test:`, `perf:`, `refactor:`                        | none                            |

A package takes the highest bump of the commits since its last release, once, and the packages that depend on it are released with it. The pull request check shows the versions the merge releases, and warns when the title is not a Conventional Commit, or when its scope is not a package name.

## Scopes

-   **A scope is the exact Nx project name**, which is the `.csproj` file name, case included: `fix(Project1):`. Separate several with commas: `fix(Project1,Project2):`. `npx nx show projects` lists the names.
-   **Without a scope**, every package the change touches takes the full bump, dependents included.
-   **With a scope**, the named packages take the full bump; the others the change touches, dependents included, get a patch.
-   **Any other scope** (`project1`, `core`, `deps`) names no package: every package the change touches gets at most a patch.

## Breaking changes

-   **Mark a breaking change with `!` in the PR title** (`feat(Project1)!: remove Greeter.Shout`). A `!` on a branch commit is lost in the squash.
-   **A `BREAKING CHANGE:` footer** typed in the commit body when merging also gives a major. Write it with a space: `BREAKING-CHANGE:`, which the Conventional Commits specification allows, is ignored.
-   **A `fix:` or `feat:` that breaks the public API fails the release** before any tag, with `CP0002` or another `CP` error: mark the change breaking, or keep the API.

## Root files

These files count as a change to every package: `Directory.Build.props`, `Directory.Build.targets`, `Directory.Packages.props`, `global.json`, `nuget.config`, `.editorconfig`, `nx.json`. Commit a change to them as `chore:`, `ci:` or `docs:`, unless every package should be released. Files that belong to no package, such as this guide, the README, `docs/`, `.github/`, `tools/` and the `.sln`, release nothing whatever the type. To see which packages a file counts for: `npx nx show projects --affected --files=<file>`.

## Reverts

-   **Revert a released change with a `fix(<Project>): revert <subject>` commit**, whose body says why and does not contain "This reverts commit". Consumers then get a new version without the change.
-   **`git revert`'s default message releases nothing**: its `revert` type gives no bump. Use it only for a change not released yet, and know that the reverted commit still counts: a `fix` and its `git revert`, both unreleased, still give a patch.

## Dependency updates

-   **Dependency bumps are `chore:`** and release nothing; the new version ships with the next release. Dependabot titles its NuGet pull requests `chore: Bump <package> from <old> to <new>`: merge them as they are.
-   **When consumers need the new version now** (a security fix), retitle the pull request to a plain `fix: bump <package> to <version>` before merging. It patches every package: `Directory.Packages.props` counts for every package, and a scope does not narrow it.
-   **Do not comment `@dependabot recreate` on a pull request whose title you edited**: it overwrites the edit. `@dependabot rebase` does nothing on a pull request already up to date.
-   **Test-only packages** (the test framework) keep their versions in the test folder's `Directory.Packages.props` (`packages/project1/test/Directory.Packages.props`), not in the root one, so that their updates release nothing.
-   **GitHub Actions bumps** (`fix(deps):`) release nothing: `.github/` belongs to no package.

## Adding a package

1. **Name the Nx project like its `.csproj` file** (`Project5` for `Project5.csproj`), and check it with `npx nx show projects`. The release tags use the Nx name, and the build reads the version from an environment variable named after the file: if the two differ, the package is packed with the wrong version.
2. **Use the package ID `ZeDTK.ReleaseLab.<Project>`**, and produce a `.snupkg` next to the `.nupkg`: `Directory.Build.props` sets `IncludeSymbols` and `SymbolPackageFormat=snupkg` for every project, so do not turn them off. Without it, the release fails before any tag with `missing: ZeDTK.ReleaseLab.<Project>.<version>.snupkg`.
3. **Add it to `DotnetMonorepoReleaseLab.sln`**, which the workflows build. `dotnet sln add` may print `Project ... added to the solution` and leave the file unchanged (`Solution folder 'packages' already contains a project with the filename ...`): check with `dotnet sln list`, and edit the `.sln` by hand if needed.
4. **Open the pull request** (for example `feat(Project5): add Project5`). Its check computes the new package at 1.0.0 and releases nothing for it; its summary gives the two commands below. **Right after merging, push the baseline tag** on the merge commit, the commit that added the package:

    ```bash
    git fetch origin && git tag -a Project5@v1.0.0 -m "Baseline 1.0.0" "$(git rev-list --reverse origin/main -- packages/project5/src | head -n 1)" && git push origin Project5@v1.0.0
    ```

    Until the tag exists, every release run fails at "Check that every package has a baseline tag", which names the tag and the commit. The tag cannot be moved or deleted afterwards: check the commit before pushing.

5. **Publish the baseline package** (this needs write access):

    ```bash
    gh workflow run release.yml -f dry-run=false -f publish-tags="Project5@v1.0.0"
    ```

    A package that is not released in a run keeps its latest tag's version, and a dependent released in that run declares that version: if it is not on the feed, consumers cannot restore the dependent. The package's next release is also checked for API compatibility against it: the next `fix(Project5):` gives 1.0.1, validated against 1.0.0.

## Publishing from a fork

To publish your own build of the packages, from your fork, use [fork-snapshot.yml](.github/workflows/fork-snapshot.yml). The `ZeDTK.ReleaseLab.` IDs belong to this repository's NuGet account, and its trusted publishing policy refuses forks: your packages go to your own feed, under your own package ID prefix, through your own policy. Nothing here changes how this repository publishes: its jobs never run in it, whatever its variables.

**What a run publishes.** Every package, as a pre-release `<version>-fork-<owner>.<run number>`, for example `Contoso.ReleaseLab.Project4 1.1.5-fork-contoso.3`:

-   `<version>` is what a stable release of the commit would give the package: its next version if the commits since its latest tag change it, otherwise that tag's version.
-   `<owner>` is your account name, lowercased, with every character outside `[a-z0-9]` replaced by `-`.
-   The run number is the workflow's own, in your fork. A re-run keeps it.
-   Each package declares its dependencies at the versions of the same run, so a pinned package brings consistent dependencies.
-   No tag, no GitHub release, and no package validation: your IDs have no earlier version to validate against.

**Versions only increase if your fork's history does.** The run number makes every version new, but a later snapshot sorts above an earlier one only if `<version>` did not go down. It goes down after a reset or a force-push to an older base, or a run from a branch behind the previous one. Consumers should pin an exact version.

**Setting it up:**

1. **Fork the repository**, then enable its workflows (the fork's Actions tab: "I understand my workflows, go ahead and enable them").
2. **An account on the feed.** Try it on the NuGet test gallery, int.nugettest.org, first. On nuget.org, you can ask for your prefix to be reserved ([ID prefix reservation](https://learn.microsoft.com/en-us/nuget/nuget-org/id-prefix-reservation)).
3. **A trusted publishing policy** on that gallery (account → Trusted Publishing → Create): repository owner your account, repository your fork's name, workflow file **`fork-snapshot.yml`**, environment empty, package glob `<your prefix>*`, "Push new packages and package versions". The glob limits the key: a key from such a policy was refused (403) when it pushed an ID outside it, even one owned by the same NuGet account.
4. **Five repository variables in your fork** (`gh variable set <name> -R <you>/<repo> -b "<value>"`). Outside this repository, the workflow reads only these:

    | Variable | Test gallery | nuget.org |
    | --- | --- | --- |
    | `FORK_PACKAGE_PREFIX` | your prefix, ending with a dot (`Contoso.ReleaseLab.`), not `ZeDTK.ReleaseLab.` | the same |
    | `FORK_NUGET_SOURCE` | `https://apiint.nugettest.org/v3/index.json` | `https://api.nuget.org/v3/index.json` |
    | `FORK_NUGET_USER` | your profile name on the gallery: the policy's creator | the same |
    | `FORK_NUGET_TOKEN_SERVICE_URL` | `https://int.nugettest.org/api/v2/token` | `https://www.nuget.org/api/v2/token` |
    | `FORK_NUGET_AUDIENCE` | `https://int.nugettest.org` | `https://www.nuget.org` |

5. **Run it**: `gh workflow run fork-snapshot.yml -R <you>/<repo>` is a dry run: it builds, tests and packs, checks the packages, and lists each with its version and dependencies in the `publish` job's summary. Then `gh workflow run fork-snapshot.yml -R <you>/<repo> -f dry-run=false` publishes. Add `--ref <branch>` to publish another branch. If the push fails, "Re-run failed jobs" pushes the same versions and skips those already on the feed.

> [!WARNING]
> **nuget.org keeps every version.** A pushed version cannot be deleted, only unlisted, and stays restorable by its exact version. Every real run pushes every package. Try it on the test gallery first.

-   **Do not run `release.yml` in your fork.** It would create tags and GitHub releases in your fork, then fail at the NuGet login: this repository's policy refuses forks.
-   **"Sync fork" updates branches, not tags.** Until you fetch them (`git fetch upstream --tags && git push origin --tags`), your snapshots' `<version>` comes from older tags. Nothing breaks: only the base version lags.
-   **Consumers** map your prefix to your feed in their `nuget.config` (`<packageSource key="..."><package pattern="Contoso.ReleaseLab.*" /></packageSource>`, as this repository's [nuget.config](nuget.config) does), and add the package with `--version <snapshot>`: without it, NuGet ignores pre-releases.
