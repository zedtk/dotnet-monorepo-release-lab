# Contributing

Each package in `packages/` takes its version from git tags and commit messages; no file holds one. Pull requests are squash-merged, so the PR title becomes the commit on `main`, which decides which packages are released, with which bump.

## Pull request titles

Write the PR title as a [Conventional Commit](https://www.conventionalcommits.org/): `<type>(<scope>): <subject>`. The squash merge puts the title plus ` (#<number>)` on `main`; the messages of the branch's commits never reach it.

| Title | Bump of the packages it touches |
| --- | --- |
| `fix:` | patch |
| `feat:` | minor |
| `!` after the type or scope, or a `BREAKING CHANGE:` footer | major |
| `docs:`, `chore:`, `ci:`, `test:`, `perf:`, `refactor:` | none |

A package takes the highest bump among its commits since its last release, once: three `fix:` commits give one patch. The packages that depend on it are released with it. The PR check shows what merging would release, and warns about a title that is not a Conventional Commit or a scope that is not a package name.

## Scopes

-   **Use the exact Nx project name as the scope**: the `.csproj` file name, case included, such as `fix(Project1):`. Separate several names with commas: `fix(Project1,Project2):`.
-   **Without a scope**, every package the change touches takes the full bump, dependents included.
-   **With a scope**, the named packages take the full bump, and the other packages the change touches, dependents included, get a patch.
-   **Any other scope** (`project1`, `core`, `deps`) names no package: every package the change touches gets at most a patch.

List the project names with `npx nx show projects`.

## Breaking changes

-   **Mark a breaking change with `!` in the PR title**: `feat(Project1)!: remove Greeter.Shout`. A `!` on a branch commit is lost in the squash.
-   **Or type a `BREAKING CHANGE:` footer in the commit body when merging**, with a space: `BREAKING-CHANGE:` is ignored ([behavior 3](docs/behaviors/03-commit-messages-decide-the-bump.md)).
-   **Mark the change breaking, or keep the API.** A `fix:` or `feat:` that breaks the public API fails the release before any tag, with `CP0002` or another `CP` error.

## Root files

**Commit changes to root files as `chore:`, `ci:` or `docs:`, unless every package should be released.** These files count as a change to every package: `Directory.Build.props`, `Directory.Build.targets`, `Directory.Packages.props`, `global.json`, `nuget.config`, `.editorconfig`, `nx.json`, `package-lock.json`.

Files that belong to no package release nothing, whatever the type: this guide, the README, `docs/`, `.github/`, `tools/`, `package.json` and the `.sln`. To see which packages a file counts for: `npx nx show projects --affected --files=<file>`.

## Reviews

**A PR that changes the release machinery waits for an approval from the `release-maintainers` team**: the root files above except `.editorconfig`, plus `.github/`, `tools/` and `package.json`. Your own approval doesn't count. Every other PR merges once `check` passes. Dependabot's NuGet security PRs and its GitHub Actions, SDK and npm bumps wait too; its bumps in the test folders don't.

## Reverts

-   **Revert a released change with `fix(<Project>): revert <subject>`**, saying why in the body, without "This reverts commit". Consumers then get a new version without the change.
-   **Use `git revert`'s default message only for a change not released yet.** Its `revert` type gives no bump, but the reverted commit still counts: an unreleased `fix` and its `git revert` still give a patch.

## Dependency updates

-   **Keep Dependabot's titles on version bumps**: `chore: Bump <package> from <old> to <new>` for NuGet test packages, the SDK and npm, and `fix(deps):` for GitHub Actions. They release nothing: the new version ships with the next release, and `.github/` belongs to no package. A `fix:` npm bump would patch every package, since `package-lock.json` counts for all of them.
-   **`nx` and `@nx/dotnet` come in one PR.** Update a new Nx major by hand, after reading its migration notes.
-   **Keep test-only package versions in the test folder's `Directory.Packages.props`**, such as `packages/project1/test/Directory.Packages.props`, so their updates release nothing.
-   **The packages' runtime dependencies get only security PRs**, so the versions the packages require stay low. Bump a runtime dependency, or an analyzer, by hand in a `chore:` PR.
-   **Retitle every security PR**, which Dependabot titles `Bump <package> from <old> to <new>`, with no type: `chore:` ships it with the next release, `fix:` ships it now. A `fix:` that changes `Directory.Packages.props`, a root file, patches every package; one that changes a single project's `.csproj` patches that package and its dependents. A scope narrows neither.
-   **Before merging a security PR, check its effect on the `.nuspec`.** For a vulnerable transitive package, Dependabot may add a direct `PackageReference` to a published package, a new dependency for its consumers. Prefer the PR that updates the parent package; Dependabot closes the other once the alert is fixed. To compare, run `dotnet pack packages/<project>/src -c Release -o out` on `main` and on the PR's branch, and read the `.nuspec` in each `.nupkg`.
-   **The PR check fails on a high or critical advisory** (`NU1903`, `NU1904`), or when it can't download the vulnerability data (`NU1900`), and runs every Monday on `main` too. Update the package, or merge Dependabot's security PR.
-   **Don't comment `@dependabot recreate` on a PR whose title you edited**: it rebuilds the PR within minutes and overwrites the title. `@dependabot rebase` may go unanswered, and does nothing on a PR already up to date.

## Adding a package

1. **Name the Nx project like its `.csproj` file**: `Project5` for `Project5.csproj`. Release tags use the Nx name and the build reads the version by the file name, so a mismatch gives the wrong version. Check the [project list](#scopes).
2. **Use the package ID `ZeDTK.ReleaseLab.<Project>`, and keep the `.snupkg`.** `Directory.Build.props` sets `IncludeSymbols` and `SymbolPackageFormat=snupkg` for every project; without a `.snupkg`, the release fails before any tag.
3. **Add the project to `DotnetMonorepoReleaseLab.sln`**, which the workflows build. `dotnet sln add` can report success and leave the file unchanged: check `dotnet sln list`, and edit the `.sln` by hand if needed.
4. **Open the pull request**, such as `feat(Project5): add Project5`. Its check computes 1.0.0 for the new package, plans no release, and its summary gives the commands below. **Right after merging, push the baseline tag** on the package's first commit. Check that commit first: the tag cannot be moved or deleted. Until it exists, every release run fails, naming the tag and the commit ([behavior 6](docs/behaviors/06-adding-a-package.md)).

    ```bash
    git fetch origin && git tag -a Project5@v1.0.0 -m "Baseline 1.0.0" "$(git rev-list --reverse origin/main -- packages/project5/src | head -n 1)" && git push origin Project5@v1.0.0
    ```

5. **Publish the baseline with a publish-only run**, which needs write access. Until the new package's next release, any dependent released meanwhile requires 1.0.0, so consumers need it on the feed. The package's next release is validated against it.

    ```bash
    gh workflow run release.yml -f dry-run=false -f publish-tags="Project5@v1.0.0"
    ```

## Publishing from a fork

To publish your own build from a fork, follow [docs/publishing-from-a-fork.md](docs/publishing-from-a-fork.md).