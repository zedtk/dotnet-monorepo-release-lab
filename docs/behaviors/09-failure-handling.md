# 9. Failure handling

A re-run of a failed job, or a push to `main` during a release, never leaves a release half-done without saying how to finish it.

## How it works

-   **Re-running a failed job.** A re-run uses the first attempt's commit and inputs. If that attempt already tagged the commit, `nx release` finds nothing to release, and the run would succeed without publishing. "Check that a re-run released something" fails such a re-run (`github.run_attempt > 1`, no tag created, release tags on `HEAD`), and writes the publish-only command to the job summary. A re-run of a run that tagged nothing behaves as a new run.
-   **Re-running a failed publish.** When only the `publish` job failed, "Re-run failed jobs" (`gh run rerun <run id> --failed`) re-runs that job alone: the `release` job keeps its first attempt, and its outputs, and the re-run downloads the packages the first attempt uploaded. The `publish` job's summary gives that command, and the publish-only command for a partial push (a re-run pushes without `--skip-duplicate`, so it fails on the versions already pushed).
-   **`main` moves during a release.** Nx pushes with `git push --follow-tags --no-verify --atomic`. If `main` moved since the checkout, the push is rejected (`atomic push failed for ref refs/heads/main`, `fetch first`), and with `--atomic`, no tag reaches GitHub. Nx stops before creating the GitHub releases, and "Explain how to finish the publish" says no tag reached GitHub. Start a **new** run, on the new `HEAD`: a re-run would check out the old commit again.
-   **The feed has not indexed the previous release yet.** Package validation restores each package's previous version from the feed. A run started a few minutes after a release used to fail at restore with `NU1102: Unable to find package ... with version (= <the version just released>)`. "Validate before tagging" now first waits for each baseline it needs (`versions.js wait-baselines`): it polls the feed's flat container (`<PackageBaseAddress>/<id>/index.json`, the resource restore reads, without cache-busting, since a cache-busted request can list the version before the runner's restore sees it) every 30 s, and fails after 10 minutes with the package and version it is missing.

All three mechanisms are in the copied workflow and script: keep them. Without the re-run check, a re-run of a failed publish goes green with nothing published.

**[Proven here](../../release-lab-demo-plan.md#evidence-log)** (B16, B17, B20, B23, B26): a re-run after tagging failed with `Attempt 2 released nothing` and the publish-only retry finished it, a push to `main` during a release left no tag, and a run started right after a release waited for its baselines on the feed instead of failing with NU1102.
