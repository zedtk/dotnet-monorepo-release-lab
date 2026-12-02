# Tasks: set up the lab repo for release-pipeline tests (tasks 4 to 12)

## Context

-   **Repository:** `zedtk/dotnet-monorepo-release-lab`. Tasks 1 to 3 are done:
    1. Preflight: `gh` token scopes checked, repo name confirmed free.
    2. The repo was created in `zedtk`, empty, and GitHub Actions was **disabled** on it before the first push (it still is).
    3. A full-history copy of the starting code was pushed to `main`; the copy's original remote was then removed.
-   **Working tree:** the root `README.md` already holds the new lab text, and two plan files sit at the root: this file (`copilot-tasks-release-lab.md`) and `release-lab-demo-plan.md`. All three are committed in task 8, not before.
-   **Purpose:** a lab for automated, independent semantic versioning and NuGet publishing of several .NET packages in one repository (Nx release + Conventional Commits, versions read from git tags, no version files).
-   **What the lab is not:** a clone of the repository it was copied from. Anything the release lab does not need is **removed**, not disabled.
-   **Goal of these tasks:** set up the lab only. Making the release pipeline work and running the experiments come later and are out of scope here.
-   Use git, the `gh` CLI (already authenticated as me) and the .NET SDK pinned by `global.json`. Use the GitHub MCP server only where `gh` cannot do something.

## Ground rules

1. Work only in `zedtk/dotnet-monorepo-release-lab`. Do not touch any other repository of the `zedtk` organization, in particular `zedtk/seedwork-dotnet`.
2. Never publish anything to nuget.org, and do not run the Release workflow.
3. Never create, read or print secret values. If a secret is needed, give me the command and I will run it myself.
4. Do not change organization-wide settings of `zedtk` without asking me first: they also apply to the real repositories. Repository-level settings of the lab repo are fine.
5. If a step fails because of permissions or an org policy, stop that step, tell me the exact error and continue with the steps that do not depend on it.
6. Use Conventional Commits messages with the types given below (`chore:`, `docs:`, `ci:`). No `feat:` or `fix:` commits in these tasks.
7. Stage only the files each task changes (`git add <paths>` or `git rm`), never `git add -A` or `git commit -a`, so each commit holds exactly its task.
8. Do not fix anything beyond what is listed here (see "Out of scope").

## Tasks

### 4. Check that the repository is public

The repo should already be public. Only check it; if it is not, run `gh repo edit zedtk/dotnet-monorepo-release-lab --visibility public --accept-visibility-change-consequences`, and report the error if the org policy forbids it.

**Done when:** `gh repo view zedtk/dotnet-monorepo-release-lab --json visibility` returns `PUBLIC`.

### 5. Remove everything the lab does not need

**Delete these files and folders:**

| What                                                                                      | Why it goes                                                                                                         |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `.github/workflows/ci.yml` and the whole `.github/actions/` folder                        | CI, Sonar, Snyk, CodeQL, coverage and PR comments are not part of the lab; `release.yml` uses none of these actions |
| `tools/` (the custom Nx publish plugin)                                                   | Packages are pushed by `release.yml` steps; a second publishing path is not wanted                                  |
| `eslint.config.mjs`, `jest.config.ts`, `jest.preset.js`, `.prettierrc`, `.prettierignore` | JS tooling that only served the plugin                                                                              |
| `.vscode/`, `.mcp.json`, `AGENTS.md`, `CLAUDE.md`                                         | Editor and assistant setup copied from the source                                                                   |
| `old/`, `.nuget/`, `TODO.md`                                                              | Leftovers from the source                                                                                           |

**Edit these files:**

-   **`nx.json`:**
    -   Remove `nxCloudId` (no Nx Cloud in the lab).
    -   Remove `@zedtk/nx-dotnet-nuget-publish` from `plugins`.
    -   Remove the `publish`, `@nx/js:tsc`, `@nx/eslint:lint` and `@nx/jest:jest` entries from `targetDefaults` (nothing publishes through Nx in the lab).
    -   Remove the ESLint, Jest and TypeScript patterns from the `production` named input.
    -   Keep the `release` section, the `@nx/dotnet` plugin, and the `build`, `test` and `pack` target defaults.
-   **`tsconfig.base.json`:** delete it if nothing else references it once `tools/` is gone; otherwise remove the `@zedtk/nx-dotnet-nuget-publish` path.
-   **`package.json`:**
    -   `name` → `@zedtk/dotnet-monorepo-release-lab`.
    -   Keep only these devDependencies: `nx`, `@nx/dotnet` and `@nx/js`, all on the same exact version as `nx`. `@nx/js` stays because Nx release loads its default version actions from it.
    -   Remove the `dependencies` block and the `workspaces` field.
    -   Keep only the scripts `build`, `test`, and `release:dry-run` = `nx release --skip-publish --dry-run`.
    -   Regenerate `package-lock.json` with `npm install`.
