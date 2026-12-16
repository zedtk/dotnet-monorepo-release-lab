# 10. Production protections

## In short

Only a minimal `publish` job can get the publish key, and it pushes only what the build announced. Rulesets and immutable releases protect published versions. Pinned actions, a branch guard and a feed audit catch mistakes, but anyone with write access can still publish.

Setup: [settings](../adopting.md#repository-settings), [rules](../adopting.md#rules-for-maintainers), [residual risks](../adopting.md#residual-risks).

## How it works

-   **The policy names the owner and repository by GitHub ID, and the workflow file.** It refuses another workflow's token, or a fork's. It restricts no branch or environment.
-   **So anyone with write access can publish.** They can edit and run `release.yml` on a branch, and get a key without approval. Betas and stable versions share the policy.
-   **A fork publishes through its own policy and prefix** ([behavior 12](12-consuming-betas.md#snapshots-from-a-fork)). This repository's policy refuses `fork-snapshot.yml`, whose jobs never run here.
-   **A policy's glob limits its key**, even for IDs that the same NuGet account owns.
-   **Only `publish` can get the key.** Any code in a job can request its OIDC token: npm scripts, MSBuild targets from NuGet packages, analyzers, tests. So `release` builds, tests, tags and packs, with `contents: write` and no `id-token`.
-   `publish` has `needs: release` and `id-token: write` only. It downloads the artifact, checks it, logs in and pushes with the runner's `dotnet`: no checkout, npm, restore or build.
-   **`publish` pushes only what `release` announced.** Each release tag in `release`'s `tags` output needs exactly `<Prefix><Project>.<version>.nupkg` and `.snupkg`. Each `.nuspec`, which the push reads, must match its file name, with an ID starting with `<Prefix>`.
-   Any mismatch fails the job before the login, and the summary lists the files.
-   **Actions are pinned to a commit SHA.** A tag can move, a SHA cannot. A compromised action in `publish` is the likeliest way to get a key. Dependabot updates the SHA and its comment.
-   **The repository enforces pinning and an allowed list**: "Require actions to be pinned to a full-length commit SHA", and only GitHub's, the owner's and `NuGet/login@*`, not Marketplace verified creators.
-   A workflow breaking either rule fails at startup, with no job. Only the run page says why, in one message for both rules. For `pr.yml`, the required check never reports: the PR stays blocked. Dependabot's `github/dependabot-action@main` job is not blocked.
-   **Rulesets.** `main` requires a PR and `check` on an up-to-date branch, and refuses force pushes and deletion. Release tags refuse update and deletion. Nx's push leaves `main` untouched, so the ruleset never blocks a release.
-   **Immutable releases.** Releases created with it on have `immutable: true`. Older ones stay mutable. With the tag ruleset, a version cannot be retagged or replayed. Recover with a publish-only run, which writes no ref, or the next version.
-   `gh release delete` still deletes one, as only its tag is protected, and it can never be recreated. So validation runs before tagging ([behavior 11](11-package-quality.md)).
-   **The branch guard blocks mistakes, not misuse.** "Check the pre-release id against the branch" fails when `main` would release a beta, or another branch a stable version. An edited workflow skips it.
-   **The feed audit detects mistakes, not an attacker.** [feed-audit.yml](../../.github/workflows/feed-audit.yml) runs daily and on demand, with `contents: read` and no login. `versions.js audit` reads every version on the feed, unlisted included.
-   It fails, listing them, when a stable version has no release tag reachable from `origin/main`, or a beta no tag. A deliberate publisher can push the tag too.
-   **Push notification emails are the independent signal**, which the workflow cannot suppress. Untested on the test gallery: check them at go-live.

## Choices

-   **Who can publish.** The lab lets betas publish from any branch, with no environment: a choice to make again. With more writers, have the policy require an environment for `main` and a protected `next` for betas (untested).
-   Add required reviewers to that environment to gate stable releases, as B25 did.
-   **Leave tag creation open in the ruleset.** Restricted, `GITHUB_TOKEN` cannot push tags, and the GitHub Actions app cannot bypass it. A deploy key or App token would need a secret.
-   The tradeoff: anyone with write access can create a release tag, which changes the next computed version ([behavior 2](02-no-version-stored-in-files.md)). A GitHub App token as the only tag creator avoids it.
-   **Immutable releases**: on for production, off only while experimenting ([behavior 5](05-safe-experiments.md)).

## Proven here

B18, B19, B25, B26, B28 to B30, B32, B36 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): the policies refused other workflows, forks and IDs outside the glob, rulesets and immutable releases held, only `publish` got a token, and an unpinned action blocked a PR.
