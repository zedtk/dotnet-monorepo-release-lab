# 5. Safe experiments

## In short

Real releases, with release tags, GitHub releases and package pushes, can run without reaching nuget.org. A failure never leaves packages without release tags. Dry runs write nothing.

## How it works

-   **The feed is the test gallery, hard-coded.** The only push uses `NUGET_SOURCE`, `https://apiint.nugettest.org/v3/index.json`, and the login asks int.nugettest.org for a key. The policy exists only there, so the workflow cannot get a key for nuget.org.
-   **No stored key.** `NuGet/login`, in the `publish` job, trades the job's GitHub OIDC token (`id-token: write`) for a NuGet API key valid one hour. The policy accepts only this repository's `release.yml`, matched by the owner's and repository's GitHub IDs.
-   The repository has no secret, and the workflow reads none besides `GITHUB_TOKEN`.
-   **Fail before tagging.** "Validate before tagging" packs the planned versions with package validation ([behavior 11](11-package-quality.md)) before `nx release`. A failure stops the run before any release tag or GitHub release exists.
-   **The login runs after tagging**, in `publish` ([behavior 10](10-production-protections.md)). A login failure leaves release tags without packages, and "Re-run failed jobs" finishes it once fixed. `concurrency: release` queues a second run, so two runs never tag at once.
-   **Release tags first, then packages.** A failure after `nx release`, at build, pack or push, leaves release tags and GitHub releases without packages, never the reverse.
-   The job summary lists the tags that reached GitHub, and the publish-only run that finishes the publish:

    ```bash
    gh workflow run release.yml -f dry-run=false -f publish-tags="Project1@v3.0.2 Project2@v1.1.5"
    ```

-   **A publish-only run skips `nx release`.** It checks out the commit the tags point to, which must be one commit, then builds, packs and pushes those versions. With `--skip-duplicate`, it finishes a partial push, and can run again safely.
-   With `-f dry-run=true`, it packs without logging in, and uploads the packages as a run artifact. When only `publish` failed, "Re-run failed jobs" re-runs it alone, with the same packages ([behavior 9](09-failure-handling.md)).
-   **Dry run by default.** A dry run runs "Validate before tagging" (build, pack, package validation, the symbols check) and `nx release --skip-publish --dry-run`. It skips the build, pack and upload after tagging, and `publish` does not run.
-   **Undo, while immutable releases are off.** This deletes a release and its tag, and a new run recreates them:

    ```bash
    gh release delete <tag> --cleanup-tag --yes
    ```

-   Since B19, immutable releases and the tag ruleset are on: a tag cannot be deleted, and a deleted release is never recreated ([behavior 10](10-production-protections.md)).
-   **Limits of the undo:**
    -   **The feed keeps its packages.** A pushed version cannot be replaced, so a replayed push fails with 409. The workflow pushes without `--skip-duplicate`, so that a duplicate fails loudly.
    -   **Tags move.** Nx tags the current `HEAD`, so a replayed tag points to a later commit than its package's.
    -   **Undo a run by deleting all its tags.** A cascaded tag left behind makes the replay release a new version of that dependent.

## Choices

-   **Rehearse with dry runs, or experiment on the test gallery.** The PR check and dry runs write nothing, which is enough to start. Test gallery releases need immutable releases and the tag ruleset off, then a [cleanup](../adopting.md#alternative-real-releases-on-the-test-gallery-first).
-   **Go live by changing the target, not the workflow** ([Applying](../adopting.md#applying-to-another-repository)). On either gallery, the login `user` is the profile name of the policy's creator, even when an organization owns the policy.
-   **Keep `dry-run` defaulting to `true`.**
-   **Recover with a publish-only run, not by deleting tags.** Keep the `publish-tags` input and its steps: "Check the tags to publish and check out their commit", and both "Explain how to finish the publish".
-   Deleting tags loses the GitHub releases and moves the commit.
-   **If the tagged commit cannot be built, fix it in a new commit** and release the next version. The lab-only `fail-before-push` input, which fails `publish` before the push on the first attempt, only tests this path.
-   **Immutable releases**: off while experimenting, so tags and releases can be deleted and replayed. On for production, so a published version can never be retagged. The lab turned them on in B19.
-   **On the feed, move forward.** To fix a bad version, release the next one, and unlist the bad one if needed.

## Proven here

B5, B7 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): a dry run created nothing, a replay recreated two deleted releases on the new `HEAD` but failed with 409, and a publish-only run finished a stopped run, which a second one skipped as duplicates.
