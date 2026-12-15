// Computes the build variables of each package, the same way before and after tagging:
// LAB_VERSION_<Project>, its version, and LAB_BASELINE_<Project>, the highest stable tag below it with the same major.
// A package's version is its highest tag reachable from HEAD, compared as semver. On main (PREID empty) only stable
// tags count, so merged betas are ignored; on another branch, stable tags and this branch's betas (-<PREID>.) count.
// Usage (PREID is read from the environment):
//   node tools/nx-release/versions.js tags <env file>                    every tagged project, from its latest tag
//   node tools/nx-release/versions.js plan <env file> <planned file>     what nx release would create, without creating
//   node tools/nx-release/versions.js wait-baselines <env file> <planned file>   wait for the validation baselines
//   node tools/nx-release/versions.js audit [summary file]               feed versions published outside the process
//   node tools/nx-release/versions.js new-projects [--tag] [summary file]   release projects without a tag yet
//   node tools/nx-release/versions.js snapshot <env file> <list file> <suffix>   fork snapshots: every project, -<suffix>
//   node tools/nx-release/versions.js self-check
// The feed modes read the service index from NUGET_SOURCE.
const { execFileSync } = require('node:child_process');
const { appendFileSync, readFileSync, writeFileSync } = require('node:fs');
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

// Feed versions without a matching tag: a stable one needs a tag reachable from main, a pre-release any tag.
function unmatched(feed, onMain, anywhere) {
    const main = new Set(onMain.map((v) => v.toLowerCase()));
    const all = new Set(anywhere.map((v) => v.toLowerCase()));
    return feed.filter((v) => !(v.includes('-') ? all : main).has(v.toLowerCase()));
}

