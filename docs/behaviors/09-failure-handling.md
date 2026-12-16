# 9. Failure handling

## In short

A re-run of a failed job, or a push to `main` during a release, never leaves a release half-done without saying how to finish it. The feed's indexing delay makes a run wait, not fail.

## How it works

-   **Re-running a failed job.** A re-run uses the first attempt's commit and inputs. If that attempt already tagged the commit, `nx release` finds nothing to release, and the re-run would succeed without publishing.
-   The step "Check that a re-run released something" fails such a re-run: one where `github.run_attempt > 1`, no tag was created, and release tags are on `HEAD`.
-   That step writes the publish-only run's command to the job summary. A re-run of a run that tagged nothing behaves as a new run.
-   **Re-running a failed publish.** When only `publish` failed, "Re-run failed jobs" re-runs that job alone. The `release` job keeps its first attempt and that attempt's outputs, and the re-run downloads the packages that the first attempt uploaded.

    ```bash
    gh run rerun <run id> --failed
    ```

-   The `publish` job's summary gives that command. For a partial push, the summary gives the publish-only run's command instead: a re-run pushes without `--skip-duplicate`, so the re-run fails on the versions already pushed.
-   **`main` moves during a release.** Nx pushes with `git push --follow-tags --no-verify --atomic`. If `main` moved since the checkout, the push is rejected (`atomic push failed for ref refs/heads/main`, `fetch first`). With `--atomic`, no tag reaches GitHub.
-   Nx then stops before creating the GitHub releases, and the step "Explain how to finish the publish" says no tag reached GitHub. Start a **new** run on the new `HEAD`: a re-run would check out the old commit again.
-   **The feed has not indexed the previous release yet.** Package validation restores each validation baseline from the feed. A run started minutes after a release used to fail at restore with `NU1102`, for the version just released.
-   The step "Validate before tagging" now first waits for each validation baseline, with `versions.js wait-baselines`. It polls the feed's flat container, `<PackageBaseAddress>/<id>/index.json`, every 30 s. After 10 minutes, the step fails and names the missing package and version.
-   The flat container is the resource that restore reads. The step polls it without cache-busting: a cache-busted request can list the version before the runner's restore sees it.

## Choices

-   **Keep all three mechanisms**, which come with the workflow and script that you copy. Without the re-run check, a re-run of a failed publish goes green with nothing published.

## Proven here

B16, B17, B20, B23, B26 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): a re-run after tagging failed with `Attempt 2 released nothing` and a publish-only run finished it, a push to `main` during a release left no tag, and a run right after a release waited instead of failing with NU1102.
