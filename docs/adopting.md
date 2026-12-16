# Adopting and maintaining the release workflow

For whoever sets up or maintains this workflow. Contributors only need [CONTRIBUTING.md][contrib]. The [behavior pages](behaviors/) explain each part, and the [glossary](../README.md#glossary) the words.

## Organization prerequisites

The owner should be an organization, set up by an admin before the [repository settings](#repository-settings).

-   **Require two-factor authentication for everyone**, under organization settings → Authentication security. Members without it are removed. The first check prints `true`.
-   **Keep the organization's Actions policy from overriding the repository's.** A stricter one takes over. The second check needs an organization admin, or `admin:org`.

```bash
gh api orgs/<org> --jq .two_factor_requirement_enabled
gh api orgs/<org>/actions/permissions
```

`enabled_repositories` must include the repository. `allowed_actions` should be `all`, so the repository's list applies; a stricter one must allow GitHub-owned actions and `NuGet/login@*`. Organization rules on pinning, read-only permissions or PR approvals add nothing.

## Repository settings

They live outside git. Set these lab values on a new repository; check them here.

| Setting | Value | See |
| --- | --- | --- |
| Ruleset on `main` | pull request, squash only¹, 0 approvals; `check` required, up to date; no force push or deletion | [7][b7], [10][b10] |
| Ruleset on release tags | `refs/tags/*@v*`: no update or deletion; creation open² | [10][b10] |
| Merge methods | squash only¹; message "Pull request title", blank body | [3][b3], [7][b7] |
| Delete head branches | on, Dependabot's too | [10][b10] |
| Immutable releases | on | [10][b10] |
| Actions permissions | SHA pinning; GitHub-owned, owner's and `NuGet/login@*` only³ | [10][b10] |
| Workflow permissions | `read`; Actions cannot create or approve PRs⁴ | [10][b10] |
| Environments | none⁵ | [10][b10] |
| Secrets | none: OIDC and `GITHUB_TOKEN` only | [5][b5] |
| Policy | set in the feed's UI⁶ | [10][b10] |
| Dependabot | updates from `.github/dependabot.yml`⁷; alerts on; security updates off | [8][b8] |

1. For a new repository. The lab also allows merge commits (to compare them) and rebase, which `main`'s ruleset refuses.
2. Restricted creation stops `GITHUB_TOKEN` from pushing the tags.
3. Set at repository level once every workflow is pinned. An organization policy would stop repositories not yet pinned.
4. Every workflow sets its own `permissions:`, so dry runs and the PR check still pass.
5. So no approval gate, and betas publish from any branch. The lab chose this. Make the choice again ([Residual risks](#residual-risks)).
6. Account → Trusted Publishing → Create, on int.nugettest.org then nuget.org. Owner `<owner>`, repository `<repo>`, workflow `release.yml`, environment **empty**, glob `<Prefix>*` (your package ID prefix) with "Push new packages and package versions". `NuGet/login`'s `user` is the creator's profile name.
7. Active once on the default branch. `nuget` for `/` and per test folder, and `dotnet-sdk`: `prefix: chore`. `github-actions`: `prefix: fix`. The root entry ignores test-only packages.

**Apply them as below**, with an admin token. In the rulesets, [main.json][rsm] and [tags.json][rst], `integration_id: 15368` is the GitHub Actions app.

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
gh api $r/automated-security-fixes  # security updates: off
gh api $r/environments; gh api $r/actions/secrets  # total_count: 0 for both
```

## Applying to another repository

**Rehearse with the PR check and dry runs, then go live on nuget.org directly.** Immutable releases and the tag ruleset make release tags permanent, and nuget.org only unlists. Test gallery releases would leave tags for versions only there.

**Go live once the code at the baseline commit is worth its versions.** The first push to nuget.org is the baselines (step 12): stable versions, such as `1.0.0`, for good. Until then, use the [alternative](#alternative-real-releases-on-the-test-gallery-first). The next release is a beta (step 13).

1. **Meet the prerequisites, and request the package ID prefix now**, by mail to account@nuget.org ([ID prefix reservation](https://learn.microsoft.com/en-us/nuget/nuget-org/id-prefix-reservation)). The NuGet team reviews each request. A reserved prefix blocks new IDs from anyone else.
    -   A repository in an organization that meets the [prerequisites](#organization-prerequisites).
    -   A nuget.org account whose organization has a confirmed email. Otherwise the login fails with HTTP 400.
    -   Node.js 26, and the .NET SDK of step 8.
2. **Copy the files, then regenerate `package-lock.json`.**

    ```bash
    npm install
    ```

    -   [package.json][pkg]: `nx` and `@nx/dotnet` at one version, and `semver`.
    -   [nx.json][nx]: `plugins: ["@nx/dotnet"]` makes each `.csproj` a project, and each `ProjectReference` a dependency. Set `defaultBase` to your default branch. Keep `release` whole: the behavior pages explain its keys.
    -   [tag-only-version-actions.js][va]: Nx's default version actions need a `package.json`. These read and write no file. Keep them out of any `release` folder, which the Visual Studio `.gitignore` ignores.
    -   [versions.js][vj]: planned versions, versions from tags, validation baselines, feed wait, feed audit.
    -   [release.yml][rel], [pr.yml][pr], [feed-audit.yml][fa]. Keep `fetch-depth: 0`, since Nx reads history and tags, and `id-token: write` on `publish` only ([10][b10]).
    -   Keep `contents: write` on `release`, and "Configure git identity": the tags are annotated, and the runner has no name.
    -   Optional, for forks: [fork-snapshot.yml][fs], [Directory.Build.targets][dbt], [publishing-from-a-fork.md][fork]. They need no setting here. Without them, remove `CONTRIBUTING.md`'s last section.
    -   [.github/dependabot.yml][dep].
    -   [Directory.Build.props][dbp]: `LabTagVersion` reads `LAB_VERSION_<Project>` into `Version` and `PackageReleaseNotes`. `LabBaselineVersion` reads `LAB_BASELINE_<Project>` into package validation ([11][b11]). `ContinuousIntegrationBuild` on GitHub Actions.
    -   `Directory.Packages.props`, and one per test folder for test-only versions ([8][b8]).
    -   `global.json`: the exact SDK, `rollForward: disable`. `nuget.config`: the prefix mapped to the feed, which package validation restores from, the rest to nuget.org.
3. **Copy and adapt [CONTRIBUTING.md][contrib]**: the prefix, solution file, test folder and project names of its examples. Without it, commits decide the versions and nobody knows how.
4. **Replace the lab's values.**

    | Lab value | Where |
    | --- | --- |
    | `ZeDTK.ReleaseLab.` | each `<PackageId>` (`<Prefix><Project>`), `nuget.config`'s `packageSourceMapping`, `CONTRIBUTING.md`, the policy glob, `release.yml` ("Validate before tagging"; names and ID test of "Check the packages against the released tags") |
    | `zedtk.releaselab.*` | `fork-snapshot.yml`: both "Read the fork's settings" steps, "Check the packages" |
    | `zedtk/dotnet-monorepo-release-lab` | the two job `if:` of `fork-snapshot.yml`, so its jobs never run here |
    | The feed | `NUGET_SOURCE` in `release.yml` and `feed-audit.yml`, and `nuget.config`: `https://api.nuget.org/v3/index.json`¹ |
    | The policy user | `user:` of `NuGet/login` in `release.yml` |
    | Project globs | `release.projects` (`packages/**`, `!**/*.Tests`) in `nx.json`; `git ls-files "packages/**/<Project>.csproj"` in `release.yml` (twice), `fork-snapshot.yml`, `versions.js` (`packageId`) |
    | `DotnetMonorepoReleaseLab.sln` | `release.yml`, `pr.yml`, `fork-snapshot.yml`, `CONTRIBUTING.md` |
    | `main` | `release.yml` (preid, guard, summaries), `pr.yml` (`branches`), `nx.json` (`defaultBase`), `versions.js` (`origin/main` in `audit`) |
    | Owner and URLs | `Directory.Build.props`: `PackageProjectUrl`, `RepositoryUrl`, `PackageReleaseNotes`, `Authors`, `Copyright`. `package.json`: `name`, `author` |
    | MIT license | `LICENSE`, `PackageLicenseExpression`, `package.json`'s `license`² |
    | Names, optional | `LAB_VERSION_`, `LAB_BASELINE_`, `LAB_PACKAGE_ID_PREFIX`, `LabTagVersion`, `LabBaselineVersion`³ |

    1. Drop `NuGet/login`'s `token-service-url` and `audience`, which default to nuget.org.
    2. Keep the lab's copyright and license notice with the parts you copy.
    3. All together: `Directory.Build.*`, the workflows, `versions.js`.

    Give Dependabot a `nuget` entry for `/` that ignores the test-only packages, and one per test folder that `allow`s them. Entries of one ecosystem must not overlap in directories ([8][b8]). Remove the lab-only inputs and their steps: `fail-before-push`, `extra-package`, `drop-snupkg`, `wait-before-release`.
5. **Prepare the projects** as in [Adding a package](../CONTRIBUTING.md#adding-a-package). Reference packages with `ProjectReference`, not `PackageReference` ([4][b4]). Remove every stored version ([2][b2]): `<Version>`, `<VersionPrefix>`, the `<PackageVersion>` property (not the Central Package Management item), any version file. Keep only step 2's environment-based `<Version>`.
6. **Push to the default branch, then apply the [settings](#repository-settings), except immutable releases and the tag ruleset.** With those two on, no tag can be deleted or moved, and no deleted release recreated (step 11).
7. **Go live on nuget.org.** Check that the prefix is reserved, and create the [policy](https://learn.microsoft.com/en-us/nuget/nuget-org/trusted-publishing) there. Send push notification emails to the account's owners: step 14 checks one.
8. **Check locally.** Install the SDK with Microsoft's [install script](https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-install-script). It reads `global.json`, following Dependabot's bumps. Put `~/.dotnet` or `%LocalAppData%\Microsoft\dotnet` first on `PATH`. The dry run fails until every project has a tag. Without the fetch, it misses the workflow's tags.

    ```bash
    ./dotnet-install.sh --jsonfile global.json  # PowerShell: ./dotnet-install.ps1 -JsonFile global.json
    npm ci && git fetch --tags origin && npx nx release --skip-publish --dry-run
    ```

9. **Push a baseline tag per package**: the version on nuget.org, or `1.0.0` for a new package. Pick a commit worth that version: step 12 publishes it as is.

    ```bash
    git tag -a <Project>@v<version> -m "Baseline <version>" && git push origin <Project>@v<version>
    ```

10. **Rehearse, writing nothing**: open a first PR titled `fix(<Project>): ...`, and dry-run the baselines' publish-only run. The PR's `check` shows what the merge releases. Keep it for step 13.

    ```bash
    gh workflow run release.yml -f publish-tags="<the tags>"
    ```

    It uploads the packages as an artifact. Hold release dry runs until step 12: they fail after 10 minutes without baselines ([9][b9]).

11. **Turn on immutable releases and the tag ruleset**, now that the baseline tags are checked.
12. **Publish the baselines not yet on nuget.org**, all tags on one commit. `--skip-duplicate` skips the others. **This first push is permanent, and cannot be skipped**: first releases are validated against it ([11][b11]), and dependents released alone declare it ([1][b1]).

    ```bash
    gh workflow run release.yml -f dry-run=false -f publish-tags="<the tags>"
    ```

13. **Release a beta first, from the PR branch.** Read the dry run's versions, then release. Consumers get betas only when they ask ([12][b12]).

    ```bash
    gh workflow run release.yml --ref <branch>
    gh workflow run release.yml --ref <branch> -f dry-run=false
    ```

14. **Check the result**: release tags, GitHub releases (`immutable: true`), packages and symbols on nuget.org, the push notification email. The feed audit must match every version.

    ```bash
    gh workflow run feed-audit.yml
    ```

15. **Release the first stable version.** Merge the PR, read a dry run's versions, release, and check as in step 14.

    ```bash
    gh workflow run release.yml
    gh workflow run release.yml -f dry-run=false
    ```

### Alternative: real releases on the test gallery first

**Use it while the code is not worth permanent baselines, or to run real releases first, like the lab.** Set step 4's feed values to `https://apiint.nugettest.org/v3/index.json`, with the lab's `token-service-url` and `audience`. Create an account and a policy on int.nugettest.org. Run steps 9 to 15, skipping step 11. Then, before going live:

1. **Delete every test release and release tag**, baselines included, and prune them in every clone. Otherwise `git push --tags` brings them back. The packages stay on the test gallery, which nothing reads afterwards.

    ```bash
    gh release delete <tag> --cleanup-tag --yes  # a release and its tag
    git push origin --delete <tag>  # a tag without a release
    git fetch --prune --prune-tags origin  # in every clone
    ```

2. **Point step 4's feed values at nuget.org, and do step 7.**
3. **Push fresh baseline tags on the default branch** (step 9), so the first real release counts only later commits.
4. **Turn on immutable releases and the tag ruleset** (step 11), then continue from step 12.

## Rules for maintainers

Each rule links to the behavior that explains it.

-   **Merge with squash, with "Pull request title" as the message** ([3][b3], [7][b7]).
-   **Let a release follow another**: it waits up to 10 minutes for its validation baselines on the feed ([9][b9]).
-   **Never delete a GitHub release**: an immutable one can never be recreated ([10][b10]).
-   **Release stable versions only from `main`**. Other branches release betas ([12][b12]).
-   **Keep the policy restricted** to `release.yml` and the prefix glob ([10][b10]).
-   **Pin every action, in every workflow, to a full SHA with its version as a comment** (`@<sha> # v7.0.1`) ([10][b10]).
-   **Have an admin allow a new third-party action** (`owner/repo@*`) before a PR uses it ([10][b10]).
-   **Give the publish key to a minimal job only**, which runs no repository code ([10][b10]).
-   **Keep "Lint the workflows" first in `pr.yml`'s `check`** ([7][b7]).
-   **Bump actionlint by hand**, with [bump-actionlint.sh][bal], in a `ci:` PR ([7][b7]).
-   **Never skip a required check's job with `if:`** ([7][b7]).

```bash
gh api repos/<owner>/<repo>/git/ref/tags/<tag>  # an action tag's commit, to pin it
gh api repos/<owner>/<repo>/git/tags/<sha>  # for an annotated tag: its commit
tools/bump-actionlint.sh [<version>]  # the two values for pr.yml
```

## Residual risks

What [behavior 10][b10] leaves open, and what would close it.

| Risk | Why it remains | What would close it |
| --- | --- | --- |
| Anyone with write access can get a publish key | The policy checks only the file name: `release.yml` edited on any branch logs in | An environment for `main` and a protected `next`, required by the policy¹ |
| Anyone with write access can release their own change as stable | With 0 approvals, authors merge alone, then release | 1 approval and code owner review, with 2 maintainers or more² |
| A deliberate publish can pass the feed audit | Tag creation is open, so the publisher can tag `main` too | A GitHub App token as the only tag creator³. Meanwhile, push notification emails |
| The build can tamper with its packages, and create tags and releases | `release` runs build code with `contents: write`, and `publish` trusts it | Build with `contents: read`; tag in a job running no build code |
| A login failure leaves release tags without packages | The login runs after tagging | Nothing: "Re-run failed jobs" finishes it. A login-only job before tagging fails earlier |
| A compromised action at a newer commit | Pinning freezes code, but a bump brings new code. Dependabot's job runs `github/dependabot-action@main` | Review each action bump's diff. Keep the allowed list short |
| A pushed version cannot be withdrawn | The feed keeps every version, and the audit only detects | Unlist it, release the next one |

1. Not tested. The lab restricted an environment to `main`; the policy's environment check comes from NuGet's documentation.
2. A `CODEOWNERS` file owning `.github/`, `tools/nx-release/`, `nx.json`, `package.json`, the root `Directory.*` files, `global.json` and `nuget.config`. Authors cannot approve their own PR. Not tested.
3. With tag creation restricted. Keep the App's key in an environment restricted to `main`: a repository secret can be read on any branch.

[contrib]: ../CONTRIBUTING.md
[fork]: publishing-from-a-fork.md
[pkg]: ../package.json
[nx]: ../nx.json
[va]: ../tools/nx-release/tag-only-version-actions.js
[vj]: ../tools/nx-release/versions.js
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
