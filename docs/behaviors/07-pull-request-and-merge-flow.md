# 7. Pull request and merge flow

The bump comes from the commits that reach `main`, so the merge method decides which commit messages count, and the pull request check shows what a merge would release.

## How it works

-   **The merge method decides which messages count.** Nx computes the bump from the commits that reach `main` since each project's latest tag:

    | Merge method | Commits on `main`                                        | What decides the bump                                                                                  |
    | ------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
    | Squash       | one commit: the PR title, plus a body                    | the PR title, and any `BREAKING CHANGE:` in the body ([behavior 3](03-commit-messages-decide-the-bump.md)) |
    | Merge commit | every branch commit, plus `Merge pull request #… from …` | every branch commit; the merge commit and non-conventional messages are ignored                        |

    Nx tags the commit the workflow runs on: the squash commit, or the merge commit.
-   **The pull request check.** [pr.yml](../../.github/workflows/pr.yml) builds and tests the PR's merge commit and runs the version script's self-check. It then rebuilds the commit a squash merge gives `main`: the PR branch squashed onto the current tip of the base branch, with the PR title plus GitHub's ` (#<number>)` as the only message. It runs `nx release --skip-publish --dry-run` on that commit, and the job summary lists the versions the merge releases, or "nothing", with a warning when the title is not a Conventional Commit, or when a scope is not a release project's exact name (the scope is split on commas and each part trimmed, as Nx does; `Project1.Tests` is not a release project). A package the PR adds is computed at 1.0.0, from a local tag the check never pushes ([behavior 6](06-adding-a-package.md)). It also runs when the PR is edited, title or not ([why](../adopting.md#rules-for-maintainers)), and fails when the PR does not merge cleanly. Its permissions are read-only and it does not log in to NuGet.
-   **Workflows are linted first.** Before the build, the check runs actionlint and shellcheck on every workflow and fails on any error, annotated on the PR's lines, so a broken workflow cannot be merged ([rules](../adopting.md#rules-for-maintainers), B35).

## Choices

Choose one merge method, and disable the others in the repository settings:

-   **Squash (recommended, and the lab's).** One reviewed line, the PR title, decides the bump, and work-in-progress commits on the branch do not matter. It needs the "Pull request title" squash setting ([Repository settings](../adopting.md#repository-settings)) and the title rules of [CONTRIBUTING](../../CONTRIBUTING.md#pull-request-titles).
-   **Merge commit.** Every branch commit must follow the convention, and its type counts: a `feat` lost in a long branch still gives a minor. A commit-message lint (commitlint) on the branch is then needed.

**[Proven here](../../release-lab-demo-plan.md#evidence-log)** (B11): the same branch commits (`fix(Project2):`, `feat(Project2):` and a non-conventional one) gave Project2 a patch when squash-merged under a `fix(Project2):` title, and a minor with a merge commit.
