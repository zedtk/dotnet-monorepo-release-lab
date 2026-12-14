# 5. Safe experiments

Real releases (tags, GitHub releases, package pushes) can run without ever reaching nuget.org, and a failure never leaves packages without tags.

## How it works

-   **The feed is the NuGet test gallery, hard-coded.** The workflow's only push uses `NUGET_SOURCE`, set to `https://apiint.nugettest.org/v3/index.json`, and the login step asks int.nugettest.org for a key. The Trusted Publishing policy exists only on that gallery, so the workflow cannot get a key for nuget.org.
-   **No stored key.** The `NuGet/login` step of the `publish` job trades that job's GitHub OIDC token (`id-token: write`) for a NuGet API key valid for one hour. The policy only accepts tokens from this repository's `release.yml`, matched by the GitHub IDs of the owner and the repository. The repository has no secret, and the workflow reads none besides `GITHUB_TOKEN`.
-   **Fail before tagging.** "Validate before tagging" packs the planned versions with package validation ([behavior 11](11-package-quality.md)) before `nx release`; a failure stops the run before any tag or GitHub release exists. The NuGet login runs after tagging, in the `publish` job ([behavior 10](10-production-protections.md)): a login failure leaves tags without packages, finished by "Re-run failed jobs" once the cause is fixed. `concurrency: release` queues a second run instead of letting two runs tag at once.
-   **Tags first, then packages, with a retry.** A failure after `nx release`, at build, pack or push, leaves tags and GitHub releases without packages, never packages without tags. The job summary then lists the tags that reached GitHub, and the command that finishes the publish:

    ```bash
    gh workflow run release.yml -f dry-run=false -f publish-tags="Project1@v3.0.2 Project2@v1.1.5"
    ```

    This publish-only mode skips `nx release`. It checks out the commit the tags point to (all the tags must point to one commit), then builds, packs and pushes those versions. It pushes with `--skip-duplicate`, so it can finish a partial push and be run again safely. With `-f dry-run=true`, it packs without logging in, and uploads the packages as a run artifact. A failure in the `publish` job alone is simpler: "Re-run failed jobs" re-runs only that job, with the same packages ([behavior 9](09-failure-handling.md)).
-   **Dry run by default.** The `dry-run` input defaults to `true`. It runs "Validate before tagging" (build and pack at the planned versions, package validation, the symbols check) and `nx release --skip-publish --dry-run`, skips the build, pack and upload after tagging, and the `publish` job does not run. The run computes, validates and logs the versions, and creates nothing.
-   **Undo, while immutable releases are off.** `gh release delete <tag> --cleanup-tag --yes` deletes a GitHub release and its tag, and running the workflow again recreates them. Since B19, immutable releases and the tag ruleset are on, so this no longer works: a tag cannot be deleted, and a deleted release can never be recreated on its tag ([behavior 10](10-production-protections.md)).
-   **Limits of the undo.**
    -   **The feed keeps its packages:** a version already pushed cannot be replaced, so the replayed push fails with 409. The workflow pushes without `--skip-duplicate`, so that a duplicate fails loudly.
    -   **Tags move:** Nx tags the current `HEAD`, so a replayed tag points to a later commit than the one its package was built from.
    -   **Cascaded tags are part of the run:** undo a run by deleting **all** its tags. If a cascaded tag stays, the replay creates a new version of that dependent instead.

## Choices

-   **Rehearse with dry runs, or experiment on the test gallery.** The pull request check and dry runs write nothing, which is enough to start a real repository; real releases on the test gallery need immutable releases and the release-tag ruleset off, and a cleanup before going live ([Applying to another repository](../adopting.md#applying-to-another-repository) and its [alternative](../adopting.md#alternative-real-releases-on-the-test-gallery-first)). Going live changes the target, not the workflow. On either gallery, the login `user` is the profile name of the policy's creator, even when an organization owns the policy.
-   **Keep `dry-run` defaulting to `true`.**
-   **Recover from a failed publish with publish-only mode, not by deleting tags.** Keep the workflow's `publish-tags` input and its steps: "Check the tags to publish and check out their commit", and both "Explain how to finish the publish" steps. Deleting the tags instead would release the next run from a different commit, and lose the GitHub releases. If the tagged commit itself cannot be built, fix it in a new commit and release the next version. The lab-only `fail-before-push` input (it fails the `publish` job before the push, on the first attempt) only exists to test this path.
-   **Immutable releases.** Off while experimenting, tags and releases can be deleted and replayed; on for production releases, a published version can never be retagged. `gh api repos/<owner>/<repo>/immutable-releases` shows the setting. The lab turned them on in B19.
-   **On the feed, move forward instead of replaying.** To fix a bad version, release the next one, and unlist the bad one if needed.

**[Proven here](../../release-lab-demo-plan.md#evidence-log)** (B5, B7): a dry run created nothing, a replay of two deleted releases recreated them on the current `HEAD` but failed with 409 on the package already pushed, and a run stopped right after `nx release` was finished by a publish-only retry, which a second run skipped as duplicates.
