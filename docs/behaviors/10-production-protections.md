# 10. Production protections

## In short

Only a minimal `publish` job can get the publish key, and it pushes only what the build announced. Rulesets and immutable releases protect published versions. Pinned actions, a branch guard and a feed audit catch mistakes, but anyone with write access can still publish.

Setup: [settings](../adopting.md#repository-settings), [rules](../adopting.md#rules-for-maintainers), [residual risks](../adopting.md#residual-risks).

## How it works

-   **The policy names the owner and repository by GitHub ID, and the workflow file.** It refuses another workflow's token, or a fork's. It restricts no branch or environment.
-   **So anyone with write access can publish.** They can edit and run `release.yml` on a branch, and get a key without approval. Betas and stable versions share the policy.
-   **A fork publishes through its own policy and prefix** ([behavior 12](12-consuming-betas.md#snapshots-from-a-fork)). This repository's policy refuses `fork-snapshot.yml`, whose jobs never run here.
-   **A policy's glob limits its key**: the key cannot push an ID outside the glob, even one that the same NuGet account owns.
-   **Only `publish` can get the key.** Any code in a job can request the job's OIDC token: npm scripts, MSBuild targets from NuGet packages, analyzers, tests. So `release` builds, tests, tags and packs, with `contents: write` and no `id-token`.
-   The `publish` job has `needs: release`, and `id-token: write` as its only permission. It downloads the artifact, checks it, logs in and pushes with the runner's `dotnet`. It runs no checkout, npm, restore or build.
-   **`publish` pushes only what `release` announced.** For each release tag in `release`'s `tags` output, the artifact must hold exactly `<Prefix><Project>.<version>.nupkg` and `.snupkg`. Each package's `.nuspec`, which the push reads, must match the file name, with an ID starting with `<Prefix>`.
-   Any mismatch fails the job before the login, and the summary lists the files.
-   **Actions are pinned to a commit SHA.** A tag can move, a SHA cannot. A compromised action in `publish` is the likeliest way to get a key. Dependabot updates the SHA and its comment.
-   **The repository enforces pinning and an allowed list**: "Require actions to be pinned to a full-length commit SHA" is on, and the list allows only GitHub's actions, the owner's and `NuGet/login@*`, not Marketplace verified creators.
-   A workflow breaking either rule fails at startup, with no job. Only the run page says why, in one message for both rules. For `pr.yml`, the required check never reports: the PR stays blocked. Dependabot's `github/dependabot-action@main` job is not blocked.
-   **Rulesets.** The ruleset on `main` requires a PR and a passing `check` on an up-to-date branch, and refuses force pushes and deletion. Nx's push leaves `main` untouched, so that ruleset never blocks a release.
-   The tag ruleset refuses updating or deleting a release tag.
-   **The release machinery waits for the maintainers team.** The `main` ruleset's `required_reviewers` lists the paths of the release machinery, with 1 approval from `release-maintainers`, and 0 approvals elsewhere. An author's own approval doesn't count.
-   Code owner review isn't used: GitHub waives it when the author is the only code owner of the changed files. The team rule requests the team by itself, so there is no `CODEOWNERS` file.
-   **Immutable releases.** Releases created while immutable releases are on have `immutable: true`. Older releases stay mutable. With the tag ruleset, a version cannot be retagged or replayed. Recover with a publish-only run, which writes no ref, or the next version.
-   `gh release delete` can still delete an immutable release, as only its tag is protected, and that release can never be recreated. So validation runs before tagging ([behavior 11](11-package-quality.md)).
-   **The branch guard blocks mistakes, not misuse.** The step "Check the pre-release id against the branch" fails when `main` would release a beta, or when another branch would release a stable version. An edited workflow can skip that step.
-   **The feed audit detects mistakes, not an attacker.** [feed-audit.yml](../../.github/workflows/feed-audit.yml) runs daily and on demand, with `contents: read` and no login. `versions.js audit` reads every version on the feed, including unlisted ones.
-   The audit fails when a stable version has no release tag reachable from `origin/main`, or a beta has no tag, and lists those versions. A deliberate publisher can push the tag too.
-   **Push notification emails are the independent signal**, which the workflow cannot suppress. These emails are untested on the test gallery: check them at go-live.

## Choices

-   **Who can publish.** The lab lets betas publish from any branch, with no environment. Make that choice again for your repository. With more writers, have the policy require an environment for `main` and a protected `next` for betas (untested).
-   Add required reviewers to that environment to gate stable releases, as B25 did.
-   **Leave tag creation open in the ruleset.** If tag creation is restricted, `GITHUB_TOKEN` cannot push tags, and the GitHub Actions app cannot bypass the restriction. A deploy key or App token would need a secret.
-   The tradeoff is that anyone with write access can create a release tag, which changes the next computed version ([behavior 2](02-no-version-stored-in-files.md)). Making a GitHub App token the only tag creator avoids that risk.
-   **Immutable releases**: turn them on for production, and off only while experimenting ([behavior 5](05-safe-experiments.md)).
-   **No bypass for two maintainers.** Add one only with a single maintainer, as in the lab, or one often unavailable: the admin role, in "pull requests only" mode. The rule suites then record each bypass merge as `bypass`, with the PR's commit. The organization's audit log records it too, as `protected_branch.policy_override` with the admin's name, but without the PR or commit: match it with the rule suites. Its page works on GitHub Free; its API needs Enterprise Cloud.

## Proven here

B18, B19, B25, B26, B28 to B30, B32, B36, B37 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): the policies refused other workflows, forks and IDs outside the glob, rulesets and immutable releases held, only `publish` got a token, and an unpinned action blocked a PR. The team's approval blocked owned-path PRs, and the rule suites and the audit log recorded each bypass.
