# Release lab: what to do to demonstrate each behavior

This plan starts once the lab is set up (Copilot tasks 4 to 12 done). It has three phases:

-   **A.** Make the release pipeline able to release.
-   **B.** Run the experiments that demonstrate each behavior from the README's Purpose section.
-   **C.** Write the README chapters from what was observed.

**Where the README went** (2026-12-14): the README now holds only the purpose. Its chapters are [docs/behaviors/](docs/behaviors/) (`01-independent-versions.md` … `12-consuming-betas.md`; "Releases from other branches" is in [12-consuming-betas.md](docs/behaviors/12-consuming-betas.md#releases-from-other-branches)). "Adding a package" and the contributors' Conventions are in [CONTRIBUTING.md](CONTRIBUTING.md); the maintainers' Conventions, "Repository settings", "Applying to another repository" (with "Common setup"), and "Residual risks" are in [docs/adopting.md](docs/adopting.md). Below, "README chapter N" means `docs/behaviors/` file N.

**Plain-language rewrite** (2026-12-15): every page now uses the words of the README's [glossary](README.md#glossary). "Publishing from a fork" moved from CONTRIBUTING.md to [docs/publishing-from-a-fork.md](docs/publishing-from-a-fork.md); CONTRIBUTING.md keeps a pointer. The guides no longer quote evidence: exact error texts and run results are in the experiments below. The ruleset bodies are in [tools/rulesets/](tools/rulesets/), and the actionlint bump commands in [tools/bump-actionlint.sh](tools/bump-actionlint.sh). Facts recorded only here: the UI label of `can_approve_pull_request_reviews` is "Allow GitHub Actions to create and approve pull requests".

**Account protections** (2026-12-18 and 19, set by the user in the zedtk organization's settings; this session changed no setting). From [docs/residual-risks.md](docs/residual-risks.md), "For every item: protect the accounts":

-   Two-factor authentication is required for every member: `gh api orgs/zedtk --jq .two_factor_requirement_enabled` now gives `true`. Before, it gave `false`.
-   Personal access tokens (classic) are restricted: they can't access the organization's resources.
-   Fine-grained personal access tokens must expire within 90 days. GitHub's default allows 366 days.
-   Fine-grained tokens need an administrator's approval. This was already on: it is GitHub's default.
-   The maintainer, `GuyLescalier`, signs in with a passkey.
-   **Answered:** the residual-risks page asked to check how the approval applies to owners. GitHub's docs say: "Fine-grained personal access tokens created by organization owners will not need approval" ([token policy](https://docs.github.com/en/organizations/managing-programmatic-access-to-your-organization/setting-a-personal-access-token-policy-for-your-organization), read 2026-12-19). So the approval only covers members who aren't owners. In the lab, the only member is an owner.
-   `gh` now uses its own OAuth token, from the system keyring: `gh auth status` shows "Logged in to github.com account GuyLescalier (keyring)", and neither `GITHUB_TOKEN` nor `GH_TOKEN` is set. Before, it used a `GITHUB_TOKEN` environment variable, which any process running as the user could read.
-   Only the two-factor flag and the `gh` token's source were read here, by command. The token policies and the passkey come from the user, and from the organization's settings page.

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
    -   Since 3aef03c the loop is no longer hard-coded: it reads the projects from the tags reachable from the checked-out commit (`git tag --merged HEAD -l '*@v*'`). A new package needs a baseline tag (see [CONTRIBUTING.md](CONTRIBUTING.md#adding-a-package), "Adding a package").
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
    -   **Consequence:** a package starting at 0.x never reaches 1.0.0 from commits alone. It needs a `<Project>@v1.0.0` tag pushed by hand (B4 shows a tag is enough), or the option set to `false`. With a 0.0.0 baseline, B3's `feat!:` would have given 0.1.0 instead of 2.0.0. [Behavior 3](docs/behaviors/03-commit-messages-decide-the-bump.md#choices) covers the choice.

### A9. Smoke test

-   [x] `gh workflow run release.yml -f dry-run=true`. Expected: no new version for either project, because no commit touched them since the baseline tags. **Passed** ([run 46867207937](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/46867207937)): SDK 8.0.428 from `global.json`; both projects resolved at 1.0.0 from their tags, "No changes were detected"; the pack, login and push steps were skipped; no Nx Cloud connection; no new tag or release.

## B. Run the experiments

**Run B19 last**, after every other experiment, B25 included. Immutable releases cannot be undone for releases created while they are on, and their tag names can never be reused, so the experiments that delete or replay releases (B5's undo, B20's recovery) must come before it. Run B24 after B8.

For each experiment:

1. Commit the change.
2. Run `npm run release:dry-run` locally, or the workflow in dry-run mode. Run `git fetch --tags origin` first: the workflow creates the tags on the remote, and a local dry run without them computes from the previous release (seen in B3).
3. Run the workflow for real: `gh workflow run release.yml -f dry-run=false`.
4. Record the evidence in the log at the end of this file.
5. Update the behavior's chapter (now in [docs/behaviors/](docs/behaviors/)). Explain how it works, and what another repository must set up or decide to get the same behavior. Add a short "Proven here" summary of the evidence, then update any earlier chapter that a finding changes.

To change a package without touching real code:

```bash
echo "// lab" >> packages/projectN/src/Lab.cs && git add packages/projectN/src/Lab.cs
```

Nx attributes a commit to a package from the files it changes, using the same logic as `nx affected`: a change in Project1 also counts for Project2, which depends on it.

**The commit scope matters.** A commit counts fully for a project only if it has **no scope**, or a scope **exactly equal** to the Nx project name, case included (`Project1`, `Project2`). Any other scope, including `project1` in lower case, makes it an indirect commit for every project, capped at a patch (`getCommitsRelevantToProjects` in `nx/src/command-line/release/utils/shared.js`). Nx 24.1.0 also splits the scope on commas and matches each name, so `fix(Project1,Project2):` counts fully for both (from the source, not from a run). Checked locally: `feat(project2):` gave Project2 1.0.1, while `feat:` and `feat(Project2):` gave 1.1.0. Write the experiment commits without a scope, or with the exact project name.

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
-   Note: 3.0.0 itself has no package. Had Project2 been released alone between the hand-made tag and Project1's next release, it would have declared Project1 3.0.0, which is not on the feed. A hand-made tag needs publishing like a baseline ([behavior 2](docs/behaviors/02-no-version-stored-in-files.md#choices)).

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

Stable releases stay `main`-only; a run started on another branch releases betas with the preid `beta-<slug>` ([Releases from other branches](docs/behaviors/12-consuming-betas.md#releases-from-other-branches)). The preid of `feature/beta-lab` is `beta-feature-beta-lab`. Versions below are "next minor" and "next patch": recompute them from the latest stable tags (3.0.2 and 1.1.5 when this was written). A local dry run with local tags (deleted afterwards) gave the versions expected in steps 1 to 3.

1. [x] On a branch `feature/beta-lab`, a `feat(Project1):` commit, then a real run started on that branch: `gh workflow run release.yml --ref feature/beta-lab -f dry-run=false`. Expected:
    -   `Project1@v<next minor>-beta-feature-beta-lab.0`
    -   Project2 cascaded to `<next patch>-beta-feature-beta-lab.0`
    -   both GitHub releases marked as pre-releases
    -   both packages on the feed as pre-release versions
    -   Project2's `.nuspec` depends on the Project1 beta
2. [x] A `feat(Project1)!:` commit on the same branch, then a real run. Expected: counter `.1` for both projects, with no new major (Nx's counter rule: once a branch has a beta, the next releases only increment the counter).
3. [x] Merge the branch into `main`, then a real run on `main`. Expected: stable versions computed from the last stable tags, with no beta in the new versions: a major for Project1 because of the `!`, a patch for Project2.
4. [x] On `main`, check that the version step ignores the merged beta tags: the stable Project1 version of step 3 is the one in Project2's `.nuspec`, and the step logs only stable versions.

**Results** (2026-12-03): all four steps passed.

-   Step 1 ([47156765960](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47156765960)): `Project1@v3.1.0-beta-feature-beta-lab.0` and `Project2@v1.1.6-beta-feature-beta-lab.0`, both GitHub releases marked as pre-releases, both packages pushed. Project2's `.nuspec` depends on `ZeDTK.ReleaseLab.Project1` `3.1.0-beta-feature-beta-lab.0`.
-   Step 2 ([47157260152](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47157260152)): `feat(Project1)!:` gave counter `.1` for both projects, no new major. Project2's beta depends on the Project1 `.1` beta.
-   Step 3 ([47157613620](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47157613620)): the branch was fast-forwarded into `main`. A local dry run gave Project1 3.0.2 → **4.0.0** (major, from the `!`) and Project2 1.1.5 → **1.1.6**; the real run tagged both and pushed both packages.
-   Step 4: the version step logged only `Project1: 4.0.0` and `Project2: 1.1.6`, and Project2 1.1.6 declares Project1 **4.0.0**.
-   `applyPreidToDependents` (local dry run, before the setting was on): without it, the cascade gave Project2 a stable 1.1.6, logged for "a dependency was bumped", so a stable package could depend on a beta. In that dry run, the commit also reached Project2 through the project graph, which gave the beta anyway; the setting covers the cascade itself.

### B9. Add a package (behavior 6)

Proves the "Adding a package" rules (now in [CONTRIBUTING.md](CONTRIBUTING.md#adding-a-package)) on a real package. Project3 depends on Project2, so the graph becomes Project1 ← Project2 ← Project3.

1. [x] Add `packages/project3/src/Project3.csproj`, on the same pattern as `Project2.csproj`:
    -   `<PackageId>ZeDTK.ReleaseLab.Project3</PackageId>`, with its own title and description, and `<IsPackable>true</IsPackable>`
    -   a `ProjectReference` to `..\..\project2\src\Project2.csproj`
    -   its own `README.md` (packed by `Directory.Build.props`), and a `Lab.cs` for later lab changes
    -   added to the solution: `dotnet sln DotnetMonorepoReleaseLab.sln add packages/project3/src/Project3.csproj`

    Check that `npx nx show projects` lists `Project3` (the Nx name must equal the `.csproj` file name), then commit `feat(Project3): add Project3`.
2. [x] Dry run. Expected: it fails with `No git tags matching pattern "{projectName}@v{version}"`, naming Project3.
3. [x] Create the baseline on that commit and push it: `git tag -a Project3@v1.0.0 -m "Baseline 1.0.0" && git push origin Project3@v1.0.0`. Dry run again. Expected: no change for any project. **To observe:** the commit also changed `DotnetMonorepoReleaseLab.sln`, a root file; B3 did not list it among the task inputs, so Project1 and Project2 should not count it.
4. [x] Publish the baseline, as for the other baselines: `gh workflow run release.yml -f dry-run=false -f publish-tags="Project3@v1.0.0"`. Expected:
    -   only `ZeDTK.ReleaseLab.Project3` 1.0.0 pushed, no new tag or GitHub release
    -   its `.nuspec` depends on Project2's latest version
    -   **To observe:** the trusted publishing policy accepts the first push of a new package ID (its scope is "Push new packages and package versions", glob `ZeDTK.ReleaseLab.*`)
5. [x] A `fix(Project3):` commit, dry run, then a real run. Expected: only Project3 is released, at its next patch (1.0.1). Project1 and Project2 are not tagged or packed.
6. [x] README update: chapter 6, "Adding a package", and the "Adding a package" rules if a step differed (for example `dotnet sln add`, or the policy's handling of a new ID).

**Results** (2026-12-03):

-   `dotnet sln add` (SDK 11.0.100) printed `Project ... added to the solution` but did not change `DotnetMonorepoReleaseLab.sln`, followed by `Solution folder 'packages' already contains a project with the filename 'Project2.csproj'`. The project was added by editing the `.sln` by hand, in a `project3` solution folder like the others. `npx nx show projects` then listed `Project3`.
-   Step 2: the dry run failed with `No git tags matching pattern "{projectName}@v{version}" for project "Project3" were found`.
-   Step 3: after `Project3@v1.0.0` on `dd8e95c`, the dry run found no change for any project. **Observed:** `npx nx show projects --affected --files=DotnetMonorepoReleaseLab.sln` is empty: the solution file counts for no project.
-   Step 4 ([47159147988](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47159147988), publish-only): only Project3 1.0.0 pushed, depending on Project2 1.1.6. **Observed:** the trusted publishing policy accepted the first push of the new ID `ZeDTK.ReleaseLab.Project3`.
-   Step 5 ([47159448417](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47159448417)): only `Project3@v1.0.1`, `1 package(s) to push`.

### B10. Transitive and diamond dependencies (behavior 4)

Adds Project4, which depends on both Project1 and Project2. The graph is then Project1 ← Project2 ← Project3, plus Project4 ← Project1 and Project4 ← Project2: Project3 is two levels away from Project1, and Project4 is reached through two paths.

1. [x] Add `packages/project4/src/Project4.csproj` as in B9 (package ID `ZeDTK.ReleaseLab.Project4`, own `README.md` and `Lab.cs`, added to the solution), with a `ProjectReference` to Project1 and one to Project2. Commit `feat(Project4): add Project4`, push the baseline tag `Project4@v1.0.0` on that commit, and publish it with `-f publish-tags="Project4@v1.0.0"`. Check that its `.nuspec` declares the latest Project1 and Project2 versions.
2. [x] `fix(Project1):` commit, dry run, then a real run. Expected:
    -   Project1 next patch
    -   Project2, Project3 and Project4 each their next patch. **To verify:** Project3, two levels away, is released too (`updateDependents: always` follows the graph transitively).
    -   Project4 bumped **once**, although it is reached through two paths: Nx logs several reasons, all giving the same version
    -   four tags, four GitHub releases, four packages
3. [x] Check every `.nuspec`: Project2 → new Project1; Project3 → new Project2; Project4 → new Project1 **and** new Project2.
4. [x] `feat(Project1)!:` commit, dry run, then a real run. Expected: Project1 next major; Project2, Project3 and Project4 a patch each (the scope keeps the cascade at a patch, B3). Project4's patch then requires the new Project1 major, the trade-off described in chapter 4.
5. [x] README update: chapter 4, "Dependency cascade" (transitive dependents, and one bump for a diamond).

**Results** (2026-12-03): all as expected.

-   Step 1: Project4 baseline published ([47159873503](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47159873503)); Project4 1.0.0 declares Project1 4.0.0 and Project2 1.1.6.
-   Step 2 ([47160162328](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47160162328)): Project1 4.0.1, Project2 1.1.7, Project3 1.0.2, Project4 1.0.1: four tags, four releases, four packages. **Verified:** Project3, two levels from Project1, is released. Project4 got one bump, with two reasons logged, both giving 1.0.1.
-   Step 3: Project2 1.1.7 → Project1 4.0.1; Project3 1.0.2 → Project2 1.1.7; Project4 1.0.1 → Project1 4.0.1 and Project2 1.1.7.
-   Step 4 ([47160462973](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47160462973)): Project1 **5.0.0**, Project2 1.1.8, Project3 1.0.3, Project4 1.0.2, each declaring the new versions.

### B11. Pull request flow: squash vs merge commit (behavior 7)

The bump is computed from the commits that reach `main`. The merge method decides which ones those are. Check first that the repository allows both methods: `gh repo view --json squashMergeAllowed,mergeCommitAllowed`.

1. [x] **Variant a, squash.** A branch `lab/b11-squash` from `main`, with three commits touching Project2: a `fix(Project2):`, a `feat(Project2):`, and one non-conventional message (`update lab file`). Open it as a PR, and squash-merge it with the title `fix(Project2): squash variant`: `gh pr merge <n> --squash --subject "fix(Project2): squash variant"`. Keep GitHub's default commit body (the list of the branch commits).
2. [x] On `main`: dry run, then a real run. Expected:
    -   Project2 next **patch**: only the PR title counts
    -   Project3 and Project4 a patch (cascade); Project1 unchanged
    -   **To observe:** the `* feat(Project2): …` line of the default body does not count (Nx reads the type from the first line)
3. [x] **Variant b, merge commit.** A branch `lab/b11-merge` from the new `main`, with the same three kinds of commits, merged with a merge commit: `gh pr merge <n> --merge`.
4. [x] On `main`: dry run, then a real run. Expected:
    -   Project2 next **minor**: the branch commits reach `main` as they are, and the `feat` counts
    -   the non-conventional commit and the `Merge pull request #…` commit are ignored
    -   Project3 and Project4 a patch; Project1 unchanged
5. [x] Record which merge method the lab recommends, and whether PR titles (squash) or branch commits (merge commit) need a check, for example a workflow that lints them against the Nx project names.
6. [x] README update: chapter 7, "Pull request and merge flow".

**Results** (2026-12-03): both methods allowed (`squashMergeAllowed` and `mergeCommitAllowed` true).

-   Variant a (PR #1, squash `165ba8d`, [47161138139](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47161138139)): Project2 1.1.8 → **1.1.9** (patch), Project3 and Project4 a patch, Project1 unchanged. **Observed:** the default body kept `* feat(Project2): B11 squash feat`, and Nx ignored it.
-   Variant b (PR #2, merge commit `0dbf5f0`, [47161588253](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47161588253)): Project2 → **1.2.0** (minor), Project3 and Project4 a patch. `update lab file again` and `Merge pull request #2 ...` were ignored. Nx tags the merge commit.
-   **Recommendation:** squash merges, so that one reviewed line, the PR title, decides the bump, with the squash commit message set to the PR title (B12). With merge commits, every branch commit message counts, and must follow the convention. Either way, a check on PR titles (or commits) against the Nx project names would catch a wrong type or scope; none is added yet.

### B12. `BREAKING CHANGE:` footer (behavior 3)

1. [x] A branch with one change in Project1, opened as a PR, squash-merged with the title `feat(Project1): footer variant` (no `!`) and a body ending with the footer, after a blank line:

    ```bash
    gh pr merge <n> --squash --subject "feat(Project1): footer variant" \
      --body "$(printf 'Lab change.\n\nBREAKING CHANGE: Greeter output changes.')"
    ```

2. [x] Dry run, then a real run. Expected: Project1 next **major**; Project2, Project3 and Project4 a patch.
3. [x] **To observe:** whether GitHub's default squash body (the list of the branch commits) can trigger a major by accident. A second PR with two commits in Project1: a `fix(Project1):`, and a commit whose own body ends with a `BREAKING CHANGE:` footer (as if the branch once had a breaking change, later undone). Squash-merge it with the title `fix(Project1): default body variant` and **no** `--body`, after reading the body GitHub proposes. Dry run, then a real run. If the footer survives in the body, Project1 gets a major: record it, and whether to set the repository's squash commit message to the PR description or to blank (`squash_merge_commit_message`: `PR_BODY` or `BLANK`).
Steps 4 to 6 are dry runs on `main`. Their `feat` commits stay unreleased and add up, which is harmless while each gives a minor. If one gives a major, release it with a real run before the next step, so that it does not hide the next step's result. Each step merges a PR with one change in Project1. Nx 24.1.0 reads `!` only from the subject line, and searches the body for the exact text `BREAKING CHANGE:` (`parseGitCommit` in `nx/dist/src/command-line/release/utils/git.js`).

4. [x] **Hyphenated footer.** A PR squash-merged with the title `feat(Project1): hyphen footer` and a body ending with the footer:

    ```bash
    gh pr merge <n> --squash --subject "feat(Project1): hyphen footer" \
      --body "$(printf 'Lab change.\n\nBREAKING-CHANGE: Greeter output changes.')"
    ```

    Dry run. Expected: Project1 next **minor**, not a major: Nx searches only for `BREAKING CHANGE:`. The Conventional Commits specification treats `BREAKING-CHANGE` as a synonym, so this is a gap in Nx: a breaking change written this way goes unnoticed.
5. [x] **`!` only on a branch commit.** A branch with two commits in Project1, a `feat(Project1)!:` and a `fix(Project1):`. With a single commit, GitHub's default squash body would be that commit's own body, not the list of the branch commits. Squash-merge it with the title `feat(Project1): bang on a branch commit` and GitHub's default body: `--subject` only, no `--body`. Check with `git log -1 --format=%B origin/main` that the body lists `* feat(Project1)!: …`; if `gh` sent no body, merge in the GitHub UI instead, editing only the title. Dry run. **To observe:** Project1 next **minor**: the `!` stays in the body, where Nx does not look for it. A breaking change made on a branch is then lost unless the PR title carries the `!`.
6. [x] **Squash message setting.** Record the current setting (`gh api repos/zedtk/dotnet-monorepo-release-lab --jq '{title: .squash_merge_commit_title, message: .squash_merge_commit_message}'`), then set the default squash commit message to "Pull request title" (Settings → General → Pull Requests), that is:

    ```bash
    gh api -X PATCH repos/zedtk/dotnet-monorepo-release-lab \
      -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=BLANK
    ```

    Repeat the step-3 case: a branch whose commit has a `BREAKING CHANGE:` footer, plus a `fix(Project1):` commit, in a PR titled `feat(Project1): squash title setting` (no `!`). The title uses `feat` rather than step 3's `fix`, so a correct result is a minor (with `fix` it would be a patch). Squash-merge it with `gh pr merge <n> --squash` and no `--subject` or `--body`, so that the repository default applies. Check that the commit body on `main` is empty. Dry run. Expected: Project1 next **minor**: the body no longer carries the branch commits.

    Then a real run, so that B13 starts from a release. Expected: Project1 next minor (the `feat` commits of steps 4 to 6), and its dependents a patch. Keep the setting: later squash merges (B15, B19) use it.
7. [x] README update: chapter 3, "Commit messages decide the bump" (the footer in a squash body, the hyphenated footer, the `!` on a branch commit, and the squash message setting). Confirm, or correct, the squash-merge rule in the README's Conventions section.
    -   If step 4 gave a minor, add a Conventions rule: "write `BREAKING CHANGE:` with a space; Nx ignores the hyphenated form the spec allows", linked to chapter 3. A commitlint rule rejecting the hyphenated footer would enforce it, if the lab adopts commitlint.

**Results** (2026-12-03):

-   Step 2 (PR #3, [47161990728](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47161990728)): the `BREAKING CHANGE:` footer in the squash body gave Project1 **6.0.0**, its dependents a patch.
-   Step 3 (PR #4, [47162365706](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47162365706)): **a major by accident.** The default squash body listed `* refactor(Project1): ...` followed by its `BREAKING CHANGE:` footer, and the `fix(Project1):` PR gave Project1 **7.0.0**.
-   Step 4 (PR #5, dry run): `BREAKING-CHANGE:` gave a **minor** (7.1.0): Nx ignores the hyphenated form.
-   Step 5 (PR #6, dry run): the body listed `* feat(Project1)!: ...`; result a **minor** (7.1.0). `gh pr merge --subject` without `--body` kept GitHub's default body.
-   Step 6 (PR #7): the setting was `squash_merge_commit_title=COMMIT_OR_PR_TITLE`, `squash_merge_commit_message=COMMIT_MESSAGES`; now `PR_TITLE` and `BLANK`. The squash commit is `feat(Project1): squash title setting (#7)`, with only the `Co-authored-by` trailer as body, and the footer of the branch commit is gone: a **minor**. The real run ([47162984977](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47162984977)) released the accumulated minor: Project1 7.1.0, its dependents a patch. The setting stays on.

### B13. Revert of a released fix (behavior 8)

`git revert` of a commit that appends to `Lab.cs` would conflict with the later appends, so each fix below adds its own file.

1. [x] A `fix(Project1):` commit that adds `packages/project1/src/RevertLab.cs` (a comment only), then a real run. Expected: Project1 next patch, and its dependents a patch.
2. [x] `git revert <sha of that commit>`, keeping the default message (`Revert "fix(Project1): …"`, body `This reverts commit <sha>.`), pushed to `main`. Dry run, then a real run. Expected: **no release**: Nx gives the `revert` type no bump.
3. [x] Alternative convention: another released `fix(Project1):` commit that adds `packages/project1/src/RevertLab2.cs` (real run as in step 1), then undo it with `git revert --no-commit <sha>`, committed as `fix(Project1): revert <subject>`, with a body that explains why and does not contain "This reverts commit". Dry run, then a real run. Expected: Project1 next patch, and its dependents a patch.
4. [x] **To observe** (local dry run on a throwaway branch, never pushed): a `fix(Project1):` and its `git revert`, both since the latest tag. Nx is expected to drop both, so nothing is released.
5. [x] Record the convention, for example: `git revert` for a change not released yet, `fix(<Project>): revert …` for a released one, so that consumers get a new version without it.
6. [x] README update: chapter 8, "Reverts and dependency updates".

**Results** (2026-12-03):

-   Step 1 ([47163276499](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47163276499)): Project1 7.1.1 (`8525eb2`), dependents a patch.
-   Step 2 ([47163588657](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47163588657)): the `Revert "fix(Project1): B13 add RevertLab"` commit released nothing (`0 package(s) to push`). Project1 7.1.1 stays the latest version on the feed, with the reverted change.
-   Step 3: second fix released as 7.1.2 ([47163790745](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47163790745)); `fix(Project1): revert B13 add RevertLab2`, without "This reverts commit", gave **7.1.3** ([47164081730](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47164081730)), dependents a patch.
-   Step 4: **not as expected.** A `fix(Project1):` and its `git revert`, both unreleased, still gave a **patch** (7.1.4). Nx 24.1.0 uses "This reverts commit <sha>" only to turn the revert commit's type into `revert` (no bump); it does not drop the reverted commit (`parseGitCommit` in `nx/dist/src/command-line/release/utils/git.js`).
-   **Convention:** revert a released change with a `fix(<Project>): revert <subject>` commit, so that consumers get a version without it. A `git revert` of a released change releases nothing; of an unreleased one, the reverted commit still bumps.

### B14. A `fix:` in a shared root file (behavior 8)

1. [x] Add a NuGet dependency used only by Project2: an old version of a small package, for example `Microsoft.Extensions.Logging.Abstractions` 8.0.0, as a `<PackageVersion>` in `Directory.Packages.props` and a `<PackageReference>` in `Project2.csproj`. Commit `feat(Project2): depend on Microsoft.Extensions.Logging.Abstractions`, dry run, then a real run. Expected:
    -   Project2 next minor, and its `.nuspec` declares the package
    -   **To observe:** the commit also changes `Directory.Packages.props`, a root file, so Project1 should get a patch too (B3); Project3 and Project4 a patch
2. [x] Bump the package in `Directory.Packages.props` to a newer version that is **still not the latest** (B15 needs an outdated version), with `fix(Project2): bump Microsoft.Extensions.Logging.Abstractions`. Dry run, then a real run.
3. [x] **To observe:** which projects are released. Expected from B3: every project, because root files count for all of them. Project2 gets the commit directly; the others count it as indirect, so it is capped at a patch by the scope.
4. [x] Record whether to accept this, or to narrow it, and the trade-off. For example, keeping `Directory.Packages.props` out of the inputs Nx counts for each project (**to verify** that `@nx/dotnet`'s inferred inputs can be overridden in `nx.json`) stops the extra releases. But a version bump then releases nothing, not even the projects that use the package, unless the same commit also touches them.
5. [x] README update: chapter 8, "Reverts and dependency updates", and the "Root files count for every project" paragraph of chapter 3 if the lab narrows it.

**Results** (2026-12-03):

-   Step 1 ([47164599934](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47164599934)): Project2 **1.3.0**, its `.nuspec` declaring the package (`net10.0` only after B22: the SDK prunes it from `net11.0`, whose shared framework includes it). **Observed:** Project1 got a patch (7.1.4) from the root `Directory.Packages.props`; Project3 and Project4 a patch.
-   Steps 2 and 3 ([47164890781](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47164890781)), bump 8.0.0 → 8.0.1: **every** package released: Project1 7.1.5, Project2 1.3.1, Project3 1.0.13, Project4 1.0.12, all patches.
-   Step 4, **verified locally** (not committed): a `targetDefaults."build:release".inputs` entry in `nx.json` without `{workspaceRoot}/Directory.Packages.props` replaces the inputs `@nx/dotnet` infers, and `nx show projects --affected --files=Directory.Packages.props` then returns nothing. The trade-off: the bump then releases no project at all, not even Project2. **The lab keeps the default**: a dependency update releases every package, which is safe, at the cost of releases that change only a build input.

### B15. Dependabot updates (behavior 8)

1. [x] Add `.github/dependabot.yml`, committed as `ci: add Dependabot` (not a project input, so it releases nothing):

    ```yaml
    version: 2
    updates:
      - package-ecosystem: nuget
        directory: /
        schedule:
          interval: weekly
        commit-message:
          prefix: fix
          include: scope
      - package-ecosystem: github-actions
        directory: /
        schedule:
          interval: weekly
        commit-message:
          prefix: fix
          include: scope
    ```

    Updates then arrive as `fix(deps): …`. The `deps` scope is not a project name, so these commits count as indirect for every project, which caps them at a patch.
2. [x] Make sure an outdated dependency exists (B14's package, kept on an old version), and trigger a check: Insights → Dependency graph → Dependabot → "Check for updates" (pushing the file also starts one).
3. [x] Squash-merge the PR for B14's package (`gh pr merge <n> --squash`). Dry run, then a real run. Expected: the projects using it get a patch, plus whatever B14 found for the other projects.
4. [x] **To observe:** the other PRs Dependabot opens. The test and analyzer packages (TUnit, Roslynator, SourceLink) are in `Directory.Packages.props` too, so with the `fix` prefix, merging one of them releases every package. Do not merge them here: step 6 decides how to release them.
5. [x] Compare with Dependabot's default `chore(deps):` prefix: on a throwaway local branch, commit the same change as `chore(deps): …` and run a local dry run. Expected: nothing to release. Do not push it.
6. [x] **Decide how tooling updates are released.** Neither prefix suits every update:
    -   with `fix`, Dependabot PRs for TUnit, Roslynator or SourceLink, whose versions are in the root `Directory.Packages.props`, release every package
    -   with `chore`, real runtime dependency updates release nothing

    **To verify** and compare two ways out:
    -   **(a) Two `nuget` entries** in `dependabot.yml`: runtime packages with prefix `fix`, tooling with prefix `chore`, split with `allow` and `ignore` (or Dependabot's `prefix-development`, if it classifies the tooling as development dependencies). Check that Dependabot accepts two entries for the same ecosystem and directory.
    -   **(b) Tooling versions out of the root file**, so that their updates only touch files outside the released packages. For example, the TUnit versions next to the test projects, which are not released. Check which layout Central Package Management accepts: a nested `Directory.Packages.props` stops the search for the root one unless it imports it. Check also with `npx nx show projects --affected --files=<file>` that the new file counts for no package. SourceLink and the analyzers run in the packages' own build, so moving them out also hides updates that can change a package.

    Record the decision in README chapter 8.
7. [x] README update: chapter 8, "Reverts and dependency updates".

**Results** (2026-12-03):

-   Step 1: `.github/dependabot.yml` (`e0e85a0`) counts for no project. Dependabot ran as "Dependabot Updates" Actions runs and opened four PRs. **Observed:** their titles are `fix: Bump ...`, **without** the `deps` scope despite `include: scope`, so they count fully (not capped) for every affected project.
-   Step 3 (PR #8, squash `9e8113e`, [47166915114](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47166915114)): Logging.Abstractions 8.0.1 → 11.0.0 released every package with a patch (Project1 7.1.8, Project2 1.3.4, Project3 1.0.16, Project4 1.0.15), as B14.
-   Step 4: PRs #9, #10 and #11 (TUnit) are open, as `fix:`; not merged: each would release every package.
-   Step 5: `chore(deps): bump TUnit`, local dry run: nothing to release.
-   Step 6:
    -   **(a) does not work.** Two `nuget` entries for `/` (`fix` with `ignore`, `chore` with `allow`) were pushed (`ci: release tooling updates as chore`), and Dependabot started no run. The options reference requires "all values are unique and there is no overlap in directories defined" for one ecosystem and target branch. The single entry was restored (`6638ee7`).
    -   **(b) works for the build and for Nx**, checked locally (not committed): the TUnit versions in `packages/project1/test/Directory.Packages.props`, which imports the root file with `GetPathOfFileAbove`, build, and the file counts only for `Project1.Tests`. Each folder could then get its own Dependabot entry and prefix. **To verify** before adopting: that Dependabot updates a nested `Directory.Packages.props`. Roslynator and SourceLink run in the packages' own build, so they would stay in the root file.
    -   **Decision** (2026-12-08, the user's choice): option (b) for TUnit. `chore: release test package updates as chore` moved the TUnit versions to `packages/project1/test/Directory.Packages.props` and gave that folder its own Dependabot entry (`prefix: chore`, `allow: TUnit*`), while the root entry ignores `TUnit*`. **Verified:** Dependabot accepted both entries, closed #9, #10 and #11, and opened #12, `chore: Bump TUnit, TUnit.Assertions and TUnit.Engine`, which changes only the nested file. Squash-merged (`e7bafe7`), it counts only for `Project1.Tests`, and the dry run found nothing to release.

### B16. "Re-run failed jobs" after a failed publish (behavior 9)

A re-run keeps the run's inputs and its commit. With `fail-before-push=true`, the re-run would fail again at "Simulate a failed publish", which is not what a re-run after a transient failure looks like.

1. [x] Make the simulated failure transient: add `github.run_attempt == 1` to the condition of "Simulate a failed publish". Check `release.yml` with actionlint, and commit `ci: simulate a failed publish on the first attempt only`.
2. [x] A `fix(Project1):` commit, then `gh workflow run release.yml -f dry-run=false -f fail-before-push=true`. Expected: as in B7, the job fails right after `nx release`, with tags and GitHub releases for Project1 and its dependents, and no package.
3. [x] "Re-run failed jobs": `gh run rerun --failed <id>`. **To verify:** the re-run goes green but publishes nothing. The tags now exist on the remote, so `nx release` finds nothing to release, no tag is added, and `0 package(s) to push`. The packages are then missing with no failure to show it.
4. [x] Fix `release.yml`: in normal mode (`publish-tags` empty), when the run is not a dry run, `github.run_attempt > 1` and no tag was created by the run, fail with an `::error::`. Write the `publish-tags` retry command to the job summary, with the release tags on `HEAD` (`git tag --points-at HEAD -l '*@v*'`) and the same `--ref` rule as "Explain how to finish the publish". Make sure that step does not also write its "No tag of this run reached GitHub" message for this case. A re-run of a successful run fails the same way; its retry only skips duplicates. Check with actionlint, and commit `ci: fail a re-run that finds nothing to release`.
5. [x] Repeat steps 2 and 3 with a new `fix(Project1):` commit. Expected: the re-run fails with the `::error::`, and its summary gives the retry command with the tags of Project1, Project2, Project3 and Project4.
6. [x] Run that retry command. Expected: the four packages are published, and each `.nuspec` points to the new versions of its dependencies.
7. [x] README update: chapter 9, "Failure handling", and chapter 5 ("Tags first, then packages, with a retry") for the re-run case.

**Results** (2026-12-03):

-   Step 1: `ci: simulate a failed publish on the first attempt only`.
-   Steps 2 and 3 ([47165419903](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47165419903)): attempt 1 tagged Project1 7.1.6, Project2 1.3.2, Project3 1.0.14 and Project4 1.0.13 and failed; **verified:** attempt 2 ("Re-run failed jobs") went **green**, with "No changes were detected" for every project and `0 package(s) to push`. These four versions were then published with publish-only mode ([47165873888](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47165873888)).
-   Step 4: `ci: fail a re-run that finds nothing to release` adds "Check that a re-run released something" after "List the tags created by this run". When `github.run_attempt > 1`, the run created no tag and `HEAD` carries release tags, it writes the `publish-tags` command to the summary, fails with an `::error::`, and "Explain how to finish the publish" stays silent. A re-run on a commit without release tags still succeeds.
-   Step 5 ([47166098080](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47166098080)): attempt 1 tagged Project1 7.1.7, Project2 1.3.3, Project3 1.0.15, Project4 1.0.14; attempt 2 failed at the new step: `Attempt 2 released nothing: this commit already carries Project1@v7.1.7 Project2@v1.3.3 Project3@v1.0.15 Project4@v1.0.14. Publish them with publish-tags (see the job summary).`
-   Step 6 ([47166477930](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47166477930)): the retry pushed all four; Project3 1.0.15 → Project2 1.3.3, Project4 1.0.14 → Project1 7.1.7 and Project2 1.3.3.

### B17. `main` moves during a release (behavior 9)

1. [x] Add a lab-only input `wait-before-release` (`type: number`, default 0, described as lab only), and a step just before "Create release and tags", in normal mode only, that runs `sleep` for that many seconds when it is above 0. Check with actionlint, and commit `ci: add a lab-only wait before nx release`.
2. [x] A `fix(Project1):` commit, then `gh workflow run release.yml -f dry-run=false -f wait-before-release=120`. During the wait, push a `docs:` commit to `main`.
3. [x] **To observe:**
    -   Nx's `git push --follow-tags --no-verify --atomic` is rejected, because the runner's `main` is behind the remote one
    -   with `--atomic`, no tag reaches GitHub, and Nx stops before creating the GitHub releases
    -   the job summary says that no tag of this run reached GitHub
4. [x] Start a **new** run (`gh workflow run release.yml -f dry-run=false`), not a re-run, which would check out the old commit again. Expected: the release succeeds on the new `HEAD`: Project1 next patch, its dependents a patch, all packages pushed.
5. [x] README update: chapter 9, "Failure handling".

**Results** (2026-12-03):

-   Step 1: `ci: add a lab-only wait before nx release`.
-   Steps 2 and 3 ([47167768873](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47167768873)): an empty `docs:` commit (`54deae4`) was pushed while the run was in "Wait before nx release". **Observed:** `Unexpected git push error: error: atomic push failed for ref refs/heads/main. status: 5`, `! [rejected] main -> main (fetch first)`. No `Project1@v7.1.9` tag and no GitHub release reached GitHub; "Explain how to finish the publish" ran and, from its logic, wrote that no tag reached GitHub.
-   Step 4 ([47168338638](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47168338638)): a new run released Project1 7.1.9, Project2 1.3.5, Project3 1.0.17, Project4 1.0.16.

### B18. Trusted publishing policy limits (behavior 10)

No package is pushed in this experiment.

1. [x] Add a temporary workflow `.github/workflows/policy-check.yml`: `workflow_dispatch` only, `permissions: { contents: read, id-token: write }`, one job that only runs `NuGet/login@v1` with the same inputs as `release.yml` (`user`, `token-service-url`, `audience`). Check it with actionlint, and commit `ci: add a temporary trusted publishing policy check`.
2. [x] `gh workflow run policy-check.yml`. **To verify:** the login is refused, because the policy names `release.yml`. Record the exact error.
3. [x] From a fork in a personal account (`gh repo fork zedtk/dotnet-monorepo-release-lab --clone=false`, then enable Actions in the fork), run the same workflow. Expected: refused, because the repository owner and repository IDs differ. Record the error, then delete the fork.
4. [x] Delete `policy-check.yml` (`ci: remove the policy check`).
5. [x] README update: chapter 10, "Production protections" (what the policy accepts and refuses).

**Results** (2026-12-03 and 2026-12-08):

-   Step 2 ([47168958385](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47168958385)): **verified**, refused: `Token exchange failed (HTTP 401) at https://int.nugettest.org/api/v2/token. ... Workflow mismatch for policy 'dotnet-monorepo-release-lab': expected 'release.yml', actual 'policy-check.yml'`.
-   Step 3 (2026-12-08, on the user's go-ahead): fork `GuyLescalier/dotnet-monorepo-release-lab`, Actions enabled by API, `policy-check.yml` added to the fork only, run 48035171184 in the fork (run no longer available: it ran in the first fork, since deleted): refused, `Token exchange failed (HTTP 401) ... No matching trust policy owned by user 'GuyLescalier' was found`. The CLI token lacks `delete_repo`, so the fork was not deleted: its Actions were disabled, and it is left for the owner to delete.
-   Step 4: removed in `6d0116f`.

### B19. Production protections (behavior 10), run last

Run it after every other experiment, B25 included: see the note at the top of section B.

1. [x] Create two repository rulesets (Settings → Rules → Rulesets, or `gh api repos/zedtk/dotnet-monorepo-release-lab/rulesets --input <file>`):
    -   on `main`: pull request required, no force push, no deletion
    -   on tags `*@v*`: creation restricted, no update, no deletion
2. [x] Turn immutable releases on: `gh api -X PUT repos/zedtk/dotnet-monorepo-release-lab/immutable-releases`, then check that `gh api repos/zedtk/dotnet-monorepo-release-lab/immutable-releases` gives `{"enabled":true}`.
3. [x] A PR with a `fix(Project1):` commit (a direct push to `main` should now be refused), merged, then a dry run and a real run. **To observe:**
    -   whether `GITHUB_TOKEN` can still create and push the tags under the tag ruleset, and which bypass is needed, if any (if the push is refused, no tag reaches GitHub, as in B17)
    -   whether Nx's push of the `main` branch passes the `main` ruleset (it moves no commit, only the tags)
    -   that the new releases are immutable (the `immutable` field of `gh api repos/zedtk/dotnet-monorepo-release-lab/releases/tags/<tag>`)
4. [x] Check what the recovery paths become:
    -   B5's undo: `gh release delete <tag> --cleanup-tag --yes` and `git push origin :refs/tags/<tag>` must fail; record each error. If a release deletion succeeds anyway, its tag name can never be used again: release the next version instead.
    -   B7's retry: `gh workflow run release.yml -f dry-run=false -f publish-tags="<the tags of step 3>"` must still work. It writes no tag or release; expected: success, with every push skipped as a duplicate.
5. [x] Afterwards, turn the rulesets and immutable releases off again if a later addition to this plan needs them off. Record which releases stay immutable: those created while the setting was on.
6. [x] README update: chapter 10, "Production protections", and chapter 5's "Undo" and "Decide on immutable releases" points.

**Results** (2026-12-08, on the user's go-ahead):

-   Steps 1 and 2: rulesets `main` (deletion, non-fast-forward, pull request with 0 approvals, squash or merge) and `release tags` (`refs/tags/*@v*`: creation, update, deletion), created by API; immutable releases on (`{"enabled":true}`). A direct push to `main` was refused: `GH013: Repository rule violations found for refs/heads/main. - Changes must be made through a pull request.`
-   Step 3: PR #15 (`fix(Project1): B19 change`), squash-merged as `deaa731`; real runs only, approved through `nuget-stable`.
    -   **Observed:** with creation restricted, `GITHUB_TOKEN` cannot push the tags ([48036660013](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48036660013)): `GH013 ... refs/tags/Project1@v8.2.3 ... Cannot create ref due to creations being restricted`, for all four tags. With `--atomic` nothing reached GitHub, and no release was created.
    -   **Observed:** GitHub refuses the built-in Actions app as a bypass actor: `Actor GitHub Actions integration must be part of the ruleset source or owner organization`. The bypasses that work (a deploy key, a dedicated GitHub App) need a stored secret. The tag ruleset now keeps `update` and `deletion` only.
    -   **Observed:** Nx's push did not touch `main` (already up to date), so the `main` ruleset did not apply: only the tags were rejected.
    -   A new run ([48037064032](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48037064032)) released Project1 8.2.3, Project2 1.4.3, Project3 1.1.3, Project4 1.1.3; their releases have `immutable: true`.
-   Step 4:
    -   `git push origin :refs/tags/Project4@v1.1.3`: refused, `Cannot delete this tag`.
    -   `gh release delete Project4@v1.1.3 --cleanup-tag --yes`: **the immutable release was deleted**, then the tag deletion failed (`HTTP 422: Repository rule violations found ... Cannot delete this tag`). Recreating the release on the same tag was refused: `tag_name was used by an immutable release`. Project4 1.1.3 has no GitHub release any more, and the release notes URL in its package returns 404.
    -   B7's retry ([48037478144](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48037478144)) still works: it checked out `deaa731`, wrote no ref, and every push was skipped as a duplicate.
-   Step 5: kept on, as the user chose. Immutable: the releases created from 2026-12-08 (Project1 8.2.3 and later); Project1 8.2.2 and earlier have `immutable: false`. From now on, changes to `main` go through pull requests.

### B20. API compatibility vs the commit type (behavior 11)

A `fix:` or `feat:` must not break the public API; only a major may. NuGet package validation checks this at pack time against a baseline package.

1. [x] Enable package validation for packable projects, against the previous stable version of the same project, only when the new version has the same major:
    -   In the version step of `release.yml`, also compute for each project the highest stable tag below its version, and set `LAB_BASELINE_<Project>` only when both have the same major.
    -   Set `EnablePackageValidation` and `PackageValidationBaselineVersion` from it. Put them in a `Directory.Build.targets`, or condition them on the variable only: `IsPackable` is set in the `.csproj`, after `Directory.Build.props` is read, so a `'$(IsPackable)' == 'true'` condition on a property there is always false.
    -   The baseline is downloaded from the feed: add the test gallery to `nuget.config`, with package source mapping: `ZeDTK.ReleaseLab.*` → test gallery, everything else → nuget.org.

    Check `release.yml` with actionlint. Commit as `chore:` or `ci:` (`nuget.config` and the `Directory.Build.*` files are root files, B3).
2. [x] **To verify:** validation finds the baseline package. Locally first: `LAB_VERSION_Project1=<next patch> LAB_BASELINE_Project1=<latest stable> dotnet pack packages/project1/src/Project1.csproj -c Release -o tmp/validation` restores the baseline from the test gallery and passes.
3. [x] Give the next steps a method to remove: `feat(Project1): add Greeter.Shout` (`Greet` is used by the tests and Project2). Dry run, then a real run. Expected: Project1 next minor, validated against its previous version; its dependents a patch, validated too.
4. [x] `fix(Project1): remove Greeter.Shout`, dry run, then a real run. Expected: the pack fails with a compatibility error (CP0002), **after** the tags were created.
5. [x] Recover. The B7 retry alone cannot finish this release: it rebuilds the tagged commit, which fails validation again. Keeping the tags is no better: the next release would take the failed version, which has no package, as its baseline. Since immutable releases are still off (B19 runs last), undo the run as in B5: delete **all** its tags and GitHub releases. Then `git revert` the removal. Dry run. Expected: nothing to release if B13 step 4 showed that a fix and its revert cancel out; otherwise Project1 next patch: release it with a real run, which passes validation since the method is back. The feed has no package of the failed versions.
6. [x] The same removal as `feat(Project1)!: remove Greeter.Shout`. Dry run, then a real run. Expected: the pack passes. Project1 gets a new major, so no baseline is set; its dependents get a patch, validated against their previous versions.
7. [x] **Validate before tagging.** In production, immutable releases and the tag ruleset (B19) make step 5's recovery impossible: the failed tags and releases can neither be deleted nor reused. A check that can fail must run before `nx release`. Plan a step "Validate before tagging" in `release.yml`, in normal mode and not in a dry run, before "Create release and tags":
    -   A small Node script (in `tools/nx-release/`, which counts for no project) calls Nx's programmatic `releaseVersion` (from `nx/release`) with `dryRun: true`, the same `preid` as `nx release`, and no git commit or tag. It prints each project's planned new version from the result (`projectsVersionData`).
    -   For each project with a new version, pack it at that version with package validation on, into a scratch folder. The baseline is its latest stable tag, set only when it has the same major. Set the variables inside the step only, not in `$GITHUB_ENV`. Every project gets a `LAB_VERSION_<Project>` (the planned version if it changes, its latest tag otherwise), so that dependents declare the planned versions of their dependencies.
    -   A compatibility error fails the job before any tag is created. The scratch packages are discarded; the build and pack after `nx release` stay as they are.
    -   **To verify:**
        -   the `releaseVersion` options and the shape of its result in Nx 24.1.0
        -   that its dry run creates no tag, and writes no file
        -   that it accepts the `release.git` section of `nx.json`, which the CLI's `nx release version` subcommand refuses (see the top of this plan)
        -   that the planned versions equal the versions `nx release` then tags

    Check `release.yml` with actionlint, and commit as `ci:`.
8. [x] Repeat step 4. Step 6 removed `Greeter.Shout`, so first add it back with `feat(Project1): add Greeter.Shout` and release it, as in step 3. Then `fix(Project1): remove Greeter.Shout`, dry run, then a real run. Expected:
    -   the run fails at "Validate before tagging" with CP0002, before `nx release`
    -   no tag, no GitHub release and no package: `git ls-remote --tags origin`, `gh release list` and the feed are unchanged

    Then `git revert` the removal: as long as it stays unreleased on `main`, every Project1 release fails at this step.
9. [x] README update: chapter 11, "Package quality".

**Results** (2026-12-03):

-   Step 1: `ci: validate packages against their previous version`. The version step also writes `LAB_BASELINE_<Project>`; `Directory.Build.props` sets `EnablePackageValidation` and `PackageValidationBaselineVersion` from it; `nuget.config` maps `ZeDTK.ReleaseLab.*` to the test gallery. The Build step no longer passes `--no-restore`: the baseline is downloaded at restore time, and the first restore runs before the version step.
-   Step 2, **verified** locally: the pack restored `zedtk.releaselab.project1` 7.1.9 from the test gallery and passed; renaming `Greet` gave `error CP0002`.
-   Step 3 ([47169452969](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47169452969)): Project1 7.2.0, each package validated against its previous version.
-   Step 4 ([47169766221](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47169766221)): tags Project1 7.2.1, Project2 1.3.7, Project3 1.0.19, Project4 1.0.18, then a failure at **Build**, not Pack: `NU1102: Unable to find package ZeDTK.ReleaseLab.Project1 with version (= 7.2.0)`. **Found:** the test gallery had not yet indexed the version released minutes earlier, and the restore needs every project's baseline. Once it was indexed, the publish-only retry ([47170475517](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47170475517)) failed at Pack with `error CP0002: Member 'string Project1.Greeter.Shout(string)' exists on [Baseline] ...`.
-   Step 5: the four tags and releases were deleted and the removal reverted. The dry run gave Project1 **7.2.1** (B13: a fix and its revert still bump); the real run ([47170823230](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47170823230)) recreated 7.2.1 and its dependents' versions, validated.
-   Step 6 ([47172245343](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47172245343)): `feat(Project1)!: remove Greeter.Shout` gave Project1 **8.0.0**, "validated against nothing", and the dependents validated against their previous versions. (Run [47171998202](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47171998202) just before it had nothing to release: a wrong file restore made an empty commit, which failed.)
-   Step 7: `ci: validate the packages before tagging` adds `tools/nx-release/plan-versions.js` and the step "Validate before tagging". **Verified** on Nx 24.1.0:
    -   `releaseVersion` (from `nx/release`) takes `dryRun`, `preid`, `gitCommit`, `gitTag` and `stageChanges`, and returns `projectsVersionData[project]` with `currentVersion` and `newVersion` (`null` when unchanged).
    -   It accepts the `release.git` section only when `gitCommit`, `gitTag` **and** `stageChanges` are all passed; otherwise it exits like `nx release version`.
    -   Locally, its dry run created no tag (97 before and after) and changed no file, and its versions equalled those of `nx release --dry-run`.
-   Step 8: `Greeter.Shout` was added back (Project1 8.1.0, [47173328980](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47173328980)). `fix(Project1): remove Greeter.Shout` then failed **at "Validate before tagging"** with CP0002 ([47174422715](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47174422715)): tag refs 202 before and after, GitHub releases 96 before and after, no new version on the feed. The removal was reverted (`5efb759`).
-   **Found twice more:** runs started a few minutes after a release stopped at "Validate before tagging" on NU1102 for a baseline not yet indexed ([47172801990](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47172801990), and attempt 1 of [47176437474](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47176437474)). Before this step, the same delay failed the run after tagging. A cache-busted check of the flat container can already list a version that the runner's restore does not see.

### B21. Reproducibility, SourceLink and symbols (behavior 11)

No run of its own: it checks a package published by any real run after the commit `chore: make CI builds deterministic` (for example B9's Project3 1.0.0).

1. [x] Download the `.nupkg` and its `.snupkg` from the test gallery, and run `dotnet-validate` in local mode on the `.nupkg` (`dotnet tool install -g dotnet-validate --prerelease`, then `dotnet validate package local <file>.nupkg`). Expected: deterministic build, SourceLink, symbols. **To verify:** whether local mode needs the `.snupkg` next to the `.nupkg`.
2. [x] For contrast, check a package built before that commit (for example Project1 3.0.2). **To observe:** whether it is reported as non-deterministic, or with runner paths.
3. [x] **To observe:** the test gallery accepted the `.snupkg`: the symbol package is listed for that version.
4. [x] README update: chapter 11, "Package quality".

**Results** (2026-12-03), with `dotnet-validate` 0.0.1-preview.582:

-   **Verified:** local mode needs the `.snupkg` next to the `.nupkg`; without it, every check reports "Missing Symbols". The symbol package downloads from `https://int.nugettest.org/api/v2/symbolpackage/<id>/<version>`.
-   Project3 1.0.0 (built after `chore: make CI builds deterministic`): Source Link "Valid with Symbol Server", Deterministic "Valid", Compiler Flags "Valid".
-   **Observed**, Project1 3.0.2 (built before it): Deterministic "❌ Non deterministic", asking for `<ContinuousIntegrationBuild>true</ContinuousIntegrationBuild>`; Source Link and Compiler Flags valid.
-   **Observed:** the gallery page of each version links "Download symbols" (16.57 KB for Project1 8.2.1).

### B22. Multi-targeting (behavior 11)

1. [x] In `Directory.Build.props`, replace `<TargetFramework>net11.0</TargetFramework>` with `<TargetFrameworks>net10.0;net11.0</TargetFrameworks>`. Build locally, then commit `feat: target net10.0 and net11.0`.
2. [x] Dry run, then a real run. Expected:
    -   every package gets its next **minor**: an unscoped `feat` on a root file counts fully for every project
    -   each `.nuspec` has one dependency group per framework (`net10.0` and `net11.0`), each pointing to the new versions of its dependencies
    -   **To observe:** package validation (B20) accepts the added framework
3. [x] README update: chapter 11, "Package quality".

**Results** (2026-12-03), [47175308857](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47175308857):

-   Locally, the first solution build failed with `MSB3030: Could not copy the file ...\Project1.Tests\obj\Release\net10.0\apphost.exe`, although the file existed afterwards: a transient Windows issue (likely the antivirus scanning the new `.exe`); a second build succeeded.
-   Every package got its next minor: Project1 8.2.0, Project2 1.4.0, Project3 1.1.0, Project4 1.1.0.
-   Each `.nuspec` has a `net10.0` and a `net11.0` group pointing to the new versions (Project4 1.1.0: Project1 8.2.0 and Project2 1.4.0 in both). Project2 lists `Microsoft.Extensions.Logging.Abstractions` only under `net10.0`.
-   **Observed:** package validation (before tagging and at pack) accepted the added framework.

### B23. Release notes (behavior 11)

1. [x] In `Directory.Build.props`, set `PackageReleaseNotes` to the GitHub release of the version being packed, only when the version comes from a tag:

    ```xml
    <PackageReleaseNotes Condition="'$(LabTagVersion)' != ''">https://github.com/zedtk/dotnet-monorepo-release-lab/releases/tag/$(MSBuildProjectName)@v$(Version)</PackageReleaseNotes>
    ```

    Commit `chore: link the release notes from the packages` (releases nothing).
2. [x] A `fix(Project1):` commit, dry run, then a real run. Expected: Project1 next patch, its dependents a patch.
3. [x] Check the URL in each `.nuspec` (`<releaseNotes>`) and on each gallery page, and that it opens the right GitHub release.
4. [x] **To observe:** what the GitHub release of a dependent bumped only by the cascade says (B2 saw "Updated Project1 to 1.0.1"), and whether it is useful as release notes.
5. [x] README update: chapter 11, "Package quality".

**Results** (2026-12-03), [47176437474](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47176437474) (attempt 1 stopped before tagging on a baseline not yet indexed; attempt 2 released):

-   Project1 8.2.1, Project2 1.4.1, Project3 1.1.1, Project4 1.1.1.
-   `<releaseNotes>` is `https://github.com/zedtk/dotnet-monorepo-release-lab/releases/tag/Project1@v8.2.1` (and the same pattern for each package); the gallery page of Project1 8.2.1 shows it, and it opens the right release.
-   **Observed:** the release of a dependent bumped only by the cascade has a single section, "🧱 Updated Dependencies: Updated Project1 to 8.2.1". It says why the version exists, not what changed for consumers; the dependency's own release has the changes.

### B24. Consuming betas (behavior 12), after B8

`--prerelease` picks the highest version, pre-releases included. It gives a beta only if one is higher than the latest stable version, which is no longer true for B8's betas once `main` released after them.

1. [x] Fresh betas: on a branch `feature/b24`, a `feat(Project1):` commit, then `gh workflow run release.yml --ref feature/b24 -f dry-run=false`. Expected: Project1 `<next minor>-beta-feature-b24.0`, and Project2, Project3 and Project4 `<next patch>-beta-feature-b24.0`. Do not merge the branch; delete it afterwards (the tags stay).
2. [x] In a throwaway console app outside the repository, with a `nuget.config` listing the test gallery and nuget.org (Project2 depends on B14's package):
    -   `dotnet add package ZeDTK.ReleaseLab.Project2`, without `--prerelease`. Expected: the latest stable.
    -   The same with `--prerelease`. Expected: the latest beta, from step 1.
    -   Pinned to a Project2 beta (`--version <beta>`), then `dotnet list package --include-transitive`. Expected: Project1 resolves to the matching Project1 beta.
3. [x] README update: chapter 12, "Consuming betas".

**Results** (2026-12-03):

-   Step 1 ([47178690175](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47178690175)): Project1 `8.3.0-beta-feature-b24.0`, Project2, Project3 and Project4 `<next patch>-beta-feature-b24.0`. The branch was deleted; its tags stay.
-   Step 2, `net11.0` console app with the test gallery mapped for `ZeDTK.ReleaseLab.*`:
    -   without `--prerelease`: Project2 **1.4.1**, the latest stable
    -   with `--prerelease`: **1.4.2-beta-feature-b24.0**
    -   pinned to `1.4.2-beta-feature-b24.0`: `dotnet list package --include-transitive` shows Project1 **8.3.0-beta-feature-b24.0**

### B25. Gating stable releases (behavior 10)

Run it before B19.

1. [x] Create an environment `nuget-stable` with yourself as required reviewer (leave "Prevent self-review" off: you start the runs).
2. [x] Use it in the release job only for real runs from `main`. **To verify:** how to express it: an expression in `environment:` (for example `${{ github.ref_name == 'main' && !inputs.dry-run && 'nuget-stable' || '' }}`, if an empty name means no environment), or two jobs. Check with actionlint, and commit `ci: gate stable releases behind an approval`.
3. [x] **To observe:**
    -   whether the NuGet trusted publishing policy can require that environment
    -   whether a token from a job with an environment (its OIDC subject names the environment, not the branch) is still accepted by a policy without one
    -   whether betas, which run without the environment, still log in; a second policy may be needed for them, and it would then also accept stable versions, so the gate would only be in the workflow
4. [x] A `fix(Project1):` on `main`, then a real run. Expected: the run waits for approval before the job starts, so before any tag is created. Approve it; it then releases as usual.
5. [x] A `fix(Project1):` on a branch, then a real run started on it. Expected: no wait; betas released.
6. [x] README update: chapter 10, "Production protections".

**Results** (2026-12-03 and 2026-12-08):

-   Step 1: environment `nuget-stable` created by API, required reviewer `GuyLescalier`, "Prevent self-review" off.
-   Step 2: `ci: gate stable releases behind an approval` sets `environment: ${{ github.ref_name == 'main' && !inputs.dry-run && 'nuget-stable' || '' }}` on the job; publish-only runs from `main` are gated too. **Verified:** an empty name means no environment: a dry run on `main` ([47180573796](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47180573796)) and a beta run did not wait and created no deployment.
-   Step 5 ([47180754780](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47180754780), branch `lab/b25-beta`, deleted afterwards): betas released with no wait.
-   Step 4: the first stable run ([47181070583](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47181070583)) waited before the job started, with no tag; it was cancelled because two docs commits had moved `main` meanwhile (its push would have been rejected, as in B17). Its replacement ([47182510665](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47182510665)) waited too, was approved by API by the agent on the user's instruction, and released Project1 8.2.2, Project2 1.4.2, Project3 1.1.2 and Project4 1.1.2.
-   Step 3:
    -   **Observed:** the policy, which has no environment, accepted the token of the job in `nuget-stable`, and the betas' token without one.
    -   **From the documentation** ([Trusted Publishing](https://learn.microsoft.com/en-us/nuget/nuget-org/trusted-publishing)), not tested: a policy has an optional "Environment", and the `environment` claim is "validated only if set in the policy". A policy requiring `nuget-stable` would refuse the betas, which would then need a second policy without environment, which also accepts stable runs: the gate would then be in the workflow only. A `nuget-beta` environment without reviewers, with its own policy, would make every login require an environment.
-   **Superseded by the B26 decision:** the `nuget-stable` environment and the approval gate were removed on 2026-12-10.

### B26. Close the publishing gap (behavior 10)

The policy only checks the workflow file name (B18), and the approval gate (B25) lives inside that file: anyone with write access can change `release.yml` on a branch, drop the gate, run it from that branch, and get a publish key without approval.

**Decision (2026-12-10, the user):** keep the gap. Betas publish from any branch, and write access is enough to publish. The `nuget-stable` environment is removed; a guard in the workflow blocks branch-related mistakes, and a daily feed audit detects versions without their release tag: mistakes and unnoticed publishes, not a deliberate attacker with write access, who can also push the tag (tag creation is open, B4). The independent signal is the NuGet account's push notification emails (to check on nuget.org at go-live). If the repository gets more contributors with write access, the fix is an environment restricted to `main` and a protected `next` branch, required by the NuGet policy. Steps 2 to 8 of the original plan are **superseded by decision**; their evidence so far is kept.

1. [x] **Show the gap.** On `lab/b26-gap`, reduce `release.yml`'s job to checkout and the same `NuGet/login@v1` step as on `main`: same file name, no `environment:`, `permissions: { id-token: write, contents: read }`. Check it with actionlint, push the branch (no PR), and run `gh workflow run release.yml --ref lab/b26-gap`. Expected: the login succeeds.
2. [x] ~~**Restrict the environment.** Set `nuget-stable`'s deployment branches to `main` only.~~ Superseded by decision (done, then the environment was deleted).
3. [x] ~~**Require the environment in the policy.**~~ Superseded by decision: stopped; the user cleared the environment field again.
4. ~~Stable release with the approval gate~~, 5. ~~the gap is closed~~, 6. ~~betas are blocked~~, 7. ~~decide how betas publish~~: superseded by decision.

After the decision:

9. [x] **One PR** (#28): remove `environment:`; add "Check the pre-release id against the branch" right after the pre-release id computation (on `main` a non-empty id fails, elsewhere an empty one fails); wait up to 10 minutes for the validation baselines (`versions.js wait-baselines`); cancel superseded PR checks (`concurrency: pr-<number>`); add `feed-audit.yml` (`versions.js audit`). **To verify:** a cancelled run leaves the merge blocked until the latest run passes.
10. [x] **Policy and environment.** The gallery policy keeps owner `zedtk`, repository `dotnet-monorepo-release-lab`, workflow file `release.yml`, no environment (one policy). Delete `nuget-stable` (`gh api -X DELETE repos/zedtk/dotnet-monorepo-release-lab/environments/nuget-stable`) once #28 is merged, and `lab/b26-gap`.
11. [x] **Stable release without approval.** A `fix(Project1):` PR, merged, then a real run on `main`. Expected: no approval step, four packages published.
12. [x] **Beta from any branch.** `fix/b26-beta` with a `fix(Project1):` commit, no PR, then a real run from it. Expected: `-beta-fix-b26-beta.0` versions published.
13. [x] **Run the feed audit once**, without pushing anything to test it. Expected: every feed version has its tag.
14. [x] README update: chapter 10 (who can publish, the guard, the audit, how to close the gap, the tag-creation tradeoff), chapter 9 (the baseline wait).

**Results** (2026-12-10):

-   Step 1 ([48546146300](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48546146300), `lab/b26-gap` at `ae95224`, no PR): **the gap is real.** The login step logged `Successfully exchanged OIDC token for NuGet API key.`, with no environment, no approval and no deployment. Nothing was pushed: the job had no other step.
-   Step 2: `nuget-stable` before: required reviewer `GuyLescalier`, "Prevent self-review" off, `deployment_branch_policy: null` (any branch). After: the same reviewer, `deployment_branch_policy: { protected_branches: false, custom_branch_policies: true }`, and one branch policy, `main` (type `branch`). Superseded by decision: the environment was deleted in step 10.
-   Step 3: stopped by the user before any result was recorded. The user had added `nuget-stable` to the policy's environment field, and cleared it again for step 10. Whether the gallery accepts several policies for the same packages is **moot**: there is one policy.
-   Step 9 (#28, squash-merged as `4046afe`): **verified**, the PR's own description edit cancelled the first check run ([48551690693](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48551690693)); the PR stayed `BLOCKED` (`check: CANCELLED`, then in progress) until the latest run ([48551726301](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48551726301)) passed, then `CLEAN`. Before the PR, `versions.js audit` run locally found 123 feed versions, all with their tags; in a throwaway local clone with `Project3@v1.1.3` and `Project1@v8.3.0-beta-feature-b24.0` deleted, it failed and listed exactly those two.
-   Step 10: environment deleted after #28 (`total_count: 0`); `lab/b26-gap` deleted.
-   Step 11 ([48552799624](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48552799624), PR #29 squash-merged as `04dbe1c`): no pending deployment and no deployment created; the guard passed (`Branch main: pre-release id 'none, stable release'`); the four baselines were on the feed at once; the login was accepted; Project1 8.2.4, Project2 1.4.4, Project3 1.1.4 and Project4 1.1.4 published, their releases `immutable: true`.
-   Step 12 ([48553756872](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48553756872), `fix/b26-beta` at `a45902d`, no PR): pre-release id `beta-fix-b26-beta`, the guard passed. **Observed:** the baseline wait worked, `Waiting for ZeDTK.ReleaseLab.Project2 1.4.4 on the feed` at 0, 30 and 60 s, then found. Project1 8.2.5-beta-fix-b26-beta.0 and the three dependents' `-beta-fix-b26-beta.0` (1.4.5, 1.1.5, 1.1.5) published.
-   Step 13 ([48554345041](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48554345041), `workflow_dispatch`): success, `0 without a matching tag` for each package (34, 36, 29 and 28 versions: the stable versions of step 11 were listed, the betas of step 12 not yet).

### B27. Pin every action to a commit SHA (behavior 10)

With publishing open to every branch (B26), the release job's OIDC token is the publish key, and a compromised action running in it is the likeliest way to get one. A tag can be moved; a commit SHA cannot.

1. [x] In `release.yml`, `pr.yml` and `feed-audit.yml`, replace each `uses: x@vN` with `uses: x@<full sha> # vN.N.N`, the SHA of the exact tag the major tag currently resolves to (`gh api repos/<owner>/<repo>/git/ref/tags/<tag>`, dereferencing annotated tags). Check with actionlint.
2. [x] Check that Dependabot's `github-actions` entry still updates SHA-pinned actions and their version comments; if possible, show it on a throwaway branch pinned to a previous release, not merged.
3. [x] README: the pinning rule in Conventions and chapter 10, with the reason.

**Results** (2026-12-10):

-   Step 1: 10 references in 3 files, 5 actions:
    -   `actions/checkout@v7` → `v7.0.1`, `3d3c42e5aac5ba805825da76410c181273ba90b1` (lightweight tag; the major tag points to the same commit)
    -   `actions/setup-dotnet@v6` → `v6.1.0`, `0f4a354dd5547a28c70b7853dbd95d5b67886e73` (lightweight tag; the major tag points to the same commit)
    -   `actions/setup-node@v7` → `v7.2.0`, `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` (lightweight tag; the major tag points to the same commit)
    -   `actions/upload-artifact@v7` → `v7.0.2`, `cf430e030ddbb5b0abf93d22962f4752f3646cd9` (lightweight tag; the major tag points to the same commit)
    -   `NuGet/login@v1` → `v1.2.0`, `8d196754b4036150537f80ac539e15c2f1028841` (lightweight tag; the major tag points to the same commit)
-   Step 2: **from the source, not from a run.** dependabot-core's `github_actions` updater keeps SHA refs as SHAs and rewrites the version comment: `VersionCommenter` (`github_actions/lib/dependabot/github_actions/file_updater/workflow_updater/version_commenter.rb`) finds the most specific version tag of the new SHA and writes ` # <tag>`. **Not shown on a throwaway branch:** Dependabot version updates scan the default branch; another branch needs a `target-branch` entry in `dependabot.yml` on the default branch, so the demonstration would need a change merged to `main`.
-   The PR's own check ([48559043866](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48559043866)) ran on the pins: `Download action repository 'actions/checkout@3d3c42e…' (SHA:3d3c42e…)`, and the same for `setup-dotnet` and `setup-node`. `release.yml`'s pins (`NuGet/login`, `upload-artifact`) were first exercised by B28's runs.
-   Follow-up (#32, merged as `8c6b263`): `pr.yml` pins `actions/checkout` to v7.0.0 (`9c091bb21b7c1c1d1991bb908d89e4e9dddfe3e0`), so that Dependabot has an update to make. **Verified** after a check started from the Dependabot tab (update job [48579525568](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48579525568)): Dependabot opened #34, `fix(deps): Bump actions/checkout from 7.0.0 to 7.0.1`, changing only `pr.yml`: `@9c091bb… # v7.0.0` → `@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1`, the SHA kept as a SHA and the comment rewritten. Its title prefix is `fix(deps)`: the `github-actions` entry's `prefix: fix` with `include: scope`, which gives `(deps)` here, unlike NuGet (B15). Its check ([48579711401](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48579711401)) passed and **plans no release**: `.github/workflows` counts for no project, so the squash commit changes nothing for Nx; it also warned `Commit scope: Not a release project name: deps`.
-   **Repository settings, from the documentation, not enabled** (Settings → Actions → General → "Actions permissions"; repository, organization and enterprise levels, an organization or enterprise policy can override the repository's): **"Require actions to be pinned to a full-length commit SHA"** (REST `sha_pinning_required`, currently `false`): "any workflow that attempts to use an action that isn't pinned will fail" (changelog, 2025-08-15); reusable workflows can still be referenced by tag. **"Allow *OWNER*, and select non-*OWNER*, actions and reusable workflows"** (REST `allowed_actions: selected`, currently `all`), with "Allow actions created by GitHub", "Allow actions by Marketplace verified creators", and "Allow or block specified actions and reusable workflows" (`owner/repo@ref` patterns, `*` wildcards, `!` to block, up to 1000). A workflow using an action outside the list does not run it; the exact error was not tested.

### B28. Only a minimal job can get the publish key (behavior 10)

`release.yml` was one job with `id-token: write`, so any code it ran could request the OIDC token that becomes the publish key: npm install scripts, MSBuild targets and tasks from any NuGet dependency, test code.

1. [x] Split it: `release` (everything up to pack, tags and GitHub releases; `contents: write`, no `id-token`; uploads the packages as the `packages` artifact; outputs `publish` and `tags`) and `publish` (`needs: release`, only when not a dry run and there is something to push; `id-token: write` only; download, `NuGet/login`, `dotnet nuget push`, `--skip-duplicate` in publish-tags mode only; no checkout, npm, restore or build). `fail-before-push` now fails `publish`, before the push, on the first attempt. Each job logs whether `ACTIONS_ID_TOKEN_REQUEST_URL` is set, never its value.
2. [x] A dry run. Expected: `publish` skipped, `release` without the token.
3. [x] A real beta from a branch with a `fix(Project1):` commit. Expected: `release` not set, `publish` set, four packages pushed by `publish`.
4. [x] A real beta with `fail-before-push=true`, then "Re-run failed jobs". **To verify:** only `publish` re-runs, and it can download the first attempt's artifact.
5. [x] README: chapter 10 (the reason and the split), the two-job rule in Conventions, chapters 5 and 9 (the login after tagging, the re-run).

**Results** (2026-12-10, from the PR branch `ci/split-publish-job` and `fix/b28-beta` on top of it, before the merge):

-   Step 2 ([48570257998](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48570257998)): `release` success, `ACTIONS_ID_TOKEN_REQUEST_URL is not set`; `publish` skipped.
-   Step 3 ([48570631625](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48570631625)): `release` `not set`, uploaded `packages` (4 packages); `publish` `is set`, `Total of 1 artifact(s) downloaded`, `Successfully exchanged OIDC token for NuGet API key.`, **`dotnet 11.0.100` from the runner image, no `setup-dotnet` needed**, pushed Project1 8.2.5-beta-fix-b28-beta.0 and the three dependents' `-beta-fix-b28-beta.0`.
-   Step 4 ([48574467798](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48574467798)): attempt 1 tagged the four `-beta-fix-b28-beta.1` versions; `publish` logged in, then `fail-before-push is set: stopping the publish job before the push`, and its summary gave `gh run rerun 48574467798 --failed` and the publish-only command. `gh run rerun --failed`: **verified**, attempt 2 re-ran only `publish` (`release` kept its attempt 1 start, 14:59:01; `publish` started 15:01:05), downloaded the artifact uploaded by attempt 1 (ID 16417354524), and pushed the four `.1` packages.
-   **Tradeoff:** the login used to run before `nx release`, so a policy or login failure stopped the run before any tag. It now runs after tagging; such a failure is finished by "Re-run failed jobs" once fixed.

### B29. Publish pushes only what release announced (behavior 10)

The `release` job runs build code and fills the artifact; `publish` pushed whatever it found there.

1. [x] In `publish`, before the login, check the artifact against `needs.release.outputs.tags`: for each `<Project>@v<version>`, exactly `ZeDTK.ReleaseLab.<Project>.<version>.nupkg` and `.snupkg`. **Added:** read each file's `.nuspec`, since `dotnet nuget push` uses the ID and version inside the package, not the file name: the ID must start with `ZeDTK.ReleaseLab.` and `<id>.<version>` must match the file name. Any problem fails the job before the login, listing the files.
2. [x] A dry run, then a real run with a lab-only input (`extra-package`) that makes `release` add a renamed copy of a package to the artifact. Expected: `publish` fails before the login, nothing pushed. Kept as lab-only: a copy keeps its content, so even pushed it would only repeat an existing version.
3. [x] README: chapter 10, the check and the residual risk.

**Results** (2026-12-10, from `ci/publish-check-artifact` and `fix/b29-beta` on top of it, before the merge):

-   Locally, on B28's artifact (run 48570631625): the legitimate packages passed; a renamed copy (not announced, content mismatch), an announced name with another package inside plus a missing `.snupkg`, a non-package file, and a foreign ID (`Evil.Pkg`) each failed with the expected messages.
-   Step 2, dry run ([48582315920](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48582315920)): `publish` skipped.
-   Step 2, `extra-package=true` ([48586157382](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48586157382)): `release` tagged the four `-beta-fix-b29-beta.0` versions and listed `ZeDTK.ReleaseLab.Project1.99.0.0.nupkg` among the 9 artifact files. `publish`: `not announced: ZeDTK.ReleaseLab.Project1.99.0.0.nupkg` and `content does not match the name: ZeDTK.ReleaseLab.Project1.99.0.0.nupkg contains ZeDTK.ReleaseLab.Project1 8.2.5-beta-fix-b29-beta.0`; NuGet login and push skipped. The feed had no `b29` version and no 99.0.0 afterwards.
-   Then, publish-only for the four tags ([48586647355](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48586647355)): `The artifact holds exactly the packages of: ...`, and the four packages were pushed. The check passes on a real artifact.
-   **Residual risk:** the build can still tamper with the packages it builds, and create tags and GitHub releases with the `release` job's token; `publish` then pushes them as announced. Closing it would take isolating tagging from the build.

### B30. Enforce pinning and the allowed actions (behavior 10), repository level

1. [x] Repository Actions permissions (the user approved the calls): `PUT repos/.../actions/permissions` with `enabled=true`, `allowed_actions=selected`, `sha_pinning_required=true`; then `PUT repos/.../actions/permissions/selected-actions` with `{"github_owned_allowed":true,"verified_allowed":false,"patterns_allowed":["NuGet/login@*"]}`. Before: `{"enabled":true,"allowed_actions":"all","sha_pinning_required":false}`.
2. [x] Verify: a) the PR check on a `docs:` PR passes; b) a Release dry run passes; c) a throwaway branch with an unpinned action fails, and one with a pinned action not on the list fails (record the errors, delete the branch); d) a Dependabot check started from the UI still runs.
3. [x] README: chapter 10 and Conventions.

**Results** (2026-12-11):

-   Step 1: after, `{"enabled":true,"allowed_actions":"selected","sha_pinning_required":true}` and `{"github_owned_allowed":true,"patterns_allowed":["NuGet/login@*"],"verified_allowed":false}`. Before setting `selected`, the selected-actions endpoint answered `409 Conflict: All actions and workflows are allowed on this repository`.
-   a) #38's check ([48752223435](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48752223435)): success.
-   b) Release dry run on `main` ([48752411836](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48752411836)): `release` success, `publish` skipped.
-   c) `workflow_dispatch` only works for workflows on the default branch, so the throwaway workflows ran on `push` to `tmp/b30-policy` (deleted afterwards). Both ended in `startup_failure` with no job; the API and `gh run view` only say `This run likely failed because of a workflow file issue`, the run page gives the message:
    -   [48752654082](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48752654082), `actions/checkout@v7`: `The action actions/checkout@v7 is not allowed in zedtk/dotnet-monorepo-release-lab because all actions must be from a repository owned by zedtk, created by GitHub, or match the pattern: NuGet/login@*. All actions must also be pinned to a full-length commit SHA`
    -   [48752651759](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48752651759), `dorny/paths-filter@ceb8a2b8f2d89434be7ff52d3de7ec3738c5cc9d` (v4.0.3): the same message with that action.
    -   **Observed:** one combined message for both rules; actions owned by `zedtk` are allowed implicitly.
-   d) Dependabot check started from the UI ([48754889945](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48754889945), `github_actions in /.`): success. **Observed:** its job uses `github/dependabot-action@main`, not pinned, and the policy did not block it.

### B31. Catch a missing symbols package before tagging (behavior 11)

The `publish` job requires a `.nupkg` and a `.snupkg` per tag (B29), but runs after tagging: a project without symbols would leave tags without packages.

1. [x] In "Validate before tagging", after the pack, require `ZeDTK.ReleaseLab.<Project>.<version>.nupkg` and `.snupkg` per planned version, with the `publish` check's `missing:` message; `publish` keeps its check. The `publish` job has no checkout, so the two cannot share a script: only the missing-file part is repeated. Validation now also runs in dry runs (`if: inputs.publish-tags == ''`), so that a dry run can show it.
2. [x] Prove it with dry runs from a branch with a `fix(Project1):` commit, the lab-only `drop-snupkg` input removing one `.snupkg`. Expected: `release` fails before `nx release`, no tag.

**Results** (2026-12-11, from `fix/b31-snupkg` on top of `ci/validate-symbols`, deleted afterwards):

-   [48791115966](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48791115966) (`drop-snupkg=true`): `removed '.../ZeDTK.ReleaseLab.Project1.8.2.5-beta-fix-b31-snupkg.0.snupkg'`, then `missing: ZeDTK.ReleaseLab.Project1.8.2.5-beta-fix-b31-snupkg.0.snupkg`; "Create release and tags" skipped, `publish` skipped, no tag on the branch.
-   [48791309183](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48791309183) (`drop-snupkg=false`): validation passed for the four planned versions, then the `nx release` dry run.

### B32. Tighten the remaining settings, take the pending updates, release from main (behavior 10)

1. [x] Settings (the user approved the calls): `PUT actions/permissions/workflow` with `default_workflow_permissions=read`, `can_approve_pull_request_reviews=false`; `PATCH` the repository with `delete_branch_on_merge=true`; delete the leftover `dependabot/github_actions/actions/checkout-7.0.1`. Then a Release dry run and a PR check must still pass.
2. [x] Prove the inferred claim of the allowed-list convention: a throwaway PR changing `pr.yml` to an unpinned `actions/checkout@v7`. Expected: startup failure, no `check`, PR blocked.
3. [x] Dependabot PRs: `@dependabot rebase` on #20, #21 and #35; merge #20 (all three TUnit packages to one version) and check that #22 and #23 close; read `download-artifact` v8's notes, run a real beta on top of #35's branch, then merge #35; read #21's check and merge it.
4. [x] A real release from `main`: the first from `main` of B29's check and B31's validation, with `download-artifact` v8.

**Results** (2026-12-11):

-   Step 1: before `{"default_workflow_permissions":"write","can_approve_pull_request_reviews":true}`, `delete_branch_on_merge: false`; after `read`/`false` and `true`; the leftover branch (#34's, merged) deleted. Release dry run on `main` ([48804495274](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48804495274)): `release` success, `publish` skipped. PR checks passed on the recreated #20 ([48820954496](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48820954496)) and #21 ([48821046582](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48821046582)). #35's branch was deleted on merge by the new setting.
-   Step 2 (#41, closed, branch deleted): run [48804779411](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48804779411) `startup_failure`, run page: `The action actions/checkout@v7 is not allowed in zedtk/dotnet-monorepo-release-lab because ... All actions must also be pinned to a full-length commit SHA`. **Verified:** after 30, 90 and 180 s, `mergeStateStatus: BLOCKED` with no check at all (`statusCheckRollup: null`); `gh pr merge 41 --squash` was refused: `the base branch policy prohibits the merge`.
-   Step 3:
    -   `@dependabot rebase`: #35 rebased within a minute (update job [48805479661](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48805479661)); #20 and #21 got no reply and no update job, not even a failed run, after 75 minutes. `@dependabot recreate` (the user's choice) rebuilt both within minutes.
    -   #20 `chore: Bump TUnit, TUnit.Assertions and TUnit.Engine`: all three from 1.90.6 to 1.91.0, nothing to release; merged as `e2cad82`. Dependabot then closed #22 and #23 by itself: "Looks like TUnit.Assertions / TUnit.Engine is no longer updatable, so this is no longer needed."
    -   #35 `fix(deps): Bump actions/download-artifact from 7.0.0 to 8.0.2` (`9000827ccba6bdab643e8b6fd33ac0654aef8333`, the v8.0.2 tag's commit). v8's breaking changes: ESM (transparent to callers); a digest mismatch now fails the download (`digest-mismatch: error` by default); non-zipped files are no longer unzipped (`upload-artifact` v7.0.2 still zips, `archive: true`). Download by name unchanged, runtime `node24` as in v7. Beta from `fix/b32-download-v8` on top of #35's branch ([48819559176](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48819559176)): uploaded and downloaded SHA256 digests both `82f7eb21…`, `The artifact holds exactly the packages of: ...`, four `-beta-fix-b32-download-v8.0` packages pushed. Merged as `d076f30`.
    -   #21 `fix: Bump Microsoft.Extensions.Logging.Abstractions from 11.0.0 to 11.0.1`: its check planned a patch for **all four** packages, not only Project2 to Project4 as expected: `Directory.Packages.props` is a root file and the title has no scope (chapter 8, B15). Rebased after #20 ([48831309157](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48831309157)), merged as `170de96`.
-   Step 4 ([48832338799](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48832338799), `main` at `170de96`): guard `none, stable release`; baselines on the feed at once; "Validate before tagging" validated Project1 8.2.5, Project2 1.4.5, Project3 1.1.5, Project4 1.1.5, symbols included (B31's check, first time on `main`); `publish` downloaded with v8.0.2 (digests `70e07712…` both sides), passed B29's check (first time on `main`), and pushed the four. Releases `immutable: true`.

### B33. NuGet dependency bumps release nothing by default (behavior 8)

**Decision (2026-12-11, the user):** the NuGet entry at `/` in `dependabot.yml` uses `prefix: chore` instead of `fix`. A bump releases nothing and ships with the next real release. The other entries are unchanged.

1. [x] `ci:` PR changing that entry's prefix to `chore` (#43).
2. [x] Prove the default path, like B27: a `chore:` PR pinning `Microsoft.Extensions.Logging.Abstractions` back to 11.0.0 (#44), then a Dependabot check from the UI. Expected: `chore: Bump ...`, no release, no scope warning.
3. [x] Prove the urgent path on that PR without merging: retitle it `fix(Project2): bump Microsoft.Extensions.Logging.Abstractions to 11.0.1`, record what the check plans, comment `@dependabot rebase`, then set the `chore:` title back.
4. [x] README: chapter 8, Conventions, "Applying to another repository".

**Results** (2026-12-11):

-   Steps 1 and 2: #43 merged as `0739122`, #44 as `df479d8` (its check planned no release). The `nuget in /` job triggered by #43's merge ([48837757415](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48837757415), 17:34:25) ran before #44 pinned 11.0.0 (17:35:43), read 11.0.1 and opened nothing. Two UI checks only started `github_actions` jobs; the third started every entry, and `nuget in /.` ([48847229964](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48847229964)) opened #45, `chore: Bump Microsoft.Extensions.Logging.Abstractions from 11.0.0 to 11.0.1`, changing only `Directory.Packages.props`. **Verified:** its check ([48847766456](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48847766456)) planned no release, and gave no scope warning (`include: scope` adds no scope for NuGet).
-   Step 3:
    -   Retitled `fix(Project2): bump Microsoft.Extensions.Logging.Abstractions to 11.0.1` ([48848005123](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48848005123)): **all four** packages get a patch: Project1 8.2.6 ("derived from conventional commits data"), Project2 1.4.6, Project3 1.1.6, Project4 1.1.6. **There is no narrow urgent path:** `Directory.Packages.props` is an input of every project, and a scope that is not a project's name still gives it a patch (as in B14). An urgent bump is therefore a plain `fix: bump <package> to <version>`, which patches every package. A `VersionOverride` in the one project's `.csproj` would keep the change out of the root file; not tested.
    -   `@dependabot rebase`: a no-op, Dependabot replied "Looks like this PR is already up-to-date with main! If you'd still like to recreate it from scratch, overwriting any edits, you can request `@dependabot recreate`." The edited title stayed. A real rebase of an edited PR was not tested (the user chose to record it as is).
    -   Title set back to `chore: Bump ...`; check [48854592225](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48854592225): no release.

### B34. Add a package through a pull request (behavior 6)

Since `pr.yml` became a required check (B19, #26), no package had been added. Its `nx release --dry-run` was expected to fail on a project with no tag, which would block the PR adding it: the baseline tag goes on the merge commit, which does not exist before the merge.

1. [x] On a branch, add Project5 (→ Project1) following CONTRIBUTING.md "Adding a package", and open `feat(Project5): add Project5`. Record what the check does.
2. [x] If it fails on the missing tag, find the smallest fix; show the options before changing anything (the user's choice).
3. [x] End to end, asking before each merge, the tag and each real run: merge, baseline tag, published baseline, then a `fix(Project5):` releasing only Project5.
4. [x] CONTRIBUTING.md steps 4 and 5, behavior 6 (and 7), this section.

**Results** (2026-12-14 and 2026-12-15):

-   Step 1 (#57): `dotnet sln add` printed `Project ... added to the solution` and left the `.sln` unchanged (`Solution folder 'packages' already contains a project with the filename 'Project1.csproj'`), with or without `--solution-folder`, as CONTRIBUTING.md warns: edited by hand, as for Project3 and Project4. `npx nx show projects` listed Project5. **Verified:** the check ([49364049725](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49364049725)) built and tested, then failed at "Release dry run" with `No git tags matching pattern "{projectName}@v{version}" for project "Project5"`; the PR was `BLOCKED`.
-   Step 2, options checked locally (Nx 24.1.0):
    -   **`--projects` without Project5:** still fails, also when only Project2 changed: Nx resolves the current version of every project of the release group.
    -   **Disk fallback** (`release.version.fallbackCurrentVersionResolver: "disk"`, version actions returning 1.0.0; `--first-release` uses the same disk version): passes, but Nx counts commits from the **parent** of the first commit touching the project (`getFirstProjectCommit` in `nx/dist/src/command-line/release/utils/git.js`, "Return the parent so the creation commit is included"), so `feat(Project5): add Project5` planned **1.1.0**, published at the merge with no baseline.
    -   **A local tag** `Project5@v1.0.0` on the commit adding Project5: Project5 1.0.0, "No changes", the others unchanged. **Chosen** (the user, with two additions: release.yml names the missing tag, and pr.yml refuses a checkout with no `*@v*` tag at all, so that it never looks like "no changes").
-   The fix (#58, `7cc2a37`): `versions.js new-projects [--tag]` lists the release projects (`nx show projects -p` with `nx.json`'s `release.projects`) with no tag reachable from `HEAD`; `pr.yml` tags each locally on the first commit touching its folder, and its summary gives the baseline commands; `release.yml` fails at "Check that every package has a baseline tag" (skipped in publish-only mode). Verified locally in a throwaway clone, on #57's simulated squash commit: (a) with `--tag`, Project5 1.0.0 "No changes", nothing planned; (b) every tag deleted: `No release tag (*@v*) in this checkout`, exit 1, no tag created; (c) without `--tag`: `::error::Project5 has no release tag ...`, exit 1, the tag command with the full SHA; (d) on `main`: exit 0. A first version resolved `nx/dist/bin/nx.js` directly, which Nx's `exports` refuse (`ERR_PACKAGE_PATH_NOT_EXPORTED`): it now goes through `nx/package.json`'s `bin`. #58's own check ([49366953915](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49366953915)) passed, with no new package.
-   Step 3:
    -   #57, updated onto `7cc2a37`: check ([49367996923](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49367996923)) passed, `Project5: new package, tagged Project5@v1.0.0 locally on 6c18963 (not pushed)`, `Project5: 1.0.0 -> unchanged (baseline none)`. Merged as `bb79386`.
    -   Release dry run on `bb79386` ([49498464395](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49498464395)): failed at "Check that every package has a baseline tag", `Project5 has no release tag: push its baseline tag on the commit that added it, then publish it`, before the build; `publish` skipped.
    -   `Project5@v1.0.0`, annotated, on `bb79386` (`git rev-list --reverse origin/main -- packages/project5/src | head -n 1`). Publish-only run ([49498636376](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49498636376)): `The artifact holds exactly the packages of: Project5@v1.0.0`, `.nupkg` and `.snupkg` pushed; Project5 1.0.0 declares Project1 8.2.5 (`net10.0` and `net11.0`).
    -   #59 `fix(Project5): first change after the baseline`: check ([49498925942](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49498925942)) planned `Project5: 1.0.0 -> 1.0.1 (baseline 1.0.0)`, the four others unchanged. Merged as `9c1d461`. Dry run ([49499406843](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49499406843)): waited 60 s for Project5 1.0.0 on the feed, then validated 1.0.1. Real run ([49499853682](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49499853682)): only `Project5@v1.0.1` (release `immutable: true`, not a pre-release), only the Project5 packages pushed; the feed lists 1.0.0 and 1.0.1, and 1.0.1 declares Project1 8.2.5.

### B35. Lint the workflows in the pull request check (behavior 7)

Goal: every PR lints the workflows, so a broken workflow cannot be merged, here and in any repository that copies `pr.yml`.

1. [x] In `pr.yml`'s `check` (the required check), right after the checkout, a plain shell step "Lint the workflows", with no `if:` and no new action: download actionlint at a pinned version (linux_amd64 tarball from its GitHub release), check it against a SHA256 written in the workflow, fail on mismatch; use the runner's shellcheck if the image has it; lint every file in `.github/workflows/` with actionlint's documented format for GitHub error annotations.
2. [x] Prove it: the PR passes; a throwaway PR with one actionlint and one shellcheck error in `release.yml` fails at the lint step, with both as annotations, and is blocked; a wrong SHA256 fails before actionlint runs.
3. [x] `docs/adopting.md` "Rules for maintainers" (the step, and the manual bump with the commands), behavior 7.

**Results** (2026-12-15):

-   Step 1 (#62, merged as `44cfefe`): actionlint **1.7.12** (latest, 2026-03-30). SHA256 of `actionlint_1.7.12_linux_amd64.tar.gz` computed locally: `8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8`, the same in the release's `actionlint_1.7.12_checksums.txt` and in GitHub's asset `digest`. **Verified (runner-images readme):** `ubuntu-latest` is now Ubuntu 26.04 (image 20261129.15.1), whose apt packages include `shellcheck 0.11.0-2` (Ubuntu 24.04: `0.9.0-1`), so nothing is downloaded for it. actionlint silently disables its shellcheck rule when the executable is missing, so the step fails if `command -v shellcheck` finds nothing. Format: the `-format` template of actionlint's `docs/usage.md` ("Error annotation on GitHub Actions"), passed through `env:`, so shellcheck does not raise the `SC2016` the docs' `-ignore 'SC2016:'` suppresses; the problem-matcher alternative needs a separate JSON file. actionlint without arguments lints every `.yml`/`.yaml` in the repository's `.github/workflows/` (locally: `Collected 3 YAML files`). Locally, with shellcheck 0.11.0, the three current workflows had no finding.
-   Step 2:
    -   #62's check ([49541911566](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49541911566)): success, "Lint the workflows" in about 1 s.
    -   #63 (throwaway, on top of #62, targeting `main`; closed, branch deleted), `release.yml`'s "Create release and tags" with `${{ inputs.dryrun }}` and `[ $DRY_RUN = "true" ]`. **Verified** ([49541988021](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49541988021)): failed at "Lint the workflows", every later step skipped; annotations `release.yml:246:24 property "dryrun" is not defined in object type {drop-snupkg: bool; dry-run: bool; ...}` and `release.yml:240:9 shellcheck reported issue in this script: SC2086:info:2:6: Double quote to prevent globbing and word splitting`; `mergeStateStatus: BLOCKED`, `check FAILURE`. **Observed:** actionlint puts a shellcheck finding on the step's `run: |` line (240), not on the script's line (242); here both were inside the PR diff's hunk. An `info`-level shellcheck finding fails the step too. The first push targeted #62's branch, where `pr.yml` (`branches: [main]`) does not run: retargeted to `main`.
    -   Wrong SHA256 (#63's branch, `release.yml` restored, first hex digit changed; [49542263081](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49542263081)): `sha256sum: WARNING: 1 computed checksum did NOT match`, `...linux_amd64.tar.gz: FAILED`, then `actionlint_1.7.12_linux_amd64.tar.gz does not match the SHA256 in pr.yml: not running it`; no `actionlint -version` output, so actionlint never ran.

### B36. A contributor publishes from their fork under their own package IDs (behaviors 10 and 12)

Goal: whoever forks this repository can publish their own build of the packages, under their own ID prefix, to the test gallery or nuget.org, without any change to how this repository publishes. This repository's policy refuses forks (B18), and its prefix belongs to its account.

1. [x] Design, no code: three options shown (2026-12-15): snapshots to a NuGet gallery with the fork owner's trusted publishing policy; snapshots to GitHub Packages (one variable and `GITHUB_TOKEN`, but a separate job for `packages: write`, no symbols, and a classic PAT with `read:packages` for every consumer, even of public packages); the full release process in the fork (permanent stable copies of every inherited version as baselines first, and tag clashes on every tag sync). **Decision (the user):** the first, in a separate `fork-snapshot.yml`, `release.yml` unchanged, jobs skipped in upstream by a job-level `if:` (not a required check), the same two-job split, `publish` checking the artifact against the prefix and suffix it computes itself, the owner slug as for the beta preid, `--skip-duplicate`, and the test gallery with `GuyLescalier.ReleaseLab.`.
2. [x] Implement (#64), with the guard proven both ways.
3. [x] End to end with a fork under `GuyLescalier`, asking before the real run.
4. [x] CONTRIBUTING.md "Publishing from a fork", behaviors 10 and 12, `docs/adopting.md`.

**Results** (2026-12-15):

-   Step 2 (#64, merged as `8de9676`): `fork-snapshot.yml` (`pack`: `contents: read`; `publish`: `id-token: write` only, no checkout), `Directory.Build.targets` (only with `LAB_PACKAGE_ID_PREFIX`: `PackageId=<prefix><Project>`, repository and project URLs to the fork, no release notes), and `versions.js snapshot` (a stable `nx release` dry run: the planned version, otherwise the latest stable tag's, plus the suffix; empty baselines; `snapshotVersion` in the self-check). `release.yml` is unchanged and reads no `vars.`. Verified locally:
    -   `snapshot` with suffix `fork-guylescalier.1`: `8.2.5-fork-guylescalier.1` for Project1, and the same suffix for the four others.
    -   Packed with the variable: `GuyLescalier.ReleaseLab.Project4 1.1.5-fork-guylescalier.1`, depending on `GuyLescalier.ReleaseLab.Project1 8.2.5-fork-guylescalier.1` and `...Project2 1.4.5-fork-guylescalier.1`, repository `https://github.com/GuyLescalier/dotnet-monorepo-release-lab`.
    -   Without it, with `GITHUB_REPOSITORY` pointing elsewhere: `PackageId`, `RepositoryUrl`, `PackageProjectUrl`, `PackageReleaseNotes` and `PackageVersion` identical to `main`'s (`dotnet msbuild -getProperty`).
    -   The check script, run in Git Bash on locally packed artifacts, passed the good artifact and failed an unannounced package (`not announced: ...Project4...`), another run's suffix (`version without -fork-guylescalier.2`) and another prefix (`ID outside Someone.Else.*`).
    -   #64's check ([49545234913](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49545234913)) linted the new workflow (B35) and passed.
-   The guard, in upstream: upstream's policy **refused `fork-snapshot.yml`**. A throwaway branch (`tmp/b36-policy-refusal`, deleted) had a `push:`-triggered `fork-snapshot.yml` whose only job ran `NuGet/login` with upstream's values ([49574183723](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49574183723)): `Token exchange failed (HTTP 401) ... Workflow mismatch for policy 'dotnet-monorepo-release-lab': expected 'release.yml', actual 'fork-snapshot.yml'`. The `FORK_*` variables were not set on upstream (the user's choice): `release.yml` reads none, and `fork-snapshot.yml`'s jobs are skipped there before any step runs. A dispatched run needs the file on `main`: after the merge, `gh workflow run fork-snapshot.yml` in upstream ([49582375104](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49582375104), on `8de9676`) ended `skipped`, with `pack` and `publish` skipped and no step run.
-   Step 3, fork `GuyLescalier/dotnet-monorepo-release-lab` (`gh repo fork`, 2026-12-15). It copied every branch and the 155 tags; Actions were on (`{"enabled":true,"allowed_actions":"all","sha_pinning_required":false}`). Its `main` was set to #64's branch (`fdd1496`), since `workflow_dispatch` needs the file on the default branch. The user created the policy on int.nugettest.org (`fork-snapshot.yml`, glob `GuyLescalier.ReleaseLab.*`); the five variables were then set by CLI.
    -   Before the variables ([49573942525](https://github.com/GuyLescalier/dotnet-monorepo-release-lab/actions/runs/49573942525), run 1): failed at "Read the fork's settings", `Set the repository variable FORK_PACKAGE_PREFIX ... (got '')`, before the checkout; `publish` skipped.
    -   Dry run ([49574945275](https://github.com/GuyLescalier/dotnet-monorepo-release-lab/actions/runs/49574945275), run 2): `prefix GuyLescalier.ReleaseLab., suffix -fork-guylescalier.2`; built, tested, packed 5 `.nupkg` and 5 `.snupkg`; `publish` passed its check, login and push skipped.
    -   Real run ([49575523585](https://github.com/GuyLescalier/dotnet-monorepo-release-lab/actions/runs/49575523585), run 3, on the user's go-ahead): the login succeeded with the fork's policy, and the 5 packages and their symbols were pushed. On the feed within 4 minutes:
        -   Project1 `8.2.5-fork-guylescalier.3`, no fork dependency.
        -   Project2 `1.4.5-fork-guylescalier.3` → Project1 `8.2.5-fork-guylescalier.3`.
        -   Project3 `1.1.5-fork-guylescalier.3` → Project2 `1.4.5-fork-guylescalier.3`.
        -   Project4 `1.1.5-fork-guylescalier.3` → Project1 and Project2.
        -   Project5 `1.0.1-fork-guylescalier.3` → Project1.
        -   All `GuyLescalier.ReleaseLab.*`, `net10.0` and `net11.0`, no `ZeDTK.*` dependency.
    -   The fork had no GitHub release and still 155 tags, as upstream. A `net10.0` console app pinned to `GuyLescalier.ReleaseLab.Project4 1.1.5-fork-guylescalier.3` restored `...Project1 8.2.5-fork-guylescalier.3` and `...Project2 1.4.5-fork-guylescalier.3` transitively.
    -   **Observed:** with no change since the tags, every `<version>` is the latest tag's, so `8.2.5-fork-guylescalier.3` sorts below upstream's `8.2.5` by semver. It does not matter, because the IDs differ, but it does not mean "after 8.2.5".
-   The policy's glob, 2026-12-15, on the user's go-ahead: the same NuGet account (`GuyLescalier` on int.nugettest.org) owns `ZeDTK.ReleaseLab.*` and the fork policy (glob `GuyLescalier.ReleaseLab.*`). Can the fork's key push an upstream ID? On a throwaway fork branch (`tmp/b36-scope-test`, from upstream `main`, deleted afterwards), a `push:`-triggered workflow had one job with `id-token: write` only. Its file was named `fork-snapshot.yml`, since the policy checks the file name. The job logged in with the fork's variables, cloned the public fork anonymously, packed Project1 as `ZeDTK.ReleaseLab.Project1 99.0.0-scopetest`, and pushed it with that key, without fork-snapshot.yml's check. **Verified** ([49587732400](https://github.com/GuyLescalier/dotnet-monorepo-release-lab/actions/runs/49587732400)):
    -   The login succeeded through the fork policy.
    -   The push was refused: `Forbidden https://int.nugettest.org/api/v2/package/ 198ms`, `error: Response status code does not indicate success: 403 (The specified API key is invalid, has expired, or does not have permission to access the specified package.)`.
    -   Five minutes later the version was not on the feed: the flat container lists 40 versions without `99.0.0-scopetest`, and its `.nuspec` gives 404. The gallery page answers 200 for any version, but says `The specified version 99.0.0-scopetest was not found. You have been taken to version 8.2.5.`
    -   So the glob, not the account, limits the key. A fork owner who also owns upstream packages can use the same account.

### B37. Code owners review the release machinery (behavior 10)

Goal: a change to what gets built or how it gets published needs a code owner's approval, while other PRs still merge with 0 approvals. From [docs/residual-risks.md](docs/residual-risks.md), items 2 B and 6 B (2026-12-16, the user chose it with B38 and B39). Run it before B38, whose PR touches an owned file.

The organization has one member (`GuyLescalier`), and GitHub does not let authors approve their own PR. So the lab can show that an owned PR is blocked, that a bypass merges it, and that a Dependabot PR gets approved, but not a second maintainer's approval.

1. [x] `.github/CODEOWNERS`, owner `@GuyLescalier` (an adopter lists both maintainers, or a team with write access), for `/.github/`, `/tools/`, `/nx.json`, `/package.json`, `/package-lock.json`, `/Directory.Build.props`, `/Directory.Build.targets`, `/Directory.Packages.props`, `/global.json` and `/nuget.config`. `/.github/` covers the file itself. In a `ci:` PR; the ruleset does not require code owners yet, so it merges as usual. Expected: `gh api "repos/zedtk/dotnet-monorepo-release-lab/codeowners/errors?ref=<branch>"` gives `"errors": []`.
2. [x] **Ruleset**, after the merge: `require_code_owner_review: true` in [tools/rulesets/main.json](tools/rulesets/main.json), `required_approving_review_count` still 0, and **no bypass in that file**. Adopters copy `main.json`, and residual-risks.md recommends no bypass for two maintainers.
    -   **The lab's live ruleset only** also gets a bypass for the repository's admin role, `{ "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "pull_request" }`, which bypasses only through a PR merge. With a single member, every owned PR would otherwise be blocked for good (decision 2026-12-16, the user).
    -   Apply `main.json` with the bypass added on the fly, asking first: `jq '. + {bypass_actors: [{actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "pull_request"}]}' tools/rulesets/main.json | gh api -X PUT repos/zedtk/dotnet-monorepo-release-lab/rulesets/<id> --input -`. Record that the live ruleset differs from `main.json` by this bypass.
    -   **To verify:** a ruleset with 0 required approvals still enforces code owner review.
3. [x] **Prove it** with two throwaway PRs, closed afterwards:
    -   A comment added to `packages/project1/src/Lab.cs`. Expected: `mergeStateStatus: CLEAN` once `check` passes; no review requested.
    -   A comment added to `.github/workflows/feed-audit.yml`. Expected: `@GuyLescalier` requested as reviewer, `reviewDecision: REVIEW_REQUIRED`, `mergeStateStatus: BLOCKED`, and `gh pr merge --squash` refused.
4. [x] **The bypass**: B38's PR (`.github/dependabot.yml`) merged with `gh pr merge --squash --admin`. **To observe:** where the bypass shows up: the PR's timeline, the ruleset's rule suites (`gh api repos/zedtk/dotnet-monorepo-release-lab/rulesets/rule-suites`, `result: bypass`), the organization's audit log.
5. [x] **A Dependabot PR.** #54 and #56 are merged, so make a fresh bump, as in B27 (#32) and B33 (#44):
    -   A `chore:` PR pinning `Microsoft.Extensions.Logging.Abstractions` back one version, from 11.0.1 to 11.0.0, in `Directory.Packages.props`. It touches an owned file: merge it with the bypass, a second check of step 4. 11.0.1 was published on 2026-12-08, so a 7-day cooldown (B38) does not hold it back.
    -   Start "Check for updates" from the Dependabot tab (in B33, only the third check started the `nuget` entry). Expected: `chore: Bump Microsoft.Extensions.Logging.Abstractions from 11.0.0 to 11.0.1`, blocked until `GuyLescalier`, who is not its author, approves it; then it merges without a bypass.
6. [x] Docs: [docs/adopting.md](docs/adopting.md) (the `main` ruleset row of "Repository settings", with the lab's bypass in its footnote; the file in "Applying to another repository" step 2; a rule for maintainers; and when an adopter might add a bypass: a single maintainer, as here, or one who is often unavailable, always in "pull requests only" mode), [CONTRIBUTING.md](CONTRIBUTING.md) (which PRs wait for a code owner), [docs/residual-risks.md](docs/residual-risks.md) (item 2 B, the list of things to test), behaviors 7 and 10.

**Results** (2026-12-16):

-   Step 1 (#74, merged as `1cc59dc`): `codeowners/errors` on the branch gave `{"errors":[]}`. GitHub requested no reviewer: the author is the only code owner.
-   Step 2: the live ruleset 29008968 was saved, then got `require_code_owner_review: true` and the admin bypass. The PUT started from GitHub's live copy, not `main.json`, so it kept `allowed_merge_methods: ["squash", "merge"]` ([docs/adopting.md](docs/adopting.md), footnote 1). The `main.json` change is #75 (step 4).
-   Step 3, and the reads of GraphQL's `reviewDecision`, `mergeStateStatus`, `viewerCanMergeAsAdmin` and requested reviewers, with code owner review on and 0 approvals:

    | PR | Author | Path | Bypass on | Bypass off |
    | --- | --- | --- | --- | --- |
    | #75 | GuyLescalier | `tools/rulesets/main.json` | CLEAN, `null`, nobody requested | the same |
    | #77 (throwaway) | GuyLescalier | `.github/workflows/feed-audit.yml` | CLEAN, `null`, nobody requested | the same |
    | #78 | GuyLescalier | `Directory.Packages.props` | CLEAN, `null`, nobody requested | not read |
    | #80 | dependabot | `Directory.Packages.props` | **BLOCKED**, `null`, GuyLescalier requested | **BLOCKED**, the same |
    | #76 (throwaway, control) | GuyLescalier | `packages/project1/src/Lab.cs` | CLEAN, `null`, nobody requested | the same |

    -   `viewerCanMergeAsAdmin` was `false` in every read, so the bypass changed nothing. The bypass was removed (`bypass_actors: []`) only for the reads, then restored; the restored ruleset matched the saved one exactly.
    -   **Verified:** with 0 approvals, code owner review is enforced (#80), but waived when the author is the only code owner of the changed files (#75, #77, #78). GitHub's docs present code owner approval as an option of required reviews, and don't mention the waiver.
-   **Option E** (decision 2026-12-16, the user): `required_reviewers` in the `pull_request` rule.
    -   **From the documentation** ("Available rules for rulesets", and the REST schema): teams only, up to 15, in the organization, with write access; `.gitignore`-style file patterns; 0 to 10 approvals per team; not available for user-owned repositories. No preview note, and no beta flag in the schema. The changelog was not checked.
    -   Team `release-maintainers` (id 21213236) created in zedtk, with GuyLescalier only, and `push` on the repository. The ruleset got `required_reviewers: [{ reviewer: { id: 21213236, type: Team }, file_patterns: <the CODEOWNERS paths>, minimum_approvals: 1 }]`, with code owner review kept on (the user's choice), 0 approvals and the bypass.
    -   #75 to #77 were BEHIND `main` after #78, which hid their review state: updated onto `main` first.

    | PR | Author | Before E | With E |
    | --- | --- | --- | --- |
    | #80 | dependabot | BLOCKED, GuyLescalier requested | BLOCKED, GuyLescalier requested; the team not added |
    | #75 | GuyLescalier | CLEAN, nobody requested | **BLOCKED, `release-maintainers` requested** |
    | #77 | GuyLescalier | CLEAN, nobody requested | **BLOCKED, `release-maintainers` requested** |
    | #76 | GuyLescalier | CLEAN | CLEAN |

-   Step 4, the bypass, on #75 rather than B38's PR (the user's choice). `gh pr merge 75 --squash` was refused, `the base branch policy prohibits the merge`; with `--admin`, it merged as `c76e570`.
    -   Rule suite 5873021576: `result: bypass`, with the `pull_request` evaluation `fail`, "Waiting on required approvals from zedtk/release-maintainers."
    -   The PR's timeline shows only `review_requested`, `merged`, `closed` and `head_ref_deleted`. The organization's audit log API answered 404: it exists only on Enterprise Cloud.
    -   #83, the same `required_reviewers` in `main.json` (adopted, the user), was bypass-merged too, as `abe45f1`: rule suite 5874051767, `bypass`. The live ruleset then equals `main.json` plus the bypass, apart from `merge` in `allowed_merge_methods` and two fields GitHub fills in (`dismissal_restriction`, `require_extra_approval_for_unattributed_changes`).
-   Step 5: #78, `chore: pin Microsoft.Extensions.Logging.Abstractions back to 11.0.0`, planned no release, and merged as `7b17611`.
    -   The first "Check for updates" started only `github_actions in /.` ([49828649931](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49828649931)), as in B33. The second, on the `nuget` row for `/`, started `nuget in /.` ([49831538037](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49831538037)).
    -   That job opened #80, `chore: Bump Microsoft.Extensions.Logging.Abstractions from 11.0.0 to 11.0.1`, changing only `Directory.Packages.props`. The same Dependabot check also opened #79, #81 and #82 (TUnit, test folder, not owned).
    -   **Verified:** GuyLescalier's approval, sent by API on the user's instruction, counts. #80 went from BLOCKED to CLEAN, and merged without a bypass as `1cf1ebd` (rule suite 5873080082, `pass`).
-   Step 6: the docs, in the PR recording these results.
-   **Open points:**
    -   **Two members:** whether code owner review is also waived when the author is one of several code owners, and whether a team of two blocks an author until the other member approves. The lab's organization has one member.
    -   **The team on a Dependabot PR:** #80 requested only the code owner, not the team. **Answered in B38:** #86, opened after the team rule, requested the team.
    -   **The audit log page:** whether the organization's audit log page, in the UI, shows the bypass on GitHub Free. **Answered** (2026-12-17, checked in the UI by the user): yes. Filtered with `action:protected_branch.policy_override`, it lists 3 events on 2026-12-16, actor `GuyLescalier`: "refs/heads/main was updated despite unsatisfied pull request reviews because GuyLescalier is an admin on zedtk/dotnet-monorepo-release-lab". They are the bypass merges of #75, #83 and #85. The page works on GitHub Free, unlike the API (404). The entries name no PR or commit: match them with the rule suites (`result: bypass`).
-   **2026-12-18, `CODEOWNERS` dropped** (the user's choice): `required_reviewers` requests the team by itself (#86), so the owned paths are listed once, in `main.json`'s `file_patterns`. `.github/CODEOWNERS` was removed, and `require_code_owner_review` set to `false` (a required field of the REST schema) in `main.json` and in the live ruleset, whose admin bypass stays.
    -   **Verified the same day** with a throwaway PR, #115, adding a comment to `.github/workflows/feed-audit.yml` (closed unmerged, branch deleted). Once its check passed ([50356749714](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50356749714)), GraphQL gave `mergeStateStatus: BLOCKED`, `reviewDecision: null`, and `release-maintainers` as the only requested reviewer. `gh pr merge 115 --squash` was refused. So `required_reviewers` still blocks an owned path, and requests the team, without `CODEOWNERS`.

### B38. A cooldown on Dependabot updates (behavior 8)

Goal: Dependabot proposes a version only once it has been public for 7 days, so that most compromised releases are found and removed before a PR brings them in. It also starts updating the npm packages, which nothing updated so far. From [docs/residual-risks.md](docs/residual-risks.md), items 4 F and 6 A. Run it after B37.

**From the documentation** ([Dependabot options reference](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#cooldown-), read 2026-12-16), not tested:

-   `cooldown` applies to version updates only, not security updates (off here).
-   Without it, Dependabot already waits 3 days after a release.
-   `default-days` is supported for every ecosystem used here: `nuget`, `github-actions`, `dotnet-sdk` and `npm`. `semver-major-days`, `semver-minor-days` and `semver-patch-days` are supported for `nuget`, `dotnet-sdk` and `npm`, not `github-actions`.
-   `dependabot.yml` has no `npm` entry yet: Dependabot does not update `package.json` or `package-lock.json`, which pin `nx` 24.1.0, `@nx/dotnet` 24.1.0 and `semver` 7.8.6.

1. [x] A `ci:` PR changing [.github/dependabot.yml](.github/dependabot.yml). It touches an owned file: merge it with the bypass (B37, step 4).
    -   `cooldown: { default-days: 7 }` on the four existing entries.
    -   A new `npm` entry for `/`, with the same cooldown and `commit-message: { prefix: chore }`.
    -   A group for `nx` and `@nx/dotnet`, which must stay at one version ([docs/adopting.md](docs/adopting.md), step 2), so that they always come in one PR.
    -   `ignore` with `update-types: ["version-update:semver-major"]` for `nx`, and for `@nx/dotnet` too so the pair stays aligned: a new Nx major is done by hand, after reading its migration notes.
2. [x] **To verify:** Dependabot accepts the configuration. After the merge, every entry's update job (`dynamic/dependabot/dependabot-updates` runs) succeeds, with no configuration error on the repository's Dependabot page.
3. [x] **To observe:** a version younger than 7 days is held back. Find a dependency whose latest version is between 3 and 7 days old when checking (an action's release date, nuget.org's `published` date, or npm's `time` field), start "Check for updates", and record whether a PR opens and what the job log says. Also record what Dependabot does with an open PR whose version is still in its cooldown. It may not be reproducible on demand: record what was available.
4. [x] **A grouped nx bump.** If no newer `nx` minor or patch is at least 7 days old, pin `nx` and `@nx/dotnet` back one version in a `chore:` PR, as in step 5 of B37, with `package-lock.json` regenerated by `npm install`. Record:
    -   whether one PR bumps both packages and `package-lock.json`, and its title;
    -   what its check plans, and whether `npm ci`, the version script's self-check and the release dry run pass with the new Nx;
    -   whether `package.json` or `package-lock.json` count for any project: `npx nx show projects --affected --files=package.json,package-lock.json`. Nx can treat a lock file change as affecting the projects that use the changed packages, and the .NET projects use none.
5. [x] Docs: [docs/adopting.md](docs/adopting.md) (the Dependabot row and its note), [CONTRIBUTING.md](CONTRIBUTING.md) ("Dependency updates": npm bumps, and the Nx majors done by hand), [docs/residual-risks.md](docs/residual-risks.md) (items 4 F and 6 A, the list of things to test), behavior 8.

**Results** (2026-12-16):

-   Step 1 (#85, merged with the bypass as `86d755f`, rule suite 5874438723 `bypass`): `cooldown: { default-days: 7 }` on the five entries, and the new `npm` entry with `prefix: chore`, a group `nx` (`nx`, `@nx/dotnet`), and `version-update:semver-major` ignored for both. No `include: scope` on the `npm` entry: npm would add a `(deps-dev)` scope that names no package. The PR's check ([49849891541](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49849891541)) linted it and passed; it was BLOCKED with `release-maintainers` requested.
-   Step 2: **verified.** The merge started all five update jobs within 10 seconds, the new `npm_and_yarn in /.` ([49850679628](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49850679628)) included, and all five succeeded. Each job's log shows `"cooldown": { "default-days": 7, "semver-major-days": 0, "semver-minor-days": 0, "semver-patch-days": 0, ... }`.
-   Step 3: **observed** on TUnit, whose latest version, 1.95.0, was published on 2026-12-16 at 12:30 UTC.
    -   After #85, `nuget in /packages/project1/test` ([49850675402](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49850675402)) skipped every version from 1.91.1 to 1.95.0, each logged as `Skipping update of TUnit.Engine from 1.91.0 to 1.95.0 due to cooldown settings.  Package publish date: 12/16/2026 12:30:57 PM +00:00`, then `No updatable version found`.
    -   **Not as documented:** before #85, the same entry's job ([49831553335](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49831553335), 15:21 UTC, started with B37's "Check for updates") logged no cooldown, and opened #79, #81 and #82 for 1.95.0, about three hours after its release. The documented 3-day default did not apply.
    -   #79, #81 and #82, opened before #85 for versions now in their cooldown, were neither closed nor updated by #85's jobs, and were left open (the user's choice). **Answered in B39:** #89's merge on 2026-12-17, which touched the test folder, started one Dependabot job per PR at 09:48 UTC. Each job found every newer TUnit version inside its cooldown, and Dependabot closed the three PRs at 09:50, as "no longer updatable". So Dependabot closes an open PR when it rechecks it and its version is still inside the cooldown. The 23 December observation lapsed.
-   Step 4: no pin-back was needed. The `npm` job opened #86, `chore: Bump the nx group with 2 updates`: `nx` and `@nx/dotnet` from 24.1.0 to 24.1.1 (published 2026-12-03), changing `package.json` (+2 -2) and `package-lock.json` (+57 -70).
    -   Its check ([49850897175](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49850897175)) passed: `npm ci`, `versions.js self-check passed`, and the release dry run with Nx 24.1.1, every package `unchanged`.
    -   It was BLOCKED with **`release-maintainers` and GuyLescalier requested**, which answers B37's open point: `required_reviewers` requests the team on a Dependabot PR. #80 had only the code owner because it was opened before the team rule.
    -   Approved by GuyLescalier via API (the user's go-ahead), then CLEAN; merged without a bypass as `97e95fb` (rule suite 5875121428, `pass`).
    -   **Verified locally:** `npx nx show projects --affected --files=package.json` gives `[]`, but `--files=package-lock.json` gives all six projects, like a root file. With `chore:`, nothing releases; a `fix:` title would patch every package.
-   Step 5: the docs, in the PR recording these results: `CONTRIBUTING.md` (`package-lock.json` in "Root files", `package.json` with the files of no package, npm bumps, "Reviews"), `docs/adopting.md` (footnote 7), `docs/residual-risks.md` (items 4 F and 6 A: the "Check" flag removed, the default-cooldown caveat added), behavior 8.

### B39. NuGet lock files in locked mode (behaviors 8 and 11): tested, not adopted

Goal: every restore on GitHub Actions uses exactly the packages, and package contents, recorded in git, and fails otherwise. From [docs/residual-risks.md](docs/residual-risks.md), item 4 B. A swapped or re-resolved package then fails the restore; a compromised version accepted in a reviewed bump still gets in.

**Seen locally** (2026-12-16, SDK 11.0.101, change reverted afterwards): `RestorePackagesWithLockFile` wrote a `packages.lock.json` next to each of the six `.csproj`, with both target frameworks. A project reference is recorded by **package ID**, with no version (`"ZeDTK.ReleaseLab.Project1": { "type": "Project" }`), so the versions read from tags do not change the lock files.

1. [x] In [Directory.Build.props](Directory.Build.props): `RestorePackagesWithLockFile` always, and `RestoreLockedMode` only when `GITHUB_ACTIONS` is `true`, so that every restore on the runner is locked, including the implicit ones of `dotnet build` and `dotnet pack`, while a local restore still updates the files. Commit the six lock files, in a `chore:` PR: `Directory.Build.props` is a root file, and the lock files are in the packages' folders.
2. [x] **To verify**, each with a release dry run on the branch, or locally with `GITHUB_ACTIONS=true` without `--force-evaluate`, which overrides locked mode (`NU1512`):
    -   **Package validation:** "Validate before tagging" downloads each validation baseline at restore (`LAB_BASELINE_<Project>`), a version that changes with every release. Does locked mode accept it?
    -   **Forks:** `Directory.Build.targets` renames every package ID when `LAB_PACKAGE_ID_PREFIX` is set, and lock files record project references by ID. Expected: `fork-snapshot.yml`'s restore fails in locked mode (NU1004). If so, show the options before changing anything (the user's choice).
    -   **nx:** a change to a lock file only counts for its package, like any file in its folder. With `chore:`, it releases nothing.
3. [x] **Prove it:** the PR's check passes. A throwaway PR changing a version in `Directory.Packages.props` without the lock files fails at the restore, with NU1004 naming the projects; closed afterwards.
4. [x] **Dependabot**, after step 1 is merged. As in B37 step 5, a `chore:` PR pins `Microsoft.Extensions.Logging.Abstractions` back to 11.0.0, with the lock files regenerated by a local restore and committed with it. Then start "Check for updates". Expected: Dependabot's bump updates `Directory.Packages.props` and every affected `packages.lock.json`, and its check passes. **To verify:** Dependabot's own restore isn't in locked mode, which would stop it from updating the lock files.
5. [x] ~~**The SDK bump.**~~ Not run: superseded by the decision not to adopt locked mode. The next `dotnet-sdk` bump from Dependabot, or a simulated one: a branch whose `global.json` names another released SDK version, which `actions/setup-dotnet` installs, with its PR check as the test. **To verify:**
    -   whether a new SDK changes the lock files. The SDK prunes the dependencies its frameworks already provide ([behavior 11](docs/behaviors/11-package-quality.md)), and its list of pruned packages can change between SDKs;
    -   whether the bump PR's restore passes in locked mode, although Dependabot changes only `global.json`.

    If it fails, show the options before changing anything (the user's choice).
6. [x] ~~**End to end**~~ Not run, for the same reason:, asking before each real run: a real beta from the branch, then a stable release after the merge. Expected: the same packages as before, apart from the versions.
7. [x] Docs: [CONTRIBUTING.md](CONTRIBUTING.md) (commit the lock files with any dependency change, and in "Adding a package"), [docs/adopting.md](docs/adopting.md) ("Applying to another repository" step 2: the two properties and the lock files), [docs/residual-risks.md](docs/residual-risks.md) (item 4 B, the list of things to test), behaviors 8 and 11.

**Results** (2026-12-17):

-   Step 1 (#89, merged with the bypass as `a4c0d41`, rule suite 5895303833 `bypass`): `RestorePackagesWithLockFile`, `RestoreLockedMode` on GitHub Actions, and six lock files, the test project's included. Its check ([50015471875](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50015471875)) and a release dry run on the branch ([50015490967](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50015490967)) passed, with every restore locked. The dry run had nothing to validate, since its only commit was `chore:`.
-   Step 2, verified locally (SDK 11.0.101, `GITHUB_ACTIONS=true`):
    -   **Package validation:** with every `LAB_VERSION_*` and `LAB_BASELINE_*` set, restore, build and pack passed. The baseline is a `PackageDownload` (`ZeDTK.ReleaseLab.Project2 [1.4.5]` in `project.assets.json`'s `downloadDependencies`), which lock files don't record and locked mode doesn't check.
    -   **Forks:** with `LAB_PACKAGE_ID_PREFIX=Contoso.ReleaseLab.`, the locked restore failed with `NU1004: A new project reference to Contoso.ReleaseLab.Project1 was found`. Option A (the user's choice): no locked mode when the prefix is set. Restore, build and pack then passed, and the unlocked restore rewrote the lock files with the fork's IDs. A fork snapshot dry run in `GuyLescalier/dotnet-monorepo-release-lab` on the branch ([50015523893](https://github.com/GuyLescalier/dotnet-monorepo-release-lab/actions/runs/50015523893)) built, tested and packed the five `-fork-guylescalier.5` packages; nothing was published.
    -   **nx:** a lock file counts for its package and that package's dependents (`packages/project2/src/packages.lock.json` gives Project2, Project3 and Project4), and the test project's counts only for `Project1.Tests`.
    -   **Local restores were inconsistent** until `MSBUILDDISABLENODEREUSE=1`: reused MSBuild nodes kept an older environment, so a "locked" restore sometimes ran unlocked. With node reuse off, every result matched CI.
-   **The TUnit PRs:** before the merge, #79, #81 and #82 were BEHIND, each changing only `packages/project1/test/Directory.Packages.props`, with passing checks. About 80 seconds after #89's merge, Dependabot ran a job for each PR (for example [50024487496](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50024487496)), which skipped every TUnit version newer than 1.91.0 because of the cooldown. At 09:50, Dependabot closed the three PRs as "no longer updatable" (B38). Their checks reran on `pull_request` (for example [50024491875](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50024491875)) and **passed, but tested nothing**: `refs/pull/79/merge` was still `5bbaf7a`, "Merge cbd6401… into 6453395", the `main` from before #89, without lock files. A rerun would reuse that commit.
-   Step 3, with throwaway PRs (closed, branches deleted):
    -   #90, `Microsoft.Extensions.Logging.Abstractions` 11.0.1 to 11.0.0 in the root file without the lock files ([50025610839](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50025610839)): failed at "Build and test", NU1004 for Project2, Project3 and Project4.
    -   #91, #79's exact change on today's `main` ([50025639661](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50025639661)): `NU1004: The package reference TUnit version has changed from [1.91.0, ) to [1.95.0, )` for `Project1.Tests`.
-   Step 4:
    -   #92 pinned 11.0.0 back, with the three lock files regenerated (merged with the bypass as `6c35c98`, rule suite 5899393324). Its merge started every Dependabot entry by itself.
    -   **Dependabot's restore ran in locked mode** (`nuget in /.`, [50055965170](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50055965170)): the updater runs with `GITHUB_ACTIONS=true`. After raising the version, it logged `Error restoring dependencies` with `NU1004 … version has changed from [11.0.0, ) to [11.0.1, )` on Project2, and opened no PR. It also warned `NU1900`: it couldn't reach the test gallery's index through its proxy.
    -   Option B (the user's choice), #93 (merged with the bypass as `493ba0b`, rule suite 5900197336, check [50061139509](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50061139509)): locked mode only when `LAB_LOCKED_RESTORE` is `true`, set by `release.yml` and `pr.yml`, and a `pr.yml` step failing if a restore changed a lock file.
    -   Its merge started Dependabot again ([50062252814](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50062252814)), which opened #94, `chore: Bump Microsoft.Extensions.Logging.Abstractions from 11.0.0 to 11.0.1`. **It updated `Directory.Packages.props` and Project2's lock file, and missed Project3's and Project4's**, which record the package as `CentralTransitive`. Its check failed ([50062865443](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50062865443)) with `NU1004: Mistmatch between the requestedVersion of a lock file dependency marked as CentralTransitive …` on both.
    -   **The manual step took 19 s:** `gh pr checkout 94`, `dotnet restore --force-evaluate` without `LAB_LOCKED_RESTORE`, a `chore:` commit of the two lock files, push. The check then passed ([50064222917](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50064222917)). Approved by API, merged without a bypass as `0a92f1c` (rule suite 5901214197, `pass`).
-   **Decision (2026-12-17, the user): revert.** #95 removed both properties, `LAB_LOCKED_RESTORE`, the `pr.yml` step and the six lock files (merged with the bypass as `0700391`, rule suite 5901401215; check [50070286404](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50070286404), every package `unchanged`). `Directory.Build.props`, `pr.yml` and `release.yml` are back to their state before #89.
    -   **Cost:** a manual commit on every Dependabot bump of a package that other packages get transitively, after which Dependabot stops rebasing the PR; plus the fork exception and one more variable.
    -   **Benefit, from Microsoft's docs:** locked mode fails with NU1403 when a package's content differs from the lock file ("The package on the source may have changed, or a multiple sources may have different instances of the same package id and version"). Signed-package verification at restore is on by default on Linux "Starting with .NET 8 SDK", and "if the content has been modified since it was signed, the installation is blocked with error NU3008". But "Packages signed with untrusted certificates are considered as unsigned and are installed without any warnings or errors", which a lock file's hash would catch.
    -   The versions are already reproducible: "The lowest applicable version rule restores the lowest possible version of a package", a rule of NuGet's dependency resolution, and "nuget.org does not allow package deletions".
    -   **On library projects**, the lock file docs say "if your project is a library project that you do not ship or a common code project on which other projects depend, you **should not** check in the lock file … There is no harm in keeping the lock file". These libraries are shipped.
-   Step 7: `docs/residual-risks.md` item 4 B (tested, not adopted, with the cost and the cited facts) and item 2 B (an agent with a maintainer's token gives the team's approval as that maintainer), behavior 8 ("Not chosen"). Locked mode never reached `CONTRIBUTING.md`, `docs/adopting.md` or the fork guide.

### B40. Security updates only for the packages' runtime dependencies (behavior 8)

Goal: the `nuget` entry for `/`, the runtime dependencies of the published packages (today `Microsoft.Extensions.Logging.Abstractions`, referenced by Project2), gets security updates only. The packages' dependency floors (the `>=` versions in their `.nuspec`) then stay low, and rise only for a vulnerability or by hand. The test folder, `github-actions`, `dotnet-sdk` and `npm` entries keep version updates. Requested by the user on 2026-12-17.

Ask before each merge, each settings change and each real run. Repository settings only: nothing changes at the zedtk organization level without asking.

1. [x] **Settings**, repository level only: are Dependabot alerts (`gh api repos/zedtk/dotnet-monorepo-release-lab/vulnerability-alerts`, 204 when on) and Dependabot security updates (`gh api repos/zedtk/dotnet-monorepo-release-lab/automated-security-fixes`) on? If not, give the user the `gh api` commands and wait.
2. [x] **From GitHub's docs, quoted:**
    -   which `dependabot.yml` settings apply to security updates: the `commit-message` prefix, `cooldown`, `groups`, `ignore`;
    -   that `open-pull-requests-limit: 0` stops version updates but not security updates.
3. [x] **The analyzers.** The `/` entry also covers `Roslynator.Analyzers` and `Roslynator.Formatting.Analyzers`. They are build-only (`PrivateAssets="All"`) and absent from the `.nuspec`, so they don't raise consumers' floors, but limit 0 would stop their bumps too. Check in the docs whether a second entry can cover the same directory (for example with `allow` lists), then show the options before changing anything (the user's choice).
4. [x] A `ci:` PR changing [.github/dependabot.yml](.github/dependabot.yml): `open-pull-requests-limit: 0` on the `nuget` `/` entry, plus step 3's choice, with a comment saying why (floors stay low, and security updates still open PRs). Fix the file's top comment: the cooldown no longer matters for that entry. It touches an owned file: ask, then merge with `--admin`.
5. [x] **To observe:** after the merge, the `nuget in /.` update job runs and opens no version PR. Watch for `NU1900` in its log: in B39, Dependabot couldn't reach the test gallery's index through its proxy. Record whether it affects anything.
6. [x] **A real security update.** Propose a way first, and wait for the user's choice: a package version with a known advisory, ideally one that changes no published package's `.nuspec`. If the only way changes a published package's dependencies, say so: **no release may run until it is reverted**. Record:
    -   whether an alert and a PR appear, and how long they take;
    -   the PR's title and prefix;
    -   whether the cooldown delayed it;
    -   whether its check passes.

    Then revert, or merge the fix, as the user decides.
7. [x] Docs: [docs/adopting.md](docs/adopting.md) (the choice for runtime dependencies, version updates or security only, with its trade-off: low floors for consumers, but non-security fixes only arrive by hand), [CONTRIBUTING.md](CONTRIBUTING.md) (retitle a security PR to `fix:` when the fix should reach consumers, which patches every package using the dependency), [docs/residual-risks.md](docs/residual-risks.md) (items 4 F and 6 A: what the cooldown covers now), behavior 8, and this entry's results and evidence rows.

**Expected:**

-   Dependabot accepts the new configuration; the `nuget in /.` job succeeds and opens no PR.
-   An alert, then a security PR within minutes of it, not held back by the cooldown (B38's reading of the docs: version updates only), with the entry's `chore` prefix if `commit-message` applies to security updates. Its check passes and plans no release.
-   The other entries behave as before.

**Results** (2026-12-17 and 2026-12-18, times in UTC):

-   The plan entry and B37's audit log answer: #98, merged as `daaf0cc`.
-   Step 1: both were off. `vulnerability-alerts` answered 404, "Vulnerability alerts are disabled", `automated-security-fixes` gave `{"enabled":false}`, and the dependency graph listed no manifest. Both `PUT`s at 15:26:48 (the user's go-ahead) answered 204; then `{"enabled":true}`.
    -   Alert #1 came 7 s later, at 15:26:55: `minimatch` 11.0.8 (GHSA-3924-r96c-gp9w, low, transitive, in `package-lock.json`). Its security job ([50088405216](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50088405216)) failed with `security_update_not_possible`: `latest-resolvable-version` 11.0.8, which `nx` 24.1.1, the latest, pins exactly. No PR; the alert stays open.
    -   That job's definition shows what a security job gets from an entry that matches its directory (`/`): the `npm` entry's `"prefix": "chore"`, its `ignore-conditions` with their `update-types`, and `"cooldown": {"default-days": 7}`.
-   Step 2, from the [options reference](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference) and "Customizing pull requests for Dependabot security updates" (read 2026-12-17):
    -   Marked as also changing security PRs: `allow`, `assignees`, `commit-message` ("All commit messages follow the defined pattern, unless `target-branch` defines updates to a non-default branch"), `directories`, `groups` (`applies-to` "defaults to version updates"), `ignore`, `labels`, `milestone`, `pull-request-branch-name`, `rebase-strategy`, `registries`, `versioning-strategy`.
    -   `cooldown`: "only available for *version* updates, not *security* updates", and the 3-day default "does not apply to security updates".
    -   `ignore`: the docs don't say how it applies to security updates. dependabot-core's `ignore_condition.rb` does: `return versions if security_updates_only`, so only an ignore's `versions` count there, and neither a name-only ignore nor `update-types` blocks a security update.
    -   Limit 0: "If you want the customization for a package ecosystem to **only apply to security updates** (and exclude version updates), set the `open-pull-requests-limit` key to `0`", and "*Security update* pull requests are subject to a separate, fixed limit of 10 open pull requests, which cannot be configured using `open-pull-requests-limit`".
-   Step 3: "If you need to use more than one block in the configuration file to define updates for a single target branch of an ecosystem, you must ensure that all values are unique and there is no overlap in directories defined", which B15 confirmed. Option A (the user's choice): limit 0, and the analyzers are bumped by hand.
-   **The dependency graph didn't read central versions.** It listed `Project2.csproj` with `Microsoft.Extensions.Logging.Abstractions` at `>= 0`, and no analyzers anywhere: for NuGet, static analysis parses `.csproj`, `.vbproj`, `.nuspec`, `.vcxproj`, `.fsproj` and `packages.config`, not `Directory.Packages.props`. With limit 0, the runtime dependencies would have got no update at all, so #99 waited.
-   **Automatic dependency submission** (the user's choice, turned on in the UI at about 15:44; the REST API offers it only in organization and enterprise code security configurations):
    -   Its first run ([50092170174](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50092170174), 15:44:21) took about a minute. The graph then listed `Project2.csproj` with `Microsoft.Extensions.Logging.Abstractions = 11.0.1` (direct), both analyzers `= 5.1.0`, `System.Diagnostics.DiagnosticSource` and `Microsoft.Extensions.DependencyInjection.Abstractions` 11.0.1 (transitive), and the targeting packs.
    -   **SDK 11 works:** it installed 11.0.101 from `global.json` and restored the solution, although the docs say ".NET autosubmission … supports .NET 8.x, 9.x, and 10.x".
    -   **Not bound by the SHA-pinning policy:** GitHub's workflow uses `actions/setup-dotnet@v6`, a tag, next to SHA-pinned `actions/checkout`, `actions/cache` and `actions/component-detection-dependency-submission-action`, and the repository's policy (B30) didn't block it. GitHub-managed workflows aren't bound by it.
    -   **A write token on every branch:** it runs on every push to any branch, Dependabot's included, and restores that branch with `Contents: write` and `Metadata: read`, "Secret source: Actions", actor `github-advanced-security[bot]`. On the same Dependabot branch, `pr.yml` got `Contents: read`, "Secret source: Dependabot" ([50100017767](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50100017767) and [50100043443](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50100043443)). It shows on PRs as the check `submit-nuget`, which isn't required.
    -   **What runs with that token:** the branch's own MSBuild files (`Directory.Build.*`, the `.csproj` files), not the restored packages' `build/` files. NuGet's docs: restore writes `nuget.g.props` and `nuget.g.targets`, "References to MSBuild props contained in packages", and "the restore and build evaluations are run with different global properties". SDK 11.0.101's `NuGet.targets` walks the projects with `ExcludeRestorePackageImports=true` ("Exclude packages from changing restore inputs"), and the generated imports require it to be `!= 'true'`. **Verified locally:** a package with a property function in `build/*.props` and a target before `Restore` in `build/*.targets` was never imported in three restores (fresh `obj`, `obj` present, `--force-evaluate`), and was imported by the next `dotnet build --no-restore` (MSB4185 from its props).
    -   **The tag ruleset** blocks only `update` and `deletion` of `refs/tags/*@v*`, with no bypass. Such a token could create a new release tag, which changes the next computed version, but not move or delete one. From the configuration, not tested.
    -   **Kept** (the user's choice). [docs/residual-risks.md](docs/residual-risks.md), item 4 H, lists the risks, with a workflow of our own, on `main` only, as the alternative (not built).
-   Step 4: #99, merged with the bypass as `584a428` (rule suite 5904739391): limit 0, the comments, and a 30-day cooldown for step 6. Its check ([50088557154](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50088557154)) planned no change, and Project2's packed `.nuspec` matched `main`'s, apart from the `repository` commit.
-   Step 5: **no `nuget in /.` job at all.** #99's merge started the `github_actions`, `dotnet_sdk`, `npm` and test folder `nuget` jobs, all successful, and so did #104's. With limit 0, Dependabot doesn't run the entry's version job, so NU1900 couldn't show there. Neither the two security jobs below nor automatic submission's restores logged NU1900.
-   Step 6: `System.Security.Cryptography.Cose` 11.0.0 (GHSA-8r59-977p-9r4v, high), in the root `Directory.Packages.props`, referenced by Project2 with `PrivateAssets="All"` (the user's choice).
    -   #100 (`chore:`, merged with the bypass as `8267b67` at 16:19:42, rule suite 5904960417): Project2's packed `.nuspec` matched `main`'s. Its check ([50097797675](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50097797675)) planned no change, and warned NU1903 for Cose and for its dependency `System.Formats.Cbor` 11.0.0 (GHSA-jhxf-6qff-p2jg).
    -   **Alerts 31 s after the merge:** automatic submission at 16:19:45, then alert #2 (Cose, direct) at 16:20:13 and alert #3 (Cbor, transitive) at 16:20:14, both on `packages/project2/src/Project2.csproj`. The security jobs started at 16:20:18, and **opened #101 at 16:22:39 and #102 at 16:23:01**, about 3 minutes after the merge.
    -   **Security jobs run per manifest directory:** `nuget in /packages/project2/src for System.Security.Cryptography.Cose` ([50099495485](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50099495485)). No entry names that directory, so the job got `"prefix": null`, `"ignore-conditions": []` and no cooldown. The titles have no type: `Bump System.Security.Cryptography.Cose from 11.0.0 to 11.0.1`.
    -   **Cooldown: inconclusive.** No entry applied, so the 30-day cooldown never reached the job, and 11.0.1 was 9 days old anyway. The docs say it doesn't apply to security updates (step 2).
    -   Both checks passed ([50100043443](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50100043443), [50100126026](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50100126026)), and both PRs were BLOCKED for `release-maintainers`. #101 changed only `Directory.Packages.props`.
    -   **#102 changed a published package's dependencies.** For the transitive Cbor, it added `<PackageVersion Include="System.Formats.Cbor" Version="11.0.1" />` and a plain `<PackageReference Include="System.Formats.Cbor" />` to `Project2.csproj`, without `PrivateAssets`: Project2's `.nuspec` would have gained `System.Formats.Cbor >= 11.0.1`. It wasn't needed: Cose 11.0.1 requires `System.Formats.Cbor [11.0.1, )`.
    -   **NuGet Audit caught it first:** #103's check, on `main` with Cose 11.0.0 ([50100811168](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50100811168)), failed at "Build and test" with `error NU1903: Warning As Error: Package 'System.Security.Cryptography.Cose' 11.0.0 has a known high severity vulnerability`, and the same for Cbor.
    -   #101, retitled `chore: Bump System.Security.Cryptography.Cose from 11.0.0 to 11.0.1` (check [50103653679](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50103653679): no NU1903, nothing to release), was approved by API on the user's go-ahead. It merged without a bypass as `3d9e839` at 16:40:46 (rule suite 5905541301, `pass`). **Alerts #2 and #3 became `fixed` at 16:41:45.** At 16:43:51 Dependabot closed #102: "Looks like System.Formats.Cbor is up-to-date now, so this is no longer needed."
-   **NuGet Audit as the safety net:** #103, merged with the bypass as `ee0a570` (rule suite 5905693683), with the user's design:
    -   `NuGetAuditMode` `all`, set explicitly. `NU1900`, `NU1903` and `NU1904` go into `WarningsAsErrors` only when `LAB_NUGET_AUDIT_ERRORS` is `true`, which only `pr.yml` sets. In `release.yml`, Dependabot's restore (which runs with `GITHUB_ACTIONS=true`, B39) and automatic submission, they stay warnings.
    -   `pr.yml` also runs every Monday at 06:00 UTC and on demand, skipping the PR-only steps. `nuget.config`'s `auditSources` names nuget.org only.
    -   From Microsoft's [NuGet Audit docs](https://learn.microsoft.com/en-us/nuget/concepts/auditing-packages): "`NuGetAuditMode` defaults to `all` when a project targets `net10.0` or higher … When a project multi-targets, if any one target framework selects `all`, then audit will use this value for all target frameworks". And: "Restore downloads a server's `VulnerabilityInfo` resource … If `auditSources` is not defined …, then `packageSources` will be used". Also: "The data source for nuget.org's vulnerability database is GitHub Advisory Database". [NU1900](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1900) means "Vulnerability data could not be downloaded from one of the package sources"; as a warning, the audit then passes silently.
    -   **Verified:** the check failed with Cose 11.0.0 on `main` ([50100811168](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50100811168)) and passed once rebased after #101 ([50104317865](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50104317865)). A `workflow_dispatch` run on `main` ([50105201374](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50105201374)) passed lint, build, test and the version self-check, with the 4 PR-only steps `skipped`.
-   Cleanup: #104, merged with the bypass as `5644e7f` on 2026-12-18 at 09:09:04 (rule suite 5924718097; check [50105611696](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50105611696)). Cose is gone: `Directory.Packages.props` and `Project2.csproj` match `584a428` again. The `/` entry has its 7-day cooldown back, and a comment on how its security PRs behave. No release ran while Cose was on `main`.
-   Step 7: [CONTRIBUTING.md](CONTRIBUTING.md) ("Dependency updates": runtime dependencies by hand, retitling security PRs, checking their `.nuspec`, the audit), [docs/adopting.md](docs/adopting.md) (the Dependabot row, footnote 7, the commands, step 2's files), [docs/residual-risks.md](docs/residual-risks.md) (items 4 F, 4 H and 6 A), behavior 8.
-   **Open points:**
    -   Whether a security job applies an entry's settings, cooldown included, when an entry names its directory, for example with `directories: ["/", "/packages/*/src"]`. Not tested: the user chose to retitle security PRs instead.
    -   The first scheduled run of `pr.yml`, due on Monday 2026-12-21.

### B41. Versions in each project file, build tools in Directory.Build.props (behavior 8)

Goal: no central package management. Each package's runtime dependencies are written in its own `.csproj` (`<PackageReference Include="X" Version="1.2.3" />`), so a bump changes only the project files that use them, and Nx bumps only those packages and their dependents. Build-only tools stay central, in `Directory.Build.props`. Requested by the user on 2026-12-19.

Ask before each merge, each settings change and each real run. Never publish to nuget.org, never create, read or print a secret value, and change nothing at the zedtk organization level without asking.

1. [x] **The change**, one `chore:` PR. It touches owned paths: ask, then merge with `--admin`.
    -   Remove `ManagePackageVersionsCentrally` and every `Directory.Packages.props` (root and test folder), keeping today's versions.
    -   Write each runtime dependency in the `.csproj` of every package that uses it.
    -   Keep the build-only dependencies central, in `Directory.Build.props`, with their `Version` there: the Roslynator analyzers with `PrivateAssets="all"`, and TUnit under a condition limiting it to test projects. Their bumps count for every package, and release nothing as `chore:`.
    -   `nx.json`: `build:release`'s inputs without `Directory.Packages.props`.
    -   A check script in `tools/`, run as a step of `pr.yml`, failing when the same package has two versions anywhere (`.csproj`, `Directory.Build.props`), or when a `PackageReference` in `Directory.Build.props` (or any root `.props` or `.targets`) has neither `PrivateAssets="all"` nor a condition limiting it to projects that aren't packed.
    -   **To find out:** whether `pr.yml` packs. If it does, the same step also checks each `.nuspec`'s dependencies against the project's own `PackageReference` and `ProjectReference` items, and fails on anything else. If it doesn't, give the user the cost of adding it before doing it.
    -   **Prove nothing changes for consumers:** pack every package on `main` and on the branch, and diff the `.nuspec` files. Only the repository commit may differ. The release dry run must plan no release.
2. [x] **`dependabot.yml`**, in the same PR or in a `ci:` PR right after (propose which). Without central management the TUnit versions leave the test folder's file for `Directory.Build.props`, so that folder's entry finds nothing. Proposed design, to check against GitHub's docs, quoted, and confirmed or corrected by the user before changing the file:
    -   one `nuget` entry for `/` with version updates (no `open-pull-requests-limit: 0`), `allow` limited to the build tools (`Roslynator*`, `TUnit*`), a 7-day cooldown and the `chore` prefix;
    -   the test folder's entry removed;
    -   runtime dependencies then get no version PRs, and still get security PRs: B40 showed that security jobs run per project folder, where no entry applies.
3. [x] **Nx attribution**, with throwaway PRs closed unmerged:
    -   `nx show projects --affected` for a version change in `Project2.csproj` only. Expected: Project2 and its dependents;
    -   `fix: bump X in Project2`, a real version change: the dry run plans a patch for Project2 and its dependents only;
    -   a second version of a package in one project: the check fails;
    -   a plain `PackageReference` (no `PrivateAssets`) added to `Directory.Build.props`: the check fails.
4. [x] **Dependabot, with real PRs:**
    -   a build tool (Roslynator or TUnit, once out of its cooldown): the PR edits `Directory.Build.props` and releases nothing;
    -   a runtime package referenced directly by two projects: does one security PR update both `.csproj`, or does each project get its own? B40's method: a version with a known advisory and `PrivateAssets="All"` in both projects, so no `.nuspec` change and no release until reverted. Propose the package and wait for the user's choice;
    -   no version PR opens for runtime dependencies.
5. [x] **The dependency graph.** With versions in the `.csproj` files, does static analysis now show real versions? Compare it with automatic dependency submission, especially for transitive packages and for the tools in `Directory.Build.props`. Show the options (keep automatic submission, or turn it off and drop item 4 H's risk) before changing any setting.
6. [x] **Docs:** [CONTRIBUTING.md](CONTRIBUTING.md), [docs/adopting.md](docs/adopting.md) (step 2's files, step 5, footnote 7), behavior 8, [docs/residual-risks.md](docs/residual-risks.md) (item 4 H, if step 5 changes it), and this entry's results and evidence rows.

**Expected:**

-   Every package's `.nuspec` is identical to `main`'s, and the dry run plans no release.
-   `nx show projects --affected` for `Project2.csproj` gives Project2, Project3 and Project4, not Project1, Project5 or `Project1.Tests`.
-   A `fix:` bump of a version in one `.csproj` patches that package and its dependents only, where it used to patch all of them.
-   The check fails on a second version and on an unprotected `PackageReference` in `Directory.Build.props`, and passes on `main`.
-   Build-tool bumps edit `Directory.Build.props` and release nothing as `chore:`.

**Results** (2026-12-19, times in UTC):

-   **Step 1** (#118, merged with the bypass as `04ac479` at 11:58:32; check [50484162302](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50484162302)): the release dry run planned no change for any of the five packages.
    -   **`pr.yml` didn't pack.** The user chose to add it: `dotnet pack --no-build` of the solution at version 1.0.0 took about 6 s locally. The step, "Check the package versions and dependencies", runs `tools/check-package-versions.js` and, with `nuspecs <dir>`, reads each `.nupkg`'s `.nuspec` (a small zip reader, no dependency).
    -   **Consumers see nothing:** packed on `main` (`d94e8c4`) and on the branch, the five `.nuspec` files were identical, apart from the repository commit. Project2 still depends on Project1 and `Microsoft.Extensions.Logging.Abstractions` 11.0.1.
    -   **`nx.json` needed no edit.** It never listed `Directory.Packages.props`. `@nx/dotnet` adds the root files that exist to the inputs of `build:release` and `pack` by itself, so deleting the file removed it from both (`nx show project Project2 --json`, with and without an explicit `targetDefaults` entry). An explicit entry would only freeze the plugin's list.
    -   `ManagePackageVersionsCentrally` and both `Directory.Packages.props` files are gone. Roslynator (`PrivateAssets="all"`) and TUnit (`IsTestProject`) have their `Version` in `Directory.Build.props`.
-   **Step 2** (the user confirmed the design and "same PR"): one `nuget` entry for `/` with `allow` Roslynator\* and TUnit\*, the 7-day cooldown and `chore`, no limit 0, and the test folder's entry removed, in #118. From the options reference:
    -   `allow`: "Use to define exactly which dependencies to maintain for a package ecosystem", and "Check for all explicitly allowed dependencies. Then filter out any ignored dependencies or versions."
    -   `dependency-name`: "Allow updates for dependencies with matching names, optionally using * to match zero or more characters."
    -   `cooldown`: "only available for *version* updates, not *security* updates".
    -   **Costs:** the build-tool PRs edit `Directory.Build.props`, an owned path, so they wait for the team. The docs don't name `Directory.Build.props` as a NuGet manifest; step 4 shows Dependabot edits it.
-   **Step 3**, throwaway PRs, closed unmerged at 12:03 with their branches deleted:
    -   `nx show projects --affected --files=packages/project2/src/Project2.csproj` gives Project2, Project3 and Project4. For `Project1.csproj` it gives Project1, Project1.Tests and Project2 to Project5.
    -   #119, `fix: bump Microsoft.Extensions.Logging.Abstractions in Project2` (11.0.1 to 11.0.0, [50484609498](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50484609498)): patches for Project2 (1.4.6), Project3 (1.1.6) and Project4 (1.1.6); nothing for Project1 or Project5. Before B41, the same commit patched every package (B33).
    -   #120, one package at 11.0.1 for `net11.0` and 11.0.0 for `net10.0` in Project2 ([50484686716](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50484686716)): failed in the new step. #122, a plain `PackageReference` in `Directory.Build.props` ([50484713615](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50484713615)): failed, with the message naming the missing `PrivateAssets="all"`.
    -   Slip: #120's first commit also held #122's change. I amended it and force-pushed before the check ran.
-   **Step 4a, a build tool.** #118's merge started Dependabot, which opened at 12:00:22 to 12:00:45 #121 (`chore: Bump TUnit, TUnit.Assertions and TUnit.Engine`, 1.91.0 to 1.92.0, branch `multi-…`), and #123 and #124 for two of the packages alone. **All three changed only `Directory.Build.props`**, and their checks planned no release. #121 was approved by API and merged without the bypass (`a73a5a9`, 12:08:53). **Dependabot closed #123 and #124 itself at 12:11:53.** TUnit 1.92.1 to 1.95.x were skipped by the cooldown.
    -   To stop the duplicates, #125 (`ci:`, merged with the bypass as `f3333d4` at 14:05:16) added groups `roslynator` and `tunit` (`patterns`). Docs: "All updates for dependencies that match a rule are combined in a single pull request" and "Any outdated dependencies that do not match a rule are updated in individual pull requests". Not yet seen in a PR: no tool update was out of its cooldown.
-   **Step 4c, no version PR for runtime dependencies.** The `/` entry's job (`nuget in /.`, 14:05:22, [50496659016](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50496659016)) ran for the groups `roslynator` and `tunit` only. It analysed neither `Microsoft.Extensions.Logging.Abstractions` (pinned back to 11.0.0, latest 11.0.1) nor `System.Formats.Cbor`.
-   **Step 4b, a package used by several projects, run 1: `System.Formats.Cbor` 9.0.23** (the user's choice was 10.0.14, but every 10.0.x up to 10.0.15 also has GHSA-jhxf-6qff-p2jg, high, which made NU1903 an error in every check) in Project2 and Project5, `PrivateAssets="All"`, with `Logging.Abstractions` pinned to 11.0.0. Neither reached a `.nuspec`.
    -   #126 merged 14:04:58. Alerts #4 (Project2) and #5 (Project5) 14:05:52. **One** security job, `nuget in /packages/project2/src for System.Formats.Cbor` (14:05:55, [50496714251](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50496714251)), no entry applied: `prefix: null`, `ignore-conditions: []`, `dependency-groups: []`. **#127 opened 14:07:49, for Project2 only.**
    -   **#127's check failed**, as designed: "one version everywhere" (Project2 9.0.24, Project5 9.0.23, [50496913267](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50496913267)). The user chose to relax the check (below).
    -   **Settings timeline:** security updates were on from 14:05 to about 15:30; the user switched them off and on twice, around 15:30 and 15:58 (UI), and the second toggle left them off. I found them off at 16:33 and re-enabled them at 16:44:50. So run 1 had about 85 minutes with security updates on, 30 of them after #127's merge (15:00:36), and **no Project5 job in that time**.
    -   #128 (`ci:`, bypass, `d4f1f2b`, 14:54:50): the check fails on different versions in one project, in projects joined by `ProjectReference` chains (private references too), or between a `.csproj` and `Directory.Build.props`. Siblings may differ. **A rerun of #127's check failed** ([50501591902](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50501591902)): the merge ref was still the old `main` (as in B39). `update-branch` fixed it ([50501752267](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50501752267), passed, nothing to release).
    -   #127, retitled `chore:`, merged without the bypass (`256f8a6`, 15:00:36): alert #4 `fixed` at 15:01:15. #129 (revert, 16:01:44, `bee3723`): **alert #5 closed only at 16:13:09**, 4 s after the next merge (#130, 16:13:05), not after #129's snapshot at 16:01:47.
-   **Step 4b, run 2: `System.Net.Http.WinHttpHandler` 11.0.0** (GHSA-8965-ccpx-x224, medium: NU1902 only, fixed in 11.0.1, no dependencies for `net10.0` and `net11.0`), in Project2, Project5 and Project1.Tests, which don't reach each other. Chosen after finding high advisories on the same versions of `System.Security.Cryptography.Pkcs` and `Microsoft.Extensions.Identity.Core`.
    -   #130 merged 16:13:05. Alerts #6 (Project1.Tests), #7 (Project2), #8 (Project5) at 16:13:56 and 16:13:57. No job by 16:33: **security updates were off** (see the timeline). Re-enabled at 16:44:50 (`PUT`, 204, then `enabled: true`).
    -   **One job** started 16:44:57, `nuget in /packages/project2/src for System.Net.Http.WinHttpHandler`, and **#131 opened 16:46:39, for Project2 only**. For 30 minutes (to 17:17) no other job or PR. #131 passed the relaxed check ([50516279747](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50516279747)) with its siblings at 11.0.0.
    -   #131, retitled `chore:`, merged without the bypass (`5896537`, 17:25:11): alert #7 `fixed` at 17:26:03. **20 more minutes: no job or PR for Project5 or Project1.Tests** (alerts #6 and #8 open at 17:45).
    -   #132, the revert (`ff920c3`, 17:54:22): alerts #6 and #8 `fixed` at 17:54:58.
    -   **Answer:** for a package that several projects reference directly, Dependabot opens **one security PR, for one project**. The other projects' alerts stay open, with no job or PR, for as long as we watched (run 2: 60 minutes with the setting on). The expected "one PR per project" did not happen. The PR check can't see an open alert, and a medium alert fails nothing.
-   **Step 5, the dependency graph, measured with automatic submission off** (the user turned it off at about 19:03; #135 merged 19:03:21 and its push started no "Automatic Dependency Submission" run). Three medium advisories (NU1902 only), all `PrivateAssets="all"`, no `.nuspec` change:

    | Package | Where | Alert | Security job or PR | Strict run on `main` |
    | --- | --- | --- | --- | --- |
    | `System.Net.Http.WinHttpHandler` 11.0.0, direct | `Project5.csproj` | yes: alert #8 reopened 19:03:29, 8 s after the merge | none in 23 minutes (to 19:26) | NU1902 |
    | `System.Formats.Cbor` 9.0.23, transitive through `System.Security.Cryptography.Cose` 9.0.23 (no advisory) | `Project2.csproj` | no | no | NU1902 |
    | `Microsoft.Build.Tasks.Git` 10.0.110, a tool | `Directory.Build.props` | no | no | NU1902 |

    -   The strict manual run ([50528490029](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50528490029)) failed on all three, including the two the graph never showed.
    -   **Static analysis** shows the direct runtime dependencies with their versions, and updates within seconds: the revert (#136, 19:34:44) fixed alert #8 at 19:34:50. It shows neither the transitive package nor the tool in `Directory.Build.props`.
    -   **Not measured:** the same trio with submission on (the user agreed to note the gap). B40 gave alerts for direct and transitive packages with it on. Dependabot opened no job for the reopened alert #8 in 23 minutes, so whether a security PR follows a direct alert found by static analysis alone is not shown here.
    -   `Microsoft.SourceLink.AzureRepos.Git` 10.0.110 (same advisory) breaks the build on a GitHub repository URL (`SourceRoot.RepositoryUrl … is invalid`), so `Microsoft.Build.Tasks.Git` stood in as the tool.
    -   #135 merged with the bypass (`2130428`), #136 reverted it (`7629fbc`, bypass). No release ran.
    -   **Decision** (2026-12-19, the maintainer): **keep automatic submission** (turned back on at 19:39 UTC). Alerts within minutes for direct, transitive and tool packages outweigh item 4 H's risk, which B40 and B41 showed is narrow: restore runs only the branch's own MSBuild files, not package code, and Dependabot's branches change only versions. Revisit with option 3, our own `main`-only workflow, if outside contributors get write access, or if GitHub adds a setting to run submission on `main` only. [docs/residual-risks.md](docs/residual-risks.md), item 4 H, records the rationale.
-   **Open alerts and the weekly strict audit** (the user's choice, A + B): a medium advisory on one project fails no PR check, so #133 sets `LAB_NUGET_AUDIT_STRICT` on the weekly and manual runs of `pr.yml` (`github.event_name != 'pull_request'`), which makes `NU1901` and `NU1902` errors. **Verified locally** with WinHttpHandler 11.0.0 in Project5: warning NU1902 normally, error NU1902 with the variable `true`, and a warning again with `false`. The manual run on the branch passed ([50521057205](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50521057205)), with nothing vulnerable on `main`.
    -   **`NuGetAuditSuppress`**, from Microsoft's [auditing docs](https://learn.microsoft.com/en-us/nuget/concepts/auditing-packages): "You can exclude advisories by adding a new NuGetAuditSuppress MSBuild item for each advisory. Define a NuGetAuditSuppress item with the Include= metadata set to the advisory URL you wish to suppress." "NuGetAuditSuppress should be considered a last resort for managing advisories", and it "would completely suppress the advisories, even for packages that share the advisory that may not be part of your project". **Verified locally:** an item in the project file silenced NU1902 even in strict mode. CONTRIBUTING.md asks for the advisory URL, a dated comment and a reviewed PR (`Directory.Build.props` is owned), and to dismiss the Dependabot alert too: the item changes only NuGet Audit.
-   No release ran while the tests were on `main`.

## C. Document

-   [x] For each behavior, write its README chapter from the evidence: how it works (the settings involved), then what another repository must set up or decide to reproduce it. Done for behaviors 1 to 12 (B1 to B41).
-   [x] Tick the A items in this plan as they land, and fill in the evidence log after each run. All A items and B1 to B41 are ticked, and the log has a row for each run.
-   [x] Record the points marked **to verify** and **to observe**, with what actually happened. Answered next to each point, in each experiment's results; B25's policy requiring an environment comes from the documentation, not from a run. Answered before B8:
    -   A3: git identity
    -   A4: annotated tags on the remote
    -   A5: MSBuild environment function
    -   A7: OIDC audience and `user`
    -   A8: bumps below 1.0.0
    -   B3: root files
-   [x] Make the README enough to reproduce the setup without this plan (2026-12-11): "Repository settings" (every setting outside git, with its command or UI path, the value and the experiment), "Applying to another repository" (ordered steps and the values to replace), "Residual risks" (B26 to B30, and what would close each), and a pass over the whole README for stale wording.

**Pending**, for the coming trim pass of the guides (done 2026-12-18, #110 to #114):

-   [x] [docs/residual-risks.md](docs/residual-risks.md), item 4 G (#114): `npx nx@latest configure-ai-agents`, as Nx Console's task runs it, bypasses the pinned Nx version (`package.json`, `package-lock.json`) and the Dependabot cooldown. It writes agent instructions (`.github/skills`, the nx section of `AGENTS.md`) that local agents read before any review. Seen on 2026-12-17: Nx 24.1.1, from `nx@latest`, rewrote `.github/skills/monitor-ci/scripts/ci-state-update.mjs` with upstream `nrwl/nx-ai-agents-config` `9ed3e72` (#148), committed through #107. `AGENTS.md` now forbids running it, or accepting Nx Console's prompt (2026-12-18, the user).

## Evidence log

Run links stop working when their repository is deleted. Their logs and artifacts expire after the retention period (90 days here). A run in a fork links to the fork, not to this repository.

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
| B8 (first beta) | [47156765960](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47156765960) (`--ref feature/beta-lab`) | `Project1@v3.1.0-beta-feature-beta-lab.0`, `Project2@v1.1.6-beta-feature-beta-lab.0` | both | `ZeDTK.ReleaseLab.Project1` 3.1.0-beta-feature-beta-lab.0 | yes |
| B8 (counter) | [47157260152](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47157260152) (`--ref feature/beta-lab`) | `Project1@v3.1.0-beta-feature-beta-lab.1`, `Project2@v1.1.6-beta-feature-beta-lab.1` | both | `ZeDTK.ReleaseLab.Project1` 3.1.0-beta-feature-beta-lab.1 | yes, no new major |
| B8 (merged, `main`) | [47157613620](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47157613620) | `Project1@v4.0.0`, `Project2@v1.1.6` | both | `ZeDTK.ReleaseLab.Project1` 4.0.0 | yes |
| B9 (baseline) | [47159147988](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47159147988) (publish-only) | none (`Project3@v1.0.0` by hand) | `ZeDTK.ReleaseLab.Project3` 1.0.0 | unchanged (Project3 → Project2 1.1.6) | yes; new ID accepted |
| B9 (fix) | [47159448417](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47159448417) | `Project3@v1.0.1` | `ZeDTK.ReleaseLab.Project3` 1.0.1 | n/a | yes |
| B10 (baseline) | [47159873503](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47159873503) (publish-only) | none (`Project4@v1.0.0` by hand) | `ZeDTK.ReleaseLab.Project4` 1.0.0 | n/a (Project4 → Project1 4.0.0, Project2 1.1.6) | yes |
| B10 (fix) | [47160162328](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47160162328) | `Project1@v4.0.1`, `Project2@v1.1.7`, `Project3@v1.0.2`, `Project4@v1.0.1` | all four | `ZeDTK.ReleaseLab.Project1` 4.0.1 | yes; Project4 bumped once |
| B10 (major) | [47160462973](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47160462973) | `Project1@v5.0.0`, `Project2@v1.1.8`, `Project3@v1.0.3`, `Project4@v1.0.2` | all four | `ZeDTK.ReleaseLab.Project1` 5.0.0 | yes |
| B11 (squash) | [47161138139](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47161138139) (PR #1) | `Project2@v1.1.9`, `Project3@v1.0.4`, `Project4@v1.0.3` | three | `ZeDTK.ReleaseLab.Project1` 5.0.0 | yes, patch |
| B11 (merge commit) | [47161588253](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47161588253) (PR #2) | `Project2@v1.2.0`, `Project3@v1.0.5`, `Project4@v1.0.4` | three | `ZeDTK.ReleaseLab.Project1` 5.0.0 | yes, minor |
| B12 (footer) | [47161990728](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47161990728) (PR #3) | `Project1@v6.0.0`, `Project2@v1.2.1`, `Project3@v1.0.6`, `Project4@v1.0.5` | all four | `ZeDTK.ReleaseLab.Project1` 6.0.0 | yes |
| B12 (default squash body) | [47162365706](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47162365706) (PR #4) | `Project1@v7.0.0`, `Project2@v1.2.2`, `Project3@v1.0.7`, `Project4@v1.0.6` | all four | `ZeDTK.ReleaseLab.Project1` 7.0.0 | observed: a `fix` PR gave a major |
| B12 (hyphen footer) | none (local dry run, PR #5) | none | none | n/a | yes, minor |
| B12 (`!` on a branch commit) | none (local dry run, PR #6) | none | none | n/a | yes, minor |
| B12 (squash title setting) | [47162984977](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47162984977) (PR #7) | `Project1@v7.1.0`, `Project2@v1.2.3`, `Project3@v1.0.8`, `Project4@v1.0.7` | all four | `ZeDTK.ReleaseLab.Project1` 7.1.0 | yes, minor |
| B13 (first fix) | [47163276499](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47163276499) | `Project1@v7.1.1`, `Project2@v1.2.4`, `Project3@v1.0.9`, `Project4@v1.0.8` | all four | `ZeDTK.ReleaseLab.Project1` 7.1.1 | yes |
| B13 (`Revert "…"`) | [47163588657](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47163588657) | none | none | n/a | yes, no release |
| B13 (second fix) | [47163790745](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47163790745) | `Project1@v7.1.2`, `Project2@v1.2.5`, `Project3@v1.0.10`, `Project4@v1.0.9` | all four | `ZeDTK.ReleaseLab.Project1` 7.1.2 | yes |
| B13 (`fix(Project1): revert`) | [47164081730](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47164081730) | `Project1@v7.1.3`, `Project2@v1.2.6`, `Project3@v1.0.11`, `Project4@v1.0.10` | all four | `ZeDTK.ReleaseLab.Project1` 7.1.3 | yes |
| B13 (fix and its revert) | none (local dry run, never pushed) | none | none | n/a | **no**: still a patch |
| B14 (new dependency) | [47164599934](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47164599934) | `Project1@v7.1.4`, `Project2@v1.3.0`, `Project3@v1.0.12`, `Project4@v1.0.11` | all four | `ZeDTK.ReleaseLab.Project1` 7.1.4 (and the new package) | observed: Project1 released too |
| B14 (bump) | [47164890781](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47164890781) | `Project1@v7.1.5`, `Project2@v1.3.1`, `Project3@v1.0.13`, `Project4@v1.0.12` | all four | `ZeDTK.ReleaseLab.Project1` 7.1.5 | observed: every package released |
| B15 (Dependabot PR) | [47166915114](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47166915114) (PR #8) | `Project1@v7.1.8`, `Project2@v1.3.4`, `Project3@v1.0.16`, `Project4@v1.0.15` | all four | `ZeDTK.ReleaseLab.Project1` 7.1.8 | yes; title `fix:` without scope |
| B15 (`chore(deps):`) | none (local dry run) | none | none | n/a | yes |
| B15 (tooling as `chore`) | none (PR #12, local dry run) | none | none | n/a | yes: counts only for `Project1.Tests`, nothing to release |
| B16 (failed run) | [47165419903](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47165419903) attempt 1 | `Project1@v7.1.6`, `Project2@v1.3.2`, `Project3@v1.0.14`, `Project4@v1.0.13` | none | n/a | yes |
| B16 (re-run) | [47165419903](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47165419903) attempt 2 | none | none (published later by [47165873888](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47165873888)) | n/a | yes: green, nothing published |
| B16 (failed run, after the fix) | [47166098080](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47166098080) attempt 1 | `Project1@v7.1.7`, `Project2@v1.3.3`, `Project3@v1.0.15`, `Project4@v1.0.14` | none | n/a | yes |
| B16 (re-run, after the fix) | [47166098080](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47166098080) attempt 2 | none | none | n/a | yes: failed with the retry command |
| B16 (retry) | [47166477930](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47166477930) (publish-only) | none | all four | `ZeDTK.ReleaseLab.Project1` 7.1.7 | yes |
| B17 (`main` moved) | [47167768873](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47167768873) (`wait-before-release=120`) | none | none | n/a | yes: atomic push rejected |
| B17 (new run) | [47168338638](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47168338638) | `Project1@v7.1.9`, `Project2@v1.3.5`, `Project3@v1.0.17`, `Project4@v1.0.16` | all four | `ZeDTK.ReleaseLab.Project1` 7.1.9 | yes |
| B18 (other workflow) | [47168958385](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47168958385) (`policy-check.yml`) | none | none | n/a | yes: HTTP 401, workflow mismatch |
| B18 (fork) | 48035171184 (in the first fork, since deleted: run no longer available) | none | none | n/a | yes: HTTP 401, no matching policy |
| B19 | [48036660013](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48036660013) (tag creation restricted), [48037064032](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48037064032) (without it) | first none (GH013), then `Project1@v8.2.3`, `Project2@v1.4.3`, `Project3@v1.1.3`, `Project4@v1.1.3` (immutable) | all four (second run) | `ZeDTK.ReleaseLab.Project1` 8.2.3 | observed: no bypass for `GITHUB_TOKEN`; release deletion not blocked |
| B19 (retry) | [48037478144](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48037478144) (publish-only) | none | none: all skipped as duplicates | n/a | yes |
| B20 (new method) | [47169452969](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47169452969) | `Project1@v7.2.0`, `Project2@v1.3.6`, `Project3@v1.0.18`, `Project4@v1.0.17` | all four, validated | `ZeDTK.ReleaseLab.Project1` 7.2.0 | yes |
| B20 (fix removal) | [47169766221](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47169766221) (retry [47170475517](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47170475517)) | `Project1@v7.2.1`, `Project2@v1.3.7`, `Project3@v1.0.19`, `Project4@v1.0.18`, deleted afterwards | none | n/a | yes, after NU1102 (baseline not indexed); retry failed with CP0002 |
| B20 (recovery) | [47170823230](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47170823230) | the four tags recreated | all four | `ZeDTK.ReleaseLab.Project1` 7.2.1 | yes (the patch branch) |
| B20 (major removal) | [47172245343](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47172245343) | `Project1@v8.0.0`, `Project2@v1.3.8`, `Project3@v1.0.20`, `Project4@v1.0.19` | all four | `ZeDTK.ReleaseLab.Project1` 8.0.0 | yes |
| B20 (pre-tag validation) | [47174422715](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47174422715) (after [47173328980](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47173328980) re-added `Greeter.Shout`) | none | none | n/a | yes: CP0002 before tagging |
| B21 | none (checks Project3 1.0.0 from [47159147988](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47159147988)) | none | none | n/a | yes; Project1 3.0.2 non-deterministic |
| B22 | [47175308857](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47175308857) | `Project1@v8.2.0`, `Project2@v1.4.0`, `Project3@v1.1.0`, `Project4@v1.1.0` | all four | `ZeDTK.ReleaseLab.Project1` 8.2.0 in `net10.0` and `net11.0` | yes |
| B23 | [47176437474](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47176437474) (attempt 2) | `Project1@v8.2.1`, `Project2@v1.4.1`, `Project3@v1.1.1`, `Project4@v1.1.1` | all four | `ZeDTK.ReleaseLab.Project1` 8.2.1 | yes |
| B24 (betas) | [47178690175](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47178690175) (`--ref feature/b24`) | `Project1@v8.3.0-beta-feature-b24.0` and the three dependents' `-beta-feature-b24.0` | all four | `ZeDTK.ReleaseLab.Project1` 8.3.0-beta-feature-b24.0 | yes |
| B25 (stable) | [47182510665](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47182510665) (approved; [47181070583](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47181070583) cancelled) | `Project1@v8.2.2`, `Project2@v1.4.2`, `Project3@v1.1.2`, `Project4@v1.1.2` | all four | `ZeDTK.ReleaseLab.Project1` 8.2.2 | yes: waited before any tag |
| B25 (beta) | [47180754780](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/47180754780) (`--ref lab/b25-beta`) | `Project1@v8.2.2-beta-lab-b25-beta.0` and the three dependents' `-beta-lab-b25-beta.0` | all four | `ZeDTK.ReleaseLab.Project1` 8.2.2-beta-lab-b25-beta.0 | yes: no wait |
| B26 (gap) | [48546146300](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48546146300) (`--ref lab/b26-gap`, login-only `release.yml`) | none | none | n/a | yes: key obtained from a branch, no approval |
| B26 (environment restricted) | none (API: `nuget-stable` limited to `main`) | none | none | n/a | superseded by decision; environment deleted |
| B26 (stable, no environment) | [48552799624](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48552799624) | `Project1@v8.2.4`, `Project2@v1.4.4`, `Project3@v1.1.4`, `Project4@v1.1.4` | all four | `ZeDTK.ReleaseLab.Project1` 8.2.4 | yes: no approval step |
| B26 (beta, any branch) | [48553756872](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48553756872) (`--ref fix/b26-beta`) | `Project1@v8.2.5-beta-fix-b26-beta.0` and the three dependents' `-beta-fix-b26-beta.0` | all four | `ZeDTK.ReleaseLab.Project1` 8.2.5-beta-fix-b26-beta.0 | yes; waited 90 s for the Project2 1.4.4 baseline |
| B26 (feed audit) | [48554345041](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48554345041) | none | none | n/a | yes: every feed version has its tag |
| B28 (dry run) | [48570257998](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48570257998) (`--ref ci/split-publish-job`) | none | none | n/a | yes: `publish` skipped, `release` without the token |
| B28 (beta, split jobs) | [48570631625](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48570631625) (`--ref fix/b28-beta`) | `Project1@v8.2.5-beta-fix-b28-beta.0` and the three dependents' `-beta-fix-b28-beta.0` | all four, by `publish` | `ZeDTK.ReleaseLab.Project1` 8.2.5-beta-fix-b28-beta.0 | yes: token only in `publish` |
| B28 (forced publish failure, re-run) | [48574467798](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48574467798) (attempt 1 failed in `publish`; attempt 2: `--failed`) | `Project1@v8.2.5-beta-fix-b28-beta.1` and the three dependents' `-beta-fix-b28-beta.1` | all four, by attempt 2 | `ZeDTK.ReleaseLab.Project1` 8.2.5-beta-fix-b28-beta.1 | yes: only `publish` re-ran, with attempt 1's artifact |
| B29 (unannounced package) | [48586157382](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48586157382) (`--ref fix/b29-beta`, `extra-package=true`) | `Project1@v8.2.5-beta-fix-b29-beta.0` and the three dependents' `-beta-fix-b29-beta.0` | none: `publish` failed at the check, before the login | n/a | yes |
| B29 (publish-only) | [48586647355](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48586647355) (`--ref fix/b29-beta`) | none | all four `-beta-fix-b29-beta.0` | `ZeDTK.ReleaseLab.Project1` 8.2.5-beta-fix-b29-beta.0 | yes: check passed |
| B30 (dry run, policy on) | [48752411836](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48752411836) | none | none | n/a | yes: pinned allowed actions run |
| B30 (unpinned action) | [48752654082](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48752654082) (`push` to `tmp/b30-policy`) | none | none | n/a | yes: startup failure |
| B30 (action not allowed) | [48752651759](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48752651759) (`push` to `tmp/b30-policy`) | none | none | n/a | yes: startup failure |
| B30 (Dependabot) | [48754889945](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48754889945) | none | none | n/a | yes: still runs |
| B31 (symbols missing, dry run) | [48791115966](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48791115966) (`--ref fix/b31-snupkg`, `drop-snupkg=true`) | none | none | n/a | yes: failed before `nx release` |
| B31 (dry run) | [48791309183](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48791309183) (`--ref fix/b31-snupkg`) | none | none | n/a | yes: validation passed |
| B32 (dry run, read permissions) | [48804495274](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48804495274) | none | none | n/a | yes |
| B32 (unpinned action in `pr.yml`) | [48804779411](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48804779411) (PR #41) | none | none | n/a | yes: startup failure, PR blocked |
| B32 (beta, download-artifact v8) | [48819559176](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48819559176) (`--ref fix/b32-download-v8`) | `Project1@v8.2.5-beta-fix-b32-download-v8.0` and the three dependents' `-beta-fix-b32-download-v8.0` | all four | `ZeDTK.ReleaseLab.Project1` 8.2.5-beta-fix-b32-download-v8.0 | yes |
| B32 (stable from `main`) | [48832338799](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48832338799) | `Project1@v8.2.5`, `Project2@v1.4.5`, `Project3@v1.1.5`, `Project4@v1.1.5` | all four | `ZeDTK.ReleaseLab.Project1` 8.2.5 | yes: first `main` run of B29 and B31, with v8 |
| B33 (Dependabot NuGet bump, `chore:`) | [48847766456](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48847766456) (PR check, #45) | none | none | n/a | yes: no release, no scope warning |
| B33 (retitled `fix(Project2):`) | [48848005123](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/48848005123) (PR check, #45) | none | none | n/a | no: all four would get a patch, Project1 included |
| B34 (PR adding Project5, before the fix) | [49364049725](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49364049725) (PR check, #57) | none | none | n/a | as feared: failed on the missing tag, PR blocked |
| B34 (the fix's own PR) | [49366953915](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49366953915) (PR check, #58) | none | none | n/a | yes: no new package |
| B34 (PR adding Project5, after the fix) | [49367996923](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49367996923) (PR check, #57) | none (local tag only) | none | n/a | yes: Project5 1.0.0, unchanged |
| B34 (dry run, no baseline tag) | [49498464395](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49498464395) | none | none | n/a | yes: failed naming the baseline tag |
| B34 (baseline) | [49498636376](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49498636376) (publish-only) | none (`Project5@v1.0.0` by hand) | `ZeDTK.ReleaseLab.Project5` 1.0.0 | unchanged (Project5 → Project1 8.2.5) | yes |
| B34 (`fix(Project5):` PR) | [49498925942](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49498925942) (PR check, #59) | none | none | n/a | yes: Project5 1.0.1 only |
| B34 (dry run) | [49499406843](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49499406843) | none | none | n/a | yes: validated against 1.0.0 |
| B34 (release) | [49499853682](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49499853682) | `Project5@v1.0.1` | `ZeDTK.ReleaseLab.Project5` 1.0.1 | unchanged | yes: only Project5 |
| B35 (lint step's own PR) | [49541911566](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49541911566) (PR check, #62) | none | none | n/a | yes: lint passed in about 1 s |
| B35 (lint errors in `release.yml`) | [49541988021](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49541988021) (PR check, #63) | none | none | n/a | yes: failed at the lint step, two annotations, PR blocked |
| B35 (wrong SHA256) | [49542263081](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49542263081) (PR check, #63) | none | none | n/a | yes: failed before actionlint ran |
| B36 (the fork workflow's own PR) | [49545234913](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49545234913) (PR check, #64) | none | none | n/a | yes: linted and passed |
| B36 (upstream policy, `fork-snapshot.yml`) | [49574183723](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49574183723) (`push` to `tmp/b36-policy-refusal`) | none | none | n/a | yes: HTTP 401, workflow mismatch |
| B36 (fork, no variables) | [49573942525](https://github.com/GuyLescalier/dotnet-monorepo-release-lab/actions/runs/49573942525) (in the fork) | none | none | n/a | yes: failed at the guard, before the checkout |
| B36 (fork dry run) | [49574945275](https://github.com/GuyLescalier/dotnet-monorepo-release-lab/actions/runs/49574945275) (in the fork) | none | none | n/a | yes: check passed, nothing pushed |
| B36 (fork snapshot) | [49575523585](https://github.com/GuyLescalier/dotnet-monorepo-release-lab/actions/runs/49575523585) (in the fork) | none | the five `GuyLescalier.ReleaseLab.*` `-fork-guylescalier.3` | `GuyLescalier.ReleaseLab.Project1` 8.2.5-fork-guylescalier.3 | yes |
| B36 (upstream dispatch) | [49582375104](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49582375104) | none | none | n/a | yes: both jobs skipped by the guard |
| B36 (fork key, upstream ID) | [49587732400](https://github.com/GuyLescalier/dotnet-monorepo-release-lab/actions/runs/49587732400) (`push` to the fork's `tmp/b36-scope-test`) | none | none: `ZeDTK.ReleaseLab.Project1 99.0.0-scopetest` refused, 403 | n/a | yes: the glob limits the key |
| B37 (`CODEOWNERS`) | [49817527370](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49817527370) (PR check, #74) | none | none | n/a | yes: `errors: []` |
| B37 (owned path, its author the only code owner) | [49818274853](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49818274853) (PR check, #77) | none | none | n/a | no: CLEAN, code owner review waived |
| B37 (Dependabot PR on an owned file) | [49832285659](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49832285659) (PR check, #80) | none | none | n/a | yes: BLOCKED, code owner requested |
| B37 (team as required reviewers) | [49836655126](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49836655126) (PR check, #77) | none | none | n/a | yes: BLOCKED, team requested |
| B37 (bypass merge) | none (rule suite 5873021576, #75) | none | none | n/a | yes: `bypass` recorded |
| B37 (approval) | [49839852854](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49839852854) (PR check, #80) | none | none | n/a | yes: approval counted, merged without a bypass |
| B37 (owned path without `CODEOWNERS`) | [50356749714](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50356749714) (PR check, #115) | none | none | n/a | yes: BLOCKED, only `release-maintainers` requested |
| B38 (cooldown and npm entry) | [49849891541](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49849891541) (PR check, #85) | none | none | n/a | yes: linted, team requested |
| B38 (update jobs after the merge) | [49850679628](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49850679628) (`npm_and_yarn in /.`, one of five) | none | none | n/a | yes: all five succeeded |
| B38 (cooldown on TUnit) | [49850675402](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49850675402) (`nuget in /packages/project1/test`) | none | none | n/a | yes: every version younger than 7 days skipped |
| B38 (before the cooldown) | [49831553335](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49831553335) (`nuget in /packages/project1/test`) | none | none | n/a | no: TUnit 1.95.0 proposed 3 hours after its release |
| B38 (grouped nx bump) | [49850897175](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/49850897175) (PR check, #86) | none | none | n/a | yes: one PR, nothing to release, team requested |
| B39 (lock files, release dry run) | [50015490967](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50015490967) (`--ref chore/b39-lock-files`) | none | none | n/a | yes: every restore locked |
| B39 (fork snapshot, unlocked) | [50015523893](https://github.com/GuyLescalier/dotnet-monorepo-release-lab/actions/runs/50015523893) (in the fork, dry run) | none | none | n/a | yes: built and packed, nothing published |
| B39 (TUnit PR rerun, stale merge ref) | [50024491875](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50024491875) (PR check, #79) | none | none | n/a | no: passed on `main` from before #89 |
| B39 (root version without lock files) | [50025610839](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50025610839) (PR check, #90) | none | none | n/a | yes: NU1004 |
| B39 (#79's change on today's `main`) | [50025639661](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50025639661) (PR check, #91) | none | none | n/a | yes: NU1004 for `Project1.Tests` |
| B39 (Dependabot, locked) | [50055965170](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50055965170) (`nuget in /.`) | none | none | n/a | no: NU1004 in its own restore, no PR |
| B39 (Dependabot PR, transitive lock files missed) | [50062865443](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50062865443) (PR check, #94) | none | none | n/a | no: NU1004 for Project3 and Project4 |
| B39 (after the manual commit) | [50064222917](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50064222917) (PR check, #94) | none | none | n/a | yes |
| B39 (revert) | [50070286404](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50070286404) (PR check, #95) | none | none | n/a | yes: nothing to release |
| B40 (security job, npm, after turning alerts on) | [50088405216](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50088405216) (`npm_and_yarn in /. for minimatch`) | none | none | n/a | yes: `security_update_not_possible`, nx pins minimatch |
| B40 (automatic dependency submission) | [50092170174](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50092170174) | none | none | n/a | yes: central versions in the graph, SDK 11; `setup-dotnet@v6` by tag, `Contents: write` |
| B40 (limit 0 on the `/` entry) | [50088557154](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50088557154) (PR check, #99) | none | none | unchanged | yes; then no `nuget in /.` job at all |
| B40 (Cose 11.0.0, `PrivateAssets="All"`) | [50097797675](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50097797675) (PR check, #100) | none | none | unchanged | yes: nothing to release, NU1903 warnings |
| B40 (security job, NuGet) | [50099495485](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50099495485) (`nuget in /packages/project2/src`) | none | none | n/a | no: PR #101 3 min after the merge, but no entry applied, untyped title |
| B40 (transitive security PR) | [50100126026](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50100126026) (PR check, #102) | none | none | would add `System.Formats.Cbor` 11.0.1 | no: direct `PackageReference` in a published package; closed by Dependabot |
| B40 (NuGet Audit, vulnerable `main`) | [50100811168](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50100811168) (PR check, #103) | none | none | n/a | yes: NU1903 as errors |
| B40 (security PR merged) | [50103653679](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50103653679) (PR check, #101) | none | none | unchanged | yes: alerts fixed 59 s after the merge |
| B40 (NuGet Audit, fixed `main`) | [50104317865](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50104317865) (PR check, #103) | none | none | n/a | yes |
| B40 (`pr.yml` on demand) | [50105201374](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50105201374) (`workflow_dispatch`, `main`) | none | none | n/a | yes: PR-only steps skipped |
| B40 (cleanup) | [50105611696](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50105611696) (PR check, #104) | none | none | unchanged | yes: nothing to release |
| B41 (versions in the `.csproj`) | [50484162302](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50484162302) (PR check, #118) | none | none | unchanged: identical `.nuspec` apart from the commit | yes: nothing to release |
| B41 (`fix: bump … in Project2`) | [50484609498](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50484609498) (PR check, #119, closed) | none | none | n/a | yes: patch for Project2, Project3, Project4 only |
| B41 (two versions in one project) | [50484686716](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50484686716) (PR check, #120, closed) | none | none | n/a | yes: the check fails |
| B41 (plain `PackageReference` in `Directory.Build.props`) | [50484713615](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50484713615) (PR check, #122, closed) | none | none | n/a | yes: the check fails |
| B41 (TUnit PR) | [50484707070](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50484707070) (PR check, #121) | none | none | unchanged | yes: edits `Directory.Build.props`, nothing to release |
| B41 (version job, `/` entry) | [50496659016](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50496659016) (`nuget in /.`) | none | none | n/a | yes: only the `roslynator` and `tunit` groups analysed |
| B41 (security job, Cbor in two projects) | [50496714251](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50496714251) (`nuget in /packages/project2/src`) | none | none | unchanged | no: one job, one PR (#127), for one project |
| B41 (#127, strict check) | [50496913267](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50496913267) (PR check) | none | none | n/a | as designed: fails on Project2 9.0.24 and Project5 9.0.23 |
| B41 (#127, relaxed check) | [50501752267](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50501752267) (PR check) | none | none | n/a | yes: passes, nothing to release |
| B41 (security job, WinHttpHandler in three projects) | `nuget in /packages/project2/src for System.Net.Http.WinHttpHandler`, Update #1803039704, 16:44:57 | none | none | unchanged | no: one job, one PR (#131), for one project, in 60 minutes |
| B41 (strict audit, manual, submission off) | [50528490029](https://github.com/zedtk/dotnet-monorepo-release-lab/actions/runs/50528490029) (`workflow_dispatch`, `main`) | none | none | n/a | yes: NU1902 for the direct, transitive and tool packages; the graph showed only the direct one |
