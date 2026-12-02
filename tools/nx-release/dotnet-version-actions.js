// Nx release version actions for the .NET projects of this lab.
//
// Nx ships version actions only for JS (package.json) and Docker. Here a package's version lives only in its
// git tags (currentVersionResolver "git-tag"), so there is no manifest file to read or rewrite. Versions are
// injected at pack time instead: release.yml sets LAB_VERSION_<Project>, read by Directory.Build.props.
//
// The dependency cascade still works: Nx finds dependents from the project graph (the ProjectReference
// edges added by @nx/dotnet) and bumps them itself. readCurrentVersionOfDependency only feeds manifest
// rewrites, which Nx skips when it returns null.
const { VersionActions } = require('nx/release');

class DotnetVersionActions extends VersionActions {
    validManifestFilenames = null;

    async validate() {}

    async readCurrentVersionFromSourceManifest() {
        return null;
    }

    async readCurrentVersionFromRegistry() {
        return null;
    }

    async readCurrentVersionOfDependency() {
        return { currentVersion: null, dependencyCollection: null };
    }

    async updateProjectVersion() {
        return [];
    }

    async updateProjectDependencies() {
        return [];
    }
}

module.exports = DotnetVersionActions;
module.exports.default = DotnetVersionActions;
