# Publishing from a fork

This page is for a fork owner who wants to publish their own build of the packages. [Behavior 12](behaviors/12-consuming-betas.md#snapshots-from-a-fork) explains how it works.

**Publish with [fork-snapshot.yml](../.github/workflows/fork-snapshot.yml), under your own package ID prefix, to your own feed, through your own policy.** The `ZeDTK.ReleaseLab.` IDs belong to this repository's NuGet account, and its policy refuses forks.

Nothing here changes how this repository publishes. The workflow's jobs never run in this repository, whatever variables this repository sets.

## What a run publishes

A run publishes every package as a snapshot, `<version>-fork-<owner>.<run number>`, such as `Contoso.ReleaseLab.Project4 1.1.5-fork-contoso.3`.

-   `<version>` is what a stable release of the commit would give the package. It is the next version if the commits since its latest release tag change it. Otherwise it is that tag's version.
-   `<owner>` is your account name, lowercased, with every character outside `[a-z0-9]` replaced by `-`.
-   The run number is the workflow's run number in your fork. A re-run keeps the same number.
-   Each package declares its dependencies at the versions of the same run. A pinned package therefore brings consistent dependencies.
-   A run creates no tag and no GitHub release, and skips package validation. Your IDs have no earlier version to validate against.

**Tell consumers to pin an exact version.** The run number makes every version new. But a later snapshot sorts above an earlier one only if `<version>` did not go down. `<version>` goes down after a reset or a force-push to an older base, or after a run from a branch behind the previous one.

## Set it up

1. **Fork the repository, then enable its workflows.** In the fork's Actions tab, choose "I understand my workflows, go ahead and enable them".
2. **Get an account on the feed.** Try the NuGet test gallery, int.nugettest.org, first. On nuget.org, you can ask for your prefix to be reserved: see [ID prefix reservation](https://learn.microsoft.com/en-us/nuget/nuget-org/id-prefix-reservation).
3. **Create a policy on that gallery**, under account → Trusted Publishing → Create:
    -   Repository owner: your account. Repository: your fork's name.
    -   Workflow file: **`fork-snapshot.yml`**. Environment: empty.
    -   Package glob: `<your prefix>*`, with "Push new packages and package versions".

    The glob limits the key: the key cannot push an ID outside the glob, even one your NuGet account owns.

4. **Set five repository variables in your fork.** Outside this repository, the workflow reads only these.

    ```bash
    gh variable set <name> -R <you>/<repo> -b "<value>"
    ```

    | Variable | Test gallery | nuget.org |
    | --- | --- | --- |
    | `FORK_PACKAGE_PREFIX` | your prefix¹ | the same |
    | `FORK_NUGET_SOURCE` | `https://apiint.nugettest.org/v3/index.json` | `https://api.nuget.org/v3/index.json` |
    | `FORK_NUGET_USER` | your profile name on the gallery² | the same |
    | `FORK_NUGET_TOKEN_SERVICE_URL` | `https://int.nugettest.org/api/v2/token` | `https://www.nuget.org/api/v2/token` |
    | `FORK_NUGET_AUDIENCE` | `https://int.nugettest.org` | `https://www.nuget.org` |

    1. The prefix ends with a dot, such as `Contoso.ReleaseLab.`, and cannot be `ZeDTK.ReleaseLab.`.
    2. Use the profile name of the account that created the policy.

5. **Start a dry run.** The dry run builds, tests and packs, then checks the packages. The `publish` job's summary lists each package with its version and dependencies.

    ```bash
    gh workflow run fork-snapshot.yml -R <you>/<repo>
    ```

6. **Publish.** Add `--ref <branch>` to publish another branch.

    ```bash
    gh workflow run fork-snapshot.yml -R <you>/<repo> -f dry-run=false
    ```

    If the push fails, use "Re-run failed jobs". The re-run pushes the same versions, and skips those already on the feed.

> [!WARNING]
> **nuget.org keeps every version.** A pushed version cannot be deleted, only unlisted, and it stays restorable by its exact version. Every real run pushes every package. Try the test gallery first.

## Keep in mind

-   **Do not run `release.yml` in your fork.** `release.yml` would create tags and GitHub releases in your fork, then fail at the NuGet login: this repository's policy refuses forks.
-   **Fetch the tags after "Sync fork".** Sync updates branches, not tags. Until you fetch them, your snapshots' `<version>` comes from older tags. Nothing breaks: only the base version lags behind.

    ```bash
    git fetch upstream --tags && git push origin --tags
    ```

-   **Tell consumers to map your prefix to your feed** in their `nuget.config`, with a `<package pattern="Contoso.ReleaseLab.*" />` under your feed's `packageSource`. This repository's [nuget.config](../nuget.config) does the same for its own prefix.
-   **Tell consumers to add a snapshot with its exact version.** Without `--version`, NuGet ignores pre-releases.

    ```bash
    dotnet add package Contoso.ReleaseLab.Project4 --version 1.1.5-fork-contoso.3
    ```
