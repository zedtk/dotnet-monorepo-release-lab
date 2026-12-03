# Release lab: what to do to demonstrate each behavior

This plan starts once the lab is set up (Copilot tasks 4 to 12 done). It has three phases:

-   **A.** Make the release pipeline able to release.
-   **B.** Run the experiments that demonstrate each behavior from the README's Purpose section.
-   **C.** Write the README chapters from what was observed.

Expected versions below assume each previous experiment went as expected. If one did not, recompute from the latest tags before going on.

Commands are written for bash (Git Bash on Windows). For a local dry run, use `npm run release:dry-run` (`nx release --skip-publish --dry-run`), not the `nx release version` subcommand: that subcommand refuses the `release.git` section of `nx.json`.

Some points are marked **to verify**: they come from reading Nx's configuration and code, not from a run. Each one has a step that checks it.

## A. Make the pipeline able to release

Do these before creating the baseline tags (A8), so these commits never count as changes to a package.

### A1. Fix the Nx base branch

-   [x] Set `defaultBase` to `"main"` in `nx.json` (it said `"master"`, a branch that doesn't exist here, so `nx affected` had nothing to compare against). Done in b165f21; `nx show projects --affected --base=main` now runs.

### A2. Build and pack in the same configuration, with the right SDK

-   [x] In `release.yml`, install the SDK from `global.json` (`actions/setup-dotnet` with `global-json-file: global.json`) instead of `DOTNET_VERSION: 9.0.x`, which `global.json` (8.0.x, `rollForward: latestMinor`) rejects. `setup-dotnet` honours `latestMinor`, so the runner gets the newest 8.0 SDK. Nx's MSBuild analyzer targets `net8.0` with `rollForward: LatestMajor`, so no extra LTS SDK is needed. Done in 10ce881.
-   [x] Build with `-c Release`, so that `dotnet pack --no-build -c Release` finds the build output. Done in 10ce881.

### A3. Give the runner a git identity

-   [x] Add a step before `nx release` that sets `user.name` and `user.email` (`github-actions[bot]` and `41898282+github-actions[bot]@users.noreply.github.com`). Done in e7c5fe8.
-   **To verify:** `tagMessage` makes Nx create annotated tags, and `git tag -a` needs an identity. Without this step, the first real run should fail at tagging.
-   **Verified** (2026-12-03):
    -   **Annotated tags:** every tag created by the workflow has a peeled `^{}` line in `git ls-remote --tags origin` (first seen in B1).
    -   **The identity is needed.** A throwaway branch removed this step, and added a `fix(Project1):` commit. It was dispatched with `fail-before-push=true` ([run 47093061291](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47093061291)), and failed at "Create release and tags": `Unexpected error when creating tag Project1@v3.0.3: Committer identity unknown ... fatal: empty ident name (for <runner@runnervm….internal.cloudapp.net>) not allowed`.
    -   **Why:** git does derive an email from the runner's fully qualified hostname, but the `runner` account has no full name, and git refuses an empty name.
    -   **No side effect:** no tag, GitHub release or package was created. The NuGet login had already succeeded, since it runs before `nx release`, but nothing was pushed. The branch was deleted afterwards.

### A4. Push the tags and create the GitHub releases

-   [x] No change needed. When a changelog has `createRelease` set, the `nx release` command already runs `git push --follow-tags --no-verify --atomic` **before** it creates the GitHub releases (`node_modules/nx/src/command-line/release/release.js`, the `shouldPush` block). A `git push origin --tags` step after `nx release` would come too late: GitHub would already have created the tags, as lightweight tags, while creating the releases.
-   **Verified on the B1 real run (46900166577):** `git ls-remote --tags origin` showed `Project2@v1.1.0` and its peeled `^{}` commit, and the GitHub release points to that tag.

### A5. Give each package its own version at pack time

Each project must be packed with the version of **its own latest tag**, whether or not it is released in this run. For a project released in the run, that is the tag just created. For a project not released, it is the version already on the feed, which is what dependents must point to.

-   [x] In `release.yml`, after `nx release`, compute one environment variable per packable project from its latest tag:

    ```bash
    for p in Project1 Project2; do
      v=$(git describe --tags --match "${p}@v*" --abbrev=0 | sed "s/^${p}@v//")
      echo "LAB_VERSION_${p}=${v}" >> "$GITHUB_ENV"
    done
    ```

-   [x] In `Directory.Build.props`, read it at evaluation time:

    ```xml
    <PropertyGroup>
      <LabTagVersion>$([System.Environment]::GetEnvironmentVariable('LAB_VERSION_$(MSBuildProjectName)'))</LabTagVersion>
      <Version Condition="'$(LabTagVersion)' != ''">$(LabTagVersion)</Version>
    </PropertyGroup>
    ```

-   [x] Remove the "Get version from latest tag" step and every `-p:Version` from `release.yml`. A `-p:Version` is a global property: it flows into referenced projects, so Project2's package would declare a Project1 version that doesn't exist. Done in 2dee69f, with the two items above.
-   [x] Check locally before committing:

    ```bash
    LAB_VERSION_Project1=9.9.9 LAB_VERSION_Project2=8.8.8 dotnet pack -c Release -o tmp/version-check
    ls tmp/version-check                      # Project1 9.9.9, Project2 8.8.8
    unzip -p tmp/version-check/*Project2.8.8.8.nupkg '*.nuspec' | grep -A3 '<dependencies'   # Project1 >= 9.9.9
    ```

-   **Why not MinVer:** on a commit after a tag, MinVer produces a pre-release (1.0.0 becomes 1.0.1-alpha.0.N), and its height counts every commit, not only those touching the project. When only Project2 is released, Project2's package would depend on a Project1 pre-release that was never published.
-   **To verify:** that `System.Environment.GetEnvironmentVariable` is accepted as an MSBuild property function on the SDK in use. **Verified** on SDK 8.0.428 (2026-12-02): the local check produced `ZeDTK.ReleaseLab.Project1.9.9.9.nupkg` and `ZeDTK.ReleaseLab.Project2.8.8.8.nupkg`, and Project2's `.nuspec` declares `<dependency id="ZeDTK.ReleaseLab.Project1" version="9.9.9" />` (that is, >= 9.9.9). Without the variables, packages fall back to 1.0.0.
-   The project names in the loop must match the Nx names reported in task 6; `$(MSBuildProjectName)` is the `.csproj` file name.
    -   Since 3aef03c the loop is no longer hard-coded: it reads the projects from the tags reachable from the checked-out commit (`git tag --merged HEAD -l '*@v*'`). A new package needs a baseline tag (see the README's "Adding a package").
-   [x] **Found while doing A8:** Nx needs version actions that work without a manifest. Nx ships version actions only for JS (`package.json`) and Docker; `@nx/dotnet` has none, up to 24.1.0. With the default `@nx/js` ones, the first dry run after tagging failed with `Cannot find packages\project2\src\package.json`, because resolving the Project1 → Project2 cascade reads the dependent's `package.json`. [`tools/nx-release/tag-only-version-actions.js`](tools/nx-release/tag-only-version-actions.js) (first named `dotnet-version-actions.js`, renamed because nothing in it is .NET-specific), set as `release.version.versionActions` in `nx.json`, reads and writes no file: versions come from the tags, and Nx still finds dependents from the project graph (the `ProjectReference` edges). Done in 093a1f6.
    -   It lives in `tools/nx-release/`, not `tools/release/`: the Visual Studio rule `[Rr]elease/` in `.gitignore` ignores any folder named `release`.
    -   Checked locally on a throwaway branch, dry runs only: an unscoped `fix:` in Project1 gives Project1 1.0.1 and Project2 1.0.1 (cascade); an unscoped `feat:` in Project2 gives Project2 1.1.0 and leaves Project1 unchanged.

### A6. Pack and push only the packages released in the run

-   [x] Replace "pack every project under `packages/`" with "pack the projects tagged by this run", then map each `Project@vX.Y.Z` to `packages/<project in lower case>/src/<Project>.csproj`. Dependents bumped by the cascade are tagged too, so they are included. Done in dc21701.
    -   Not simply "the tags on `HEAD`": after a run with no new commit (B6), `HEAD` still carries the previous run's tags, and their versions would be pushed again. The workflow saves `git tag --points-at HEAD` before `nx release` and packs only the tags added after it (`comm -13`).
    -   When nothing was tagged, the push step is skipped (the NuGet login still runs, since it now comes before `nx release`; see A7).
    -   Since 3aef03c the `.csproj` is found by name (`git ls-files "packages/**/<Project>.csproj"`), not by folder, and the step fails unless exactly one file matches.
-   [x] Remove `--skip-duplicate` from the push, so a version that already exists on the feed fails loudly instead of being skipped silently. Done in dc21701. This still holds in normal mode; only publish-only mode (B7) pushes with `--skip-duplicate`.

### A7. Publish with Trusted Publishing, without a stored API key

The workflow trades a short-lived GitHub OIDC token for a NuGet API key that is valid for one hour ([Trusted Publishing](https://learn.microsoft.com/en-us/nuget/nuget-org/trusted-publishing)). No long-lived key exists anywhere.

-   [x] Trusted Publishing policy `dotnet-monorepo-release-lab` created on int.nugettest.org, status **Active**:
    -   Package owner: `zedtk`, the same owner name as the ZeDTK packages on nuget.org.
    -   Publisher: GitHub Actions. Repository owner `zedtk` (GitHub ID 84019510), repository `dotnet-monorepo-release-lab` (GitHub ID 1479439175), workflow `release.yml`, no environment.
    -   Scope: **Push new packages and package versions** (neither package exists on the feed yet, so the first push creates them), glob `ZeDTK.ReleaseLab.*`.
    -   The policy is bound to the GitHub IDs, so a repository deleted and recreated under the same name would not match.
-   [x] In `release.yml` (done in 14b2654; login moved before `nx release` in 21b172f):

    -   Add `id-token: write` to the `release` job's `permissions`.
    -   Right before "Create release and tags" (the `nx release` step), add the login step:

        ```yaml
        - name: NuGet login (OIDC to temporary API key)
          if: ${{ inputs.dry-run == false }}
          id: nuget-login
          uses: NuGet/login@v1
          with:
            user: GuyLescalier
            token-service-url: https://int.nugettest.org/api/v2/token
            audience: https://int.nugettest.org
        ```

    -   In the push step (the one A6 changes), use `--api-key ${{ steps.nuget-login.outputs.NUGET_API_KEY }}` instead of `secrets.NUGET_API_KEY`.

-   [x] Do not create a `NUGET_API_KEY` secret: `gh secret list --repo zedtk/dotnet-monorepo-release-lab` stays empty, and `release.yml` no longer references `secrets.NUGET_API_KEY`.
-   The login step runs before `nx release`, so a login failure (wrong audience, wrong `user`) stops the run before any tag or GitHub release exists. The temporary key lasts one hour, enough for the rest of the job; each OIDC token gets a single key. `concurrency: { group: release, cancel-in-progress: false }` queues a second run instead of letting two runs tag at once (21b172f, which also dropped the unused `pull-requests: write`).
-   **To verify** on the first real run (B1):
    -   The OIDC audience the test gallery expects. `https://int.nugettest.org` is a guess: the gallery checks the token against its own configuration, which is not published. A wrong value fails at the login step, before any push.
    -   That `user` is the profile name of the person who created the policy (`GuyLescalier`), although the policy is owned by `zedtk`.
-   **Verified on the B1 real run (46900166577):** audience `https://int.nugettest.org` and user `GuyLescalier` successfully exchanged the OIDC token for a temporary NuGet API key.
-   For the real repo: create the same policy on nuget.org, and drop `token-service-url` and `audience` (their defaults point at nuget.org).

### A8. Create the baseline tags

-   [x] On the `main` HEAD that contains A1 to A7 (and the version actions above): `Project1@v1.0.0` and `Project2@v1.0.0` on 093a1f6, annotated, pushed on 2026-12-02. A local dry run then resolved both at 1.0.0 with no change to release.

    ```bash
    git tag -a Project1@v1.0.0 -m "Baseline 1.0.0" && git tag -a Project2@v1.0.0 -m "Baseline 1.0.0"
    git push origin --tags
    ```

-   [x] **Found after B1:** the baseline tags had no packages on the feed, so Project2 1.1.0 declared a dependency on Project1 1.0.0, which did not exist there. Published Project1 1.0.0 with publish-only mode on 2026-12-02 ([run 46902204753](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46902204753)): built at 093a1f6, packed and pushed only Project1 1.0.0, no new tag or GitHub release. Project2 1.0.0 is not published: nothing depends on it.

    ```bash
    gh workflow run release.yml -f dry-run=false -f publish-tags="Project1@v1.0.0"
    ```

-   The baseline is 1.0.0 rather than 0.0.0 so that a breaking change has to give a major bump. How Nx treats breaking changes below 1.0.0 is **to verify**, and is out of scope here.
    -   **Verified** (2026-12-03), in the Nx 24.1.0 source and by a local dry run:
        -   **The rule:** below 1.0.0, Nx shifts every bump down one level. A breaking change gives a minor bump, `feat:` gives a patch, and `fix:` stays a patch. This is `adjustSpecifierForZeroMajorVersion` in `nx/dist/src/command-line/release/utils/semver.js`, enabled by `release.version.adjustSemverBumpsForZeroMajorVersion`, which defaults to `true` (`config/config.js`).
        -   **The dry run:** on a throwaway local branch, with Project1's tags hidden locally and a local `Project1@v0.2.3` tag, `feat(Project1)!:` gave **0.3.0**, and `feat(Project1):` gave **0.2.4**. Nx logs the specifier before the shift ("major", "minor"), so the logged bump type does not match the version change.
        -   **Cleanup:** the branch and the 0.x tag were deleted, the local tags restored from the remote, and nothing was pushed.
    -   **Consequence:** a package starting at 0.x never reaches 1.0.0 from commits alone. It needs a `<Project>@v1.0.0` tag pushed by hand (B4 shows a tag is enough), or the option set to `false`. With a 0.0.0 baseline, B3's `feat!:` would have given 0.1.0 instead of 2.0.0. README chapter 3 covers the choice.

### A9. Smoke test

-   [x] `gh workflow run release.yml -f dry-run=true`. Expected: no new version for either project, because no commit touched them since the baseline tags. **Passed** ([run 46867207937](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46867207937)): SDK 8.0.428 from `global.json`; both projects resolved at 1.0.0 from their tags, "No changes were detected"; the pack, login and push steps were skipped; no Nx Cloud connection; no new tag or release.

## B. Run the experiments

For each experiment:

1. Commit the change.
2. Run `npm run release:dry-run` locally, or the workflow in dry-run mode. Run `git fetch --tags origin` first: the workflow creates the tags on the remote, and a local dry run without them computes from the previous release (seen in B3).
3. Run the workflow for real: `gh workflow run release.yml -f dry-run=false`.
4. Record the evidence in the log at the end of this file.
5. Update the README chapter of the behavior the experiment proves ("How each behavior is handled, and how to reproduce it"). Explain how it works, and what another repository must set up or decide to get the same behavior. Add a short "Proven here" summary of the evidence, then update any earlier chapter that a finding changes.

To change a package without touching real code:

```bash
echo "// lab" >> packages/projectN/src/Lab.cs && git add packages/projectN/src/Lab.cs
```

Nx attributes a commit to a package from the files it changes, using the same logic as `nx affected`: a change in Project1 also counts for Project2, which depends on it.

**The commit scope matters.** A commit counts fully for a project only if it has **no scope**, or a scope **exactly equal** to the Nx project name, case included (`Project1`, `Project2`). Any other scope, including `project1` in lower case, makes it an indirect commit for every project, capped at a patch (`getCommitsRelevantToProjects` in `nx/src/command-line/release/utils/shared.js`). Checked locally: `feat(project2):` gave Project2 1.0.1, while `feat:` and `feat(Project2):` gave 1.1.0. Write the experiment commits without a scope, or with the exact project name.

**Consequence for dependents (found in B3):** an unscoped commit in Project1 counts fully for Project2 too, because Project2 is affected through its dependency. Project2 then gets the **same bump type** as Project1, not a patch: an unscoped `feat!:` in Project1 gave Project1 2.0.0 **and** Project2 2.0.0. With the scope `(Project1)`, the commit is indirect for Project2, which only gets the patch of the cascade (`feat(Project1)!:` gave Project1 2.0.0 and Project2 1.1.2). To keep the cascade at a patch, scope commits that change a single project with its exact name. The tradeoff: Project2 1.1.2 is a patch that requires Project1 >= 2.0.0, so a consumer that also references Project1 1.x directly is moved to a new major version by a Project2 patch. The unscoped behavior is the more conservative one for dependents.

### B1. Independent versions (behavior 1)

-   [x] `feat:` commit touching only Project2 (`20016d0`).
-   [x] Dry run: Project2 1.0.0 → **1.1.0**; Project1 unchanged.
-   [x] Real run ([46900166577](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46900166577)):
    -   exactly one new tag, `Project2@v1.1.0`
    -   one new GitHub release
    -   only `ZeDTK.ReleaseLab.Project2` 1.1.0 pushed to int.nugettest.org; Project1 not packed
    -   NuGet login succeeded with audience `https://int.nugettest.org` and user `GuyLescalier`
-   **Initial attempt (run 46899490363):** NuGet login failed before `nx release` with HTTP 400 because organization `zedtk` did not have a confirmed email address. After the organization email was confirmed, the retry succeeded.
-   [x] The `.nuspec` of Project2 1.1.0 depends on Project1 **1.0.0**, its current version, not 1.1.0. Verified in the package downloaded from int.nugettest.org: `<dependency id="ZeDTK.ReleaseLab.Project1" version="1.0.0" />` in the `net11.0` group. That version was not on the feed until it was published afterwards (see A8); Project1 1.0.0 targets `net8.0` (the baseline commit), which a `net11.0` consumer can use.
-   **If a real run fails after `nx release`** (at build, pack or push), it has already created and pushed tags and GitHub releases. **Tags-first is the chosen order:** a failure may leave tags without packages, never packages without tags. Recovery uses publish-only mode: run the command the failed job writes to its summary, `gh workflow run release.yml -f dry-run=false -f publish-tags="<tags>"`, which builds the tagged commit and pushes those packages (B7). Do not delete the tags. If the tagged commit itself cannot be built, fix it in a new commit and release again: versions move forward.

### B2. Dependency cascade (behavior 4)

-   [x] `fix:` commit touching only Project1 (`cebb792`).
-   [x] Dry run: Project1 1.0.0 → **1.0.1**, and Project2 1.1.0 → **1.1.1** through the cascade, although its code did not change. Nx logs two reasons for Project2 (the dependency was bumped, and the `fix:` commit affects it through Project1), but bumps it once. **Observed as expected**: Nx logged both "because a dependency was bumped" and "derived from conventional commits data" for Project2, each giving 1.1.1, and the Project2 changelog reads "Updated Project1 to 1.0.1".
-   [x] Real run ([46905105090](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46905105090)): tags `Project1@v1.0.1` and `Project2@v1.1.1` (annotated, both on `cebb792`), two GitHub releases, both packages pushed.
-   [x] Check that the `.nuspec` of Project2 1.1.1 depends on Project1 **>= 1.0.1**. The published package declares `<dependency id="ZeDTK.ReleaseLab.Project1" version="1.0.1" />` in the `net11.0` group.
-   [x] Consumer check. Wait a few minutes for indexing on the test feed (about 4 minutes here), then create a throwaway console app with a `nuget.config` pointing to `https://apiint.nugettest.org/v3/index.json` and run:

    ```bash
    dotnet add package ZeDTK.ReleaseLab.Project2 --version 1.1.1
    dotnet list package --include-transitive    # Project1 1.0.1
    ```

    **Passed** (`net11.0` console app, SDK 11.0.100, created outside the repo): Project2 1.1.1 resolved at top level, Project1 1.0.1 resolved as transitive.

### B3. Commit messages decide the bump (behavior 3)

Make all the commits below in Project1, scoped `(Project1)` (see "Consequence for dependents" above), and run a dry run after each one. Nx keeps the highest bump since the last tag, so the computed version climbs:

| Commit added                                                | Expected dry-run version for Project1 | Observed (Project1 / Project2)  |
| ----------------------------------------------------------- | ------------------------------------- | ------------------------------- |
| `docs(Project1):` (edit `packages/project1/src/README.md`)  | unchanged (1.0.1)                     | no change / no change           |
| `fix(Project1):`                                            | 1.0.2                                 | 1.0.2 / 1.1.2                   |
| `feat(Project1):`                                           | 1.1.0 (highest bump wins)             | 1.1.0 / 1.1.2                   |
| `feat(Project1)!:` or a `BREAKING CHANGE:` footer           | 2.0.0                                 | 2.0.0 / 1.1.2                   |

The same commits without a scope gave the same Project1 versions, but Project2 followed Project1's bump type: 1.1.2, then 1.2.0, then 2.0.0. They were rewritten with the scope before being pushed.

-   [x] Real run ([46913500833](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46913500833)): `Project1@v2.0.0`, and Project2 1.1.1 → **1.1.2** (cascade, patch only). Both packages pushed; the Project1 changelog flags the breaking change with ⚠️.
-   [x] One `fix:` commit touching both projects (`1437bb0`, no scope). Expected: Project1 **2.0.1**, Project2 **1.1.3**. Each project is bumped once, not twice: its own change and the cascade don't add up. **Passed** ([46913872521](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46913872521)): Nx logged two reasons for Project2, both giving 1.1.3; both packages pushed.
-   [x] A `chore:` commit in a root file (`Directory.Build.props`, `f5c7240`). **Observed:** Nx counts that file for **every** project (`nx show projects --affected --files=Directory.Build.props` lists Project1, Project1.Tests and Project2). It is a task input of every project: `@nx/dotnet` lists `Directory.Build.props`, `Directory.Packages.props`, `global.json`, `nuget.config` and `.editorconfig` in the inputs of its `build:release` targets, and `nx.json` adds `Directory.Build.props` through `sharedGlobals`. `global.json`, `nuget.config` and `Directory.Packages.props` affect every project too; the root `README.md` and `tools/` affect none. `chore:` gives no bump, so the dry run reported no change for either project. A throwaway `fix:` on the same file (dry run only, never pushed) gave Project1 2.0.2 and Project2 1.1.4: a release-relevant commit to a shared root file releases every package.

### B4. No version stored in files (behavior 2)

-   [x] `git grep -n "<Version>" -- packages/` returns nothing, and no `version.json` or similar file exists. **Passed:** no match under `packages/`; no tracked `version.json`, `VERSION`, `GitVersion.yml`, `.nuspec` or `Directory.Build.targets`; the only `version` field is the private root `package.json` (`0.0.0`, the Nx workspace). The only version setting is the `<Version Condition=...>$(LabTagVersion)</Version>` of `Directory.Build.props`, which reads the environment.
-   [x] After any real run: `git log origin/main -1` shows no commit created by the workflow, and the workflow log shows no file change. **Passed** for the five real runs so far (46900166577, 46905105090, 46913500833, 46913872521, 46924669003): `git rev-list --count --author=github-actions origin/main` is 0, `origin/main` stays on the last human commit, and every `nx release` step logs `No files changed as a result of running versioning`. The publish-only run (46902204753) does not run `nx release`.
-   [x] Tag as the source of truth:
    1. Create `Project1@v3.0.0` by hand on the current `HEAD` and push it. Annotated, on `82eff32`; `git grep "3.0.0"` in the tree finds nothing.
    2. Make a `fix:` commit in Project1. `245ef7b`, `fix(Project1):`.
    3. Dry run: Project1 **3.0.1**, even though nothing else in the repo knows about 3.0.0. **Passed:** "Resolved the current version as 3.0.0 from git tag", then 3.0.1; Project2 1.1.3 → 1.1.4 (cascade).
    4. Real run: the `.nupkg` is version 3.0.1. **Passed** ([46924669003](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46924669003)): `ZeDTK.ReleaseLab.Project1.3.0.1.nupkg`, assembly version 3.0.1.0, product version `3.0.1+245ef7b…`; Project2 1.1.4 depends on Project1 3.0.1.
-   Note: 3.0.0 itself has no package. Had Project2 been released alone between the hand-made tag and Project1's next release, it would have declared Project1 3.0.0, which is not on the feed. A hand-made tag needs publishing like a baseline (README, behavior 2).

### B5. Safe experiments (behavior 5)

-   [x] **Test feed hard-coded:** `git grep -n "nuget" -- .github/workflows/` shows only `https://apiint.nugettest.org/v3/index.json` as the push source. **Passed:** the only push is `dotnet nuget push ... --source "$NUGET_SOURCE"`, and `NUGET_SOURCE` is that URL; both login steps use `https://int.nugettest.org/api/v2/token`.
-   [x] **No stored key:** `gh secret list --repo zedtk/dotnet-monorepo-release-lab` is empty; the pushes used the temporary key from the NuGet login step, which only the `release.yml` workflow of this repository can get. **Passed:** no repository secret, no environment, and the workflow references only `secrets.GITHUB_TOKEN`. Organization secrets cannot be listed without `admin:org` (403), but the workflow reads none. Every real run logs `Successfully exchanged OIDC token for NuGet API key.`
-   [x] **Dry run creates nothing:** compare `git ls-remote --tags origin` and `gh release list` before and after a dry run. **Passed** ([46927793105](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46927793105)), run right after the undo below so that it had versions to compute (Project1 3.0.1, Project2 1.1.4): the 20 tag refs and 7 releases were identical before and after, the feed did not change, and the login, build, pack and push steps were skipped.
-   [x] **Test feed only:** search nuget.org for `ZeDTK.ReleaseLab`. Expected: nothing. **Passed:** the nuget.org search returns 0 hits, and `api.nuget.org/v3-flatcontainer/zedtk.releaselab.project{1,2}/index.json` and the package pages return 404. The test feed has Project1 1.0.0, 1.0.1, 2.0.0, 2.0.1, 3.0.1 and Project2 1.1.0 to 1.1.4.
-   [x] **Undo and replay:**
    1. `gh release delete "Project1@v3.0.1" --cleanup-tag --yes`. **Changed:** `Project2@v1.1.4` was deleted too. A local check (local tag deleted, dry run) showed that deleting only `Project1@v3.0.1` makes the replay cascade to a **new** `Project2@v1.1.5`, whose package would then not be pushed (the push stops at the first 409). A run is undone by deleting **all** its tags, cascaded ones included.
    2. Run the workflow again. Expected: the tag `Project1@v3.0.1` is recreated, which proves immutable releases are off. **Passed** ([46927868622](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46927868622)): `Project1@v3.0.1` and `Project2@v1.1.4` and their GitHub releases were recreated; `gh api repos/zedtk/dotnet-monorepo-release-lab/immutable-releases` gives `{"enabled":false}`. **Found:** the recreated tags point to the current `HEAD` (`7927d0c`), not to `245ef7b`, the commit the packages on the feed were built from: Nx tags `HEAD`. Only documentation changed between the two, so the package contents are the same, but a replay does not restore a tag's position.
    3. Record what the feed does with the version that already exists (expected: the push fails, since `--skip-duplicate` was removed in A6). This is the documented limit: on the test feed, move versions forward instead of replaying. **Passed:** the job failed at the push with `409 (A package with ID 'ZeDTK.ReleaseLab.Project2' and version '1.1.4' already exists and cannot be modified.)`. The push takes the `.nupkg` files in file-system order (Project2 first here) and stops at the first failure. The feed's versions did not change.

### B6. Nothing to release

-   [x] Run the workflow with no commit since the last release. Expected: no version, tag, release or package. **Passed** in two cases, comparing the remote tags (24 refs), the GitHub releases (9) and the feed before and after: all identical, and no workflow commit.
    -   On `main` ([46928484736](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46928484736)), whose only commit since the last release was a `docs:` commit on root files: "No changes were detected" for both projects, `0 package(s) to push`, push skipped. Nx still logs `Tagging commit with git`, but creates no tag.
    -   On the tagged commit itself ([46928682281](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46928682281), dispatched from a temporary branch `lab/b6-tagged-head` at `7927d0c`, deleted afterwards): `HEAD` carried `Project1@v3.0.1` and `Project2@v1.1.4`, the case A6 guards against. Same result: `0 package(s) to push`. Packing the tags on `HEAD` instead of the tags added by the run would have pushed 3.0.1 and 1.1.4 again, and failed with 409.
    -   The no-op run still logs in to NuGet and builds the solution: about 20 s of waste, harmless. Skipping them would need to know before `nx release` whether anything will be released.

### B7. Degraded state and retry

Tags-first means a failed publish leaves tags and GitHub releases without packages. This experiment produces that state on purpose, then finishes the publish with publish-only mode (the `publish-tags` input). Versions below are "the next patch": recompute them from the latest tags.

1. [x] `fix:` commit touching Project1 only, then `gh workflow run release.yml -f dry-run=false -f fail-before-push=true`. Expected:
    -   the job fails right after `nx release`
    -   new tags for Project1 and Project2 (cascade), and their GitHub releases
    -   no new package on int.nugettest.org
    -   the job summary lists the two tags and the retry command: `gh workflow run release.yml -f dry-run=false -f publish-tags="Project1@v<x> Project2@v<y>"`

    **Passed** ([47071680218](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47071680218)), commit `3480ff0` (`fix(Project1):`):
    -   The job failed at "Simulate a failed publish", right after "Create release and tags". The build, pack and push steps did not run.
    -   Annotated tags `Project1@v3.0.2` and `Project2@v1.1.5` on `3480ff0`, and their two GitHub releases.
    -   The feed's v3 version lists still ended at 3.0.1 and 1.1.4.
    -   **Summary not read directly:** the API does not expose job summaries, and the run page shows them only when signed in. It follows from the step's logic: `HEAD` had no tags before the run, and both new tags reached GitHub, so it lists both, with `publish-tags="Project1@v3.0.2 Project2@v1.1.5"`. To confirm in the Actions UI.
2. [x] Run that retry command. Expected:
    -   the run checks out the tagged commit and skips `nx release`
    -   both packages pushed
    -   Project2's `.nuspec` depends on the new Project1 version

    **Passed** ([47072116386](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47072116386)):
    -   `Publishing from 3480ff0...: Project1@v3.0.2 Project2@v1.1.5`. "Record existing tags", the first NuGet login, "Create release and tags" and "List the tags created by this run" were skipped; the publish-only login ran just before the push.
    -   Both packages and their symbol packages pushed.
    -   The published Project2 1.1.5 declares `ZeDTK.ReleaseLab.Project1` 3.0.2, and its `<repository commit=...>` is `3480ff0`, the tagged commit, not `main`'s `HEAD`.
3. [x] Run the same retry command again. Expected: the run succeeds, and both pushes are skipped as duplicates (`--skip-duplicate`, publish-only mode only). **Passed** ([47072303122](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47072303122)): both `.nupkg` pushes got `Conflict`, logged `already exists at feed`, and the run succeeded. With the main package a duplicate, `dotnet nuget push` does not try the `.snupkg`. Tags and releases unchanged.

Optional: run the retry command with `-f dry-run=true` first. It packs without logging in or pushing, and uploads `artifacts/` as the `packages` artifact of the run. **Done** ([47071921625](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47071921625)): no login or push step ran, and the `packages` artifact (27,918 bytes) held the four Project1 3.0.2 and Project2 1.1.5 files, with Project2 declaring Project1 3.0.2. The feed did not change.

### B8. Beta releases from a branch

Stable releases stay `main`-only; a run started on another branch releases betas with the preid `beta-<slug>` (README, "Releases from other branches"). The preid of `feature/beta-lab` is `beta-feature-beta-lab`. Versions below are "next minor" and "next patch": recompute them from the latest stable tags (3.0.2 and 1.1.5 when this was written). A local dry run with local tags (deleted afterwards) gave the versions expected in steps 1 to 3.

1. [ ] On a branch `feature/beta-lab`, a `feat(Project1):` commit, then a real run started on that branch: `gh workflow run release.yml --ref feature/beta-lab -f dry-run=false`. Expected:
    -   `Project1@v<next minor>-beta-feature-beta-lab.0`
    -   Project2 cascaded to `<next patch>-beta-feature-beta-lab.0`
    -   both GitHub releases marked as pre-releases
    -   both packages on the feed as pre-release versions
    -   Project2's `.nuspec` depends on the Project1 beta
2. [ ] A `feat(Project1)!:` commit on the same branch, then a real run. Expected: counter `.1` for both projects, with no new major (Nx's counter rule: once a branch has a beta, the next releases only increment the counter).
3. [ ] Merge the branch into `main`, then a real run on `main`. Expected: stable versions computed from the last stable tags, with no beta in the new versions: a major for Project1 because of the `!`, a patch for Project2.
4. [ ] On `main`, check that the version step ignores the merged beta tags: the stable Project1 version of step 3 is the one in Project2's `.nuspec`, and the step logs only stable versions.

## C. Document

-   [x] For each behavior, write its README chapter from the evidence: how it works (the settings involved), then what another repository must set up or decide to reproduce it. Done for behaviors 1 to 5 (from B1 to B5).
-   [x] Tick the A items in this plan as they land, and fill in the evidence log after each run. All A items and B1 to B7 are ticked (B8 is still to run), and the log has a row for each run.
-   [x] Record the points marked **to verify** and **to observe**, with what actually happened. All answered, next to each point:
    -   A3: git identity
    -   A4: annotated tags on the remote
    -   A5: MSBuild environment function
    -   A7: OIDC audience and `user`
    -   A8: bumps below 1.0.0
    -   B3: root files

## Evidence log

| Experiment         | Workflow run | Tags created | Packages pushed | `.nuspec` dependency of Project2 | Matches expectation? |
| ------------------ | ------------ | ------------ | --------------- | -------------------------------- | -------------------- |
| A9                 | [46867207937](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46867207937) (dry run) | none | none | n/a | yes |
| B1                 | [46900166577](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46900166577) (real run; initial attempt [46899490363](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46899490363) blocked at NuGet login) | `Project2@v1.1.0` | `ZeDTK.ReleaseLab.Project2` 1.1.0 | `ZeDTK.ReleaseLab.Project1` 1.0.0 | yes |
| B2                 | [46905105090](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46905105090) | `Project1@v1.0.1`, `Project2@v1.1.1` | `ZeDTK.ReleaseLab.Project1` 1.0.1, `ZeDTK.ReleaseLab.Project2` 1.1.1 | `ZeDTK.ReleaseLab.Project1` 1.0.1 | yes |
| B3 (major)         | [46913500833](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46913500833) | `Project1@v2.0.0`, `Project2@v1.1.2` | `ZeDTK.ReleaseLab.Project1` 2.0.0, `ZeDTK.ReleaseLab.Project2` 1.1.2 | `ZeDTK.ReleaseLab.Project1` 2.0.0 | yes, with `(Project1)` scope; unscoped would give Project2 2.0.0 |
| B3 (both projects) | [46913872521](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46913872521) | `Project1@v2.0.1`, `Project2@v1.1.3` | `ZeDTK.ReleaseLab.Project1` 2.0.1, `ZeDTK.ReleaseLab.Project2` 1.1.3 | `ZeDTK.ReleaseLab.Project1` 2.0.1 | yes |
| B3 (root file)     | none (local dry run) | none | none | n/a | observed: root file counts for every project; `chore:` gives no bump |
| B4                 | [46924669003](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46924669003) | `Project1@v3.0.1`, `Project2@v1.1.4` (plus `Project1@v3.0.0` by hand) | `ZeDTK.ReleaseLab.Project1` 3.0.1, `ZeDTK.ReleaseLab.Project2` 1.1.4 | `ZeDTK.ReleaseLab.Project1` 3.0.1 | yes |
| B5 (replay)        | [46927868622](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46927868622) (dry run before it: [46927793105](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46927793105), nothing created) | `Project1@v3.0.1`, `Project2@v1.1.4` recreated, on `7927d0c` instead of `245ef7b` | none: 409 on Project2 1.1.4, push stopped | n/a (the 1.1.4 already on the feed depends on Project1 3.0.1) | yes, with both tags deleted; tags move to `HEAD` |
| B6                 | [46928484736](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46928484736) (`main`), [46928682281](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46928682281) (tagged `HEAD`) | none | none | n/a | yes |
| B7 (failed run)    | [47071680218](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47071680218) (`fail-before-push=true`) | `Project1@v3.0.2`, `Project2@v1.1.5` | none | n/a | yes |
| B7 (retry)         | [47072116386](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47072116386) (publish-only; dry run before it: [47071921625](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47071921625)) | none | `ZeDTK.ReleaseLab.Project1` 3.0.2, `ZeDTK.ReleaseLab.Project2` 1.1.5 | `ZeDTK.ReleaseLab.Project1` 3.0.2 | yes |
| B7 (second retry)  | [47072303122](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47072303122) (publish-only) | none | none: both skipped as duplicates | n/a | yes |
| B8 (first beta)    | to run (`--ref feature/beta-lab`) | | | | |
| B8 (counter)       | to run (`--ref feature/beta-lab`) | | | | |
| B8 (merged, `main`) | to run | | | | |
