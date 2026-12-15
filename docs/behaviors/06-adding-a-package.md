# 6. Adding a package

A new package joins the releases through a pull request, then a baseline tag and a published baseline package. The steps are in [CONTRIBUTING](../../CONTRIBUTING.md#adding-a-package).

## How it works

-   `@nx/dotnet` turns the new `.csproj` into an Nx project, and `release.projects` (`packages/**`) includes it.
-   The version step reads the projects from the tags reachable from the commit, and the pack step finds the `.csproj` by name (`git ls-files "packages/**/<Project>.csproj"`).
-   **`nx release` fails on a release project with no tag**, for every project (`No git tags matching pattern "{projectName}@v{version}" for project "Project5"`), even with `--projects` excluding it: Nx resolves the current version of every project of the release group. So the pull request adding a package could not pass the required check, and the baseline tag cannot exist before the merge commit does.
-   **The pull request check tags new packages locally.** `versions.js new-projects --tag` lists the release projects with no tag reachable from the commit, and tags each one `<Project>@v1.0.0`, never pushed, on the first commit that touched its folder: where its real baseline tag goes after the merge. The check then computes it at 1.0.0 with no change, and its summary gives the baseline commands. If the checkout has no release tag at all, it fails instead: a checkout without tags must never look like "no changes".
-   **The Release workflow names the missing tag.** Until the baseline tag is pushed, "Check that every package has a baseline tag" fails each run before the build, with the tag and the commit to push, instead of Nx's generic error. Publish-only runs skip it, so the baseline can still be published.
-   After the tag, the new project has nothing to release until a commit changes it; its first release is validated against the published baseline.
-   The trusted publishing policy covers new package IDs that match its glob: the first push of `ZeDTK.ReleaseLab.Project3` was accepted.

## Choices

-   **The policy's glob.** Give the trusted publishing policy a glob on the package ID prefix, with the scope "Push new packages and package versions", so that a new package needs no policy change ([Repository settings](../adopting.md#repository-settings)).
-   **Not chosen: Nx's disk fallback** (`release.version.fallbackCurrentVersionResolver: "disk"`, with version actions returning 1.0.0). It needs no workflow change, but Nx counts the commit that adds the package (it starts from that commit's parent), so `feat(Project5): add Project5` would publish 1.1.0 at the merge, with no baseline, and Nx would no longer fail on a project whose tags are missing.

**[Proven here](../../release-lab-demo-plan.md#evidence-log)** (B9, B10, B34): Project3 and Project4 joined with a baseline tag and a publish-only run each, before the pull request check existed; Project5 joined through a pull request, whose check failed on the missing tag until the check learned to tag new packages locally, then passed, and its later `fix(Project5):` released only Project5 1.0.1, validated against the published 1.0.0.
