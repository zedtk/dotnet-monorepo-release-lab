# 7. Pull request and merge flow

## In short

The bump comes from the commits that reach `main`, so the merge method decides which messages count. The pull request check shows what a merge would release. The check also lints the workflows, so a broken workflow cannot be merged.

## How it works

-   **The merge method decides which messages count.** Nx computes the bump from the commits that reached `main` since each project's latest release tag:

    | Merge method | Commits on `main` | What decides the bump |
    | --- | --- | --- |
    | Squash | one: the PR title, plus a body | the title, and any `BREAKING CHANGE:` in the body ([behavior 3](03-commit-messages-decide-the-bump.md)) |
    | Merge commit | every branch commit, plus `Merge pull request #… from …` | every branch commit. The merge commit and non-conventional messages are ignored |

-   Nx tags the commit the workflow runs on: the squash commit, or the merge commit.
-   **The check builds the merge.** [pr.yml](../../.github/workflows/pr.yml) builds and tests the PR's merge commit, and runs the version script's self-check. Its permissions are read-only, and it does not log in to NuGet. It fails when the PR does not merge cleanly.
-   **The check also rebuilds the squash commit**: the PR branch squashed onto the base branch's tip, with the title plus ` (#<number>)` as the only message. The check runs `nx release --skip-publish --dry-run` on that commit.
-   **The check's summary lists what the merge releases**, or "nothing". The summary warns when the title is not a Conventional Commit, or when a scope is not a release project's exact name.
-   Scopes are split on commas and trimmed, as Nx does. `Project1.Tests` is not a release project.
-   A package the PR adds is computed at 1.0.0, from a local tag the check never pushes ([behavior 6](06-adding-a-package.md)).
-   **The check runs on every PR edit, not just retitles.** A required check accepts a skipped job, and a skipped run becomes the latest for its commit. A job skipped on a description edit once turned a failed PR mergeable.
-   **Changes to the release machinery also wait for a review.** A PR touching a path listed in `required_reviewers` of [main.json](../../tools/rulesets/main.json) needs an approval from the `release-maintainers` team ([behavior 10](10-production-protections.md)). Other PRs merge once `check` passes.
-   **"Lint the workflows" runs first.** This step runs [actionlint](https://github.com/rhysd/actionlint) on every file in `.github/workflows/`, with the runner image's shellcheck for `run:` scripts. The step has no `if:`, and takes a few seconds.
-   The step fails the required check on any error, and annotates it on the workflow's line. A shellcheck finding lands on its step's `run:` line. If the runner has no shellcheck, the step fails rather than lint without it.
-   **actionlint is pinned by hash.** The step downloads the version in `ACTIONLINT_VERSION`, and runs actionlint only if the tarball matches `ACTIONLINT_SHA256`. The step uses no action, so the allowed list of actions does not change.

## Choices

Choose one merge method, and disable the others in the repository settings.

-   **Squash is recommended, and the lab uses it.** One reviewed line, the PR title, decides the bump, and work-in-progress commits do not matter. Squash needs the "Pull request title" [setting](../adopting.md#repository-settings) and the [title rules](../../CONTRIBUTING.md#pull-request-titles).
-   **Merge commit.** Every branch commit must follow the convention, and its type counts: a `feat` lost in a long branch still gives a minor. The branch then needs a commit-message lint, such as commitlint.
-   **Run the whole check on every event that triggers it**, or remove that event from the triggers. Never skip the check's job with `if:`.
-   **Bump actionlint by hand**: change both values in one `ci:` PR, whose own check then runs the new version. Dependabot only updates `uses:` lines. Read actionlint's release notes first: a new actionlint check can fail workflows that passed before.
-   **Write the hash that the script computes.** GitHub's asset digest and the release's checksums file come from the same place as the tarball, so they only confirm the download.

    ```bash
    tools/bump-actionlint.sh
    ```

## Proven here

B11, B35, B37 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): the same branch commits gave Project2 a patch when squash-merged under a `fix(Project2):` title, and a minor with a merge commit. A PR breaking a workflow failed at "Lint the workflows", and PRs on owned paths waited for the team.
