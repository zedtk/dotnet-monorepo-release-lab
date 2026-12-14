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
10. **Production protections.** The trusted publishing policy, a separate publish job that alone can get the publish key and runs no repository code, actions pinned to commit SHAs and limited to an allowed list, repository rulesets, immutable releases, a branch guard and a feed audit limit who can publish, what can change afterwards, and what goes unnoticed.
11. **Package quality.** Packages are checked for API compatibility against the commit type, are reproducible with SourceLink and symbols, can target several frameworks, and link to their release notes.
12. **Consuming betas.** Consumers get stable versions by default, and a pinned beta of a dependent resolves the matching beta of its dependencies.

The placeholder packages are named generically so that nothing ties the lab to a real library. `Project1` has no dependency, `Project2` and `Project4` depend on `Project1`, and `Project3` and `Project4` depend on `Project2`.

## Adding a package

These rules apply to every new package under `packages/`:

-   **The Nx project name must equal the `.csproj` file name** (`Project3` for `Project3.csproj`). The release tags (`{projectName}@v{version}`) use the Nx name, and `Directory.Build.props` reads the version from `LAB_VERSION_$(MSBuildProjectName)`, which uses the file name. If the two differ, the package is packed with the wrong version. Check with `npx nx show projects`.
-   **Add it to the solution**, since the workflow builds `DotnetMonorepoReleaseLab.sln`. With SDK 11.0.100, `dotnet sln add` printed `Project ... added to the solution` but left this solution unchanged (`Solution folder 'packages' already contains a project with the filename 'Project2.csproj'`): check `dotnet sln list`, and edit the `.sln` by hand if needed. The solution file counts for no Nx project, so this change releases nothing else.
-   **Create a baseline tag by hand before its first release**, on the commit that adds the package:

    ```bash
    git tag -a Project3@v1.0.0 -m "Baseline 1.0.0" && git push origin Project3@v1.0.0
    ```

    `nx release` fails on a project that has no tag (`No git tags matching pattern "{projectName}@v{version}"`). `--first-release` fails too: it falls back to a version stored in a file, and the lab's version actions (`tools/nx-release/tag-only-version-actions.js`) have no such file.

