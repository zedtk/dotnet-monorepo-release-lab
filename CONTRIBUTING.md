# Contributing

Each package in `packages/` takes its version from git tags and commit messages. Nobody edits a version, and no file holds one. Pull requests are squash-merged, so the PR title becomes the commit on `main`. That commit decides which packages are released, and with which bump.

## Pull request titles

Write the PR title as a [Conventional Commit](https://www.conventionalcommits.org/): `<type>(<scope>): <subject>`. The squash merge puts the title plus ` (#<number>)` on `main`. The messages of the branch's commits never reach `main`.

| Title | Bump of the packages it touches |
| --- | --- |
| `fix:` | patch |
| `feat:` | minor |
| `!` after the type or scope, or a `BREAKING CHANGE:` footer | major |
| `docs:`, `chore:`, `ci:`, `test:`, `perf:`, `refactor:` | none |

A package takes the highest bump among its commits since its last release, and only once: three `fix:` commits give one patch. The packages that depend on it are released with it. The pull request check shows what merging the PR would release. It warns when the title is not a Conventional Commit, or when a scope is not a package name.

## Scopes

-   **Use the exact Nx project name as the scope.** It is the `.csproj` file name, case included: `fix(Project1):`. Separate several names with commas: `fix(Project1,Project2):`.
-   **Without a scope**, every package the change touches takes the full bump, dependents included.
-   **With a scope**, the named packages take the full bump. The other packages that the change touches get a patch, dependents included.
-   **Any other scope** (`project1`, `core`, `deps`) names no package. Every package that the change touches gets at most a patch.

List the project names with `npx nx show projects`.

## Breaking changes

-   **Mark a breaking change with `!` in the PR title**: `feat(Project1)!: remove Greeter.Shout`. A `!` on a branch commit is lost in the squash.
-   **Or type a `BREAKING CHANGE:` footer in the commit body when merging.** Write it with a space. `BREAKING-CHANGE:` is ignored ([behavior 3](docs/behaviors/03-commit-messages-decide-the-bump.md)).
-   **Mark the change breaking, or keep the API.** A `fix:` or `feat:` that breaks the public API fails the release before any tag, with `CP0002` or another `CP` error.

## Root files

**Commit changes to root files as `chore:`, `ci:` or `docs:`, unless every package should be released.** These files count as a change to every package: `Directory.Build.props`, `Directory.Build.targets`, `global.json`, `nuget.config`, `.editorconfig`, `nx.json`, `package-lock.json`.

Files that belong to no package release nothing, whatever the type: this guide, the README, `docs/`, `.github/`, `tools/`, `package.json` and the `.sln`. To see which packages a file counts for: `npx nx show projects --affected --files=<file>`.

## Reviews

**A PR that changes the release machinery waits for an approval from the `release-maintainers` team.** The release machinery is the root files above, except `.editorconfig`, plus `.github/`, `tools/` and `package.json`. Your own approval doesn't count.

Every other PR merges once `check` passes. Dependabot's NuGet security PRs wait for the team too, and so do its build-tool bumps (they edit `Directory.Build.props`), GitHub Actions, SDK and npm bumps.

## Reverts

-   **Revert a released change with `fix(<Project>): revert <subject>`.** Say why in the body, without "This reverts commit". Consumers then get a new version without the change.
-   **Use `git revert`'s default message only for a change not released yet.** Its `revert` type gives no bump. But the reverted commit still counts: an unreleased `fix` and its `git revert` still give a patch.

## Dependency updates

-   **Keep the titles of Dependabot's version bumps.** The NuGet build tools (Roslynator, TUnit), the SDK and npm get `chore: Bump <package> from <old> to <new>`. They release nothing, and the new version ships with the next release.
-   **GitHub Actions bumps get `fix(deps):`, and still release nothing**, because `.github/` belongs to no package. Merge them with their title unchanged.
-   **Merge npm bumps as `chore:`.** `package-lock.json` counts for every package, so a `fix:` npm bump would patch them all.
-   **`nx` and `@nx/dotnet` come in one PR.** Update a new Nx major by hand, after reading its migration notes.
-   **Write a runtime dependency's version in the `.csproj` of each package that uses it**: `<PackageReference Include="X" Version="1.2.3" />`. A bump then changes only those project files, so it releases only those packages and their dependents. There is no central package management.
-   **Use one version of a package in each project, and in the projects that reference each other.** The PR check runs `tools/check-package-versions.js`. It fails when a package has two versions in one project, or in projects joined by `ProjectReference` items, even through other projects. It also fails when a `.csproj` and `Directory.Build.props` give a package different versions. Projects that can't reach each other may differ, because Dependabot opens a security PR for one project at a time. NuGet's own `NU1605` catches a downgrade along a chain of non-private references, and the script covers the private ones too.
-   **Reference a runtime dependency directly only in the lowest package of a `ProjectReference` chain that needs it.** The packages above it get the dependency through that reference. Otherwise a Dependabot security PR bumps one of them, and the check fails on the chain until you bump the other by hand.
-   **The check also fails on a `PackageReference` in a root `.props` or `.targets` file** that has neither `PrivateAssets="all"` nor a condition limiting it to test projects. And it packs every package, and fails when a `.nuspec` depends on anything but its project's own references.
-   **Build-only tools go in `Directory.Build.props` with `PrivateAssets="all"`.** A tool that changes the compiled output, such as a source generator or an IL weaver, gets `fix:` bumps, not `chore:`. The test packages (TUnit) are there too, under a condition limiting them to test projects. `Directory.Build.props` counts for every package, so a `chore:` bump of a tool releases nothing, and a `fix:` bump releases all of them.
-   **The packages' runtime dependencies get only security PRs.** So the versions that the packages require stay low. Bump a runtime dependency by hand, in a `chore:` PR.
-   **Retitle every security PR.** Dependabot titles them `Bump <package> from <old> to <new>`, with no type. Retitle it `chore:` to ship it with the next release, or `fix:` to ship it now.
    -   A `fix:` that changes `Directory.Build.props`, a root file, patches every package.
    -   A `fix:` that changes a single project's `.csproj` patches that package and its dependents.
    -   A scope doesn't narrow either case.
-   **Before merging a security PR, check its effect on the `.nuspec`.** For a vulnerable transitive package, Dependabot may add a direct `PackageReference` to a published package. That adds a dependency for the package's consumers. Prefer the PR that updates the parent package. Dependabot closes the other PR once the alert is fixed.

    To compare, pack the package on `main` and on the PR's branch. Then read the `.nuspec` inside each `.nupkg`:

    ```bash
    dotnet pack packages/<project>/src -c Release -o out
    ```

-   **The PR check fails on a package with a high or critical advisory** (`NU1903`, `NU1904`). It also fails when it can't download the vulnerability data (`NU1900`). It runs every Monday on `main` too, and there it fails on a low or moderate advisory as well (`NU1901`, `NU1902`). Update the package, or merge Dependabot's security PR.
-   **Look at the open Dependabot alerts regularly, like the audit log.** For a package that several projects use directly, Dependabot opens one security PR, for one project. The other projects' alerts stay open with no PR. A low or moderate advisory fails no PR check, and only the Monday run reports it. Update the other projects by hand, in a `chore:` PR.
-   **Accept an advisory with no fixed version with a `NuGetAuditSuppress` item in `Directory.Build.props`.** Microsoft's docs: "You can exclude advisories by adding a new NuGetAuditSuppress MSBuild item for each advisory. Define a NuGetAuditSuppress item with the Include= metadata set to the advisory URL you wish to suppress." They also warn that it "would completely suppress the advisories, even for packages that share the advisory that may not be part of your project", and that "NuGetAuditSuppress should be considered a last resort for managing advisories."
    -   **Write the advisory URL and a dated comment saying why** next to the item. Say what you analysed, and when to look again.
    -   **Make it a reviewed PR.** `Directory.Build.props` is an owned path, and it counts for every package: use `chore:`.
    -   **Dismiss the Dependabot alert too.** The item changes only NuGet Audit, not the alert.

    ```xml
    <!-- 2026-12-19: GHSA-xxxx-xxxx-xxxx, Package 1.2.3 (moderate), no fixed version yet. We only call the safe API. Look again by 2027-03-01. -->
    <ItemGroup>
        <NuGetAuditSuppress Include="https://github.com/advisories/GHSA-xxxx-xxxx-xxxx" />
    </ItemGroup>
    ```
-   **Don't comment `@dependabot recreate` on a PR whose title you edited.** It rebuilds the PR within minutes, and overwrites your title. `@dependabot rebase` may go unanswered. It does nothing on a PR that is already up to date.

## Adding a package

1. **Name the Nx project like its `.csproj` file**: `Project5` for `Project5.csproj`. Release tags use the Nx name, and the build reads the version from a variable named after the file. A mismatch gives the wrong version. Check the [project list](#scopes).
2. **Use the package ID `ZeDTK.ReleaseLab.<Project>`, and keep the `.snupkg`.** `Directory.Build.props` sets `IncludeSymbols` and `SymbolPackageFormat=snupkg` for every project. Without a `.snupkg`, the release fails before any tag.
3. **Add the project to `DotnetMonorepoReleaseLab.sln`**, which the workflows build. `dotnet sln add` can report success and leave the file unchanged. Check the list with `dotnet sln list`, and edit the `.sln` by hand if needed.
4. **Open the pull request**, such as `feat(Project5): add Project5`. Its check computes 1.0.0 for the new package, and plans no release. Its summary gives the commands below. **Right after merging, push the baseline tag** on the package's first commit. Check that commit first: the tag cannot be moved or deleted. Until the tag exists, every release run fails, and names the tag and the commit ([behavior 6](docs/behaviors/06-adding-a-package.md)).

    ```bash
    git fetch origin && git tag -a Project5@v1.0.0 -m "Baseline 1.0.0" "$(git rev-list --reverse origin/main -- packages/project5/src | head -n 1)" && git push origin Project5@v1.0.0
    ```

5. **Publish the baseline with a publish-only run.** This needs write access. Until the new package's next release, any dependent released meanwhile requires 1.0.0. So consumers need 1.0.0 on the feed. The package's next release is validated against it.

    ```bash
    gh workflow run release.yml -f dry-run=false -f publish-tags="Project5@v1.0.0"
    ```

## Publishing from a fork

To publish your own build from a fork, follow [docs/publishing-from-a-fork.md](docs/publishing-from-a-fork.md).