# 4. Dependency cascade

When a package is released, the packages that depend on it are released too, and their `.nuspec` declares the new version of the dependency.

## How it works

-   **Who is released.** Nx finds dependents from the project graph, built from the `ProjectReference` items, so packages must reference each other with `ProjectReference`, not `PackageReference`. With `release.version.updateDependents` at its default, `always`, a dependent is released whenever one of its dependencies is, even if its own code did not change. This is transitive: a dependent of a dependent is released too.
-   **Bump size.** A dependent gets **one** bump, the highest of its reasons, even when it is reached through several paths (Project4 depends on Project1 directly and through Project2). Those reasons are "a dependency was bumped" (a patch), plus the commits that affect it. A commit in Project1 also affects Project2, so the commit scope matters:

    | Commit in Project1 only | Project1 | Project2                         |
    | ----------------------- | -------- | -------------------------------- |
    | `feat!:` (no scope)     | major    | **major**: same type as Project1 |
    | `feat(Project1)!:`      | major    | **patch**: the cascade only      |

-   **Declared version.** `dotnet pack` turns each `ProjectReference` into a dependency on the referenced project's version (`>=`), which `Directory.Build.props` reads from `LAB_VERSION_<Project>`. The workflow sets it for every package, released or not ([behavior 1](01-independent-versions.md)). **Never pass `-p:Version` to `dotnet build` or `dotnet pack`:** it is a global property, so it flows into referenced projects, and the dependent would declare a dependency on its own version, which may not exist.

## Choices

-   **The bump of dependents, per commit.** Without a scope, Nx counts the commit fully for every project it affects, so dependents follow the dependency's bump type. That is the more conservative choice: with the scope, Project2 1.1.2 is a patch that requires Project1 2.0.0, so a consumer that also references Project1 1.x directly moves to a new major version.
-   **Whether dependents are released at all.** To stop releasing them, set `release.version.updateDependents` to `never`; their next release then picks up the new dependency version.

**[Proven here](../../release-lab-demo-plan.md#evidence-log)** (B2, B3, B10): a `fix:` in Project1 released it and every dependent, transitive and diamond ones included, each once with a patch and each `.nuspec` declaring the new versions, and a consumer of Project2 1.1.1 restored Project1 1.0.1 from the feed.