// Tag versions per project, from the tags reachable from HEAD by default.
function tagVersions(scope = ['--merged', 'HEAD']) {
    const byProject = new Map();
    for (const tag of execFileSync('git', ['tag', ...scope, '-l', '*@v*'], { encoding: 'utf8' }).split('\n')) {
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

// What nx release would give each release project, without writing anything.
async function nxVersions(preid) {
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
    return projectsVersionData;
}

async function plan(envFile, plannedFile, preid) {
    const projectsVersionData = await nxVersions(preid);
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

function snapshotVersion(version, suffix) {
    if (!semver.valid(version) || semver.prerelease(version)) throw new Error(`Not a stable version to build a snapshot on: ${version}`);
    if (!/^fork-[a-z0-9]+(-[a-z0-9]+)*\.[1-9][0-9]*$/.test(suffix)) throw new Error(`Not a snapshot suffix (fork-<owner slug>.<run number>): ${suffix}`);
    return `${version}-${suffix}`;
}

// Fork snapshots (fork-snapshot.yml): every release project, at the version a stable release of this commit would give
// it (planned, or its latest stable tag), plus this run's suffix. No validation baseline: the fork's package IDs have no
// earlier version to validate against.
async function snapshot(envFile, listFile, suffix) {
    const projectsVersionData = await nxVersions('');
    const versionsByProject = tagVersions();
    const projects = Object.keys(projectsVersionData).sort();
    for (const project of projects) {
        const data = projectsVersionData[project];
        const version = snapshotVersion(data.newVersion ?? latest(versionsByProject.get(project) ?? [], '') ?? data.currentVersion, suffix);
        appendFileSync(envFile, `LAB_VERSION_${project}=${version}\nLAB_BASELINE_${project}=\n`);
        console.log(`${project}: ${data.currentVersion} -> ${version}`);
    }
    writeFileSync(listFile, projects.map((p) => `${p}\n`).join(''));
}

function packageId(project) {
    const file = csproj(project);
    // shortcut: reads <PackageId> from the .csproj text, not from MSBuild; use `dotnet msbuild -getProperty:PackageId` if it ever moves to a props file.
    const id = readFileSync(file, 'utf8').match(/<PackageId>\s*([^<\s]+)\s*<\/PackageId>/)?.[1];
    if (!id) throw new Error(`No <PackageId> in ${file}`);
    return id;
}

function csproj(project) {
    const files = execFileSync('git', ['ls-files', `packages/**/${project}.csproj`], { encoding: 'utf8' }).split('\n').filter(Boolean);
    if (files.length !== 1) throw new Error(`Expected one ${project}.csproj under packages/, found: ${files.join(', ') || 'none'}`);
    return files[0];
}

// Release projects with no tag reachable from HEAD. Without any release tag in the checkout, the tags were not fetched:
// treating every project as new would make the dry run report "no changes", so refuse instead.
function newProjects(releaseProjects, taggedProjects, anyTag) {
    if (!anyTag) throw new Error('No release tag (*@v*) in this checkout: fetch the tags (fetch-depth: 0) before computing versions');
    return releaseProjects.filter((project) => !taggedProjects.has(project));
}

// A package added since the last baseline tags: nx release fails on a project with no tag, so the PR adding it could not
// pass the check. With --tag (pr.yml, a throwaway checkout), tag each new project locally, never pushed, at 1.0.0 on the
// first commit that touched its folder: where its real baseline tag goes after the merge. Without it (release.yml), fail
// and say which baseline tag to push.
function newProjectsMode(createTags, summaryFile) {
    const nxPackage = require.resolve('nx/package.json');
    const nx = require('node:path').join(nxPackage, '..', require(nxPackage).bin.nx);
    const patterns = JSON.parse(readFileSync('nx.json', 'utf8')).release.projects;
    const output = execFileSync(process.execPath, [nx, 'show', 'projects', '--json', '-p', ...patterns], { encoding: 'utf8' });
    const releaseProjects = JSON.parse(output.slice(output.indexOf('[')));
    const anyTag = execFileSync('git', ['tag', '-l', '*@v*'], { encoding: 'utf8' }).trim() !== '';
    const found = newProjects(releaseProjects, new Set(tagVersions().keys()), anyTag);
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const lines = [];
    for (const project of found) {
        const root = csproj(project).replace(/\/[^/]+$/, '');
        const first = execFileSync('git', ['rev-list', '--reverse', 'HEAD', '--', root], { encoding: 'utf8' }).split('\n')[0];
        const tag = `${project}@v1.0.0`;
        if (createTags) {
            execFileSync('git', ['tag', tag, first]);
            console.log(`${project}: new package, tagged ${tag} locally on ${first.slice(0, 7)} (not pushed)`);
        } else {
            console.log(`::error::${project} has no release tag: push its baseline tag on the commit that added it, then publish it (CONTRIBUTING.md, "Adding a package")`);
        }
        // In pr.yml, HEAD is the simulated squash commit, which never reaches main: name the commit only once it is there.
        const where = createTags && first === head ? '<the squash commit of this PR>' : first;
        lines.push(`- ${project}: \`git tag -a ${tag} -m "Baseline 1.0.0" ${where} && git push origin ${tag}\`, then \`gh workflow run release.yml -f dry-run=false -f publish-tags="${tag}"\``);
    }
    if (summaryFile && lines.length) appendFileSync(summaryFile, `${lines.join('\n')}\n`);
    return createTags || found.length === 0;
}

async function flatContainer() {
    const response = await fetch(process.env.NUGET_SOURCE);
    if (!response.ok) throw new Error(`${response.status} ${response.statusText} for the service index ${process.env.NUGET_SOURCE}`);
    const resource = (await response.json()).resources.find((r) => r['@type'] === 'PackageBaseAddress/3.0.0');
    if (!resource) throw new Error(`No PackageBaseAddress/3.0.0 in ${process.env.NUGET_SOURCE}`);
    return resource['@id'].replace(/\/?$/, '/');
}

// Every version of a package on the feed, unlisted ones included.
async function feedVersions(base, id) {
    const response = await fetch(`${base}${id.toLowerCase()}/index.json`);
    if (response.status === 404) return [];
    if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${id} on ${base}`);
    return (await response.json()).versions;
}

// Package validation restores each baseline from the feed, which lists a new version a few minutes after the push.
async function waitBaselines(envFile, plannedFile) {
    const env = Object.fromEntries(readFileSync(envFile, 'utf8').split('\n').filter(Boolean).map((line) => line.split('=')));
    const base = await flatContainer();
    for (const project of readFileSync(plannedFile, 'utf8').split('\n').filter(Boolean)) {
        const baseline = env[`LAB_BASELINE_${project}`];
        if (!baseline) continue;
        const id = packageId(project);
        for (let waits = 0; !(await feedVersions(base, id)).includes(baseline.toLowerCase()); waits++) {
            if (waits === 20) throw new Error(`${id} ${baseline}, the validation baseline, is still not on ${base} after 10 minutes: publish it (publish-tags) or wait, then run the release again`);
            console.log(`Waiting for ${id} ${baseline} on the feed (${waits * 30}s)`);
            await new Promise((resolve) => setTimeout(resolve, 30_000));
        }
        console.log(`${id} ${baseline} is on the feed`);
    }
}

async function audit(summaryFile) {
    const base = await flatContainer();
    const onMain = tagVersions(['--merged', 'origin/main']);
    const rows = [];
    for (const [project, versions] of tagVersions([])) {
        const id = packageId(project);
        const feed = await feedVersions(base, id);
        const missing = unmatched(feed, onMain.get(project) ?? [], versions);
        console.log(`${id}: ${feed.length} version(s) on the feed, ${missing.length} without a matching tag`);
        for (const v of missing) rows.push(`| ${id} | ${v} | no tag \`${project}@v${v}\`${v.includes('-') ? '' : ' reachable from main'} |`);
    }
    const summary = rows.length
        ? ['### Feed audit: versions published outside the release process', '', '| Package | Version | Problem |', '| --- | --- | --- |', ...rows]
        : ['### Feed audit', '', 'Every version on the feed has its release tag.'];
    if (summaryFile) appendFileSync(summaryFile, summary.join('\n') + '\n');
    for (const row of rows) console.log(`::error::${row}`);
    return rows.length === 0;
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
    assert.deepEqual(
        unmatched(['1.0.0', '1.0.1', '1.1.0-beta-x.0', '1.1.0-beta-gone.0', '9.9.9'], ['1.0.0'], ['1.0.0', '1.0.1', '1.1.0-Beta-X.0']),
        ['1.0.1', '1.1.0-beta-gone.0', '9.9.9'],
        'audit: a stable version needs a tag on main, a pre-release any tag, case-insensitive',
    );
    assert.deepEqual(newProjects(['P1', 'P5'], new Set(['P1']), true), ['P5'], 'new project: a release project with no tag');
    assert.deepEqual(newProjects(['P1'], new Set(['P1']), true), [], 'no new project');
    assert.throws(() => newProjects(['P1', 'P5'], new Set(), false), /No release tag/, 'no tag fetched: refuse, never "all new"');
    assert.equal(snapshotVersion('8.2.6', 'fork-guy-lescalier.12'), '8.2.6-fork-guy-lescalier.12', 'snapshot: version plus suffix');
    assert.throws(() => snapshotVersion('8.2.6-beta-x.0', 'fork-a.1'), /Not a stable version/, 'snapshot: never on a pre-release');
    assert.throws(() => snapshotVersion('8.2.6', 'fork-A.1'), /Not a snapshot suffix/, 'snapshot: lowercase slug only');
    assert.throws(() => snapshotVersion('8.2.6', 'fork-a.01'), /Not a snapshot suffix/, 'snapshot: run number without a leading zero');
    console.log('versions.js self-check passed');
}

const [mode, ...args] = process.argv.slice(2);
const preid = process.env.PREID ?? '';
(async () => {
    let ok = true;
    if (mode === 'tags') tags(args[0], preid);
    else if (mode === 'plan') await plan(args[0], args[1], preid);
    else if (mode === 'wait-baselines') await waitBaselines(args[0], args[1]);
    else if (mode === 'audit') ok = await audit(args[0]);
    else if (mode === 'new-projects') ok = newProjectsMode(args[0] === '--tag', args[0] === '--tag' ? args[1] : args[0]);
    else if (mode === 'snapshot') await snapshot(args[0], args[1], args[2]);
    else if (mode === 'self-check') selfCheck();
    else throw new Error(`Unknown mode '${mode}': expected tags, plan, wait-baselines, audit, new-projects, snapshot or self-check`);
    // Nx may leave handles open after releaseVersion.
    process.exit(ok ? 0 : 1);
})().catch((error) => {
    console.error(`::error::${error.message}`);
    console.error(error);
    process.exit(1);
});
