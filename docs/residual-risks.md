# Residual risks for a small team

This page covers each [residual risk](adopting.md#residual-risks) in detail: why it is a risk, the options that would close it, and a recommendation for a small open source organization of two maintainers. [Behavior 10](behaviors/10-production-protections.md) explains the protections already in place.

## Three threats

With only two maintainers, a rogue insider isn't a realistic threat. Each item below is linked to one or more of these three:

-   **Stolen account.** Someone takes over one maintainer's GitHub account: a stolen browser session, a leaked classic access token with `repo` scope, a compromised machine. Below, "anyone with write access" means anyone who steals either of your logins.
-   **Supply chain.** A compromised action, npm package or NuGet package runs inside the workflow.
-   **Honest mistakes.** Far more likely than an attack.

Each option is rated against the threats of its item:

-   **Stops**: one stolen account, or one compromised dependency, can no longer do it alone.
-   **Limits**: it becomes harder, smaller or visible, but stays possible.
-   **Detects**: it is noticed afterwards, not prevented.
-   **None**: no protection against that threat.

Options that protect against none of the threats of their item are left out.

## For every item: protect the accounts

**Threat: stolen account.** Nothing on this page holds against a stolen **admin** account, which can turn every protection off. These measures make an account harder to steal, and limit what a stolen token can do:

| Measure | Stolen account | Cost |
| --- | --- | --- |
| Passkeys or security keys for both of you, on GitHub and nuget.org | Limits: they resist phishing, unlike one-time codes | Trivial |
| In the organization's settings, restrict access with classic personal access tokens, and require approval for fine-grained ones | Limits: a forgotten classic token with `repo` scope stops working. **Check** how the approval applies to owners | Trivial. Check which of your tools still use classic tokens |
| Fine-grained tokens with a short expiry, scoped to the repositories they need | Limits: a leaked token expires, and reaches less | Trivial |
| Read the organization's audit log now and then | Detects: changes to rulesets, environments and settings show up | Small, ongoing |

## 1. Anyone with write access can get a publish key

**Threats: stolen account, honest mistakes.**

**Why it's a risk.** The NuGet Trusted Publishing policy only checks three things: the owner, the repository and the file name `release.yml`, plus an optional environment. It has no branch field, and nothing about the version. So anyone who can push a branch can:

-   edit `release.yml` on that branch, for example removing the "Check the packages" step or pushing any `<Prefix>*` ID at any version, and
-   run it with `workflow_dispatch`.

The `publish` job then gets a one-hour API key with no review and no merge. That key isn't limited to beta versions: it can push a **stable** version of any package matching the glob. So "betas from any branch" really means "a publish key from any branch".

A pull request from a fork doesn't open this hole, because fork PRs get no `id-token`. And the `GITHUB_TOKEN` can't start a workflow, since it has no `actions: write`.

**Options:**

| Option | Stolen account | Honest mistakes | Cost for 2 people |
| --- | --- | --- | --- |
| A. Push notification emails, as now | Detects: nuget.org sends them whatever the workflow does | None: the branch guard already refuses a stable version from a branch | None |
| B. One environment `nuget` that only `main` and a protected `next` can deploy to; `publish` declares `environment: nuget`, and the policy requires it | Limits: an edit on a feature branch can no longer get a key, but one account can still merge a PR into `main` alone and release. With `CODEOWNERS` ([item 2](#2-anyone-with-write-access-can-release-their-own-change-as-stable), B), it can't change the workflow, but can still ship malicious package code | Stops a run from a feature branch. Adds one mistake: if the environment names don't match, the login fails after tagging ([item 5](#5-a-login-failure-leaves-release-tags-without-packages)) | Small: no secret, a few lines of YAML, one policy edit. Betas come only from `next`, with a ruleset on `next` |
| C. B, with stable versions behind the other maintainer's approval: a first job, before tagging, on an approval-only environment with a required reviewer and "prevent self-review"; `publish` on `nuget-stable` (`main` only); betas on `nuget-beta` (`next` only), with one policy each | Stops it for stable versions, with `CODEOWNERS`. Without it, an edited workflow merged into `next` gets a beta key, which can push stable versions too. Not for betas | Limits, if the reviewer reads the dry run. The approval must come before tagging: in `publish`, a rejection or an expired wait leaves tags without packages | Medium: every stable release waits for the other person. Betas don't |
| D. Betas on another feed; nuget.org only reachable from `main`, through an environment | Limits on nuget.org, like B. Opens a new hole: any branch can push any version, stable ones included, to the beta feed, and consumers who map your prefix to both feeds get the highest version | Stops a stable version from a branch reaching nuget.org | High: a second credential (a secret, or a `GITHUB_TOKEN` with `packages: write` that the build can read), two feeds to audit, a second feed for consumers. Breaks [behavior 12](behaviors/12-consuming-betas.md) |

**Recommendation: B, with item 2's `CODEOWNERS`.** Add C only if you are both willing to coordinate every stable release. Don't do D. Both B and C are **untested**: rehearse them on the test gallery. Run an edited `release.yml` from a feature branch and check that GitHub blocks the environment, or that `NuGet/login` gets refused.

## 2. Anyone with write access can release their own change as stable

**Threats: stolen account, honest mistakes.**

**Why it's a risk.** The `main` ruleset requires 0 approvals. An author can open a PR, merge it as soon as `check` passes, and then run `release.yml` on `main`. Nobody else ever sees the code that went into a stable version.

The most dangerous changes are the ones that change _what gets built or how it gets published_: `.github/`, `tools/nx-release/`, `Directory.Build.*`, `nuget.config`, `global.json`, `package.json`. An MSBuild target in [Directory.Build.targets](../Directory.Build.targets) can inject anything into every package.

**Options:**

| Option | Stolen account | Honest mistakes | Cost for 2 people |
| --- | --- | --- | --- |
| A. 1 approval on every PR | Stops one account from merging alone, except through an admin bypass | Limits: every change gets a second look | High friction: every typo fix waits for the other person. Dependabot PRs pile up |
| B. A `CODEOWNERS` file listing both of you on the sensitive paths, with "Require review from Code Owners" and 0 general approvals | Limits: one account can no longer change the workflow or the build, but can still merge malicious package code | Limits, where a mistake costs the most | Low: only PRs that touch the release machinery wait. **Check** that a ruleset with 0 approvals still enforces code owner review |
| C. Review once per release: [item 1](#1-anyone-with-write-access-can-get-a-publish-key), C | Stops it for stable versions | Limits, if the reviewer reads the diff since the last tag | Medium: one approval per release, not per PR |
| D. Both of you watch the repository, so each merge to `main` emails the other | Detects a merge you don't recognize | Detects a merge that looks wrong | Trivial |
| E. Habits: beta first, package validation, tests | None | Limits: a broken change shows up in a beta, or fails before tagging | None |

**Recommendation: B, D and E.** Add C only when outside contributors get write access. GitHub doesn't let authors approve their own PR, so the other person must approve. If one of you is often unavailable, add a ruleset bypass in "pull requests only" mode: bypassing becomes an explicit action that shows up in the logs, instead of a silent one.

## 3. A deliberate publish can pass the feed audit

**Threats: stolen account, supply chain.**

**Why it's a risk.** The [feed audit](../.github/workflows/feed-audit.yml) checks that every version on the feed has a release tag, and that stable tags are reachable from `origin/main`. Tag creation is open, so whoever publishes a malicious version can also push the tag `<Project>@v<version>` on any commit of `main`. That can be a stolen account (via [item 1](#1-anyone-with-write-access-can-get-a-publish-key)), a compromised action in `publish` that keeps the key ([item 6](#6-a-compromised-action-at-a-newer-commit)), or a compromised build dependency in `release`, which holds `contents: write` ([item 4](#4-the-build-can-tamper-with-its-packages-and-create-tags-and-releases)).

The audit can't tell that the package on the feed wasn't built from that commit. It detects **mistakes, not attackers**. There's a side effect too: a tag created by hand changes the next computed version ([behavior 2](behaviors/02-no-version-stored-in-files.md)).

**Options:**

| Option | Stolen account | Supply chain | Cost for 2 people |
| --- | --- | --- | --- |
| A. Push notification emails, with **both** of you owners of the nuget.org organization; every email must match a release you started | Detects: the workflow can't turn them off | Detects: a key stolen by an action sends them too | Free |
| B. A GitHub App as the only tag creator: tag creation restricted in the ruleset, and the App's key in an environment that only `main` can use | Limits: a tag pushed by hand is refused, but one account can still merge a workflow change and release, unless `CODEOWNERS` blocks it | Limits, only if the App token stays in a job that runs no build code ([item 4](#4-the-build-can-tamper-with-its-packages-and-create-tags-and-releases), A). Otherwise the build can steal it | High: you create and maintain an App, store and rotate a private key, and lose the "no secrets" property |
| C. Have the audit rebuild each package from its tag and compare | Detects a package not built from the tagged commit | Detects tampering at publish time, not a dependency that changes every build the same way | Very high: NuGet packages aren't easily byte-for-byte reproducible |
| D. Register a code-signing certificate on nuget.org, which then refuses packages not signed with it | Stops it, if signing needs more than a GitHub account: for example a key in a cloud signing service, reached only through an environment that has a required reviewer | Limits: a key stolen by an action can't push unsigned packages, but a compromised build still gets its packages signed | High: a certificate every year, a signing service, and every future package must be signed |

**Recommendation: A, and check at go-live that both of you get the emails** ([step 14](adopting.md#applying-to-another-repository)). Revisit B or D if the team grows, or if you add more privileged automation. Item 1, B already makes this risk much smaller, because a branch can no longer get a key.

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

**Options:**

| Option | Supply chain | Cost |
| --- | --- | --- |
| A. Split the job: `build` with `contents: read` (build, test, pack, plan the versions) and `tag` with `contents: write`, using **only `git` and `gh`, no nx** | Limits: closes the stray tags, releases and branches, not package tampering, since the package is the build's output | Medium to high: `nx release` is itself npm code, so the `tag` job has to rebuild the tagging and changelog without nx |
| B. NuGet lock files: `RestorePackagesWithLockFile`, and `--locked-mode` in CI, which checks content hashes | Limits: a swapped or re-resolved package fails the restore. A compromised version you accepted in a bump still gets in | Low. Dependabot updates the lock files |
| C. `npm ci --ignore-scripts` | Limits: npm install scripts don't run. The code of nx itself still does | Low, **if nx still works**: test it |
| D. `persist-credentials: false` on `actions/checkout`, and git credentials configured only in the "Create release and tags" step | Limits: build and test steps can no longer read the token. A dependency can still change files that the tagging step runs later, such as `node_modules` or git hooks | Low. Untested |
| E. Run the tests in a separate job with `contents: read`, and have `release` build only the packable projects | Limits: test-only packages, such as TUnit and its source generators, never run with `contents: write` | Medium: a second build, and `release` builds projects instead of the solution |
| F. A Dependabot cooldown for `nuget` and `npm` ([item 6](#6-a-compromised-action-at-a-newer-commit), A) | Limits: most compromised versions are found and removed before the cooldown ends | Trivial |
| G. Keep few build and test dependencies, and review each bump | Limits: fewer ways in | Ongoing, small |

**Recommendation: B, C, D and F now, G always.** E and A can wait until outside contributors get write access, or until stray tags actually become a problem. Package tampering by a compromised build dependency remains whatever you pick: choosing and reviewing dependencies carefully is the real defense.

## 5. A login failure leaves release tags without packages

**Threat: honest mistakes.**

**Why it's a risk.** This is about consistency and availability, not security. The order is: validate, tag and create immutable GitHub releases, upload the artifact, then `publish` logs in and pushes.

If the login fails, the tags and releases already exist but the packages don't. That can happen if the policy was deleted or misconfigured, the NuGet organization's email isn't confirmed (HTTP 400), the token service is down, or `user:` is wrong. Consumers then see a release they can't install, and the version number is used up for good.

**Why the order is still right:** pushing first would be worse. A package on the feed with no tag is permanent and can't be explained. Tags without packages can be finished later.

**Options:**

| Option | Honest mistakes | Cost |
| --- | --- | --- |
| A. Keep the runbook: "Re-run failed jobs" while the artifact still exists, otherwise the `publish-tags` publish-only run ([behavior 9](behaviors/09-failure-handling.md)) | Limits: the release gets finished; the versions stay as planned | None. Already written and proven |
| B. A preflight job that only logs in, before tagging | Stops a configuration error before any tag exists. Not an outage between the preflight and the publish | Low, but one more job holding a key: one more place for a compromised action ([item 6](#6-a-compromised-action-at-a-newer-commit)) |
| C. After any policy change, make the next real release a beta: a dry run doesn't test the login | Limits: a failure uses up only a beta version | Habit only |
| D. Check the policy's status on nuget.org before a release, after any change to the NuGet organization's members | Limits: a policy becomes inactive when its creator leaves the organization, or after 7 days without a publish while it is only temporarily active | Trivial |

**Recommendation: A, C and D.** For 2 people, the most likely cause is a configuration change you just made yourselves. B adds a little exposure for a small gain.

## 6. A compromised action at a newer commit

**Threat: supply chain.**

**Why it's a risk.** Pinning to a SHA freezes code. But each Dependabot bump moves to a **new** SHA, whose code you never read. That's how the tj-actions/changed-files compromise (March 2025) reached repositories that accepted the update.

The riskiest actions are the ones next to the key: `NuGet/login` and `actions/download-artifact` in `publish`. Next come the ones holding `contents: write`: checkout, setup-dotnet, setup-node, upload-artifact. Dependabot's own job runs `github/dependabot-action@main`, which you can neither pin nor block, so you have to trust GitHub for it.

**Options:**

| Option | Supply chain | Cost |
| --- | --- | --- |
| A. A cooldown in [dependabot.yml](../.github/dependabot.yml), for example `cooldown: default-days: 7`, for `github-actions`, `nuget` and `npm` | Limits: most compromises are found and removed within days, before the bump is even proposed | Very low. **Check** that each ecosystem supports it |
| B. A short review of each action bump, enforced by `CODEOWNERS` on `.github/` ([item 2](#2-anyone-with-write-access-can-release-their-own-change-as-stable), B): the new SHA matches a release tag of the expected repository and isn't an impostor commit (a fork's commit, which GitHub also serves through the parent repository), the release notes and commit list look normal, nothing unexpected changed in `dist/` | Limits: catches the visible signs. Compiled code in `dist/` is hard to read | A few minutes per PR, a few PRs per month |
| C. Keep the allowed list short (already: GitHub's actions + `NuGet/login`) | Stops a new third-party action without an admin's change | None |
| D. Remove actions from `publish`, for example download the artifact with `gh run download` instead of `actions/download-artifact` | Limits: only `NuGet/login` is left next to the key | Low to medium |

**Recommendation: A, B and C now.** D is a nice extra.

## 7. A pushed version cannot be withdrawn

**Threats: stolen account, supply chain, honest mistakes**, whichever one published the version.

**Why it's a risk.** nuget.org never deletes versions. Unlisting only hides a version from search and from floating version ranges. An exact `Version="1.2.4"`, or a lock file, still restores it. Your immutable release and tag stay too. A broken or malicious version therefore keeps reaching anyone who already depends on it.

**Options**, which add up rather than compete:

| Step | Stolen account and supply chain | Honest mistakes |
| --- | --- | --- |
| 1. **Unlist** the version on nuget.org | Limits: new consumers and floating ranges no longer pick it. Exact versions and lock files still restore it | Limits, the same way |
| 2. **Mark it deprecated** on nuget.org, with the reason "Critical bugs" and the next version as the alternative | Limits: Visual Studio and `dotnet list package --deprecated` warn, but nothing blocks | Limits, the same way |
| 3. **Publish a GitHub security advisory** for the repository | Limits: once it's in the GitHub Advisory Database, NuGetAudit warns at every restore (NU1901–NU1904). The strongest warning | Limits, only for a security bug |
| 4. **Contact NuGet support** | Stops it for malware: they remove malicious packages | None: they don't delete for a bug |
| 5. **Release the next version** with the fix | Limits: consumers who update get rid of it | Limits, the same way |

**Recommendation: write these 5 steps as a short runbook now**, while nothing is urgent. Prevention is already in place for mistakes: beta first, package validation, tests before tagging ([behavior 11](behaviors/11-package-quality.md)).

## Summary

| # | Risk | Threats | Recommendation | Effort |
| --- | --- | --- | --- | --- |
| All | — | Stolen account | Passkeys, classic tokens restricted, short-lived fine-grained tokens | Trivial |
| 1 | Publish key from any branch | Stolen account, honest mistakes | Environment `nuget` for `main` + `next`, required by the policy; rehearse on the test gallery | Small |
| 2 | Releasing your own change | Stolen account, honest mistakes | `CODEOWNERS` on the release machinery + code owner review; watch the repository | Small |
| 3 | Audit fooled | Stolen account, supply chain | Both of you own the nuget.org organization and read the emails | Trivial |
| 4 | Build tampering | Supply chain | NuGet lock files, `npm ci --ignore-scripts`, `persist-credentials: false`, cooldown | Small |
| 5 | Tags without packages | Honest mistakes | Keep the runbook; a beta after a policy change; check the policy's status | None |
| 6 | Compromised action | Supply chain | Dependabot cooldown + quick bump review, enforced by `CODEOWNERS` | Trivial |
| 7 | Version can't be withdrawn | All three | Write the runbook: unlist, deprecate, advisory, support, next version | Trivial |

By threat:

-   **Stolen account:** the account measures, item 1 B and item 2 B leave one account able to ship malicious package code, but only through a merged PR that the other maintainer gets an email about. Only item 1 C stops it, for stable versions.
-   **Supply chain:** nothing stops a compromised build dependency from changing the packages. Items 4 and 6 make it harder and rarer.
-   **Honest mistakes:** the branch guard, item 1 B and the habits of item 2 cover most of them. Items 5 and 7 cover the recovery.

The lab has no `CODEOWNERS` file, lock files or Dependabot cooldown yet. Test these before relying on them:

-   whether the NuGet policy really checks the environment, and whether two policies can share one glob (item 1, C),
-   whether code owner review is enforced with 0 required approvals,
-   whether nx works with `--ignore-scripts`,
-   whether `nx release` pushes its tags with credentials set only in its step,
-   how the organization's approval of fine-grained tokens applies to owners.
