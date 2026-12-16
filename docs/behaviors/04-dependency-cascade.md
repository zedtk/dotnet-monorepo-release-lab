# 4. Dependency cascade

## In short

When a package is released, the packages that depend on it are released too. Their `.nuspec` declares the dependency's new version. Each dependent gets one bump.

## How it works

-   **Who is released.** Nx finds dependents from the project graph, built from the `ProjectReference` items. So packages must reference each other with `ProjectReference`, not `PackageReference`.
-   **Dependents are always released.** With `release.version.updateDependents` at its default, `always`, a dependent is released whenever a dependency is, even if its own code did not change. This is transitive.
-   **One bump per dependent**, the highest of its reasons, even when it is reached through several paths. Project4 depends on Project1 directly and through Project2.
-   **Its reasons** are "a dependency was bumped", a patch, plus the commits that affect it. A commit in Project1 also affects Project2, so the scope matters:

    | Commit in Project1 only | Project1 | Project2 |
    | --- | --- | --- |
    | `feat!:` (no scope) | major | **major**: same type as Project1 |
    | `feat(Project1)!:` | major | **patch**: the cascade only |

-   **Declared version.** `dotnet pack` turns each `ProjectReference` into a `>=` dependency on the referenced project's version. `Directory.Build.props` reads that version from `LAB_VERSION_<Project>`, which the workflow sets for every package ([behavior 1](01-independent-versions.md)).
-   **Never pass `-p:Version` to `dotnet build` or `dotnet pack`.** It is a global property, so it flows into referenced projects. The dependent would then declare a dependency on its own version, which may not exist.

## Choices

-   **Leave the scope out for the safer bump.** Without a scope, Nx counts the commit fully for every project it affects, so dependents follow the dependency's bump type.
-   With the scope, Project2 1.1.2 is a patch that requires Project1 2.0.0. A consumer that also references Project1 1.x directly then moves to a new major.
-   **To stop releasing dependents, set `release.version.updateDependents` to `never`.** Their next release then picks up the new dependency version.

## Proven here

B2, B3, B10 ([evidence log](../../release-lab-demo-plan.md#evidence-log)): a `fix:` in Project1 released it and every dependent, transitive and diamond ones included, each once with a patch and the new versions, and a consumer of Project2 1.1.1 restored Project1 1.0.1.