-   **`.github/workflows/release.yml`:** remove `NX_CLOUD_ACCESS_TOKEN` from `env`.
-   **`nuget.config`:** add `<clear />` and keep only the nuget.org source (the `local` source points to a folder that does not exist).
-   **`.gitignore`:**
    -   Remove the two assistant lines `.cursor/rules/nx-rules.mdc` and `.github/instructions/nx.instructions.md`.
    -   Remove the `!.vscode/...` exception lines (the `.vscode/` folder is deleted); keep `.vscode/*` so local editor settings stay ignored.
    -   Keep `.nx/cache` and `.nx/workspace-data` (local Nx cache).
    -   Keep the local lines already in my working copy: `.nx/polygraph`, `.claude/worktrees` and `.claude/settings.local.json`.

**Commit:** `chore: remove tooling the lab does not need`.

**Done when:**

-   `npm ci` succeeds.
-   `npx nx show projects` lists the .NET projects and nothing from `tools/`.
-   `npm run release:dry-run` (that is, `nx release --skip-publish --dry-run`) gets past configuration and plugin loading. It is expected to stop with `No git tags matching pattern "{projectName}@v{version}"`, because no tag exists yet; report the message. Do not use the `nx release version` subcommand: it refuses the `release.git` section of `nx.json`.
-   `git grep -n -i -E "nxCloud|NX_CLOUD|nx-dotnet-nuget-publish" -- . ':!copilot-tasks-release-lab.md' ':!release-lab-demo-plan.md'` returns nothing.

### 6. Replace the old projects with new placeholder projects

Delete the existing libraries and create minimal ones. Their code only has to compile; what matters is the project structure.

**Remove**

-   `packages/core/` and `packages/domain/` (with `git rm -r`).
-   Their entries in `SeedworkDotnet.sln`. Then rename the solution to `DotnetMonorepoReleaseLab.sln` and update the two references to it in `.github/workflows/release.yml`.

**Create `packages/project1/src/Project1.csproj`** (class library, target framework inherited from `Directory.Build.props`):

-   `<IsPackable>true</IsPackable>`
-   `<PackageId>ZeDTK.ReleaseLab.Project1</PackageId>`
-   `<Title>Release lab Project1</Title>`
-   `<Description>Placeholder package for release-pipeline tests. Not a real library.</Description>`
-   `<PackageTags>release-lab;placeholder</PackageTags>`
-   One public class `Project1.Greeter` with a method `string Greet(string name)`, with an XML doc comment.
-   A `README.md` next to the `.csproj`: title + "Placeholder package for release-pipeline tests in zedtk/dotnet-monorepo-release-lab. Not a real library." `Directory.Build.props` packs this file into every packable project, so the pack fails without it.

**Create `packages/project1/test/Project1.Tests.csproj`** (TUnit, like the test project you just removed):

-   `<IsPackable>false</IsPackable>` and `<IsTestProject>true</IsTestProject>`; the TUnit packages come from `Directory.Build.props`.
-   A `ProjectReference` to `Project1.csproj` and one test of `Greet`.
-   A `project.json` copied from the removed `packages/core/test/project.json`, with `name` set to `Project1.Tests` and `cwd` set to `packages/project1/test`.
-   This test project stays on purpose: it depends on Project1, so it shows that test projects are excluded from releases (`!**/*.Tests` in `nx.json`).

**Then**

-   Add both projects to the solution.
-   In `Directory.Build.props`, set `PackageProjectUrl` and `RepositoryUrl` to `https://github.com/zedtk/dotnet-monorepo-release-lab`, and `Copyright` to the fixed text `Copyright © Ze Dev ToolKit (ZeDTK)` (no `DateTime.Now`). Keep `Authors` and `Company`.
-   Leave `LICENSE` unchanged.
-   Commit: `chore: replace the copied libraries with placeholder Project1`.

**Done when:**

-   `git grep -n -i "seedwork" -- . ':!copilot-tasks-release-lab.md' ':!release-lab-demo-plan.md'` returns nothing.
-   `dotnet build -c Release` and `dotnet test -c Release` pass.
-   `npx nx show projects` lists the .NET projects. Report the exact names it shows, because the release tags will be built from them (`{projectName}@v{version}`).
-   `npm run release:dry-run` still stops at the first project without a tag: its "no matching git tag" error names one of the new projects (`Project1` or `Project2`, as Nx names them) and no `Seedwork.*` project.

### 7. Create Project2, depending on Project1

**Create `packages/project2/src/Project2.csproj`**, same pattern as Project1:

