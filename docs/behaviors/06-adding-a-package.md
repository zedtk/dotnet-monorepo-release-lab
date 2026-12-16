# 6. Adding a package

## In short

A new package joins the releases through a pull request, then a baseline: a release tag pushed by hand, and its published package. The workflow needs no change. The steps are in [CONTRIBUTING](../../CONTRIBUTING.md#adding-a-package).

## How it works

-   **Nx finds the new package.** `@nx/dotnet` turns the new `.csproj` into an Nx project, and `release.projects` (`packages/**`) includes it.
-   **The workflow finds the new package.** The version step reads the projects from the release tags reachable from the commit. The pack step finds the `.csproj` by name, with `git ls-files "packages/**/<Project>.csproj"`.
-   **`nx release` fails for every project when one release project has no tag**, even when `--projects` excludes that project: `No git tags matching pattern "{projectName}@v{version}" for project "Project5"`. Nx resolves the current version of every project in the release group.
-   So a PR adding a package could not pass the required check. And the baseline tag cannot exist before the merge commit does.
-   **The PR check tags new packages locally.** `versions.js new-projects --tag` lists the release projects with no tag reachable from the commit.
-   The script tags each one `<Project>@v1.0.0` on the first commit that touches its folder, which is where the baseline tag goes after the merge. It never pushes these tags.
-   The check then computes the new package at 1.0.0 with no change, and its summary gives the baseline commands. A checkout with no release tag at all fails the check instead: such a checkout must never look like "no changes".
-   **The Release workflow names the missing tag.** Until the baseline tag is pushed, "Check that every package has a baseline tag" fails each run before the build. The step gives the tag and the commit, instead of Nx's generic error.
-   Publish-only runs skip that check, so the baseline can still be published.
-   **After the baseline tag is pushed**, the package has nothing to release until a commit changes it. Its first release is validated against the published baseline.
-   **The policy covers new IDs that match its glob.** The first push of `ZeDTK.ReleaseLab.Project3` was accepted.

## Choices

-   **Give the policy a glob on the package ID prefix**, with "Push new packages and package versions". A new package then needs no policy change ([Repository settings](../adopting.md#repository-settings)).
-   **Not chosen: Nx's disk fallback**, `release.version.fallbackCurrentVersionResolver: "disk"`, with version actions returning 1.0.0. The disk fallback needs no workflow change. But Nx then counts the commit that adds the package, since Nx starts from that commit's parent.
-   So `feat(Project5): add Project5` would publish 1.1.0 at the merge, with no baseline. And Nx would no longer fail on a project whose tags are missing.

## Proven here

B9, B10, B34 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): Project3 and Project4 joined with a baseline each, and Project5 joined through a PR whose check passed once the check tagged new packages locally. Project5's next `fix` released only 1.0.1, validated against 1.0.0.
