// Plans the versions nx release would create, without creating anything, and writes the build variables to validate
// them before tagging: LAB_VERSION_<Project> for every project (its planned version if it changes, its current one
// otherwise) and LAB_BASELINE_<Project> (the highest stable tag below it, with the same major).
// Usage: node tools/nx-release/plan-versions.js <env file> <planned projects file>. PREID is read from the environment.
const { execSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const semver = require('semver');
const { releaseVersion } = require('nx/release');

(async () => {
    const [envFile, plannedFile] = process.argv.slice(2);
    // gitCommit, gitTag and stageChanges must all be set: otherwise Nx refuses the release.git section of nx.json.
    const { projectsVersionData } = await releaseVersion({
        dryRun: true,
        gitCommit: false,
        gitTag: false,
        stageChanges: false,
        preid: process.env.PREID || undefined,
        verbose: false,
    });
    const env = [];
    const planned = [];
    for (const [project, data] of Object.entries(projectsVersionData)) {
        const version = data.newVersion ?? data.currentVersion;
        const tags = execSync(`git tag --merged HEAD -l "${project}@v*"`, { encoding: 'utf8' })
            .split('\n')
            .map((t) => t.slice(`${project}@v`.length))
            .filter((v) => semver.valid(v) && !v.includes('-'));
        const baseline =
            semver.rsort(tags.filter((b) => semver.lt(b, version) && semver.major(b) === semver.major(version)))[0] ?? '';
        env.push(`LAB_VERSION_${project}=${version}`, `LAB_BASELINE_${project}=${baseline}`);
        if (data.newVersion !== null) planned.push(project);
        console.log(`${project}: ${data.currentVersion} -> ${data.newVersion ?? 'unchanged'} (baseline ${baseline || 'none'})`);
    }
    writeFileSync(envFile, env.join('\n') + '\n');
    writeFileSync(plannedFile, planned.join('\n') + (planned.length ? '\n' : ''));
    process.exit(0);
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