-   `<PackageId>ZeDTK.ReleaseLab.Project2</PackageId>`, `<Title>Release lab Project2</Title>`, the same description and tags, and its own `README.md`.
-   A `ProjectReference` to `../../project1/src/Project1.csproj`.
-   One public class `Project2.Welcome` whose method `string Message(string name)` calls `Project1.Greeter`, so the dependency is real in the code too.
-   No test project for Project2.

**Then**

-   Add it to the solution and build.
-   Commit: `chore: add Project2 depending on Project1`.

**Done when:**

-   The build passes.
-   `npx nx graph --file=graph.json` shows a dependency from the Project2 project to the Project1 project. Report the relevant lines, then delete `graph.json` without committing it.
-   `dotnet pack packages/project2/src/Project2.csproj -c Release -o tmp/lab-pack` produces a `.nupkg` whose `.nuspec` lists `ZeDTK.ReleaseLab.Project1` as a dependency. Report the `<dependencies>` block. The version numbers do not matter yet. `tmp/` is already ignored by `.gitignore`.

### 8. Commit the lab documentation

-   The root `README.md` in the working tree already holds the lab text. Do not change it, except to adjust the project names in it if the Nx names reported in task 6 differ from `Project1` and `Project2`.
-   Commit `README.md`, `copilot-tasks-release-lab.md` and `release-lab-demo-plan.md` together: `docs: describe the release lab and its plans`.

**Done when:** `git status --short` shows none of these three files, and `git show --stat HEAD` lists exactly them.

### 9. Point the Release workflow at the NuGet test gallery

-   In `.github/workflows/release.yml`, set `NUGET_SOURCE: https://apiint.nugettest.org/v3/index.json`, hard-coded, with a comment saying the lab only ever publishes to the NuGet test gallery.
-   Validate the file with `actionlint` (install it if missing). There must be zero findings.
-   Commit: `ci: publish to the NuGet test gallery`.
-   Push all commits from tasks 5 to 9 to `origin main`.

**Done when:** actionlint is clean, the five commits are on `origin/main`, and `git grep -n "api.nuget.org" -- .github/` returns nothing.

### 10. Re-enable GitHub Actions

-   Re-enable GitHub Actions on the repo (`PUT repos/zedtk/dotnet-monorepo-release-lab/actions/permissions` with `enabled=true`, all actions allowed).
-   Check that the repo's workflow permissions let `release.yml` get `contents: write`. Report the value; if the org caps it to read-only, tell me and do not change the org setting.

**Done when:** `gh workflow list --all --repo zedtk/dotnet-monorepo-release-lab` shows `Release` as `active`; any other workflow still listed (GitHub registered `CI` when the copy was pushed) points to a file that no longer exists in the repo, which you report; and `gh run list` shows no run.

### 11. Check that immutable releases are off

This was checked on 2026-12-01: the repo returned `{"enabled":false,"enforced_by_owner":false}` and the org `{"enforced_repositories":"none"}`. Check again; act only if something changed.

-   Check the repo setting: `GET repos/zedtk/dotnet-monorepo-release-lab/immutable-releases`. A 404 or `enabled: false` means off.
-   If it is on, disable it with `DELETE repos/zedtk/dotnet-monorepo-release-lab/immutable-releases`, then check again.
-   Read the org policy: `GET orgs/zedtk/settings/immutable-releases`. This may need the `admin:org` scope; if it does, say so. If the policy enforces immutable releases on all repositories, or on a selection that includes the lab repo, **do not change it**: report it to me.

**Done when:** the repo-level status reads off, and you have reported the org policy (or why it could not be read).

### 12. Final report, and the NuGet API key (I set it)

Do not create the secret. In your final reply, give me the exact command to run myself:
`gh secret set NUGET_API_KEY --repo zedtk/dotnet-monorepo-release-lab`
(the value is an API key from my int.nugettest.org account with the **Push new packages and package versions** scope, limited to the glob `ZeDTK.ReleaseLab.*`; neither package exists on the test feed yet, so the first push creates them).

Then reply with a table: task, status (done / blocked / skipped), and the evidence (command and the relevant line of its output). Add:

-   the Nx project names (task 6)
-   the `<dependencies>` block (task 7)
-   the error message from `npm run release:dry-run` (tasks 5 and 6)
-   the list of anything I need to do manually

## Out of scope (do NOT do these now)

-   Any change to how versions are computed or passed to the build: per-project versions, removing `-p:Version`, packing only released projects.
-   Fixing `release.yml` (build configuration, SDK version, git identity, tag push) or `nx.json` (`defaultBase`).
-   Creating release tags, GitHub releases or packages on any feed.
-   Running the Release workflow, even in dry-run mode.