-   **Publish the baseline package**, if another package depends on it:

    ```bash
    gh workflow run release.yml -f dry-run=false -f publish-tags="Project3@v1.0.0"
    ```

    A package that is not released in a run keeps the version of its latest tag, and its dependents declare that version. If the baseline was never pushed, a dependent released later points to a package that is not on the feed, and consumers cannot restore it. Package validation ([chapter 11](#11-package-quality)) also downloads it as the baseline of the first release. A new package ID needs no change to the trusted publishing policy, as long as it matches its glob (`<Prefix>*`, where `<Prefix>` is the package ID prefix, `ZeDTK.ReleaseLab.` in this lab).

-   **It must produce a `.snupkg`** next to its `.nupkg`, and use the package ID `<Prefix><Project>`. `Directory.Build.props` sets `IncludeSymbols` and `SymbolPackageFormat=snupkg` for every project; a project that turns them off fails "Validate before tagging" with `missing: <Prefix><Project>.<version>.snupkg`, before any tag, dry runs included ([chapter 11](#11-package-quality)); the `publish` job checks the same after tagging ([chapter 10](#10-production-protections)).

## Conventions

These are the rules a repository must follow to reproduce this workflow. Each one links to the chapter that explains and proves it. The first group is for contributors, whoever writes commits and PR titles: a repository that adopts the workflow writes them into its own contributing guide ([Applying to another repository](#applying-to-another-repository), step 3). The second is for whoever maintains the workflow, the repository settings and the releases.

### For contributors

-   **The Nx project name equals the `.csproj` file name** ([Adding a package](#adding-a-package)).
-   **A new package needs a baseline tag `<Project>@v1.0.0` before its first release**, and that baseline published ([Adding a package](#adding-a-package)).
-   **A commit scope is the exact Nx project name**, case-sensitive, with commas between several (`fix(Project1,Project2):`). Without a scope, every package the commit affects, dependents included, takes the full bump ([chapter 3](#3-commit-messages-decide-the-bump), [chapter 4](#4-dependency-cascade)). Any other scope caps the bump at a patch: the pull request check warns when a PR title's scope is not a release project's exact name ([chapter 7](#7-pull-request-and-merge-flow)).
-   **Root files count for every package** (`Directory.Build.props`, `Directory.Build.targets`, `Directory.Packages.props`, `global.json`, `nuget.config`, `.editorconfig`, `nx.json`). Commit them as `chore:`, `ci:` or `docs:` unless every package should be released ([chapter 3](#3-commit-messages-decide-the-bump)).
-   **The PR title decides the bump: mark a breaking change with `!` in the PR title.** A squash merge keeps only the title, so the messages of the branch commits never reach `main` ([chapter 3](#3-commit-messages-decide-the-bump)).
-   **Write `BREAKING CHANGE:` with a space.** Nx ignores the hyphenated form the specification allows ([chapter 3](#3-commit-messages-decide-the-bump)).
-   **Revert a released change with a `fix(<Project>): revert <subject>` commit**, not with `git revert`'s default message, which releases nothing ([chapter 8](#8-reverts-and-dependency-updates)).
-   **Keep test-only package versions next to the tests** (`packages/<project>/test/Directory.Packages.props`), so that their updates release nothing; Dependabot updates them as `chore:` ([chapter 8](#8-reverts-and-dependency-updates)).
-   **Dependency bumps are `chore:` and release nothing**; the new version ships with the next real release. Only when consumers need the new version now, retitle the Dependabot PR to a plain `fix: bump <package> to <version>`: it patches every package, because `Directory.Packages.props` is an input of every project, and a scope does not narrow it ([chapter 8](#8-reverts-and-dependency-updates)).

### For maintainers

-   **Merge pull requests with squash, with "Pull request title" as the default squash commit message** (`squash_merge_commit_title=PR_TITLE`, `squash_merge_commit_message=BLANK`), so that the PR title decides the bump ([chapter 3](#3-commit-messages-decide-the-bump), [chapter 7](#7-pull-request-and-merge-flow)).
-   **Releases follow the feed**: "Validate before tagging" waits up to 10 minutes for each validation baseline to appear on the feed, so a release started right after another one waits instead of failing ([chapter 9](#9-failure-handling)).
-   **Never delete a GitHub release.** Immutable releases are on: a deleted release can never be recreated on its tag ([chapter 10](#10-production-protections)).
-   **Stable versions are released only from `main`.** Any other branch releases betas ([Releases from other branches](#releases-from-other-branches)).
-   **Pin every action to a full commit SHA**, with its exact version as a comment (`@<sha> # v7.0.1`), and let Dependabot update both. With publishing open to every branch, a compromised action is the likeliest way to a publish key ([chapter 10](#10-production-protections)). The repository enforces it: an unpinned action fails the run at startup.
-   **Before a pull request starts using a new third-party action, an admin adds its pattern to the repository's allowed list** (`owner/repo@*`, with the `selected-actions` call in [Repository settings](#repository-settings)). The list is a repository setting, not part of the change. Without it, every workflow that uses the action fails at startup, with no job: if that is `pr.yml`, its `check` job never reports, so the required check stays pending and the PR stays blocked (B32: `mergeStateStatus: BLOCKED`, no check at all, and `gh pr merge` refused with `the base branch policy prohibits the merge`). Only the run page shows the reason (`The action <action>@<ref> is not allowed in <repo> because ...`); `gh run view` and the API only say the run "likely failed because of a workflow file issue" ([chapter 10](#10-production-protections)).
-   **Only a minimal job gets the publish key.** The job that checks out, restores, builds, packs and tags has no `id-token`; a separate `publish` job with `id-token: write` only downloads the packages, checks them against the released tags, logs in and pushes, and runs no repository code ([chapter 10](#10-production-protections)).

## Repository settings

Everything below lives outside git: set it on a new repository, and check it on this one. `<owner>/<repo>` is the repository; `PUT` calls need an admin token. Values are this lab's.

| Setting | How to set it | Value | Proven by |
| --- | --- | --- | --- |
| Ruleset on `main` | `gh api -X POST repos/<owner>/<repo>/rulesets --input main.json` (below) | target `~DEFAULT_BRANCH`; rules `deletion`, `non_fast_forward`, `pull_request` (0 approvals, `allowed_merge_methods: ["squash"]` for a new repository; the lab also allows `merge` for B11), `required_status_checks` (`check`, `integration_id: 15368` = GitHub Actions, `strict_required_status_checks_policy: true`) | B19, B26 (PR check) |
| Ruleset on release tags | `gh api -X POST repos/<owner>/<repo>/rulesets --input tags.json` (below) | target `tag`, include `refs/tags/*@v*`; rules `update`, `deletion`; **not** `creation` (`GITHUB_TOKEN` could no longer push the tags) | B19 |
| Squash commit message | `gh api -X PATCH repos/<owner>/<repo> -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=BLANK` | "Pull request title", blank body; squash only for a new repository (the lab also allows merge commits and, outside `main`'s ruleset, rebase) | B12, B11 |
| Delete head branches | `gh api -X PATCH repos/<owner>/<repo> -F delete_branch_on_merge=true` | on: a merged PR's branch is deleted, Dependabot's included | B32 |
| Immutable releases | `gh api -X PUT repos/<owner>/<repo>/immutable-releases`; check with `gh api repos/<owner>/<repo>/immutable-releases` | `{"enabled":true}` | B19 |
| Actions: pinning and allowed actions | `gh api -X PUT repos/<owner>/<repo>/actions/permissions -F enabled=true -f allowed_actions=selected -F sha_pinning_required=true`, then `echo '{"github_owned_allowed":true,"verified_allowed":false,"patterns_allowed":["NuGet/login@*"]}' \| gh api -X PUT repos/<owner>/<repo>/actions/permissions/selected-actions --input -` | pinning required; GitHub-owned actions, the owner's own actions and `NuGet/login@*` allowed. Repository level only: an organization policy would stop the workflows of repositories not yet pinned | B30 |
| Default workflow permissions | `gh api -X PUT repos/<owner>/<repo>/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false` | `read`, and "Allow GitHub Actions to create and approve pull requests" off. Every workflow sets its own `permissions:`, so a Release dry run and the PR check still pass | B32 |
| Environments | none (`gh api repos/<owner>/<repo>/environments` → `total_count: 0`) | none, so no approval gate, and betas publish from any branch: a choice this lab made (B26), not a default to keep. A new repository makes it again ([Residual risks](#residual-risks)) | B25, B26 |
| Secrets | none (`gh api repos/<owner>/<repo>/actions/secrets` → `total_count: 0`) | publishing uses OIDC; the workflows read only `GITHUB_TOKEN` | B18 |
| NuGet trusted publishing policy | gallery UI only: int.nugettest.org (then nuget.org) → account → Trusted Publishing → Create | one policy: owner `<owner>`, repository `<repo>`, workflow file `release.yml`, environment **empty**, package glob `<Prefix>*` with "Push new packages and package versions"; the `NuGet/login` `user` input is the profile name of the policy's creator | A7, B9, B18, B26 |
| Dependabot | version updates come from `.github/dependabot.yml` in git, once it is on the default branch; alerts: `gh api -X PUT repos/<owner>/<repo>/vulnerability-alerts` (lab: on); security updates `gh api repos/<owner>/<repo>/automated-security-fixes` (lab: off) | entries: `nuget` `/` (`prefix: chore`, ignore test-only packages), `nuget` per test folder (`prefix: chore`), `github-actions` (`prefix: fix`), `dotnet-sdk` (`prefix: chore`) | B15, B27, B33, chapter 8 |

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

### Organization prerequisites

The repository's owner should be an organization, set up by one of its admins before the settings above:

-   **Two-factor authentication required** for every member: organization settings → Authentication security → "Require two-factor authentication for everyone". Members without it are removed from the organization when it is turned on. Check with `gh api orgs/<org> --jq .two_factor_requirement_enabled`. The lab's organization does not require it (`false`).
-   **An Actions policy that does not override the repository's.** The organization's policy comes first: if it allows fewer actions than the repository, or disables Actions for it, the repository's own list and permissions no longer decide. Check with `gh api orgs/<org>/actions/permissions` (an organization admin, or the `admin:org` scope): `enabled_repositories` must include the repository, and `allowed_actions` should be `all`, so that the repository's `selected` list applies; a stricter organization list must at least allow GitHub-owned actions and `NuGet/login@*`. An organization that requires SHA pinning, read-only workflow permissions, or forbids Actions from approving pull requests only enforces what the repository sets anyway.

## Applying to another repository

In order. The [common setup](#common-setup) explains each file; this is the sequence.

In a real repository, every tag and GitHub release becomes permanent once immutable releases and the release-tag ruleset are on, and nuget.org does not let owners delete a pushed version: it can only be unlisted, and stays restorable by its exact version. Releasing to the test gallery first would leave tags and releases for versions that exist only there. So rehearse with the pull request check and dry runs, which write nothing, then go live on nuget.org directly.

**The first push to nuget.org is the baselines** (step 12), not a beta: stable versions, `1.0.0` for each new package, built from the commit the baseline tags point to, and permanent. They must be published: each package's first release is validated against its baseline restored from the feed, and a dependent released alone declares its dependencies' baseline versions, which consumers must be able to restore. So go live only once the code at the baseline commit is worth those versions. Until then, use the [alternative](#alternative-real-releases-on-the-test-gallery-first): real releases on the test gallery with immutable releases and the release-tag ruleset off, cleaned up before going live. After the baselines, the first release the workflow computes is a beta (step 13).

1. **Prerequisites.** A GitHub repository in an organization that requires two-factor authentication, and whose Actions policy leaves the repository's settings in effect ([Organization prerequisites](#organization-prerequisites)); a nuget.org account whose organization has a confirmed email address; Node.js 26; and the .NET SDK pinned in `global.json` (install it with `dotnet-install --jsonfile global.json`, see the end of [Common setup](#common-setup)). **Request the reservation of the package ID prefix on nuget.org now** (a mail to account@nuget.org, see [ID prefix reservation](https://learn.microsoft.com/en-us/nuget/nuget-org/id-prefix-reservation)): the NuGet team reviews each request, and once the prefix is reserved, nobody else can push a new package ID that starts with it.
2. **Copy the files**: `package.json` (then `npm install` to regenerate `package-lock.json`), `nx.json`, `tools/nx-release/`, `.github/workflows/release.yml`, `pr.yml`, `feed-audit.yml`, `.github/dependabot.yml`, `Directory.Build.props`, `Directory.Packages.props`, `global.json`, `nuget.config`, and, per test project, a `Directory.Packages.props` for test-only versions ([chapter 8](#8-reverts-and-dependency-updates)).
3. **Write the contributor rules** into the target repository, in a short contributing section of its README or a `CONTRIBUTING.md`: the [rules for contributors](#for-contributors), for whoever writes commits and PR titles. Without them, the commits decide the versions with nobody knowing how:
    -   **Scopes** are exact Nx project names, case included, with commas between several (`fix(Project1,Project2):`); any other scope caps the bump at a patch.
    -   **A breaking change** is marked with `!` in the PR title (`feat(Project1)!:`), the only message a squash merge keeps; a footer typed when merging is `BREAKING CHANGE:`, with a space.
    -   **Changes to root files only** (`Directory.Build.props`, `Directory.Packages.props`, `global.json`, …) are `chore:`, `ci:` or `docs:`, unless every package should be released.
    -   **A released change is reverted** with `fix(<Project>): revert <subject>`, not with `git revert`'s message, which releases nothing.
    -   **Dependency bumps stay `chore:`** and ship with the next release; when consumers need one now, a plain `fix: bump <package> to <version>`, which patches every package. Test-only package versions go in the test folder's `Directory.Packages.props`.
    -   **Adding a package**: Nx project name equal to the `.csproj` file name, added to the solution, a baseline tag `<Project>@v1.0.0` on the commit that adds it, and that baseline published with `-f publish-tags=...` ([Adding a package](#adding-a-package)).
4. **Replace the lab's values:**
    -   **Package ID prefix** `ZeDTK.ReleaseLab.`: each `.csproj`'s `<PackageId>` (`<Prefix><Project>`); `release.yml` ("Validate before tagging", and the expected names and ID test of "Check the packages against the released tags"); `nuget.config` (`packageSourceMapping`); the policy glob.
    -   **Feed**: nuget.org. `NUGET_SOURCE` in `release.yml` and `feed-audit.yml` (`https://api.nuget.org/v3/index.json`); the source in `nuget.config`; drop `token-service-url` and `audience` of `NuGet/login`, whose defaults point at nuget.org.
    -   **Policy user**: `user:` of `NuGet/login` in `release.yml`.
    -   **Project globs**: `release.projects` in `nx.json` (`packages/**`, `!**/*.Tests`); `git ls-files "packages/**/<Project>.csproj"` in `release.yml` (two places) and `tools/nx-release/versions.js` (`packageId`).
    -   **Solution file**: `DotnetMonorepoReleaseLab.sln` in `release.yml` and `pr.yml`.
    -   **Default branch** `main`: `release.yml` (pre-release id, its guard, the summaries), `pr.yml` (`branches`), `nx.json` (`defaultBase`), `versions.js` (`origin/main` in `audit`).
    -   **Owner and URLs**: `PackageProjectUrl`, `RepositoryUrl`, `PackageReleaseNotes`, `Authors`, `Copyright` in `Directory.Build.props`; `name` and `author` in `package.json`.
    -   **Dependabot** (`.github/dependabot.yml`): one `nuget` entry for `/` with `prefix: chore` that ignores the test-only packages; one `nuget` entry per test folder with `prefix: chore` and `allow` on those packages; `github-actions` and `dotnet-sdk` for `/`. Entries for one ecosystem must not overlap in directories ([chapter 8](#8-reverts-and-dependency-updates)).
    -   **Variable and property names** (optional, all together): the environment variable prefixes `LAB_VERSION_` and `LAB_BASELINE_` in `Directory.Build.props`, `release.yml`, `pr.yml` and `tools/nx-release/versions.js`; the MSBuild properties `LabTagVersion` and `LabBaselineVersion` in `Directory.Build.props`.
    -   **Remove** the lab-only inputs `fail-before-push`, `extra-package`, `drop-snupkg`, `wait-before-release`, and their steps.
5. **Prepare the projects**: each package's Nx name equals its `.csproj` name, it is in the solution, it has no `<Version>`, and it produces a `.snupkg` ([Adding a package](#adding-a-package), [chapter 2](#2-no-version-stored-in-files)).
6. **Push to the default branch** (before any ruleset), then apply the [Repository settings](#repository-settings), **except immutable releases and the release-tag ruleset**: once they are on, no tag can be deleted or moved, and no deleted release recreated. Step 11 turns them on.
7. **Go live on nuget.org**: check that the prefix is reserved (step 1), create the NuGet trusted publishing policy there ([Repository settings](#repository-settings)), and make sure the account's push notification emails go to its owners (step 14 checks one arrives).
8. **Check locally**: `npm ci`, `git fetch --tags origin`, then `npx nx release --skip-publish --dry-run`: it fails on every project until each has a tag.
9. **Baseline tags**: for each package, `git tag -a <Project>@v<version> -m "Baseline <version>" && git push origin <Project>@v<version>`, with the version already on nuget.org, or `1.0.0` for a new package ([Adding a package](#adding-a-package)), on a commit whose code is worth that version: step 12 publishes it as is.
10. **Rehearse, writing nothing**:
    -   Open a first PR with a `fix(<Project>): ...` title: `pr.yml` runs as the required `check`, and its summary shows the versions the squash merge releases. Keep it open: step 13 releases its beta.
    -   Rehearse the baseline publish: `gh workflow run release.yml -f publish-tags="<the tags>"` (a dry run by default) builds and packs those versions without logging in, and uploads them as a run artifact.

    A release dry run comes later, after step 12: it validates against the baselines on the feed, and fails after waiting 10 minutes for one that is not there ([chapter 9](#9-failure-handling)).
11. **Turn on immutable releases and the release-tag ruleset** ([Repository settings](#repository-settings)), now that the baseline tags are checked.
12. **Publish the baselines** not yet on nuget.org: `gh workflow run release.yml -f dry-run=false -f publish-tags="<the tags>"` (all on one commit; `--skip-duplicate` skips those already there). It writes no tag or release, but **this is the first push to nuget.org, and it is permanent**: a stable `1.0.0` of each new package, built from the baseline commit. It cannot be skipped:
    -   **Package validation needs it.** Each package's first release is validated against its baseline, the highest stable version below it with the same major, restored from the feed; without it, "Validate before tagging" fails after waiting 10 minutes ([chapter 11](#11-package-quality)). Only a first release that is a new major has no baseline.
    -   **Dependents declare it.** A package that is not released in a run keeps its baseline version, and a dependent released in that run declares it: consumers of the dependent then need it on the feed ([Adding a package](#adding-a-package)).
13. **First release by the workflow, a beta**, from the PR branch: `gh workflow run release.yml --ref <branch>` (dry run), read the versions, then `gh workflow run release.yml --ref <branch> -f dry-run=false`. Its packages are pre-release versions, which consumers only get when they ask for them ([chapter 12](#12-consuming-betas)).
14. **Check the result**: the tags and GitHub releases (`immutable: true`), the packages on nuget.org with their symbols, the push notification email, and a `gh workflow run feed-audit.yml` with every version matched.
15. **First stable release**: merge the PR, then `gh workflow run release.yml` (dry run), read the versions, then `gh workflow run release.yml -f dry-run=false`, and check as in step 14.

#### Alternative: real releases on the test gallery first

Use it while the code is not yet worth the stable baseline versions that going live publishes for good (step 12), or to run real releases before going live, as this lab does: set the feed values of step 4 to the test gallery (`https://apiint.nugettest.org/v3/index.json`, with the lab's `token-service-url` and `audience`), create an account and a policy on int.nugettest.org, and run steps 9 to 15 against it with immutable releases and the release-tag ruleset **off** (skip step 11). Then, before going live:

1. Delete every test release and tag: `gh release delete <tag> --cleanup-tag --yes`, and `git push origin --delete <tag>` for a tag without a release (the baselines). Every clone must drop them too (`git fetch --prune --prune-tags origin`), or a later `git push --tags` brings them back. The packages stay on the test gallery, which nothing reads after the switch.
2. Point the feed values of step 4 at nuget.org, and do step 7.
3. Push fresh baseline tags on the current default branch (step 9), so that the first real release counts only the commits after them.
4. Turn on immutable releases and the release-tag ruleset (step 11), then continue from step 12 on nuget.org.

## Residual risks

What the protections of [chapter 10](#10-production-protections) leave open, and what would close each one.

| Risk | Why it remains | What would close it |
| --- | --- | --- |
| Anyone with write access can get a publish key | The policy checks only the workflow file name; an edited `release.yml` on any branch logs in (B26) | An environment whose deployment branches are `main` and a protected `next` branch for betas, required by the NuGet policy. Untested: B26 restricted an environment to `main`, but the policy's environment requirement comes from NuGet's documentation |
| Anyone with write access can release a stable version of their own change | The `main` ruleset requires a pull request with 0 approvals, so the author can merge it alone, then start the Release workflow on `main` (B19) | 1 required approval in the `main` ruleset, and a `CODEOWNERS` file owning the release files (`.github/`, `tools/nx-release/`, `nx.json`, `package.json`, the root `Directory.*` files, `global.json`, `nuget.config`) with code owner review required, with at least 2 maintainers: an author cannot approve their own pull request. Not tested here |
| A deliberate publish can look legitimate to the feed audit | Tag creation is open, so the publisher can also push `<Project>@v<version>` on a `main` commit (B4, B26) | A GitHub App token as the only tag creator, with tag creation restricted in the ruleset (B19). The App's private key would be a secret of an environment restricted to `main`: as a repository secret, a workflow on any branch could read it. Meanwhile, NuGet push notification emails |
| The build can tamper with the packages it builds, and create tags and releases | `release` runs all build code with `contents: write`; `publish` pushes what `release` announced, as announced (B28, B29) | Isolate tagging from the build: build and pack with `contents: read`, and tag in a job that runs no build code |
| A login failure leaves tags without packages | The login runs after tagging, in `publish` (B28) | Nothing needed: "Re-run failed jobs" finishes it with the same packages; a login-only job before tagging would catch it earlier |
| A compromised action at a newer commit | Pinning freezes the code; Dependabot's bump brings new code into a PR (B27, B30); the managed Dependabot job itself runs `github/dependabot-action@main` | Review each action bump's diff before merging; keep the allowed list short |
| A pushed version cannot be withdrawn | NuGet keeps every pushed version; the audit only detects (B26) | Unlist the version, release the next one |

## How each behavior is handled, and how to reproduce it

Each chapter is written once its behavior has been proven in this repository. It explains how the behavior works, then what to set up to get the same behavior in another repository, and ends with one sentence on what proved it, with its experiment numbers (B1, B2, …). Each experiment's steps and results are in [release-lab-demo-plan.md](release-lab-demo-plan.md), and its evidence log lists the runs.

### Common setup

Every behavior below rests on this setup. To reproduce any of them in another .NET repository:

1. **Make it an Nx workspace with the .NET plugin.** Install the `devDependencies` of [package.json](package.json) (`nx` and `@nx/dotnet` at the same version, and `semver` for the version script), and add `"plugins": ["@nx/dotnet"]` to `nx.json`. `@nx/dotnet` turns each `.csproj` into an Nx project, and each `ProjectReference` into a dependency edge.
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

5. **Read the package version from the environment** in `Directory.Build.props`, with the properties that depend on it:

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

    See [chapter 11](#11-package-quality) for the last three properties.

6. **Copy [.github/workflows/release.yml](.github/workflows/release.yml), [.github/workflows/pr.yml](.github/workflows/pr.yml), [.github/workflows/feed-audit.yml](.github/workflows/feed-audit.yml) and [tools/nx-release/versions.js](tools/nx-release/versions.js)**, and adapt `NUGET_SOURCE` (in both `release.yml` and `feed-audit.yml`) and the `NuGet/login` inputs (`user`, `token-service-url`, `audience`) to your feed. On nuget.org, create a [Trusted Publishing](https://learn.microsoft.com/en-us/nuget/nuget-org/trusted-publishing) policy for the workflow, and drop `token-service-url` and `audience`, whose defaults point at nuget.org. The workflow needs `fetch-depth: 0` (Nx reads the whole history and the tags), `contents: write` on the `release` job, and `id-token: write` on the `publish` job only ([chapter 10](#10-production-protections)). It also needs a git identity: the tags are annotated, and without the "Configure git identity" step, tagging fails with `Committer identity unknown`, because the runner's account has no name. Remove the lab-only inputs (`fail-before-push`, `extra-package`, `drop-snupkg`, `wait-before-release`) and their steps.
7. **Make the feed a package source** in `nuget.config`, mapped to your package ID prefix (here `ZeDTK.ReleaseLab.*` → the test gallery, everything else → nuget.org): package validation restores the previous versions of your packages from it.
8. **Create and publish a baseline tag for each package** (see [Adding a package](#adding-a-package)).

To check the setup, install the SDK pinned by `global.json` (`rollForward: disable`) with Microsoft's install script, which reads that file, so it follows Dependabot's bumps: `./dotnet-install.ps1 -JsonFile global.json` or `./dotnet-install.sh --jsonfile global.json` (from [dot.net/v1](https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-install-script)), then put its install directory (`%LocalAppData%\Microsoft\dotnet` or `~/.dotnet` by default) first on `PATH`. Then run `git fetch --tags origin`, then `npx nx release --skip-publish --dry-run`. Without the fetch, a local dry run misses the tags created by the workflow, and computes from an older release.

### 1. Independent versions

**How it works.**

-   `release.projectsRelationship` is `independent`, and `release.releaseTag.pattern` is `{projectName}@v{version}`: each package has its own tags, such as `Project2@v1.1.0`.
-   Nx assigns each commit to projects from the files it changes, with the same logic as `nx affected`. A project with no relevant commit since its latest tag gets no new version.
-   The workflow records `git tag --points-at HEAD` before `nx release`, and packs only the tags added by the run. A package that is not released is not packed or pushed.
-   Every package, released or not, is built with the version of its own latest tag: the workflow sets `LAB_VERSION_<Project>` for each one, and `Directory.Build.props` reads it. A released package therefore declares the version of each dependency that is already on the feed.

**In another repository.** Use the [common setup](#common-setup). Two points matter for this behavior:

-   **Pack only the released tags.** Packing every project would push again the versions of the packages that did not change, and the push fails on a version that already exists. Keep the workflow's "Record existing tags on HEAD", "List the tags created by this run" and "Pack the packages of the released tags" steps.
-   **Publish each baseline.** A dependent released before its dependency was ever pushed declares a package that is not on the feed, and its consumers cannot restore it.

**Proven here** (B1, B6): a `feat:` commit in Project2 released only Project2 1.1.0, still depending on Project1 1.0.0, and a run with nothing to release created no tag, release or package.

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

**Proven here** (B4): five real runs committed nothing to `main`, and a hand-made `Project1@v3.0.0` tag followed by a `fix(Project1):` commit gave Project1 3.0.1 (assembly version 3.0.1.0), on which Project2 1.1.4 depends.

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

**Breaking changes and squash merges.** Nx reads the type, the scope and the `!` from the first line of a commit only, and marks it breaking if its body contains the exact text `BREAKING CHANGE:`, anywhere (`parseGitCommit` in `nx/dist/src/command-line/release/utils/git.js`). With GitHub's default squash message, the body lists every branch commit with its own body, so:

-   a `BREAKING CHANGE:` footer on any branch commit makes the squash commit breaking, whatever the PR title says: a `fix(Project1):` PR gave Project1 a major;
-   a `!` on a branch commit (`* feat(Project1)!: ...` in the body) is ignored: the PR title alone decides;
-   `BREAKING-CHANGE:`, which the Conventional Commits specification accepts as a synonym, is ignored.

With the repository's default squash commit message set to "Pull request title" (`squash_merge_commit_title=PR_TITLE`, `squash_merge_commit_message=BLANK`), the squash commit is the PR title plus `(#<number>)`, with no branch commit in its body. The PR title then decides the bump, and a breaking change is marked with `!` in it. A body typed when merging still counts, so a `BREAKING CHANGE:` footer added there works too.

**Proven here** (B3, B12): `docs:`, `fix:`, `feat:` and `feat!:` commits in Project1 gave no change, a patch, a minor and a major; in squash merges, a `BREAKING CHANGE:` footer anywhere in the body gave a major, even a branch commit's, but `BREAKING-CHANGE:` or a `!` on a branch commit did not, and the "Pull request title" setting kept the branch commits out.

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

-   **Who is released.** Nx finds dependents from the project graph, built from the `ProjectReference` items. With `release.version.updateDependents` at its default, `always`, a dependent is released whenever one of its dependencies is, even if its own code did not change. This is transitive: a dependent of a dependent is released too.
-   **Bump size.** A dependent gets **one** bump, the highest of its reasons, even when it is reached through several paths (Project4 depends on Project1 directly and through Project2). Those reasons are "a dependency was bumped" (a patch), plus the commits that affect it. A commit in Project1 also affects Project2, so the commit scope matters:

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

**Proven here** (B2, B3, B10): a `fix:` in Project1 released it and every dependent, transitive and diamond ones included, each once with a patch and each `.nuspec` declaring the new versions, and a consumer of Project2 1.1.1 restored Project1 1.0.1 from the feed.

### 5. Safe experiments

**How it works.**

-   **The feed is the NuGet test gallery, hard-coded.** The workflow's only push uses `NUGET_SOURCE`, set to `https://apiint.nugettest.org/v3/index.json`, and the login step asks int.nugettest.org for a key. The Trusted Publishing policy exists only on that gallery, so the workflow cannot get a key for nuget.org.
-   **No stored key.** The `NuGet/login` step of the `publish` job trades that job's GitHub OIDC token (`id-token: write`) for a NuGet API key valid for one hour. The policy only accepts tokens from this repository's `release.yml`, matched by the GitHub IDs of the owner and the repository. The repository has no secret, and the workflow reads none besides `GITHUB_TOKEN`.
-   **Fail before tagging.** "Validate before tagging" packs the planned versions with package validation ([chapter 11](#11-package-quality)) before `nx release`; a failure stops the run before any tag or GitHub release exists. The NuGet login runs after tagging, in the `publish` job ([chapter 10](#10-production-protections)): a login failure leaves tags without packages, finished by "Re-run failed jobs" once the cause is fixed. `concurrency: release` queues a second run instead of letting two runs tag at once.
-   **Tags first, then packages, with a retry.** A failure after `nx release`, at build, pack or push, leaves tags and GitHub releases without packages, never packages without tags. The job summary then lists the tags that reached GitHub, and the command that finishes the publish:

    ```bash
    gh workflow run release.yml -f dry-run=false -f publish-tags="Project1@v3.0.2 Project2@v1.1.5"
    ```

    This publish-only mode skips `nx release`. It checks out the commit the tags point to (all the tags must point to one commit), then builds, packs and pushes those versions. It pushes with `--skip-duplicate`, so it can finish a partial push and be run again safely. With `-f dry-run=true`, it packs without logging in, and uploads the packages as a run artifact. A failure in the `publish` job alone is simpler: "Re-run failed jobs" re-runs only that job, with the same packages ([chapter 9](#9-failure-handling)).
-   **Dry run by default.** The `dry-run` input defaults to `true`. It runs "Validate before tagging" (build and pack at the planned versions, package validation, the symbols check) and `nx release --skip-publish --dry-run`, skips the build, pack and upload after tagging, and the `publish` job does not run. The run computes, validates and logs the versions, and creates nothing.
-   **Undo, while immutable releases are off.** `gh release delete <tag> --cleanup-tag --yes` deletes a GitHub release and its tag, and running the workflow again recreates them. Since B19, immutable releases and the tag ruleset are on, so this no longer works: a tag cannot be deleted, and a deleted release can never be recreated on its tag ([chapter 10](#10-production-protections)).
-   **Limits of the undo.**
    -   **The feed keeps its packages:** a version already pushed cannot be replaced, so the replayed push fails with 409. The workflow pushes without `--skip-duplicate`, so that a duplicate fails loudly.
    -   **Tags move:** Nx tags the current `HEAD`, so a replayed tag points to a later commit than the one its package was built from.
    -   **Cascaded tags are part of the run:** undo a run by deleting **all** its tags. If a cascaded tag stays, the replay creates a new version of that dependent instead.

**In another repository.** Use the [common setup](#common-setup), and:

-   **Rehearse with dry runs, or experiment on the test gallery.** The pull request check and dry runs write nothing, which is enough to start a real repository ([Applying to another repository](#applying-to-another-repository)). For real releases before going live, create an account and a Trusted Publishing policy on int.nugettest.org, point `NUGET_SOURCE`, `token-service-url` and `audience` at it, and keep immutable releases and the release-tag ruleset off, so that the test tags and releases can be deleted before going live. On either gallery, the login `user` is the profile name of the policy's creator, even when an organization owns the policy, and the organization must have a confirmed email address, otherwise the login fails with HTTP 400.
-   **Go live by changing the target, not the workflow.** Request the reservation of your package ID prefix on nuget.org early, since the NuGet team reviews each request ([Applying to another repository](#applying-to-another-repository), step 1). Create the same policy on nuget.org, set `NUGET_SOURCE` to `https://api.nuget.org/v3/index.json`, and drop `token-service-url` and `audience` (their defaults point at nuget.org). Keep the policy restricted to the workflow file and the package ID prefix.
-   **Keep `dry-run` defaulting to `true`.**
-   **Recover from a failed publish with publish-only mode, not by deleting tags.** Copy the workflow's `publish-tags` input and its steps: "Check the tags to publish and check out their commit", and both "Explain how to finish the publish" steps. Deleting the tags instead would release the next run from a different commit, and lose the GitHub releases. If the tagged commit itself cannot be built, fix it in a new commit and release the next version. The `fail-before-push` input (it fails the `publish` job before the push, on the first attempt) only exists to test this path, and can be dropped.
-   **Decide on immutable releases.** Leave them off while experimenting, so that tags and releases can be deleted and replayed. Turn them on for production releases: a published version then can never be retagged. `gh api repos/<owner>/<repo>/immutable-releases` shows the setting. The lab turned them on in B19.
-   **On the feed, move forward instead of replaying.** To fix a bad version, release the next one, and unlist the bad one on the gallery if needed.

**Proven here** (B5, B7): a dry run created nothing, a replay of two deleted releases recreated them on the current `HEAD` but failed with 409 on the package already pushed, and a run stopped right after `nx release` was finished by a publish-only retry, which a second run skipped as duplicates.

### 6. Adding a package

**How it works.** A new package needs no change to the workflow or to `nx.json`:

-   `@nx/dotnet` turns the new `.csproj` into an Nx project, and `release.projects` (`packages/**`) includes it.
-   The version step reads the projects from the tags reachable from the commit, and the pack step finds the `.csproj` by name (`git ls-files "packages/**/<Project>.csproj"`).
-   Before its baseline tag exists, `nx release` fails for every project, with `No git tags matching pattern "{projectName}@v{version}" for project "Project3"`. After the tag, the new project has nothing to release until a commit changes it.
-   The trusted publishing policy covers new package IDs that match its glob: the first push of `ZeDTK.ReleaseLab.Project3` was accepted.

**In another repository.** Follow [Adding a package](#adding-a-package): name the project like its `.csproj`, add it to the solution, push a baseline tag on the commit that adds it, and publish that baseline with `-f publish-tags=...`. Give the trusted publishing policy a glob on your package ID prefix, with the scope "Push new packages and package versions", so that a new package needs no policy change.

**Proven here** (B9, B10): Project3 and Project4 joined the releases with a baseline tag and a publish-only run each, with no change to the workflow, `nx.json` or the policy, after the dry run had failed on the missing tag.

### 7. Pull request and merge flow

**How it works.** Nx computes the bump from the commits that reach `main` since each project's latest tag, so the merge method decides which messages count:

| Merge method | Commits on `main`                                            | What decides the bump                                                                   |
| ------------ | ------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Squash       | one commit: the PR title, plus a body                        | the PR title, and any `BREAKING CHANGE:` in the body (see [chapter 3](#3-commit-messages-decide-the-bump)) |
| Merge commit | every branch commit, plus `Merge pull request #… from …`     | every branch commit; the merge commit and non-conventional messages are ignored          |

Nx tags the commit the workflow runs on: the squash commit, or the merge commit.

**Checks on pull requests.** [.github/workflows/pr.yml](.github/workflows/pr.yml) builds and tests the PR's merge commit and runs the version script's self-check. It then rebuilds the commit a squash merge gives `main`: the PR branch squashed onto the current tip of the base branch, with the PR title plus GitHub's ` (#<number>)` as the only message (the repository's squash setting is "Pull request title" with a blank body). It runs `nx release --skip-publish --dry-run` on that commit, and the job summary lists the versions the merge releases, or "nothing", with a warning when the title is not a Conventional Commit, or when a scope is not a release project's exact name (Nx splits the scope on commas and trims each part; `Project1.Tests` is not a release project). It also runs when the PR is edited, title or not (see [chapter 10](#10-production-protections) for why description edits are not skipped), and fails when the PR does not merge cleanly. Its permissions are read-only and it does not log in to NuGet.

**In another repository.** Choose one merge method, and disable the others in the repository settings:

-   **Squash (recommended).** One reviewed line, the PR title, decides the bump, and work-in-progress commits on the branch do not matter. Set the default squash commit message to "Pull request title" ([Conventions](#conventions)), and check PR titles: the lab's pull request workflow warns when the title is not a Conventional Commit or its scope is not a release project name, and shows the versions it releases.
-   **Merge commit.** Every branch commit must follow the convention, and its type counts: a `feat` lost in a long branch still gives a minor. A commit-message lint (commitlint) on the branch is then needed.

**Proven here** (B11): the same branch commits (`fix(Project2):`, `feat(Project2):` and a non-conventional one) gave Project2 a patch when squash-merged under a `fix(Project2):` title, and a minor with a merge commit.

### 8. Reverts and dependency updates

**How it works.**

-   **Reverts.** `git revert` writes `Revert "<original subject>"` with the body `This reverts commit <sha>.` Nx turns a commit with that body into the type `revert`, which gives no bump. It does **not** remove the reverted commit: if both are unreleased, the original commit still bumps (a `fix` and its revert gave a patch).
-   **Shared dependency versions.** `Directory.Packages.props` is an input of every project's `build:release` target, so a `fix:` that changes a version there releases every package, even if only one package uses the dependency. The commit scope then caps the others at a patch.
-   **Dependabot.** Its `commit-message.prefix` sets the type of its PR titles:
    -   **NuGet, root entry: `prefix: chore`** (B33). The PRs are titled `chore: Bump <package> from <old> to <new>`, release nothing, and the new version ships with the next real release. `include: scope` adds **no** scope for NuGet.
    -   **Why not `fix`.** The entry used `prefix: fix` until B33, but `Directory.Packages.props` is a single root file, an input of every project, so each unscoped `fix:` bump released every package (B15, B32).
    -   **A scope does not narrow it either.** Retitled `fix(Project2): bump Microsoft.Extensions.Logging.Abstractions to 11.0.1`, the PR check planned a patch for all four packages, Project1 included (B14 saw the same with `feat(Project2):`). A commit counts for every project whose inputs it touches, and a scope that is not the project's name still gives it a patch.
    -   **GitHub Actions: `prefix: fix`**, which gives `fix(deps):` (B27). It releases nothing, since `.github/workflows` belongs to no project, and gets the pull request check's scope warning.
    -   **`@dependabot rebase`** may go unanswered (B32: no reply and no update job on two NuGet PRs after 75 minutes), and on a PR already up to date it is a no-op ("Looks like this PR is already up-to-date with main! If you'd still like to recreate it from scratch, overwriting any edits, you can request `@dependabot recreate`"; B33, where the edited title was left as it was).
    -   **`@dependabot recreate`** rebuilt the PRs within minutes, and, by Dependabot's own words, overwrites any edit, the title included.
    -   **Grouped PRs.** When a grouped PR (TUnit, TUnit.Assertions, TUnit.Engine) is merged, Dependabot closes the single-package PRs it covers ("no longer updatable").

**In another repository.**

-   **Revert a released change with a `fix(<Project>): revert <subject>` commit**, with a body that explains why and does not contain "This reverts commit", so that consumers get a new version without the change. Use `git revert` only for a change not released yet, knowing that the reverted commit still counts.
-   **Keep `Directory.Packages.props` an input of every package.** Since B33, a dependency bump is a `chore:` and releases nothing; a `fix:` bump releases every package, because the file is a build input of each. Removing `{workspaceRoot}/Directory.Packages.props` from the `build:release` inputs in `nx.json` would make the file count for no project (verified locally), not even the one that uses the package, but Nx's cache would then no longer notice a version change, and could replay a build made with the old version: do not use it.
-   **Release dependency bumps as `chore`.** Set Dependabot's `commit-message.prefix` to `chore` for NuGet: a bump releases nothing, and ships with the next real release. **When consumers need the new version now** (a security fix), retitle the Dependabot PR to a plain `fix: bump <package> to <version>` before squash-merging: it patches every package, since the root `Directory.Packages.props` is an input of every project. Do not rely on a scope (`fix(<Project>):`) to narrow it: it does not (B33). A `VersionOverride` on the one project's `PackageReference` would keep the change out of the root file; this was not tested.
-   **Avoid `@dependabot recreate` on a PR whose title you edited**: it overwrites edits. `@dependabot rebase` on an up-to-date PR does nothing.
-   **Tooling updates** (TUnit, Roslynator): with `fix`, each one releases every package; with `chore`, nothing. Two `nuget` entries for the same directory, one per prefix, are refused: Dependabot requires entries for one ecosystem and target branch not to overlap in directories. The lab moves the test-only versions (TUnit) into `packages/project1/test/Directory.Packages.props`, which imports the root file (`<Import Project="$([MSBuild]::GetPathOfFileAbove('Directory.Packages.props', '$(MSBuildThisFileDirectory)..'))" />`) and counts only for the test project. That folder gets its own Dependabot entry with `prefix: chore` and `allow: TUnit*`, and the root entry ignores `TUnit*`. Analyzers run in the packages' own build, so they stay in the root file, and their updates are `chore` like the other root-file bumps. SourceLink needs no package: it is built into the .NET SDK since 8.0.
-   **Pin the .NET SDK.** With `rollForward: latestFeature`, the runner picked up SDK 11.0.101 the day it shipped, without any commit, and its build of the test project failed (`MSB3030` on the `net10.0` apphost; worked around with `UseAppHost=false` in `Project1.Tests.csproj`). `global.json` now pins the exact version with `rollForward: disable`: `setup-dotnet` installs next to the SDKs preinstalled on the runner image, so `latestPatch` would still let a newer preinstalled patch win. A Dependabot `dotnet-sdk` entry (`prefix: chore`, since `global.json` counts for every package) bumps it in a pull request, where the [pull request workflow](#7-pull-request-and-merge-flow) builds and tests it. Developers need that exact SDK installed.

**Proven here** (B13, B14, B15, B33): `git revert` of a released fix released nothing while `fix(Project1): revert ...` gave a new version, a `fix:` dependency bump in `Directory.Packages.props` released all four packages, scoped or not, and Dependabot's `chore:` bumps, at the root or in the test folder, released nothing.

### 9. Failure handling

**How it works.**

-   **Re-running a failed job.** A re-run uses the first attempt's commit and inputs. If that attempt already tagged the commit, `nx release` finds nothing to release, and the run would succeed without publishing. "Check that a re-run released something" fails such a re-run (`github.run_attempt > 1`, no tag created, release tags on `HEAD`), and writes the publish-only command to the job summary. A re-run of a run that tagged nothing behaves as a new run.
-   **Re-running a failed publish.** When only the `publish` job failed, "Re-run failed jobs" (`gh run rerun <run id> --failed`) re-runs that job alone: the `release` job keeps its first attempt, and its outputs, and the re-run downloads the packages the first attempt uploaded. The `publish` job's summary gives that command, and the publish-only command for a partial push (a re-run pushes without `--skip-duplicate`, so it fails on the versions already pushed).
-   **`main` moves during a release.** Nx pushes with `git push --follow-tags --no-verify --atomic`. If `main` moved since the checkout, the push is rejected (`atomic push failed for ref refs/heads/main`, `fetch first`), and with `--atomic`, no tag reaches GitHub. Nx stops before creating the GitHub releases, and "Explain how to finish the publish" says no tag reached GitHub. A **new** run, on the new `HEAD`, releases normally; a re-run would check out the old commit again.
-   **The feed has not indexed the previous release yet.** Package validation restores each package's previous version from the feed. A run started a few minutes after a release used to fail at restore with `NU1102: Unable to find package ... with version (= <the version just released>)`. "Validate before tagging" now first waits for each baseline it needs (`versions.js wait-baselines`): it polls the feed's flat container (`<PackageBaseAddress>/<id>/index.json`, the resource restore reads, without cache-busting) every 30 s, and fails after 10 minutes with the package and version it is missing. A cache-busted request to the feed can list the version before the runner's restore sees it.

**In another repository.**

-   Keep the "Check that a re-run released something" step: without it, a re-run of a failed publish goes green with nothing published.
-   After a rejected push, start a new run, not a re-run.
-   Keep the wait for the baselines before "Validate before tagging".

**Proven here** (B16, B17, B20, B23, B26): a re-run after tagging failed with `Attempt 2 released nothing` and the publish-only retry finished it, a push to `main` during a release left no tag, and a run started right after a release waited for its baselines on the feed instead of failing with NU1102.

### 10. Production protections

**How it works.**

-   **The trusted publishing policy** names the repository owner and the repository by GitHub ID, and the workflow file. A token from another workflow of the same repository is refused (`Workflow mismatch for policy 'dotnet-monorepo-release-lab': expected 'release.yml', actual 'policy-check.yml'`), and so is one from a fork (`No matching trust policy owned by user 'GuyLescalier' was found`). The policy does not restrict the branch or the environment.
-   **Who can publish: anyone with write access.** This is a choice this lab made (B26), not a default to keep: betas publish from any branch, with the same policy as stable versions, and no environment or approval. A new repository makes that choice again ([Residual risks](#residual-risks) lists what closes it). Since the policy only checks the workflow file name, anyone who can push a branch can edit `release.yml` there, run it, and get a publish key: B26 did exactly that, and the login succeeded without approval.
-   **The branch guard blocks mistakes, not misuse.** "Check the pre-release id against the branch" fails the job when `main` would release a pre-release, or another branch a stable version. It protects against a wrong branch or a broken pre-release id computation, not against someone who edits the workflow on a branch.
-   **The feed audit detects mistakes, not a deliberate attacker.** [feed-audit.yml](.github/workflows/feed-audit.yml) runs daily and on demand, with `contents: read` and no NuGet login. `versions.js audit` reads every version of each package from the feed's flat container, unlisted ones included, and fails, listing them in the job summary, when a stable version has no `<Project>@v<version>` tag reachable from `origin/main`, or a pre-release has no matching tag at all (betas from deleted branches keep their tags). It catches a wrong publish and a version published without anyone knowing. Tag creation is open (B4), so someone with write access who publishes on purpose can also push the matching tag on a `main` commit, and the audit passes. It detects; it cannot undo: a pushed version can only be unlisted.
-   **The independent signal is the NuGet account's push notification emails**, which the workflow cannot suppress. To check on nuget.org at go-live; not tested on int.nugettest.org.
-   **Actions are pinned to a commit SHA** (`uses: actions/checkout@<40-hex sha> # v7.0.1`). A tag can be moved to other code; a SHA cannot. With publishing open to every branch, the `publish` job's OIDC token is the publish key, and a compromised action that runs in it is the likeliest way to get one. Dependabot's `github-actions` entry still updates SHA pins: it moves the SHA and rewrites the ` # vX.Y.Z` comment to the new commit's most specific version tag (`VersionCommenter` in dependabot-core's `github_actions` updater).
-   **The repository enforces it** (Settings → Actions → General, "Actions permissions", repository level): **"Require actions to be pinned to a full-length commit SHA"** (`sha_pinning_required: true`), and **"Allow *OWNER*, and select non-*OWNER*, actions and reusable workflows"** (`allowed_actions: selected`) with "Allow actions created by GitHub" on, "Allow actions by Marketplace verified creators" off, and the pattern `NuGet/login@*`. Actions owned by `zedtk` are allowed implicitly. A workflow that breaks either rule fails at startup, with no job, and one combined message: `The action <action>@<ref> is not allowed in zedtk/dotnet-monorepo-release-lab because all actions must be from a repository owned by zedtk, created by GitHub, or match the pattern: NuGet/login@*. All actions must also be pinned to a full-length commit SHA`. GitHub's managed Dependabot job still runs: it uses `github/dependabot-action@main`, not pinned, and is not blocked.
-   **Only the `publish` job can get the key.** Build-time code from any dependency (an npm install script, an MSBuild target in a NuGet package) runs in the `release` job, which has no `id-token` and cannot request the OIDC token. The `publish` job has `id-token: write` only, and runs no repository code: it downloads the packages artifact, checks it, logs in, and pushes with the runner's `dotnet`.
-   **`publish` pushes only what `release` announced.** Before the login, it compares the artifact with the `tags` output of `release`: for each `<Project>@v<version>`, exactly `<Prefix><Project>.<version>.nupkg` and its `.snupkg`. It also reads each file's `.nuspec`, because `dotnet nuget push` uses the ID and version inside the package, not its file name: the ID must start with `<Prefix>`, and `<id>.<version>` must match the file name. A missing file, an extra file or a mismatch fails the job before the login, and the summary lists the files.
-   **What remains.** The split keeps the key away from build code, and the check stops `publish` from pushing anything `release` did not announce. The build can still tamper with the packages it builds, and, through the `release` job's token (`contents: write`), create tags and GitHub releases, which then get published as announced. That is the residual risk; closing it would take isolating tagging from the build, which this lab does not do.
-   **Rulesets.** `main` requires a pull request, refuses force pushes and deletion, and requires the pull request check (the `check` job of `pr.yml`, from the GitHub Actions app) to pass on a branch up to date with `main`. Release tags (`refs/tags/*@v*`) refuse update and deletion. Nx's push leaves `main` untouched (it is already up to date), so the `main` ruleset never blocks a release.
-   **Immutable releases.** Releases created while the setting is on have `immutable: true`; earlier ones stay mutable. Together with the tag ruleset, a published version can no longer be retagged or replayed: recover with the publish-only retry, which writes no ref, or by releasing the next version.

**In another repository.**

-   **Keep the policy restricted** to the workflow file and the package ID prefix.
-   **With more contributors with write access, close the gap**: an environment whose deployment branches are `main` and a protected `next` branch, from which betas are released, with the NuGet policy requiring that environment. A `release.yml` edited on any other branch then gets no key: B26 showed that a branch can get a key without one (step 1), and restricted an environment to `main` (step 2); requiring the environment in the policy was not tested, as the lab chose the simpler setup. Add required reviewers to the environment to gate stable releases as B25 did.
-   **Do not restrict tag creation** in the tag ruleset: `GITHUB_TOKEN` then cannot push the tags (`Cannot create ref due to creations being restricted`), and the GitHub Actions app cannot be a bypass actor (`must be part of the ruleset source or owner organization`). Keeping creation restricted needs a deploy key or a GitHub App token in the workflow, so a stored secret, in an environment restricted to `main`: a repository secret can be read by a workflow on any branch. The tradeoff: anyone with write access can then create a release tag, and a hand-made tag changes the next computed version ([chapter 2](#2-no-version-stored-in-files), B4); a GitHub App token as the only tag creator avoids it.
-   **Turn immutable releases on** for production, and **never delete a release** afterwards: `gh release delete` still deletes an immutable release (only its tag is protected), and the release can then never be recreated (`tag_name was used by an immutable release`).
-   **Never skip a required check's job with `if:`.** A skipped job reports `skipped`, which a required check accepts, and it is the latest run for that commit: a job skipped on a description edit turned a PR whose check had failed from blocked to mergeable. Run the whole check on every event that triggers it, or leave the event out of the triggers.
-   **Pin actions to commit SHAs** in every workflow, not only the release one: `pr.yml` runs on every PR with the repository's token. Resolve the exact tag's commit (`gh api repos/<owner>/<repo>/git/ref/tags/<tag>`, dereferencing an annotated tag through `git/tags/<sha>`).
-   **Enforce pinning and the allowed actions at repository level** once every workflow is pinned: `gh api -X PUT repos/<owner>/<repo>/actions/permissions -F enabled=true -f allowed_actions=selected -F sha_pinning_required=true`, then `PUT .../actions/permissions/selected-actions` with `{"github_owned_allowed":true,"verified_allowed":false,"patterns_allowed":["NuGet/login@*"]}`. Not organization-wide: the organization policy applies to every repository, and would stop the workflows of repositories not yet pinned. An admin adds a new third-party action to the list before a change starts using it ([Conventions](#conventions)). The startup error does not say which rule broke: check both.
-   **Give `id-token: write` to a job that runs no build-time code.** In one job, any code that runs there can request the OIDC token: npm install scripts, MSBuild targets and tasks shipped in any NuGet package, analyzers' build logic, test code. Split the release: `release` (checkout, npm, restore, build, test, `nx release`, pack, upload the `.nupkg` and `.snupkg` as an artifact; `contents: write`, no `id-token`) and `publish` (`needs: release`, `id-token: write` only; download the artifact, `NuGet/login`, `dotnet nuget push` with the runner's `dotnet`; no checkout, no npm, no restore or build). Each job logs whether `ACTIONS_ID_TOKEN_REQUEST_URL` is set, without its value. The tradeoff: the login now runs after tagging, so a login failure is finished by "Re-run failed jobs".
-   **Validate before tagging** ([chapter 11](#11-package-quality)): with these protections, a failure after tagging cannot be undone.

**Proven here** (B18, B19, B25, B26, B28, B29, B30, B32): the policy refused another workflow and a fork; the rulesets refused a direct push to `main` and a tag deletion, and a deleted immutable release could not be recreated; a branch got a publish key with no environment; only the `publish` job could request the OIDC token, and it refused a package `release` had not announced; an unpinned or unlisted action failed at startup and left a PR blocked; and the first stable release from `main` with all of these in place published as expected.

### 11. Package quality

**How it works.**

-   **API compatibility.** The version step sets `LAB_BASELINE_<Project>` to the highest stable tag below the package's version, with the same major, and `Directory.Build.props` turns on `EnablePackageValidation` with it as `PackageValidationBaselineVersion`. Packing fails with `CP0002` (and the other `CP` errors) when a `fix` or a `feat` breaks the public API. A new major has no baseline, so it may break. The baseline package is restored from the feed (`nuget.config` maps `<Prefix>*` to it), so the Build step restores again after the version step.
-   **Tests before tagging.** "Build and test" builds the solution in Release and runs `dotnet test --no-build` on every framework, in every mode, before "Validate before tagging". `global.json` declares Microsoft.Testing.Platform as the test runner, so `dotnet test` (and Nx's inferred `test` target) runs each target framework.
-   **Before tagging.** [tools/nx-release/versions.js](tools/nx-release/versions.js) `plan` calls Nx's programmatic `releaseVersion` with `dryRun: true`, and `gitCommit`, `gitTag` and `stageChanges` set to `false` (without all three, Nx refuses the `release.git` section of `nx.json`). It reads `projectsVersionData[project].newVersion` and writes the planned versions and their baselines; projects not released get their latest tag's version, with the same rule as the `tags` mode used after tagging, so both steps agree. The workflow runs its assert-based `self-check` first. "Validate before tagging" builds and packs each project to be released at its planned version, before `nx release`, in dry runs too, and fails with `missing: <file>` unless each planned version has its `.nupkg` and `.snupkg` (the `publish` job's own check would otherwise fail after tagging). Its plan creates no tag and changes no file, and gives the same versions as `nx release --dry-run`.
-   **Reproducibility.** `ContinuousIntegrationBuild` is `true` on GitHub Actions, so builds are deterministic and the PDBs carry `/_/` paths instead of the runner's. SourceLink, built into the .NET SDK since 8.0 (no `Microsoft.SourceLink.GitHub` package needed), and symbol packages (`.snupkg`) were already on.
-   **Multi-targeting.** `TargetFrameworks` in `Directory.Build.props`. Each `.nuspec` gets one dependency group per framework, each declaring the new versions of the package's dependencies. The SDK prunes a dependency the framework already provides from that framework's group (`Microsoft.Extensions.Logging.Abstractions` appears only under `net10.0`).
-   **Release notes.** `PackageReleaseNotes` is the URL of the package's GitHub release, set only when the version comes from a tag. A dependent released only by the cascade has a short release: "Updated Project1 to 8.2.1".

**In another repository.**

-   **Validate before tagging, not only at pack time.** A validation failure after tagging leaves tags and releases for versions that cannot be packed: the publish-only retry rebuilds the same commit and fails again, and with immutable releases the tags cannot be deleted.
-   **Make the feed a package source**, mapped to your prefix, and publish every baseline: validation needs the previous version of each released package.
-   **Wait for the feed to index a release** before validating the next one ([chapter 9](#9-failure-handling)).
-   **Check a published package** with [dotnet-validate](https://github.com/dotnet/dotnet-validate): `dotnet validate package local <file>.nupkg`, with the `.snupkg` next to it (otherwise every check reports "Missing Symbols").
-   **Adding a target framework** is a `feat:` on a root file: every package gets a minor.

**Proven here** (B20 to B23, B31): a `fix:` removing a public member failed with `CP0002` and a missing `.snupkg` failed a dry run, both before any tag, and packages built in CI are deterministic with valid SourceLink and symbols, with one dependency group per framework and a link to their GitHub release.

### 12. Consuming betas

**How it works.** NuGet ignores pre-release versions unless asked: `dotnet add package` without `--prerelease` takes the latest stable version. With `--prerelease`, it takes the highest version, which is a beta only if one is above the latest stable. A dependent's beta declares the matching beta of its dependencies (`applyPreidToDependents`, [Releases from other branches](#releases-from-other-branches)), so pinning a dependent's beta brings the dependency's beta too.

**In another repository.** Nothing to set up beyond [Releases from other branches](#releases-from-other-branches). Tell consumers to pin a beta explicitly (`--version <beta>`): `--prerelease` alone may give another branch's beta, or a stable version once `main` has released past it.

**Proven here** (B24): a `net11.0` console app got Project2 1.4.1 without `--prerelease`, 1.4.2-beta-feature-b24.0 with it, and, pinned to that beta, Project1 8.3.0-beta-feature-b24.0 as a transitive dependency.
