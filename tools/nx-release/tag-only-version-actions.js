// Nx release version actions for projects whose version lives only in git tags.
//
// Nx ships version actions only for JS (package.json) and Docker. These ones read and write no manifest: the
// current version comes from the latest tag (resolved by Nx itself), and the new one is only written as a tag.
// Nothing here is specific to an ecosystem. The build must inject the version itself: in this lab, release.yml
// sets LAB_VERSION_<Project>, which Directory.Build.props reads at pack time.
//
// The dependency cascade still works: Nx finds dependents from the project graph (here, the ProjectReference
// edges added by @nx/dotnet) and bumps them itself. readCurrentVersionOfDependency only feeds manifest
// rewrites, which Nx skips when it returns null.
const { VersionActions } = require('nx/release');

class TagOnlyVersionActions extends VersionActions {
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

module.exports = TagOnlyVersionActions;
module.exports.default = TagOnlyVersionActions;
