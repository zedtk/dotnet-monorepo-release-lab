# Adopting and maintaining the release workflow

For whoever sets up this workflow in a repository, or maintains it: the organization and repository settings, the steps to apply it, the rules that keep it safe, and the risks it leaves open. Contributors only need [CONTRIBUTING.md](../CONTRIBUTING.md); how each behavior works, and the choices it leaves, are in [behaviors/](behaviors/).

## Organization prerequisites

The repository's owner should be an organization, set up by one of its admins before the [repository settings](#repository-settings):

-   **Two-factor authentication required** for every member: organization settings → Authentication security → "Require two-factor authentication for everyone". Members without it are removed from the organization when it is turned on. Check with `gh api orgs/<org> --jq .two_factor_requirement_enabled`. The lab's organization does not require it (`false`).
-   **An Actions policy that does not override the repository's.** The organization's policy comes first: if it allows fewer actions than the repository, or disables Actions for it, the repository's own list and permissions no longer decide. Check with `gh api orgs/<org>/actions/permissions` (an organization admin, or the `admin:org` scope): `enabled_repositories` must include the repository, and `allowed_actions` should be `all`, so that the repository's `selected` list applies; a stricter organization list must at least allow GitHub-owned actions and `NuGet/login@*`. An organization that requires SHA pinning, read-only workflow permissions, or forbids Actions from approving pull requests only enforces what the repository sets anyway.

## Repository settings

Everything below lives outside git: set it on a new repository, and check it on this one. `<owner>/<repo>` is the repository; `PUT` calls need an admin token. `<Prefix>` is the package ID prefix (`ZeDTK.ReleaseLab.` in this lab). Values are this lab's.

