# 10. Production protections

## In short

Only a minimal `publish` job can get the publish key, and it pushes only what the build announced. Rulesets and immutable releases protect published versions. Pinned actions, a branch guard and a feed audit catch mistakes, but anyone with write access can still publish.

Setup: [settings](../adopting.md#repository-settings), [rules](../adopting.md#rules-for-maintainers), [residual risks](../adopting.md#residual-risks).

## How it works

-   **The policy names the owner and repository by GitHub ID, and the workflow file.** It refuses another workflow's token, or a fork's, but restricts no branch or environment: **anyone with write access can publish**, by editing and running `release.yml` on a branch, without approval. Betas and stable versions share the policy.
-   **A fork publishes through its own policy and prefix** ([behavior 12](12-consuming-betas.md#snapshots-from-a-fork)).
-   **A policy's glob limits its key**: the key cannot push an ID outside the glob, even one that the same NuGet account owns.
-   **Only `publish` can get the key.** Any code in a job can request the job's OIDC token: npm scripts, MSBuild targets from NuGet packages, analyzers, tests. So `release` builds, tests, tags and packs, with `contents: write` and no `id-token`.
-   `publish` has `needs: release`, and `id-token: write` as its only permission. It downloads the artifact, checks it, logs in and pushes with the runner's `dotnet`, with no checkout, npm, restore or build.
-   **`publish` pushes only what `release` announced.** For each tag in `release`'s `tags` output, the artifact must hold exactly `<Prefix><Project>.<version>.nupkg` and `.snupkg`, and each `.nuspec`, which the push reads, must match its file name, with an ID starting with `<Prefix>`. Any mismatch fails the job before the login, and the summary lists the files.
-   **Actions are pinned to a commit SHA**, which can't move, unlike a tag: a compromised action in `publish` is the likeliest way to get a key. Dependabot updates the SHA and its comment.
-   **The repository enforces pinning and an allowed list**: GitHub's actions, the owner's and `NuGet/login@*`, not Marketplace verified creators. A workflow breaking either rule fails at startup, with no job; only the run page says why. For `pr.yml`, the required check never reports, and the PR stays blocked. Dependabot's `github/dependabot-action@main` job is not blocked.
-   **Rulesets.** The ruleset on `main` requires a PR and a passing `check` on an up-to-date branch, and refuses force pushes and deletion. Nx's push leaves `main` untouched, so it never blocks a release. The tag ruleset refuses updating or deleting a release tag.
-   **The release machinery waits for the maintainers team.** The `main` ruleset's `required_reviewers` lists its paths, with 1 approval from `release-maintainers`, and 0 approvals elsewhere. An author's own approval doesn't count. Code owner review isn't used: GitHub waives it for an author who is the only code owner of the changed files, and the team rule requests the team by itself.
-   **Immutable releases.** Releases created while they are on have `immutable: true`; older ones stay mutable. With the tag ruleset, a version cannot be retagged or replayed: recover with a publish-only run, which writes no ref, or the next version. `gh release delete` can still delete one, since only its tag is protected, and it can never be recreated. So validation runs before tagging ([behavior 11](11-package-quality.md)).
-   **The branch guard blocks mistakes, not misuse.** "Check the pre-release id against the branch" fails when `main` would release a beta, or another branch a stable version. An edited workflow can skip it.
-   **The feed audit detects mistakes, not an attacker.** [feed-audit.yml](../../.github/workflows/feed-audit.yml) runs daily and on demand, with `contents: read` and no login. `versions.js audit` reads every version on the feed, unlisted ones included, and fails on a stable version with no release tag reachable from `origin/main`, or a beta with no tag. A deliberate publisher can push the tag too.
-   **Push notification emails are the independent signal**: the workflow cannot suppress them. Check them at go-live: they are untested on the test gallery.

## Choices

-   **Who can publish.** The lab lets betas publish from any branch, with no environment: make that choice again for your repository. With more writers, have the policy require an environment for `main` and a protected `next` for betas (untested), with required reviewers on it to gate stable releases.
-   **Leave tag creation open in the ruleset.** Restricted, it stops `GITHUB_TOKEN` from pushing tags, and the GitHub Actions app cannot bypass it; a deploy key or App token would need a secret. In exchange, anyone with write access can create a release tag, which changes the next computed version ([behavior 2](02-no-version-stored-in-files.md)).
-   **Immutable releases**: on for production, off only while experimenting ([behavior 5](05-safe-experiments.md)).
-   **No bypass for two maintainers.** Add one only with a single maintainer, as in the lab, or one often unavailable: the admin role, in "pull requests only" mode. The rule suites record each bypass merge as `bypass`, with the PR's commit, and the organization's audit log as `protected_branch.policy_override` ([residual risks](../residual-risks.md#for-every-item-protect-the-accounts)).

## Proven here

B18, B19, B25, B26, B28 to B30, B32, B36, B37 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): the policies refused other workflows, forks and IDs outside the glob, rulesets and immutable releases held, only `publish` got a token, and an unpinned action blocked a PR. The team's approval blocked owned-path PRs, and the rule suites and the audit log recorded each bypass.