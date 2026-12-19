# Adopting and maintaining the release workflow

This page is for whoever sets up or maintains this workflow. Contributors only need [CONTRIBUTING.md][contrib]. The [behavior pages](behaviors/) explain each part, and the [glossary](../README.md#glossary) defines the words.

## Organization prerequisites

The repository's owner should be an organization. An organization admin sets it up before the [repository settings](#repository-settings).

-   **Require two-factor authentication for everyone**, under organization settings → Authentication security. GitHub then removes members without it. The first command below prints `true`.
-   **Keep the organization's Actions policy from overriding the repository's.** The second command needs an organization admin's token, or one with the `admin:org` scope.
-   **Create a team with the maintainers, and give it write access to the repository.** The `main` ruleset requires its approval on the release machinery ([10][b10]). The third command prints the team's id, for [main.json][rsm].

```bash
gh api orgs/<org> --jq .two_factor_requirement_enabled
gh api orgs/<org>/actions/permissions
gh api orgs/<org>/teams/<slug> --jq .id
```

`enabled_repositories` must include the repository. `allowed_actions` should be `all`, so that the repository's own list of allowed actions applies. A stricter organization list must allow GitHub-owned actions and `NuGet/login@*`. Organization rules on pinning, read-only permissions or PR approvals aren't needed: the repository settings below set all three.

## Repository settings

These settings live outside git, so copying the files doesn't bring them. Set the values below on a new repository, or check an existing repository against them.

| Setting | Value | See |
| --- | --- | --- |
| Ruleset on `main` | pull request, squash only¹, 0 approvals, but 1 from the maintainers team on the release machinery⁸; `check` required, up to date; no force push or deletion | [7][b7], [10][b10] |
| Ruleset on release tags | `refs/tags/*@v*`: no update or deletion; creation open² | [10][b10] |
| Merge methods | squash only¹; message "Pull request title", blank body | [3][b3], [7][b7] |
| Delete head branches | on, Dependabot's too | [10][b10] |
| Immutable releases | on | [10][b10] |
| Actions permissions | SHA pinning; GitHub-owned, owner's and `NuGet/login@*` only³ | [10][b10] |
| Workflow permissions | `read`; Actions cannot create or approve PRs⁴ | [10][b10] |
| Environments | none⁵ | [10][b10] |
| Secrets | none: OIDC and `GITHUB_TOKEN` only | [5][b5] |
| Policy | set in the feed's UI⁶ | [10][b10] |
| Dependabot | updates from `.github/dependabot.yml`⁷; alerts and security updates on; automatic dependency submission on | [8][b8] |

1. Squash only is for a new repository. The lab also allows merge commits, to compare them with squash merges.
2. If the ruleset restricted tag creation, the `GITHUB_TOKEN` could no longer push the release tags.
3. Set these at repository level, once every workflow is pinned. The same policy at organization level would block every repository whose workflows aren't pinned yet.
4. Every workflow sets its own `permissions:`, so dry runs and the PR check still pass with the read-only default.
5. With no environment, no release waits for an approval, and betas publish from any branch. Make that choice again for your repository ([Residual risks](#residual-risks)).
6. Create the policy under Account → Trusted Publishing → Create, on int.nugettest.org, then on nuget.org. Set `NuGet/login`'s `user` to the profile name of the account that created the policy.

    Enter owner `<owner>`, repository `<repo>`, workflow `release.yml`, an **empty** environment, and the glob `<Prefix>*` (your package ID prefix) with "Push new packages and package versions".

7. Dependabot reads the file once it is on the default branch. Every entry uses `prefix: chore`, except the `github-actions` entry, which uses `prefix: fix`. Every entry waits 7 days after a release before proposing it (`cooldown`). The cooldown applies to version updates only.

    There is one `nuget` entry, for `/`. Its `allow` limits the version updates to the build tools (`Roslynator*`, `TUnit*`), and its `groups` make one PR for each family. Their versions are in `Directory.Build.props`, an owned path, so their PRs wait for the team. Two entries of one ecosystem must not cover the same directory. The `npm` entry groups `nx` and `@nx/dotnet`, and ignores their majors. You update a new Nx major by hand ([8][b8]).

    **Choose how the packages' runtime dependencies are updated.** Each one is written in the `.csproj` of every package that uses it, and no central package management holds the versions. The choice is between version updates and security updates only. The lab chose security updates only: the entry's `allow` lists the build tools, so a runtime dependency gets no version PR.

    Each version update raises the minimum version that your packages require at their next release. Your consumers then have to take that version too. Security updates only keep those minimum versions low. The trade-off: fixes that aren't security fixes arrive only when you bump by hand.

    Security updates need the Dependabot alerts. Static analysis reads `.csproj`, `.vbproj`, `.nuspec`, `.vcxproj`, `.fsproj` and `packages.config` files, so it shows the direct runtime dependencies with their versions. It doesn't read `Directory.Build.props` or the transitive packages. For those, you need **automatic dependency submission**. Turn it on under Settings → Advanced Security → Dependency graph. The repository API can't turn it on. It runs on every branch push, with a write token ([residual risks](residual-risks.md#4-the-build-can-tamper-with-its-packages-and-create-tags-and-releases), item 4 H). Security PRs don't get the entry's settings, so you retitle them ([CONTRIBUTING][contrib], "Dependency updates"). For a package that several projects use directly, Dependabot opens one security PR, for one project: update the others by hand.
8. `required_reviewers` in [main.json][rsm] names the team, the paths of the release machinery and 1 approval. Its `file_patterns` are the only list of those paths. It requests the team by itself, so no `CODEOWNERS` file is needed ([10][b10]). [main.json][rsm] has no bypass. Behavior [10][b10] says when to add one.

**Apply the settings with these commands**, using an admin token. In the rulesets, [main.json][rsm] and [tags.json][rst], `integration_id: 15368` is the GitHub Actions app.

```bash
r=repos/<owner>/<repo>
gh api -X POST $r/rulesets --input tools/rulesets/main.json
gh api -X POST $r/rulesets --input tools/rulesets/tags.json
gh api -X PATCH $r -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false \
  -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=BLANK -F delete_branch_on_merge=true
gh api -X PUT $r/immutable-releases && gh api $r/immutable-releases  # {"enabled":true}
gh api -X PUT $r/actions/permissions -F enabled=true -f allowed_actions=selected -F sha_pinning_required=true
echo '{"github_owned_allowed":true,"verified_allowed":false,"patterns_allowed":["NuGet/login@*"]}' \
  | gh api -X PUT $r/actions/permissions/selected-actions --input -
gh api -X PUT $r/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false
gh api -X PUT $r/vulnerability-alerts
gh api -X PUT $r/automated-security-fixes && gh api $r/automated-security-fixes  # {"enabled":true,...}
# Automatic dependency submission has no repository API: turn it on in Settings → Advanced Security → Dependency graph.
gh api $r/environments; gh api $r/actions/secrets  # total_count: 0 for both
```

## Applying to another repository

**Rehearse with the PR check and dry runs, then go live on nuget.org directly.** Immutable releases and the tag ruleset make release tags permanent. nuget.org can only unlist a version, never delete it. So real releases on the test gallery would leave permanent release tags for versions that exist only there.

**Go live once the code at the baseline commit is worth its versions.** The first push to nuget.org publishes the baselines (step 12). They are stable versions, such as `1.0.0`, that stay for good. The release after the baselines is a beta (step 13). Until the code is ready, use the [alternative](#alternative-real-releases-on-the-test-gallery-first).

1. **Meet the prerequisites, and request the package ID prefix now**, by mail to account@nuget.org ([ID prefix reservation](https://learn.microsoft.com/en-us/nuget/nuget-org/id-prefix-reservation)). The NuGet team reviews each request. Once reserved, the prefix stops anyone else from pushing new IDs that start with it.
    -   A repository in an organization that meets the [prerequisites](#organization-prerequisites).
    -   A nuget.org account whose organization has a confirmed email. Otherwise the login fails with HTTP 400.
    -   Node.js 26, and the .NET SDK of step 8.
2. **Copy the files, then regenerate `package-lock.json`.**

    ```bash
    npm install
    ```

    -   [package.json][pkg] pins `nx` and `@nx/dotnet` to the same version, and adds `semver`.
    -   [nx.json][nx]: `plugins: ["@nx/dotnet"]` makes each `.csproj` a project, and each `ProjectReference` a dependency. Set `defaultBase` to your default branch. Keep `release` whole: the behavior pages explain its keys.
    -   [tag-only-version-actions.js][va]: Nx's default version actions need a `package.json`. These version actions read and write no file. Keep the file out of any folder named `release`, which the Visual Studio `.gitignore` ignores.
    -   [versions.js][vj] computes the planned versions, the versions from tags and the validation baselines. It also waits for the baselines on the feed, and runs the feed audit.
    -   The workflows [release.yml][rel], [pr.yml][pr] and [feed-audit.yml][fa]. Keep `fetch-depth: 0`, since Nx reads the history and the tags. Keep `id-token: write` on `publish` only ([10][b10]).
    -   Keep `contents: write` on `release`, which pushes the tags and creates the GitHub releases. Keep its step "Configure git identity" too: annotated tags need an author, and the runner has none.
    -   Optional, for forks: [fork-snapshot.yml][fs], [Directory.Build.targets][dbt], [publishing-from-a-fork.md][fork]. These files need no setting in your repository. If you leave them out, remove `CONTRIBUTING.md`'s last section.
    -   [.github/dependabot.yml][dep], as in footnote 7 of the settings.
    -   [Directory.Build.props][dbp]: `LabTagVersion` reads `LAB_VERSION_<Project>` into `Version` and `PackageReleaseNotes`. `LabBaselineVersion` reads `LAB_BASELINE_<Project>` into package validation ([11][b11]). The file also sets `ContinuousIntegrationBuild` on GitHub Actions. It configures NuGet Audit too: `NU1900`, `NU1903` and `NU1904` become errors when `pr.yml` sets `LAB_NUGET_AUDIT_ERRORS`, and `NU1901` and `NU1902` as well on the weekly and manual runs (`LAB_NUGET_AUDIT_STRICT`) ([8][b8]). It holds the build-only tools: the analyzers with `PrivateAssets="all"`, and the test packages under a condition limiting them to test projects.
    -   [check-package-versions.js][cpv], run by `pr.yml`: one version of a package in a project and in the projects that reference each other, no unprotected `PackageReference` in a root `.props` or `.targets` file, and no `.nuspec` dependency beyond the project's own references. There is no `Directory.Packages.props` ([8][b8]).
    -   `global.json` pins the exact SDK, with `rollForward: disable`. `nuget.config` maps the prefix to the feed, where package validation finds the baselines. It maps every other package to nuget.org. It also makes nuget.org the only source of vulnerability data (`auditSources`).
3. **Copy and adapt [CONTRIBUTING.md][contrib]**: the prefix, solution file, test folder and project names of its examples. Without it, contributors don't know how their commit messages decide the versions.
4. **Replace the lab's values.**

    | Lab value | Where |
    | --- | --- |
    | `ZeDTK.ReleaseLab.` | each `<PackageId>` (`<Prefix><Project>`), `nuget.config`'s `packageSourceMapping`, `CONTRIBUTING.md`, the policy glob, `release.yml` ("Validate before tagging"; names and ID test of "Check the packages against the released tags") |
    | `zedtk.releaselab.*` | `fork-snapshot.yml`: both "Read the fork's settings" steps, "Check the packages" |
    | `zedtk/dotnet-monorepo-release-lab` | the two job `if:` of `fork-snapshot.yml`, so its jobs never run here |
    | The feed | `NUGET_SOURCE` in `release.yml` and `feed-audit.yml`, and `nuget.config`: `https://api.nuget.org/v3/index.json`¹ |
    | The policy user | `user:` of `NuGet/login` in `release.yml` |
    | The team | its id, `21213236`, in `tools/rulesets/main.json` (`required_reviewers`); its members: your maintainers |
    | Project globs | `release.projects` (`packages/**`, `!**/*.Tests`) in `nx.json`; `git ls-files "packages/**/<Project>.csproj"` in `release.yml` (twice), `fork-snapshot.yml`, `versions.js` (`packageId`) |
    | `DotnetMonorepoReleaseLab.sln` | `release.yml`, `pr.yml`, `fork-snapshot.yml`, `CONTRIBUTING.md` |
    | `main` | `release.yml` (preid, guard, summaries), `pr.yml` (`branches`), `nx.json` (`defaultBase`), `versions.js` (`origin/main` in `audit`) |
    | Owner and URLs | `Directory.Build.props`: `PackageProjectUrl`, `RepositoryUrl`, `PackageReleaseNotes`, `Authors`, `Copyright`. `package.json`: `name`, `author` |
    | MIT license | `LICENSE`, `PackageLicenseExpression`, `package.json`'s `license`² |
    | Names, optional | `LAB_VERSION_`, `LAB_BASELINE_`, `LAB_PACKAGE_ID_PREFIX`, `LAB_NUGET_AUDIT_ERRORS`, `LabTagVersion`, `LabBaselineVersion`³ |

    1. Drop `NuGet/login`'s `token-service-url` and `audience`, which default to nuget.org.
    2. Keep the lab's copyright and license notice with the parts you copy.
    3. Rename them everywhere at once: in `Directory.Build.*`, the workflows and `versions.js`.

    Remove the lab-only inputs of `release.yml` and their steps: `fail-before-push`, `extra-package`, `drop-snupkg`, `wait-before-release`.
5. **Prepare the projects** as in [Adding a package](../CONTRIBUTING.md#adding-a-package). Reference packages with `ProjectReference`, not `PackageReference` ([4][b4]). Remove every stored version ([2][b2]): `<Version>`, `<VersionPrefix>`, the `<PackageVersion>` property, any version file. Keep only step 2's environment-based `<Version>`. Don't use central package management: remove `ManagePackageVersionsCentrally` and `Directory.Packages.props`. Write each runtime dependency's version in the `.csproj` of every package that uses it (`<PackageReference Include="X" Version="1.2.3" />`), and move the build-only tools to `Directory.Build.props` with `PrivateAssets="all"` ([8][b8]).
6. **Push to the default branch, then apply the [settings](#repository-settings), except immutable releases and the tag ruleset.** Those two wait until step 11. With them on, no tag can be deleted or moved, and no deleted release can be recreated.
7. **Go live on nuget.org.** Check that the prefix is reserved, and create the [policy](https://learn.microsoft.com/en-us/nuget/nuget-org/trusted-publishing) there. Turn on the email notification for published packages in nuget.org's **Account settings**, for every maintainer's account ([NuGet.org security](https://learn.microsoft.com/en-us/dotnet/standard/library-guidance/publish-nuget-package#nugetorg-security)).

    If a nuget.org organization owns the packages, one of its administrators turns the notification on in the organization's settings too. Step 14 checks that an email arrives.

8. **Check locally.** Install the SDK with Microsoft's [install script](https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-install-script). The script reads the SDK version from `global.json`, so it follows Dependabot's bumps. Put `~/.dotnet` or `%LocalAppData%\Microsoft\dotnet` first on `PATH`.

    The dry run fails until every project has a release tag (step 9). Without `git fetch --tags`, the dry run misses the tags that the workflow created on GitHub.

    ```bash
    ./dotnet-install.sh --jsonfile global.json  # PowerShell: ./dotnet-install.ps1 -JsonFile global.json
    npm ci && git fetch --tags origin && npx nx release --skip-publish --dry-run
    ```

9. **Push a baseline tag for each package**, with the version already on nuget.org, or `1.0.0` for a new package. Pick a commit worth that version: step 12 publishes its code as is.

    ```bash
    git tag -a <Project>@v<version> -m "Baseline <version>" && git push origin <Project>@v<version>
    ```

10. **Rehearse without writing anything.** Open a first PR titled `fix(<Project>): ...`: its `check` shows what merging it would release. Keep the PR open for step 13.

    Then start a publish-only run for the baseline tags, as a dry run, which is the default. It builds and checks the packages, and uploads them as an artifact that you can download and inspect. It creates and pushes nothing.

    ```bash
    gh workflow run release.yml -f publish-tags="<the tags>"
    ```

    Don't start a normal release dry run before step 12: without the baselines on the feed, it waits 10 minutes for them, then fails ([9][b9]).

11. **Turn on immutable releases and the tag ruleset**, now that the baseline tags are checked.
12. **Publish the baselines that aren't on nuget.org yet**, with all their tags on one commit. A publish-only run pushes with `--skip-duplicate`, so it skips the versions already there.

    **This first push is permanent, and cannot be skipped.** Each package's first release is validated against its baseline ([11][b11]). A dependent released alone declares a dependency on the baseline version ([1][b1]).

    ```bash
    gh workflow run release.yml -f dry-run=false -f publish-tags="<the tags>"
    ```

13. **Release a beta first, from the PR branch.** Read a dry run's planned versions, then start the real run. Consumers get betas only when they ask for them ([12][b12]).

    ```bash
    gh workflow run release.yml --ref <branch>
    gh workflow run release.yml --ref <branch> -f dry-run=false
    ```

14. **Check the result**: the release tags, the GitHub releases (`immutable: true`), the packages and symbols on nuget.org, and the push notification email. Then run the feed audit: it must find a release tag for every version.

    ```bash
    gh workflow run feed-audit.yml
    ```

15. **Release the first stable version.** Merge the PR, and read the versions that a dry run plans. Then release, and check as in step 14.

    ```bash
    gh workflow run release.yml
    gh workflow run release.yml -f dry-run=false
    ```

### Alternative: real releases on the test gallery first

**Use this path while the code isn't worth permanent baselines yet, or to try real releases first.** Set step 4's feed values to `https://apiint.nugettest.org/v3/index.json`, with the lab's `token-service-url` and `audience`. Create an account and a policy on int.nugettest.org. Run steps 9 to 15, skipping step 11. Then, before going live:

1. **Delete every test release and release tag**, baselines included, and prune them in every clone. Otherwise a clone that still has them pushes them back with `git push --tags`. The packages stay on the test gallery, which nothing reads afterwards.

    ```bash
    gh release delete <tag> --cleanup-tag --yes  # a release and its tag
    git push origin --delete <tag>  # a tag without a release
    git fetch --prune --prune-tags origin  # in every clone
    ```

2. **Point step 4's feed values at nuget.org, and do step 7.**
3. **Push fresh baseline tags on the default branch** (step 9), so the first real release counts only later commits.
4. **Turn on immutable releases and the tag ruleset** (step 11), then continue from step 12.

## Rules for maintainers

-   **Merge with squash, with "Pull request title" as the message** ([3][b3], [7][b7]).
-   **Start a release right after another if needed.** It waits up to 10 minutes for its validation baselines to appear on the feed, such as the versions that the previous release just pushed ([9][b9]).
-   **Never delete a GitHub release**: an immutable one can never be recreated ([10][b10]).
-   **Release stable versions only from `main`**. The workflow releases betas from every other branch ([12][b12]).
-   **Keep the policy restricted** to `release.yml` and the prefix glob ([10][b10]).
-   **List the release machinery's paths only in the `required_reviewers` patterns of `main.json`.** Apply `main.json` to the live ruleset after each change ([10][b10]).
-   **Pin every action, in every workflow, to a full SHA with its version as a comment** (`@<sha> # v7.0.1`) ([10][b10]).
-   **Have an admin allow a new third-party action** (`owner/repo@*`) before a PR uses it ([10][b10]).
-   **Let only a minimal job request the publish key**: a job that runs no repository code ([10][b10]).
-   **Keep "Lint the workflows" first in `pr.yml`'s `check`** ([7][b7]).
-   **Bump actionlint by hand**, with [bump-actionlint.sh][bal], in a `ci:` PR ([7][b7]).
-   **Never skip a required check's job with `if:`** ([7][b7]).

```bash
gh api repos/<owner>/<repo>/git/ref/tags/<tag>  # an action tag's commit, to pin it
gh api repos/<owner>/<repo>/git/tags/<sha>  # for an annotated tag: its commit
tools/bump-actionlint.sh [<version>]  # the two values for pr.yml
```

## Residual risks

These risks remain despite the protections of [behavior 10][b10]. [Residual risks for a small team](residual-risks.md) explains each one and what would close it. It also weighs the options for a production repository with two maintainers.

1. [Anyone with write access can get a publish key](residual-risks.md#1-anyone-with-write-access-can-get-a-publish-key).
2. [Anyone with write access can release their own change as stable](residual-risks.md#2-anyone-with-write-access-can-release-their-own-change-as-stable).
3. [A deliberate publish can pass the feed audit](residual-risks.md#3-a-deliberate-publish-can-pass-the-feed-audit).
4. [The build can tamper with its packages, and create tags and releases](residual-risks.md#4-the-build-can-tamper-with-its-packages-and-create-tags-and-releases).
5. [A login failure leaves release tags without packages](residual-risks.md#5-a-login-failure-leaves-release-tags-without-packages).
6. [A compromised action at a newer commit](residual-risks.md#6-a-compromised-action-at-a-newer-commit).
7. [A pushed version cannot be withdrawn](residual-risks.md#7-a-pushed-version-cannot-be-withdrawn).

[contrib]: ../CONTRIBUTING.md
[fork]: publishing-from-a-fork.md
[pkg]: ../package.json
[nx]: ../nx.json
[va]: ../tools/nx-release/tag-only-version-actions.js
[vj]: ../tools/nx-release/versions.js
[cpv]: ../tools/check-package-versions.js
[bal]: ../tools/bump-actionlint.sh
[rsm]: ../tools/rulesets/main.json
[rst]: ../tools/rulesets/tags.json
[rel]: ../.github/workflows/release.yml
[pr]: ../.github/workflows/pr.yml
[fa]: ../.github/workflows/feed-audit.yml
[fs]: ../.github/workflows/fork-snapshot.yml
[dep]: ../.github/dependabot.yml
[dbp]: ../Directory.Build.props
[dbt]: ../Directory.Build.targets
[b1]: behaviors/01-independent-versions.md
[b2]: behaviors/02-no-version-stored-in-files.md
[b3]: behaviors/03-commit-messages-decide-the-bump.md
[b4]: behaviors/04-dependency-cascade.md
[b5]: behaviors/05-safe-experiments.md
[b7]: behaviors/07-pull-request-and-merge-flow.md
[b8]: behaviors/08-reverts-and-dependency-updates.md
[b9]: behaviors/09-failure-handling.md
[b10]: behaviors/10-production-protections.md
[b11]: behaviors/11-package-quality.md
[b12]: behaviors/12-consuming-betas.md