| Setting | How to set it | Value | Proven by |
| --- | --- | --- | --- |
| Ruleset on `main` | `gh api -X POST repos/<owner>/<repo>/rulesets --input main.json` (below) | target `~DEFAULT_BRANCH`; rules `deletion`, `non_fast_forward`, `pull_request` (0 approvals, `allowed_merge_methods: ["squash"]` for a new repository; the lab also allows `merge` for B11), `required_status_checks` (`check`, `integration_id: 15368` = GitHub Actions, `strict_required_status_checks_policy: true`) | B19, B26 (PR check) |
| Ruleset on release tags | `gh api -X POST repos/<owner>/<repo>/rulesets --input tags.json` (below) | target `tag`, include `refs/tags/*@v*`; rules `update`, `deletion`; **not** `creation` (`GITHUB_TOKEN` could no longer push the tags) | B19 |
| Squash commit message | `gh api -X PATCH repos/<owner>/<repo> -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=BLANK` | "Pull request title", blank body; squash only for a new repository (the lab also allows merge commits and, outside `main`'s ruleset, rebase) | B12, B11 |
| Delete head branches | `gh api -X PATCH repos/<owner>/<repo> -F delete_branch_on_merge=true` | on: a merged PR's branch is deleted, Dependabot's included | B32 |
| Immutable releases | `gh api -X PUT repos/<owner>/<repo>/immutable-releases`; check with `gh api repos/<owner>/<repo>/immutable-releases` | `{"enabled":true}` | B19 |
| Actions: pinning and allowed actions | `gh api -X PUT repos/<owner>/<repo>/actions/permissions -F enabled=true -f allowed_actions=selected -F sha_pinning_required=true`, then `echo '{"github_owned_allowed":true,"verified_allowed":false,"patterns_allowed":["NuGet/login@*"]}' \| gh api -X PUT repos/<owner>/<repo>/actions/permissions/selected-actions --input -` | pinning required; GitHub-owned actions, the owner's own actions and `NuGet/login@*` allowed. Repository level only, once every workflow is pinned: an organization policy would stop the workflows of repositories not yet pinned | B30 |
| Default workflow permissions | `gh api -X PUT repos/<owner>/<repo>/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false` | `read`, and "Allow GitHub Actions to create and approve pull requests" off. Every workflow sets its own `permissions:`, so a Release dry run and the PR check still pass | B32 |
| Environments | none (`gh api repos/<owner>/<repo>/environments` → `total_count: 0`) | none, so no approval gate, and betas publish from any branch: a choice this lab made (B26), not a default to keep. A new repository makes it again ([Residual risks](#residual-risks)) | B25, B26 |
| Secrets | none (`gh api repos/<owner>/<repo>/actions/secrets` → `total_count: 0`) | publishing uses OIDC; the workflows read only `GITHUB_TOKEN` | B18 |
| NuGet trusted publishing policy | gallery UI only: int.nugettest.org (then nuget.org) → account → Trusted Publishing → Create | one policy: owner `<owner>`, repository `<repo>`, workflow file `release.yml`, environment **empty**, package glob `<Prefix>*` with "Push new packages and package versions"; the `NuGet/login` `user` input is the profile name of the policy's creator | A7, B9, B18, B26 |
| Dependabot | version updates come from `.github/dependabot.yml` in git, once it is on the default branch; alerts: `gh api -X PUT repos/<owner>/<repo>/vulnerability-alerts` (lab: on); security updates `gh api repos/<owner>/<repo>/automated-security-fixes` (lab: off) | entries: `nuget` `/` (`prefix: chore`, ignore test-only packages), `nuget` per test folder (`prefix: chore`), `github-actions` (`prefix: fix`), `dotnet-sdk` (`prefix: chore`) | B15, B27, B33, [behavior 8](behaviors/08-reverts-and-dependency-updates.md) |

`main.json` and `tags.json`:

```json
{ "name": "main", "target": "branch", "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "rules": [
    { "type": "deletion" }, { "type": "non_fast_forward" },
    { "type": "pull_request", "parameters": { "required_approving_review_count": 0, "dismiss_stale_reviews_on_push": false,
      "require_code_owner_review": false, "require_last_push_approval": false, "required_review_thread_resolution": false,
      "allowed_merge_methods": ["squash"] } },
    { "type": "required_status_checks", "parameters": { "strict_required_status_checks_policy": true,
      "do_not_enforce_on_create": false, "required_status_checks": [{ "context": "check", "integration_id": 15368 }] } } ] }
```

```json
{ "name": "release tags", "target": "tag", "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/tags/*@v*"], "exclude": [] } },
  "rules": [{ "type": "update" }, { "type": "deletion" }] }
```

## Applying to another repository

In order.

In a real repository, every tag and GitHub release becomes permanent once immutable releases and the release-tag ruleset are on, and nuget.org does not let owners delete a pushed version: it can only be unlisted, and stays restorable by its exact version. Releasing to the test gallery first would leave tags and releases for versions that exist only there. So rehearse with the pull request check and dry runs, which write nothing, then go live on nuget.org directly.

**The first push to nuget.org is the baselines** (step 12), not a beta: stable versions, `1.0.0` for each new package, built from the commit the baseline tags point to, and permanent. They must be published: each package's first release is validated against its baseline restored from the feed, and a dependent released alone declares its dependencies' baseline versions, which consumers must be able to restore. So go live only once the code at the baseline commit is worth those versions. Until then, use the [alternative](#alternative-real-releases-on-the-test-gallery-first): real releases on the test gallery with immutable releases and the release-tag ruleset off, cleaned up before going live. After the baselines, the first release the workflow computes is a beta (step 13).

1. **Prerequisites.** A GitHub repository in an organization that requires two-factor authentication, and whose Actions policy leaves the repository's settings in effect ([Organization prerequisites](#organization-prerequisites)); a nuget.org account whose organization has a confirmed email address (otherwise the NuGet login fails with HTTP 400); Node.js 26; and the .NET SDK pinned in `global.json` (step 8). **Request the reservation of the package ID prefix on nuget.org now** (a mail to account@nuget.org, see [ID prefix reservation](https://learn.microsoft.com/en-us/nuget/nuget-org/id-prefix-reservation)): the NuGet team reviews each request, and once the prefix is reserved, nobody else can push a new package ID that starts with it.
2. **Copy the files:**
    -   **Nx**: [package.json](../package.json), then `npm install` to regenerate `package-lock.json`: `nx` and `@nx/dotnet` at the same version, and `semver` for the version script. [nx.json](../nx.json): `"plugins": ["@nx/dotnet"]` turns each `.csproj` into an Nx project, and each `ProjectReference` into a dependency edge; `defaultBase` must be the real default branch; and the `release` section:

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

    -   **Version actions**: [tools/nx-release/tag-only-version-actions.js](../tools/nx-release/tag-only-version-actions.js). Nx ships version actions only for `package.json` and Docker, and `@nx/dotnet` has none: the default ones fail on .NET projects (`Cannot find ... package.json`). These read and write no file, since versions come from the tags, and nothing in them is .NET-specific. Do not put the file in a folder named `release`: the Visual Studio `.gitignore` ignores `[Rr]elease/`.
    -   **Version script**: [tools/nx-release/versions.js](../tools/nx-release/versions.js) (planned versions, versions from tags, validation baselines, the feed wait, the feed audit).
    -   **Workflows**: [release.yml](../.github/workflows/release.yml), [pr.yml](../.github/workflows/pr.yml), [feed-audit.yml](../.github/workflows/feed-audit.yml). `release.yml` needs `fetch-depth: 0` (Nx reads the whole history and the tags), `contents: write` on the `release` job and `id-token: write` on the `publish` job only ([behavior 10](behaviors/10-production-protections.md)), and its "Configure git identity" step: the tags are annotated, and without it tagging fails with `Committer identity unknown`, because the runner's account has no name.
    -   **Publishing from forks** (opt-in): [fork-snapshot.yml](../.github/workflows/fork-snapshot.yml) and [Directory.Build.targets](../Directory.Build.targets), and the "Publishing from a fork" section of `CONTRIBUTING.md` ([behavior 12](behaviors/12-consuming-betas.md#snapshots-from-a-fork)). Without them, a contributor cannot publish from a fork: the repository's policy refuses it. They change nothing in the repository itself. The repository needs no setting for them: each fork owner creates their own policy and variables.
    -   **Dependabot**: [.github/dependabot.yml](../.github/dependabot.yml).
    -   **MSBuild**: `Directory.Build.props`, which reads the package version from the environment, with the properties that depend on it (the last three are [package validation](behaviors/11-package-quality.md)):

        ```xml
        <PropertyGroup>
          <ContinuousIntegrationBuild Condition="'$(GITHUB_ACTIONS)' == 'true'">true</ContinuousIntegrationBuild>
        </PropertyGroup>
        <PropertyGroup>
          <LabTagVersion>$([System.Environment]::GetEnvironmentVariable('LAB_VERSION_$(MSBuildProjectName)'))</LabTagVersion>
          <Version Condition="'$(LabTagVersion)' != ''">$(LabTagVersion)</Version>
          <PackageReleaseNotes Condition="'$(LabTagVersion)' != ''">https://github.com/<owner>/<repo>/releases/tag/$(MSBuildProjectName)@v$(Version)</PackageReleaseNotes>
        </PropertyGroup>
        <PropertyGroup>
          <LabBaselineVersion>$([System.Environment]::GetEnvironmentVariable('LAB_BASELINE_$(MSBuildProjectName)'))</LabBaselineVersion>
          <EnablePackageValidation Condition="'$(LabBaselineVersion)' != ''">true</EnablePackageValidation>
          <PackageValidationBaselineVersion Condition="'$(LabBaselineVersion)' != ''">$(LabBaselineVersion)</PackageValidationBaselineVersion>
        </PropertyGroup>
        ```

        Also `Directory.Packages.props`, and per test project a `Directory.Packages.props` for test-only versions ([behavior 8](behaviors/08-reverts-and-dependency-updates.md)).
    -   **SDK and feed**: `global.json` (the exact SDK, `rollForward: disable`), and `nuget.config`, which makes the feed a package source mapped to the package ID prefix (here `ZeDTK.ReleaseLab.*` → the test gallery, everything else → nuget.org): package validation restores the previous versions of the packages from it.
    -   **Contributing guide**: [CONTRIBUTING.md](../CONTRIBUTING.md) (step 3).
3. **Adapt the contributor rules.** `CONTRIBUTING.md` holds every rule for whoever writes commits and PR titles, and is written to be copied: change the package ID prefix, the solution file, the test folder and the project names of its examples. Without it, the commits decide the versions with nobody knowing how.
4. **Replace the lab's values:**
    -   **Package ID prefix** `ZeDTK.ReleaseLab.`: each `.csproj`'s `<PackageId>` (`<Prefix><Project>`); `release.yml` ("Validate before tagging", and the expected names and ID test of "Check the packages against the released tags"); `fork-snapshot.yml` (the lowercase `zedtk.releaselab.*` that refuses the upstream prefix, in both "Read the fork's settings" steps and in "Check the packages"); `nuget.config` (`packageSourceMapping`); `CONTRIBUTING.md`; the policy glob.
    -   **Repository name** `zedtk/dotnet-monorepo-release-lab`: the two job `if:` of `fork-snapshot.yml`, so that its jobs never run in the repository itself.
    -   **Feed**: nuget.org. `NUGET_SOURCE` in `release.yml` and `feed-audit.yml` (`https://api.nuget.org/v3/index.json`); the source in `nuget.config`; drop `token-service-url` and `audience` of `NuGet/login`, whose defaults point at nuget.org.
    -   **Policy user**: `user:` of `NuGet/login` in `release.yml`.
    -   **Project globs**: `release.projects` in `nx.json` (`packages/**`, `!**/*.Tests`); `git ls-files "packages/**/<Project>.csproj"` in `release.yml` (two places), `fork-snapshot.yml` and `tools/nx-release/versions.js` (`packageId`).
    -   **Solution file**: `DotnetMonorepoReleaseLab.sln` in `release.yml`, `pr.yml`, `fork-snapshot.yml` and `CONTRIBUTING.md`.
    -   **Default branch** `main`: `release.yml` (pre-release id, its guard, the summaries), `pr.yml` (`branches`), `nx.json` (`defaultBase`), `versions.js` (`origin/main` in `audit`).
    -   **Owner and URLs**: `PackageProjectUrl`, `RepositoryUrl`, `PackageReleaseNotes`, `Authors`, `Copyright` in `Directory.Build.props`; `name` and `author` in `package.json`.
        -   **License**: your own `LICENSE`, `PackageLicenseExpression` in `Directory.Build.props` and `license` in `package.json`. The lab is under the MIT license: keep its copyright and license notice with the parts you copy.
    -   **Dependabot** (`.github/dependabot.yml`): one `nuget` entry for `/` with `prefix: chore` that ignores the test-only packages; one `nuget` entry per test folder with `prefix: chore` and `allow` on those packages; `github-actions` and `dotnet-sdk` for `/`. Entries for one ecosystem must not overlap in directories ([behavior 8](behaviors/08-reverts-and-dependency-updates.md)).
    -   **Variable and property names** (optional, all together): the environment variable prefixes `LAB_VERSION_` and `LAB_BASELINE_` in `Directory.Build.props`, `release.yml`, `pr.yml`, `fork-snapshot.yml` and `tools/nx-release/versions.js`, and `LAB_PACKAGE_ID_PREFIX` in `Directory.Build.targets` and `fork-snapshot.yml`; the MSBuild properties `LabTagVersion` and `LabBaselineVersion` in `Directory.Build.props`.
    -   **Remove** the lab-only inputs `fail-before-push`, `extra-package`, `drop-snupkg`, `wait-before-release`, and their steps.
5. **Prepare the projects**: each package's Nx name equals its `.csproj` name, it is in the solution, it produces a `.snupkg` ([CONTRIBUTING](../CONTRIBUTING.md#adding-a-package)), and packages reference each other with `ProjectReference`, not `PackageReference` ([behavior 4](behaviors/04-dependency-cascade.md)). Remove every stored version: `<Version>`, `<VersionPrefix>` and `<PackageVersion>` (the property, not the Central Package Management item) in the projects and `Directory.Build.*` files, and any version file; keep only the environment-based `<Version>` of step 2 ([behavior 2](behaviors/02-no-version-stored-in-files.md)).
6. **Push to the default branch** (before any ruleset), then apply the [Repository settings](#repository-settings), **except immutable releases and the release-tag ruleset**: once they are on, no tag can be deleted or moved, and no deleted release recreated. Step 11 turns them on.
7. **Go live on nuget.org**: check that the prefix is reserved (step 1), create the [Trusted Publishing](https://learn.microsoft.com/en-us/nuget/nuget-org/trusted-publishing) policy there ([Repository settings](#repository-settings)), and make sure the account's push notification emails go to its owners (step 14 checks one arrives).
8. **Check locally.** Install the SDK pinned by `global.json` with Microsoft's install script, which reads that file and so follows Dependabot's bumps: `./dotnet-install.ps1 -JsonFile global.json` or `./dotnet-install.sh --jsonfile global.json` (from [dot.net/v1](https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-install-script)), then put its install directory (`%LocalAppData%\Microsoft\dotnet` or `~/.dotnet` by default) first on `PATH`. Then `npm ci`, `git fetch --tags origin`, and `npx nx release --skip-publish --dry-run`: it fails on every project until each has a tag. Without the fetch, a local dry run misses the tags created by the workflow, and computes from an older release.
9. **Baseline tags**: for each package, `git tag -a <Project>@v<version> -m "Baseline <version>" && git push origin <Project>@v<version>`, with the version already on nuget.org, or `1.0.0` for a new package ([CONTRIBUTING](../CONTRIBUTING.md#adding-a-package)), on a commit whose code is worth that version: step 12 publishes it as is.
10. **Rehearse, writing nothing**:
    -   Open a first PR with a `fix(<Project>): ...` title: `pr.yml` runs as the required `check`, and its summary shows the versions the squash merge releases. Keep it open: step 13 releases its beta.
    -   Rehearse the baseline publish: `gh workflow run release.yml -f publish-tags="<the tags>"` (a dry run by default) builds and packs those versions without logging in, and uploads them as a run artifact.

    A release dry run comes later, after step 12: it validates against the baselines on the feed, and fails after waiting 10 minutes for one that is not there ([behavior 9](behaviors/09-failure-handling.md)).
11. **Turn on immutable releases and the release-tag ruleset** ([Repository settings](#repository-settings)), now that the baseline tags are checked.
12. **Publish the baselines** not yet on nuget.org: `gh workflow run release.yml -f dry-run=false -f publish-tags="<the tags>"` (all on one commit; `--skip-duplicate` skips those already there). It writes no tag or release, but **this is the first push to nuget.org, and it is permanent**: a stable `1.0.0` of each new package, built from the baseline commit. It cannot be skipped:
    -   **Package validation needs it.** Each package's first release is validated against its baseline, the highest stable version below it with the same major, restored from the feed; without it, "Validate before tagging" fails after waiting 10 minutes ([behavior 11](behaviors/11-package-quality.md)). Only a first release that is a new major has no baseline.
    -   **Dependents declare it.** A package that is not released in a run keeps its baseline version, and a dependent released in that run declares it: consumers of the dependent then need it on the feed ([behavior 1](behaviors/01-independent-versions.md)).
13. **First release by the workflow, a beta**, from the PR branch: `gh workflow run release.yml --ref <branch>` (dry run), read the versions, then `gh workflow run release.yml --ref <branch> -f dry-run=false`. Its packages are pre-release versions, which consumers only get when they ask for them ([behavior 12](behaviors/12-consuming-betas.md)).
14. **Check the result**: the tags and GitHub releases (`immutable: true`), the packages on nuget.org with their symbols, the push notification email, and a `gh workflow run feed-audit.yml` with every version matched.
15. **First stable release**: merge the PR, then `gh workflow run release.yml` (dry run), read the versions, then `gh workflow run release.yml -f dry-run=false`, and check as in step 14.

### Alternative: real releases on the test gallery first

Use it while the code is not yet worth the stable baseline versions that going live publishes for good (step 12), or to run real releases before going live, as this lab does: set the feed values of step 4 to the test gallery (`https://apiint.nugettest.org/v3/index.json`, with the lab's `token-service-url` and `audience`), create an account and a policy on int.nugettest.org, and run steps 9 to 15 against it with immutable releases and the release-tag ruleset **off** (skip step 11). Then, before going live:

1. Delete every test release and tag: `gh release delete <tag> --cleanup-tag --yes`, and `git push origin --delete <tag>` for a tag without a release (the baselines). Every clone must drop them too (`git fetch --prune --prune-tags origin`), or a later `git push --tags` brings them back. The packages stay on the test gallery, which nothing reads after the switch.
2. Point the feed values of step 4 at nuget.org, and do step 7.
3. Push fresh baseline tags on the current default branch (step 9), so that the first real release counts only the commits after them.
4. Turn on immutable releases and the release-tag ruleset (step 11), then continue from step 12 on nuget.org.

## Rules for maintainers

For whoever maintains the workflow, the repository settings and the releases. Each rule links to the behavior that explains it.

-   **Merge pull requests with squash, with "Pull request title" as the default squash commit message** ([Repository settings](#repository-settings)), so that the PR title decides the bump ([behavior 3](behaviors/03-commit-messages-decide-the-bump.md), [behavior 7](behaviors/07-pull-request-and-merge-flow.md)).
-   **Releases follow the feed**: "Validate before tagging" waits up to 10 minutes for each validation baseline to appear on the feed, so a release started right after another one waits instead of failing ([behavior 9](behaviors/09-failure-handling.md)).
-   **Never delete a GitHub release.** With immutable releases on, a deleted release can never be recreated on its tag ([behavior 10](behaviors/10-production-protections.md)).
-   **Stable versions are released only from `main`.** Any other branch releases betas ([behavior 12](behaviors/12-consuming-betas.md#releases-from-other-branches)).
-   **Keep the NuGet trusted publishing policy restricted** to the workflow file `release.yml` and the package ID prefix glob ([behavior 10](behaviors/10-production-protections.md)).
-   **Pin every action to a full commit SHA**, in every workflow, not only the release one (`pr.yml` runs on every PR with the repository's token), with its exact version as a comment (`@<sha> # v7.0.1`), and let Dependabot update both. Resolve the exact tag's commit with `gh api repos/<owner>/<repo>/git/ref/tags/<tag>`, dereferencing an annotated tag through `git/tags/<sha>`. The repository enforces pinning: an unpinned action fails the run at startup ([behavior 10](behaviors/10-production-protections.md)).
-   **Before a pull request starts using a new third-party action, an admin adds its pattern to the allowed list** (`owner/repo@*`, with the `selected-actions` call in [Repository settings](#repository-settings)). The list is a repository setting, not part of the change. Without it, every workflow that uses the action fails at startup, with no job: if that is `pr.yml`, its `check` job never reports, so the required check stays pending and the PR stays blocked (B32). Only the run page shows the reason (`The action <action>@<ref> is not allowed in <repo> because ...`), and it does not say which rule broke, pinning or the list; `gh run view` and the API only say the run "likely failed because of a workflow file issue".
-   **Only a minimal job gets the publish key.** The job that checks out, restores, builds, packs and tags has no `id-token`; a separate `publish` job with `id-token: write` only downloads the packages, checks them against the released tags, logs in and pushes, and runs no repository code ([behavior 10](behaviors/10-production-protections.md)).
-   **Every pull request lints the workflows.** The first step of `pr.yml`'s `check`, "Lint the workflows", runs [actionlint](https://github.com/rhysd/actionlint) on every file in `.github/workflows/`, with the runner image's shellcheck for the `run:` scripts, and fails the required check on any error, annotated on the workflow's line (a shellcheck finding on its step's `run:` line). It has no `if:` and takes a few seconds. actionlint is downloaded at the version in `ACTIONLINT_VERSION` and run only if the tarball matches `ACTIONLINT_SHA256`, both written in the step; if shellcheck is missing from the runner, the step fails rather than lint without it (B35). It uses no action, so the allowed list does not change. **Dependabot only updates `uses:` lines: bump the two values by hand, together**, in a `ci:` pull request, whose own check then runs the new version:

    ```bash
    version=$(gh release view --repo rhysd/actionlint --json tagName --jq .tagName | sed 's/^v//')
    archive="actionlint_${version}_linux_amd64.tar.gz"
    curl -sSfLO "https://github.com/rhysd/actionlint/releases/download/v${version}/${archive}"
    sha256sum "$archive"    # PowerShell: (Get-FileHash $archive -Algorithm SHA256).Hash.ToLower()
    gh release view "v${version}" --repo rhysd/actionlint --json assets --jq ".assets[] | select(.name == \"${archive}\") | .digest"
    ```

    The hash you compute is the one to write; GitHub's `digest` and the release's `actionlint_<version>_checksums.txt` come from the same place as the tarball, so they only confirm the download. Read the release notes first: a new check can fail workflows that passed before.
-   **Never skip a required check's job with `if:`.** A skipped job reports `skipped`, which a required check accepts, and it is the latest run for that commit: a job skipped on a description edit turned a PR whose check had failed from blocked to mergeable. Run the whole check on every event that triggers it, or leave the event out of the triggers.

## Residual risks

What the protections of [behavior 10](behaviors/10-production-protections.md) leave open, and what would close each one.

| Risk | Why it remains | What would close it |
| --- | --- | --- |
| Anyone with write access can get a publish key | The policy checks only the workflow file name; an edited `release.yml` on any branch logs in (B26) | An environment whose deployment branches are `main` and a protected `next` branch for betas, required by the NuGet policy. Untested: B26 restricted an environment to `main`, but the policy's environment requirement comes from NuGet's documentation |
| Anyone with write access can release a stable version of their own change | The `main` ruleset requires a pull request with 0 approvals, so the author can merge it alone, then start the Release workflow on `main` (B19) | 1 required approval in the `main` ruleset, and a `CODEOWNERS` file owning the release files (`.github/`, `tools/nx-release/`, `nx.json`, `package.json`, the root `Directory.*` files, `global.json`, `nuget.config`) with code owner review required, with at least 2 maintainers: an author cannot approve their own pull request. Not tested here |
| A deliberate publish can look legitimate to the feed audit | Tag creation is open, so the publisher can also push `<Project>@v<version>` on a `main` commit (B4, B26) | A GitHub App token as the only tag creator, with tag creation restricted in the ruleset (B19). The App's private key would be a secret of an environment restricted to `main`: as a repository secret, a workflow on any branch could read it. Meanwhile, NuGet push notification emails |
| The build can tamper with the packages it builds, and create tags and releases | `release` runs all build code with `contents: write`; `publish` pushes what `release` announced, as announced (B28, B29) | Isolate tagging from the build: build and pack with `contents: read`, and tag in a job that runs no build code |
| A login failure leaves tags without packages | The login runs after tagging, in `publish` (B28) | Nothing needed: "Re-run failed jobs" finishes it with the same packages; a login-only job before tagging would catch it earlier |
| A compromised action at a newer commit | Pinning freezes the code; Dependabot's bump brings new code into a PR (B27, B30); the managed Dependabot job itself runs `github/dependabot-action@main` | Review each action bump's diff before merging; keep the allowed list short |
| A pushed version cannot be withdrawn | NuGet keeps every pushed version; the audit only detects (B26) | Unlist the version, release the next one |
