// Computes the build variables of each package, the same way before and after tagging:
// LAB_VERSION_<Project>, its version, and LAB_BASELINE_<Project>, the highest stable tag below it with the same major.
// A package's version is its highest tag reachable from HEAD, compared as semver. On main (PREID empty) only stable
// tags count, so merged betas are ignored; on another branch, stable tags and this branch's betas (-<PREID>.) count.
// Usage (PREID is read from the environment):
//   node tools/nx-release/versions.js tags <env file>                    every tagged project, from its latest tag
//   node tools/nx-release/versions.js plan <env file> <planned file>     what nx release would create, without creating
//   node tools/nx-release/versions.js self-check
const { execFileSync } = require('node:child_process');
const { appendFileSync, writeFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const semver = require('semver');

function latest(versions, preid) {
    const counted = versions.filter((v) => semver.valid(v) && (!v.includes('-') || (preid !== '' && v.includes(`-${preid}.`))));
    return semver.rsort(counted)[0] ?? null;
}

function baseline(versions, version) {
    const stable = versions.filter((b) => semver.valid(b) && !b.includes('-') && semver.lt(b, version) && semver.major(b) === semver.major(version));
    return semver.rsort(stable)[0] ?? '';
}

// Tag versions per project, from the tags reachable from HEAD.
function tagVersions() {
    const byProject = new Map();
    for (const tag of execFileSync('git', ['tag', '--merged', 'HEAD', '-l', '*@v*'], { encoding: 'utf8' }).split('\n')) {
        const at = tag.indexOf('@v');
        if (at < 0) continue;
        const project = tag.slice(0, at);
        byProject.set(project, [...(byProject.get(project) ?? []), tag.slice(at + 2)]);
    }
    return byProject;
}

function write(envFile, project, version, versions) {
    const base = baseline(versions, version);
    appendFileSync(envFile, `LAB_VERSION_${project}=${version}\nLAB_BASELINE_${project}=${base}\n`);
    return base;
}

function tags(envFile, preid) {
    for (const [project, versions] of tagVersions()) {
        const version = latest(versions, preid);
        if (!version) {
            console.log(`::warning::No ${project} tag reachable from HEAD matches the pre-release id '${preid}'`);
            continue;
        }
        console.log(`${project}: ${version} (validated against ${write(envFile, project, version, versions) || 'nothing'})`);
    }
}

async function plan(envFile, plannedFile, preid) {
    const { releaseVersion } = require('nx/release');
    // gitCommit, gitTag and stageChanges must all be set: otherwise Nx refuses the release.git section of nx.json.
    const { projectsVersionData } = await releaseVersion({
        dryRun: true,
        gitCommit: false,
        gitTag: false,
        stageChanges: false,
        preid: preid || undefined,
        verbose: false,
    });
    const versionsByProject = tagVersions();
    const planned = [];
    for (const [project, data] of Object.entries(projectsVersionData)) {
        const versions = versionsByProject.get(project) ?? [];
        // Unchanged projects use the tag rule, so they get the version the "tags" mode gives after tagging.
        const version = data.newVersion ?? latest(versions, preid) ?? data.currentVersion;
        const base = write(envFile, project, version, versions);
        if (data.newVersion !== null) planned.push(project);
        console.log(`${project}: ${data.currentVersion} -> ${data.newVersion ?? 'unchanged'} (baseline ${base || 'none'})`);
    }
    writeFileSync(plannedFile, planned.map((p) => `${p}\n`).join(''));
}

function selfCheck() {
    const tagged = ['1.0.0', '1.9.0', '1.10.0', '2.0.0-beta-x.0', '2.0.0-beta-x.1', '2.0.0-beta-xy.5', 'not-a-version'];
    assert.equal(latest(tagged, ''), '1.10.0', 'main: highest stable, as semver, betas ignored');
    assert.equal(latest(tagged, 'beta-x'), '2.0.0-beta-x.1', "branch: this branch's betas count, not another's");
    assert.equal(latest(['1.0.0', '1.1.0-beta-y.0'], 'beta-x'), '1.0.0', 'branch without betas: latest stable');
    assert.equal(latest(['1.0.0-beta-y.0'], 'beta-x'), null, 'nothing matching');
    assert.equal(baseline(tagged, '1.10.0'), '1.9.0', 'baseline: highest stable below, as semver');
    assert.equal(baseline(tagged, '1.10.1'), '1.10.0', 'baseline of a planned patch');
    assert.equal(baseline(tagged, '2.0.0-beta-x.1'), '', 'new major: no baseline');
    assert.equal(baseline(['1.0.0', '1.1.0'], '1.1.0-beta-x.0'), '1.0.0', 'beta: baseline below it');
    console.log('versions.js self-check passed');
}

const [mode, ...args] = process.argv.slice(2);
const preid = process.env.PREID ?? '';
(async () => {
    if (mode === 'tags') tags(args[0], preid);
    else if (mode === 'plan') await plan(args[0], args[1], preid);
    else if (mode === 'self-check') selfCheck();
    else throw new Error(`Unknown mode '${mode}': expected tags, plan or self-check`);
    // Nx may leave handles open after releaseVersion.
    process.exit(0);
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
