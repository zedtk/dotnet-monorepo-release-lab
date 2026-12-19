# Residual risks for a small team

This page weighs each [residual risk](adopting.md#residual-risks) left by the protections of [behavior 10](behaviors/10-production-protections.md). It recommends options for a **production repository with two maintainers**, publishing to nuget.org.

**The lab chose differently for item 1.** It publishes betas from any branch, with no environment and a single policy. It has adopted items 2 B, 4 F and 6 A. It uses the automatic dependency submission of item 4 H. It tested item 4 B, lock files, and didn't adopt it. Its organization has every account measure below, except the audit log habit, which is up to its maintainer. The [demo plan](../release-lab-demo-plan.md) records each decision.

## Summary

| # | Risk | Threats | Recommendation | Effort |
| --- | --- | --- | --- | --- |
| All | — | Stolen account | Passkeys, classic tokens restricted, short-lived fine-grained tokens | Trivial |
| 1 | [Publish key from any branch](#1-anyone-with-write-access-can-get-a-publish-key) | Stolen account, honest mistakes | Environment `nuget` for `main` + `next`, required by the policy; rehearse on the test gallery | Small |
| 2 | [Releasing your own change](#2-anyone-with-write-access-can-release-their-own-change-as-stable) | Stolen account, honest mistakes | A maintainers team as required reviewers on the release machinery; watch the repository | Small |
| 3 | [Audit fooled](#3-a-deliberate-publish-can-pass-the-feed-audit) | Stolen account, supply chain | Both maintainers own the nuget.org organization and read the push emails | Trivial |
| 4 | [Build tampering](#4-the-build-can-tamper-with-its-packages-and-create-tags-and-releases) | Supply chain | `npm ci --ignore-scripts`, `persist-credentials: false`, cooldown; lock files tested, not adopted | Small |
| 5 | [Tags without packages](#5-a-login-failure-leaves-release-tags-without-packages) | Honest mistakes | Keep the runbook; a beta after a policy change; check the policy's status | None |
| 6 | [Compromised action](#6-a-compromised-action-at-a-newer-commit) | Supply chain | Dependabot cooldown + quick bump review, enforced by item 2 B | Trivial |
| 7 | [Version can't be withdrawn](#7-a-pushed-version-cannot-be-withdrawn) | All three | Write the runbook: unlist, deprecate, advisory, support, next version | Trivial |

Several options are untested: see [before relying on them](#before-relying-on-them).

## Three threats

With only two maintainers, a rogue insider isn't a realistic threat. Each item is linked to one or more of these three:

-   **Stolen account.** Someone takes over one maintainer's GitHub account: a stolen browser session, a leaked classic access token with `repo` scope, a compromised machine. Below, "anyone with write access" means anyone who steals either login.
-   **Supply chain.** A compromised action, npm package or NuGet package runs inside the workflow.
-   **Honest mistakes.** Far more likely than an attack.

Each option is rated against the threats of its item:

-   **Stops**: one stolen account, or one compromised dependency, can no longer do it alone.
-   **Limits**: it becomes harder, smaller or visible, but stays possible.
-   **Detects**: it is noticed afterwards, not prevented.
-   **None**: no protection against that threat.

Options that protect against none of their item's threats are left out. The notes under each table give the details.

## For every item: protect the accounts

**Threat: stolen account.** Nothing on this page holds against a stolen **admin** account, which can turn every protection off. These measures make an account harder to steal, and limit what a stolen token can do.

| Measure | Stolen account | Cost |
| --- | --- | --- |
| Passkeys or security keys, on GitHub and nuget.org | Limits: they resist phishing | Trivial |
| Organization setting: restrict classic tokens, approve fine-grained ones | Limits: old broad tokens stop working | Trivial |
| Fine-grained tokens with a short expiry | Limits: a leaked token expires, and reaches less | Trivial |
| Tools keep their tokens in the system keyring, not in environment variables | Limits: other processes can't read the token | Trivial |
| Read the organization's audit log now and then | Detects changes to rulesets and settings, and bypass merges | Small, ongoing |

-   **Passkeys:** unlike one-time codes, they can't be phished.
-   **Token restrictions:** a forgotten classic token with `repo` scope stops working, and new fine-grained tokens need an owner's approval. Check which of your tools still use classic tokens.
-   The approval doesn't cover owners. GitHub's docs say: "Fine-grained personal access tokens created by organization owners will not need approval" ([token policy](https://docs.github.com/en/organizations/managing-programmatic-access-to-your-organization/setting-a-personal-access-token-policy-for-your-organization)). So it only covers members who aren't owners. With two maintainers who are both owners, the maximum lifetime and the passkeys matter more.
-   **Fine-grained tokens:** scope each one to the repositories it needs. An organization setting can require them to expire within a maximum lifetime, such as 90 days. Without it, the default allows 366 days.
-   **Keyring:** let `gh` keep its own OAuth token in the system keyring (`gh auth login`). A `GITHUB_TOKEN` or `GH_TOKEN` environment variable can be read by any process that runs as you, including build scripts and agents.
-   **Audit log:** use the organization's page, which works on GitHub Free. Its API needs Enterprise Cloud. A bypass merge shows with the filter `action:protected_branch.policy_override`, naming the admin but not the PR or commit: match it with the ruleset's rule suites.

## 1. Anyone with write access can get a publish key

**Threats: stolen account, honest mistakes.**

**Why it's a risk.** The NuGet Trusted Publishing policy checks only the owner, the repository and the workflow file name `release.yml` ([Trusted Publishing](https://learn.microsoft.com/en-us/nuget/nuget-org/trusted-publishing)). It can also name an environment, and NuGet checks the environment only if the policy sets one. A GitHub policy has no branch field, and nothing about the version.

So anyone who can push a branch can edit `release.yml` on that branch. For example, they can remove the "Check the packages" step, or push any `<Prefix>*` ID at any version. Then they run it with `workflow_dispatch`. The `publish` job gets a one-hour API key, with no review and no merge. That key can push a **stable** version of any package matching the glob. So "betas from any branch" really means "a publish key from any branch".

Fork PRs don't open this hole, because they get no `id-token`. And the `GITHUB_TOKEN` can't start a workflow, since it has no `actions: write`.

| Option | Stolen account | Honest mistakes | Cost |
| --- | --- | --- | --- |
| A. Push notification emails, as now | Detects: nuget.org sends them anyway | None: the guard already covers it | None |
| B. Environment `nuget` for `main` + protected `next`, required by the policy | Limits: a key needs a merged PR | Stops runs from feature branches | Small |
| C. B, plus the other maintainer's approval for stable versions | Stops it for stable versions, with item 2 B | Limits, if the reviewer reads the dry run | Medium |
| D. Betas on another feed; nuget.org only from `main` | Limits on nuget.org, but opens a hole | Stops stable versions from branches | High |

-   **A.** The branch guard already refuses a stable version from a branch. Removing the guard from the workflow isn't a mistake.
-   **B.** `publish` declares `environment: nuget`. Only `main` and a protected `next` can deploy to that environment, and the policy requires it.
    -   An edit pushed to a feature branch can no longer get a key. But one account can still merge a PR into `main` alone, and release.
    -   With the maintainers team's approval ([item 2](#2-anyone-with-write-access-can-release-their-own-change-as-stable), B), that account can't change the workflow. It can still ship malicious package code.
    -   It adds one mistake: if the environment names don't match, the login fails after tagging ([item 5](#5-a-login-failure-leaves-release-tags-without-packages)).
    -   Cost: no secret, a few lines of YAML, one policy edit. Betas come only from `next`, which needs a ruleset.
-   **C.** A first job, before tagging, uses an approval-only environment with a required reviewer and "prevent self-review". Stable versions publish through the environment `nuget-stable`, for `main` only. Betas publish through `nuget-beta`, for `next` only. Each environment has its own policy.
    -   Without item 2 B, an edited workflow merged into `next` gets a beta key. That key can push stable versions too, so betas aren't protected.
    -   The approval must come before tagging. In `publish`, a rejection or an expired wait would leave tags without packages.
    -   Cost: every stable release waits for the other maintainer. Betas don't.
-   **D.** Any branch can push any version to the beta feed, stable ones included. Consumers who map your prefix to both feeds get the highest version. Cost: a second credential, two feeds to audit, and a second feed for consumers. The credential is a secret, or a `GITHUB_TOKEN` with `packages: write`, which the build can read. It breaks [behavior 12](behaviors/12-consuming-betas.md).

**Recommendation: B, with item 2 B.** Add C only if both maintainers are willing to coordinate every stable release. Don't do D. B and C are **untested**: rehearse them on the test gallery. Run an edited `release.yml` from a feature branch. Then check that GitHub blocks the environment, or that `NuGet/login` gets refused.

## 2. Anyone with write access can release their own change as stable

**Threats: stolen account, honest mistakes.**

**Why it's a risk.** The `main` ruleset requires 0 approvals. An author can merge a PR as soon as `check` passes, then run `release.yml` on `main`. Nobody else ever sees the code that went into a stable version.

The most dangerous changes alter _what gets built or how it gets published_: `.github/`, `tools/nx-release/`, `Directory.Build.*`, `nuget.config`, `global.json`, `package.json`. An MSBuild target in [Directory.Build.targets](../Directory.Build.targets) can inject anything into every package.

| Option | Stolen account | Honest mistakes | Cost |
| --- | --- | --- | --- |
| A. 1 approval on every PR | Stops one account merging alone | Limits: every change gets a second look | High |
| B. A maintainers team as required reviewers on the release machinery, 0 approvals elsewhere | Limits: blocks workflow and build changes | Limits, where a mistake costs most | Low |
| C. Review once per release ([item 1](#1-anyone-with-write-access-can-get-a-publish-key), C) | Stops it for stable versions | Limits, if the reviewer reads the diff | Medium |
| D. Both maintainers watch the repository | Detects a merge you don't recognize | Detects a merge that looks wrong | Trivial |
| E. Habits: beta first, package validation, tests | None | Limits: problems show up early | None |

-   **A.** An admin bypass still gets through. Every typo fix waits for the other maintainer, and Dependabot PRs pile up.
-   **B.** The `main` ruleset's `required_reviewers` names a team with both maintainers, the paths of the release machinery and 1 approval. It requests the team by itself: no `CODEOWNERS` file is needed.
    -   One account can no longer change the workflow or the build alone. It can still merge malicious package code, because only PRs touching those paths wait.
    -   An author's own approval doesn't count, so the other maintainer approves. This is untested with two members.
    -   Code owner review isn't enough instead: GitHub waives it for an author who is the only code owner of the changed files.
    -   An agent that uses a maintainer's `gh` token can give that approval. GitHub records it as the maintainer's. The control then rests on the agent asking first ([AGENTS.md](../AGENTS.md)).
-   **C.** The reviewer reads the diff since the last tag: one approval per release, not per PR.
-   **D.** Each merge to `main` then emails the other maintainer.
-   **E.** A broken change shows up in a beta, or fails before tagging.

**Recommendation: B, D and E.** Add C only when outside contributors get write access. If one maintainer is often unavailable, add a ruleset bypass in "pull requests only" mode: bypassing becomes an explicit action that shows up in the logs, instead of a silent one.

## 3. A deliberate publish can pass the feed audit

**Threats: stolen account, supply chain.**

**Why it's a risk.** The [feed audit](../.github/workflows/feed-audit.yml) checks that every version on the feed has a release tag, and that stable tags are reachable from `origin/main`. Tag creation is open. So whoever publishes a malicious version can also push the tag `<Project>@v<version>` on any commit of `main`. That can be:

-   a stolen account, via [item 1](#1-anyone-with-write-access-can-get-a-publish-key),
-   a compromised action in `publish` that keeps the key ([item 6](#6-a-compromised-action-at-a-newer-commit)),
-   a compromised build dependency in `release`, which holds `contents: write` ([item 4](#4-the-build-can-tamper-with-its-packages-and-create-tags-and-releases)).

The audit can't tell that the package on the feed wasn't built from that commit: it detects **mistakes, not attackers**. A tag created by hand also changes the next computed version ([behavior 2](behaviors/02-no-version-stored-in-files.md)).

| Option | Stolen account | Supply chain | Cost |
| --- | --- | --- | --- |
| A. Push notification emails, both maintainers owning the nuget.org organization | Detects: the workflow can't turn them off | Detects a key stolen by an action too | Free |
| B. A GitHub App as the only tag creator | Limits: hand-pushed tags are refused | Limits, only if no build code sees its token | High |
| C. The audit rebuilds each package and compares | Detects a package not built from its tag | Detects tampering at publish time only | Very high |
| D. A code-signing certificate registered on nuget.org | Stops it, if signing needs more than GitHub | Limits: unsigned packages are refused | High |

-   **A.** Every email must match a release one of you started.
-   **B.** The ruleset restricts tag creation. The App's key sits in an environment that only `main` can use, because a repository secret can be read on any branch.
    -   One account can still merge a workflow change and release, unless item 2 B blocks it.
    -   The App token must stay in a job that runs no build code ([item 4](#4-the-build-can-tamper-with-its-packages-and-create-tags-and-releases), A). Otherwise the build can steal it.
    -   Cost: an App to create and maintain, a private key to store and rotate, and the end of the "no secrets" property.
-   **C.** NuGet packages aren't easily byte-for-byte reproducible. And a dependency that changes every build the same way stays undetected.
-   **D.** Once a certificate is registered, nuget.org fails the validation of every new version that isn't signed with it. It doesn't publish that version ([Package signing certificates](https://learn.microsoft.com/en-us/nuget/nuget-org/package-signing-certificates)).
    -   It stops a stolen account only if signing needs more than a GitHub account. For example, the key sits in a cloud signing service, reached only through an environment with a required reviewer.
    -   A key stolen by an action can't publish unsigned packages. But a compromised build still gets its packages signed.
    -   Cost: a certificate every year, a signing service, and every future version must be signed.

**Recommendation: A, and check at go-live that both maintainers get the emails** ([step 14](adopting.md#applying-to-another-repository)). Revisit B or D if the team grows, or if you add more privileged automation. Item 1 B already makes this risk much smaller, because a branch can no longer get a key.

## 4. The build can tamper with its packages, and create tags and releases

**Threat: supply chain.**

**Why it's a risk.** The `release` job runs a lot of third-party code with `contents: write`:

-   `npm ci`, including install scripts and the code of nx itself,
-   `dotnet restore` and `dotnet build`, including MSBuild targets from NuGet packages, analyzers and source generators,
-   the tests, including TUnit.

A compromised dependency could:

-   **change the `.nupkg` files** between pack and upload. `publish` only checks file names, IDs and versions, not the contents.
-   **create tags and GitHub releases**, or push branches, using the `GITHUB_TOKEN`. `actions/checkout` leaves that token in `.git/config` by default, where any later step can read it.

It can't get the NuGet key (no `id-token`), move existing tags (ruleset), push to `main` (ruleset), or start a workflow (no `actions: write`). Those limits come from the existing setup and are worth keeping.

| Option | Supply chain | Cost |
| --- | --- | --- |
| A. Split the job, and tag with `git` and `gh` only | Limits: no stray tags, releases or branches | Medium to high |
| B. NuGet lock files in locked mode | Limits: a swapped package fails the restore | Medium. Tested, not adopted |
| C. `npm ci --ignore-scripts` | Limits: install scripts don't run | Low, **if nx still works** |
| D. `persist-credentials: false`, the token only in the tagging step | Limits: build steps can't read the token | Low. Untested |
| E. Tests in a separate read-only job | Limits: test packages never get write access | Medium |
| F. A Dependabot cooldown on version updates | Limits: most bad versions are pulled first | Trivial |
| G. Few build and test dependencies, each bump reviewed | Limits: fewer ways in | Ongoing, small |
| H. Our own dependency submission, on `main` only, instead of automatic submission | Limits: no write token for the code of any branch | Medium. Not built |

-   **A.** A `build` job with `contents: read` builds, tests, packs and plans the versions. A `tag` job with `contents: write` uses **only `git` and `gh`, no nx**. `nx release` is itself npm code, so the `tag` job has to rebuild the tagging and the changelog without nx. This doesn't close package tampering: the package is the build's output, whichever job builds it.
-   **B.** `RestorePackagesWithLockFile`, with locked mode in CI. The restore then fails with [NU1403](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1403) when a package's content differs from its lock file entry. A compromised version that you accepted in a bump still gets in. **Tested, not adopted:**
    -   **Cost:** Dependabot doesn't update the lock files of the projects that get a package transitively (`CentralTransitive`). Their check fails with NU1004 until a maintainer commits the regenerated lock files. Dependabot then stops rebasing that PR. Fork snapshots, which rename the package IDs, and Dependabot's own restore must run unlocked.
    -   **What it would add:** little for packages that come only from nuget.org. [Signature verification](https://learn.microsoft.com/en-us/dotnet/core/tools/nuget-signed-package-verification) is on by default at restore, on Linux with .NET 8 SDKs and later. It blocks a signed package whose content changed (NU3008). But it installs a package with an untrusted signature as unsigned, without warning ([package trust boundaries](https://learn.microsoft.com/en-us/nuget/consume-packages/installing-signed-packages)). A lock file's hash would catch that.
    -   NuGet's [lowest-applicable-version rule](https://learn.microsoft.com/en-us/nuget/concepts/dependency-resolution) already resolves the same versions on nuget.org, which doesn't allow deletions.
-   **C.** The code of nx itself still runs. Test that nx works without its install scripts.
-   **D.** Configure git's credentials only in the "Create release and tags" step. A dependency can still change files that the tagging step runs later, such as `node_modules` or git hooks.
-   **E.** `release` then builds only the packable projects, so test-only packages, such as TUnit and its source generators, never run with `contents: write`. Cost: a second build, and `release` builds projects instead of the solution.
-   **F.** See [item 6](#6-a-compromised-action-at-a-newer-commit), A.
-   **G.** Review each dependency bump, and don't let tools fetch new code around that review. Nx Console offers to run `npx nx@latest configure-ai-agents`. That command ignores the pinned Nx version and the cooldown. It writes agent instructions (`.github/skills`, the nx section of `AGENTS.md`) that local agents read before any review. Change agent files only through a reviewed PR ([AGENTS.md](../AGENTS.md)).
-   **H.** Static analysis reads the direct dependencies in the `.csproj` files, but not `Directory.Build.props` or the transitive packages. Automatic dependency submission gives them to Dependabot, so that alerts and security updates work for them too. But GitHub's workflow has drawbacks:
    -   It runs on every push to any branch, Dependabot's included. It restores the branch with a `Contents: write` token. On the same Dependabot branch, `pr.yml` gets `Contents: read`.
    -   So the branch's own MSBuild files (`Directory.Build.*`, the `.csproj` files) run with a token that can push branches. That token can also create a release tag: the tag ruleset blocks only updates and deletions.
    -   The restored packages' `build/` files don't run. NuGet evaluates the projects for restore with `ExcludeRestorePackageImports=true`.
    -   The workflow isn't bound by the SHA-pinning policy: it runs `actions/setup-dotnet@v6`, a tag.
    -   GitHub can change the workflow at any time. Its docs list .NET 8 to 10 only, although SDK 11 worked.

    The alternative is a pinned workflow of our own, on `push` to `main` only. A read-only job restores and lists the resolved versions (`dotnet list package --include-transitive --format json`). A second job, with `contents: write`, posts them to the dependency submission API with `gh api`. Like `publish`, that job runs no repository code. Cost: about 60 lines to maintain, and automatic submission turned off.

    **Kept, after measuring** (B41, the maintainer's choice). With submission off, static analysis gave an alert only for a direct runtime dependency, within seconds. A vulnerable transitive package and a tool in `Directory.Build.props` got none. With it on, alerts for direct, transitive and tool packages come within minutes. That outweighs this risk, which is narrow: restore runs only the branch's own MSBuild files, not package code, and Dependabot's branches change only versions. Revisit with the pinned workflow if outside contributors get write access, or if GitHub adds a setting to run submission on `main` only. NuGet Audit sees all three kinds in every restore, so the strict Monday run is the safety net if submission is ever turned off.

**Recommendation: C, D and F now, G always.** B was tested and not adopted: its recurring manual step outweighs a narrow benefit. E, A and H can wait until outside contributors get write access, or until stray tags actually become a problem. Package tampering by a compromised build dependency remains whatever you pick: choosing and reviewing dependencies carefully is the real defense.

## 5. A login failure leaves release tags without packages

**Threat: honest mistakes.**

**Why it's a risk.** This is about consistency and availability, not security. A release validates, tags, creates immutable GitHub releases, and uploads the artifact. Only then does `publish` log in and push.

If the login fails, the tags and releases already exist, but the packages don't. That can happen if:

-   the policy was deleted, misconfigured, or became inactive;
-   the NuGet organization's email isn't confirmed (HTTP 400);
-   the token service is down;
-   `user:` is wrong.

Consumers then see a release they can't install, and the version number is used up for good.

**The order is still right:** pushing first would be worse. A package on the feed with no tag is permanent, and can't be explained. Tags without packages can be finished later.

| Option | Honest mistakes | Cost |
| --- | --- | --- |
| A. Keep the runbook | Limits: the release gets finished | None |
| B. A preflight job that only logs in, before tagging | Stops configuration errors, not outages | Low |
| C. A beta first after any policy change | Limits: a failure costs only a beta version | Habit |
| D. Check the policy's status before a release | Limits: catches an inactive policy | Trivial |

-   **A.** "Re-run failed jobs" while the artifact still exists, otherwise the `publish-tags` publish-only run ([behavior 9](behaviors/09-failure-handling.md)). Already written and proven.
-   **B.** It adds one more job holding a key: one more place for a compromised action ([item 6](#6-a-compromised-action-at-a-newer-commit)).
-   **C.** A dry run doesn't test the login, so make the next real release a beta.
-   **D.** NuGet's [Trusted Publishing](https://learn.microsoft.com/en-us/nuget/nuget-org/trusted-publishing) documentation gives two ways a policy becomes inactive:
    -   A policy owned by an organization becomes inactive when its creator is removed from that organization. It becomes active again if they are added back.
    -   A policy can start "temporarily active" for 7 days, usually for a private repository. If nothing is published in those 7 days, it becomes inactive.

    Check the policy's status on nuget.org after any change to the organization's members, and before the first release.

**Recommendation: A, C and D.** For two maintainers, the most likely cause is a configuration change you just made yourselves. B adds a little exposure for a small gain.

## 6. A compromised action at a newer commit

**Threat: supply chain.**

**Why it's a risk.** Pinning to a SHA freezes code, but each Dependabot bump moves to a **new** SHA, whose code you never read. That's how the tj-actions/changed-files compromise (March 2025) reached repositories that accepted the update.

The riskiest actions are the ones next to the key: `NuGet/login` and `actions/download-artifact` in `publish`. Next come the ones holding `contents: write`: checkout, setup-dotnet, setup-node, upload-artifact. Dependabot's own job runs `github/dependabot-action@main`. You can neither pin nor block it, so you have to trust GitHub for it.

| Option | Supply chain | Cost |
| --- | --- | --- |
| A. A 7-day cooldown in [dependabot.yml](../.github/dependabot.yml) | Limits: most compromises are found first | Very low |
| B. A short review of each action bump, enforced by item 2 B | Limits: catches the visible signs | Minutes per PR |
| C. A short allowed list of actions | Stops a new third-party action without an admin | None |
| D. Fewer actions in `publish` | Limits: only `NuGet/login` stays next to the key | Low to medium |

-   **A.** `cooldown: default-days: 7` on every entry delays version updates: most compromises are found and removed within days, before the bump is even proposed. All four ecosystems accept it. Set it explicitly: without it, Dependabot proposed a NuGet version three hours after its release, although its docs give a 3-day default.
    -   **No cooldown delays a security update.** GitHub's docs say so. Also, each NuGet security job runs for the vulnerable project's folder, where no entry's settings apply. Dependabot proposes the minimum patched version within minutes. So the review of that PR is the only check on the new version.
-   **B.** The maintainers team's approval on `.github/` ([item 2](#2-anyone-with-write-access-can-release-their-own-change-as-stable), B) makes the review happen. Check that:
    -   the new SHA matches a release tag of the expected repository. It must not be an impostor commit: a fork's commit, which GitHub also serves through the parent repository;
    -   the release notes and the commit list look normal;
    -   nothing unexpected changed in `dist/`. Compiled code is hard to read.
-   **C.** Already the case: GitHub's actions and `NuGet/login`. GitHub-managed workflows aren't bound by the policy (item 4 H).
-   **D.** For example, download the artifact with `gh run download` instead of `actions/download-artifact`.

**Recommendation: A, B and C now.** D is a nice extra.

## 7. A pushed version cannot be withdrawn

**Threats: stolen account, supply chain, honest mistakes**, whichever one published the version.

**Why it's a risk.** nuget.org never deletes versions: unlisting only hides a version from search and floating version ranges, and an exact `Version="1.2.4"`, or a lock file, still restores it. Your immutable release and tag stay too, so a broken or malicious version keeps reaching anyone who already depends on it.

The steps below add up rather than compete:

| Step | Stolen account and supply chain | Honest mistakes |
| --- | --- | --- |
| 1. **Unlist** the version on nuget.org | Limits: new consumers no longer pick it | Limits, the same way |
| 2. **Mark it deprecated** on nuget.org | Limits: tools warn, nothing blocks | Limits, the same way |
| 3. **Publish a GitHub security advisory** | Limits: every restore warns | Limits, for a security bug only |
| 4. **Contact NuGet support** | Stops it for malware: they remove it | None: they don't delete for a bug |
| 5. **Release the next version** with the fix | Limits: consumers who update get rid of it | Limits, the same way |

-   **2.** Give the reason "Critical bugs", and the next version as the alternative. Visual Studio and `dotnet list package --deprecated` show the warning.
-   **3.** Once the advisory is in the GitHub Advisory Database, NuGetAudit warns at every restore (NU1901–NU1904). It is the strongest warning.

**Recommendation: write these 5 steps as a short runbook now**, while nothing is urgent. Prevention is already in place for mistakes: beta first, package validation, tests before tagging ([behavior 11](behaviors/11-package-quality.md)).

## Before relying on them

These options are untested, or depend on details to check first:

-   whether the NuGet policy really refuses a token without its environment, and whether two policies can share one glob (item 1, B and C);
-   whether the maintainers team's approval behaves the same with two members: the lab's team has one (item 2, B);
-   whether nx works with `--ignore-scripts` (item 4, C);
-   whether `nx release` pushes its tags with credentials set only in its step (item 4, D);
-   whether a NuGet security job applies an entry's settings, cooldown included, when an entry names its folder (item 6, A).
