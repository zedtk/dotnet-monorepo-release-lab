# 6. Adding a package

A new package joins the releases with a baseline tag and a published baseline package, without any change to the workflow. The steps are in [CONTRIBUTING](../../CONTRIBUTING.md#adding-a-package).

## How it works

-   `@nx/dotnet` turns the new `.csproj` into an Nx project, and `release.projects` (`packages/**`) includes it.
-   The version step reads the projects from the tags reachable from the commit, and the pack step finds the `.csproj` by name (`git ls-files "packages/**/<Project>.csproj"`).
-   Before its baseline tag exists, `nx release` fails for every project, with `No git tags matching pattern "{projectName}@v{version}" for project "Project3"`. After the tag, the new project has nothing to release until a commit changes it.
-   The trusted publishing policy covers new package IDs that match its glob: the first push of `ZeDTK.ReleaseLab.Project3` was accepted.

## Choices

-   **The policy's glob.** Give the trusted publishing policy a glob on the package ID prefix, with the scope "Push new packages and package versions", so that a new package needs no policy change ([Repository settings](../adopting.md#repository-settings)).

**[Proven here](../../release-lab-demo-plan.md#evidence-log)** (B9, B10): Project3 and Project4 joined the releases with a baseline tag and a publish-only run each, with no change to the workflow, `nx.json` or the policy, after the dry run had failed on the missing tag.
