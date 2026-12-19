// Checks where the packages' versions are written: in each .csproj for runtime dependencies, in Directory.Build.props
// for build-only tools (CONTRIBUTING.md, "Dependency updates"). Fails when:
//   1. one package has different versions in one project, in projects that reference each other (directly or through
//      other projects), or between a project and a .props or .targets file. Projects that can't reach each other may
//      differ: a security update comes one project at a time;
//   2. a PackageReference in a .props or .targets file has neither PrivateAssets="all" nor a condition limiting it to
//      projects that aren't packed (IsTestProject or IsPackable). Such a reference would reach every package's .nuspec;
//   3. with a directory of packs, a .nuspec depends on anything that is not a PackageReference (without
//      PrivateAssets="all") or a ProjectReference of its own project.
// Usage:
//   node tools/check-package-versions.js                 checks the tracked files (1 and 2)
//   node tools/check-package-versions.js nuspecs <dir>   also checks the *.nupkg files of <dir> (3)
//   node tools/check-package-versions.js self-check
const { execFileSync } = require('node:child_process');
const { readFileSync, readdirSync } = require('node:fs');
const posix = require('node:path').posix;
const { inflateRawSync } = require('node:zlib');
const assert = require('node:assert/strict');

// A small XML reader: elements, attributes, text. MSBuild project files need nothing more.
function parse(xml) {
    const root = { name: '#root', attrs: {}, children: [], text: '', parent: null };
    let node = root;
    const tag = /<(\/)?([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/)?>|([^<]+)/g;
    for (const m of xml.replace(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>/g, '').matchAll(tag)) {
        if (m[5] !== undefined) {
            node.text += m[5];
        } else if (m[1]) {
            node = node.parent ?? root;
        } else {
            const attrs = {};
            for (const a of m[3].matchAll(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = a[2] ?? a[3];
            const child = { name: m[2], attrs, children: [], text: '', parent: node };
            node.children.push(child);
            if (!m[4]) node = child;
        }
    }
    return root;
}

function* elements(node) {
    for (const child of node.children) {
        yield child;
        yield* elements(child);
    }
}

// An attribute, or a child element of the same name, as MSBuild accepts both.
function value(element, name) {
    if (element.attrs[name] !== undefined) return element.attrs[name].trim();
    const child = element.children.find((c) => c.name === name);
    return child ? child.text.trim() : undefined;
}

function privateAll(element) {
    return (value(element, 'PrivateAssets') ?? '').split(';').some((s) => s.trim().toLowerCase() === 'all');
}

function conditions(element) {
    const found = [];
    for (let n = element; n; n = n.parent) if (n.attrs.Condition) found.push(n.attrs.Condition);
    return found;
}

// A condition that holds only for projects that aren't packed. An "or" could hold for a packed project.
function limitsToUnpacked(condition) {
    return !/\bor\b/i.test(condition)
        && (/\$\(IsTestProject\)'\s*==\s*'true'/i.test(condition) || /\$\(IsPackable\)'\s*(==\s*'false'|!=\s*'true')/i.test(condition));
}

// The paths of the projects that a project file references with ProjectReference.
function referencedProjects(path, xml) {
    return [...elements(parse(xml))]
        .filter((e) => e.name === 'ProjectReference' && e.attrs.Include)
        .map((e) => posix.normalize(posix.join(posix.dirname(path), e.attrs.Include.replace(/\\/g, '/'))));
}

// Whether two projects are the same, or one reaches the other through ProjectReference items.
function connected(a, b, references) {
    const reaches = (from, to, seen = new Set()) => {
        if (from === to) return true;
        if (seen.has(from)) return false;
        seen.add(from);
        return (references.get(from) ?? []).some((next) => reaches(next, to, seen));
    };
    return reaches(a, b) || reaches(b, a);
}

function check(files) {
    const errors = [];
    const versions = new Map();
    const references = new Map();
    for (const { path, xml } of files) {
        const shared = /\.(props|targets)$/i.test(path);
        if (/\.csproj$/i.test(path)) references.set(path, referencedProjects(path, xml));
        for (const element of elements(parse(xml))) {
            if (element.name !== 'PackageReference' || !element.attrs.Include) continue;
            const id = element.attrs.Include;
            const version = value(element, 'Version') ?? value(element, 'VersionOverride');
            if (version) {
                const key = id.toLowerCase();
                versions.set(key, [...(versions.get(key) ?? []), { id, version, path, shared }]);
            }
            if (!shared) continue;
            if (!privateAll(element) && !conditions(element).some(limitsToUnpacked)) {
                errors.push({ path, message: `PackageReference ${id} has neither PrivateAssets="all" nor a condition limiting it to test projects (IsTestProject) or unpacked projects (IsPackable). A runtime dependency belongs in the .csproj of the packages that use it.` });
            }
        }
    }
    // A shared file applies to every project, so any other version of its package conflicts. Between project files,
    // versions may differ only for projects that can't reach each other: NuGet's NU1605 catches the downgrade along
    // non-private references, and this covers the private ones too.
    for (const entries of versions.values()) {
        const conflicts = [];
        entries.forEach((a, i) => entries.slice(i + 1).forEach((b) => {
            if (a.version !== b.version && (a.shared || b.shared || connected(a.path, b.path, references))) conflicts.push(`${a.path} ${a.version} and ${b.path} ${b.version}`);
        }));
        if (conflicts.length > 0) {
            errors.push({ path: entries[0].path, message: `${entries[0].id} has different versions where they can't differ: ${conflicts.join(', ')}. Use the same version in a project, in the projects that reference each other, and in Directory.Build.props.` });
        }
    }
    return errors;
}

function packageId(path, xml) {
    const id = [...elements(parse(xml))].find((e) => e.name === 'PackageId');
    return id ? id.text.trim() : posix.basename(path, '.csproj');
}

// A package's .nuspec may depend on its PackageReference items (but not those with PrivateAssets="all", which the pack
// leaves out) and on the package ID of each ProjectReference. `projects` maps each .csproj path to its text.
function allowedDependencies(path, projects) {
    const allowed = new Set();
    for (const e of elements(parse(projects.get(path)))) {
        if (e.name === 'PackageReference' && e.attrs.Include && !privateAll(e)) allowed.add(e.attrs.Include.toLowerCase());
    }
    for (const target of referencedProjects(path, projects.get(path))) {
        if (projects.has(target)) allowed.add(packageId(target, projects.get(target)).toLowerCase());
    }
    return allowed;
}

function checkNuspec(nuspec, projects) {
    const all = [...elements(parse(nuspec))];
    const id = all.find((e) => e.name === 'id' && e.parent.name === 'metadata')?.text.trim() ?? '';
    const owner = [...projects.keys()].find((p) => packageId(p, projects.get(p)).toLowerCase() === id.toLowerCase());
    if (!owner) return [{ path: id, message: `No project has the package ID '${id}'.` }];
    const allowed = allowedDependencies(owner, projects);
    return all
        .filter((e) => e.name === 'dependency' && !allowed.has((e.attrs.id ?? '').toLowerCase()))
        .map((e) => ({ path: owner, message: `The .nuspec of ${id} depends on ${e.attrs.id}, which is not a PackageReference (without PrivateAssets="all") or a ProjectReference of ${owner}.` }));
}

// The .nuspec inside a .nupkg, read from the zip's central directory.
function readNuspec(file) {
    const zip = readFileSync(file);
    const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    let offset = zip.readUInt32LE(end + 16);
    for (let i = zip.readUInt16LE(end + 10); i > 0; i--) {
        const method = zip.readUInt16LE(offset + 10);
        const size = zip.readUInt32LE(offset + 20);
        const nameLength = zip.readUInt16LE(offset + 28);
        const local = zip.readUInt32LE(offset + 42);
        const name = zip.toString('utf8', offset + 46, offset + 46 + nameLength);
        if (name.endsWith('.nuspec') && !name.includes('/')) {
            const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
            const data = zip.subarray(start, start + size);
            return (method === 8 ? inflateRawSync(data) : data).toString('utf8');
        }
        offset += 46 + nameLength + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32);
    }
    throw new Error(`No .nuspec in ${file}`);
}

function selfCheck() {
    const project = (body) => `<Project Sdk="Microsoft.NET.Sdk"><ItemGroup>${body}</ItemGroup></Project>`;
    const props = (body, condition = '') => `<Project><!-- <PackageReference Include="Commented" /> --><ItemGroup${condition}>${body}</ItemGroup></Project>`;
    const run = (...files) => check(files.map(([path, xml]) => ({ path, xml }))).map((e) => e.message);
    const a = '<PackageReference Include="A" Version="1.0.0" />';

    assert.deepEqual(run(['p1.csproj', project(a)], ['p2.csproj', project(a)]), []);
    assert.equal(run(['p1.csproj', project(a + '<PackageReference Include="A"><Version>2.0.0</Version></PackageReference>')]).length, 1);

    // Projects that can't reach each other may differ. Reaching is through ProjectReference, transitively, in either direction.
    const other = '<PackageReference Include="a" Version="2.0.0" />';
    const ref = (to) => `<ProjectReference Include="..\\${to}\\${to.toUpperCase()}.csproj" />`;
    assert.deepEqual(run(['a/A.csproj', project(a)], ['b/B.csproj', project(other)]), []);
    assert.equal(run(['a/A.csproj', project(a)], ['b/B.csproj', project(other + ref('a'))]).length, 1);
    assert.equal(run(['a/A.csproj', project(a + ref('b'))], ['b/B.csproj', project(other)]).length, 1);
    assert.equal(run(['a/A.csproj', project(a)], ['b/B.csproj', project(ref('a'))], ['c/C.csproj', project(other + ref('b'))]).length, 1);
    assert.deepEqual(run(['a/A.csproj', project(a)], ['b/B.csproj', project(ref('a'))], ['c/C.csproj', project(other)]), []);
    assert.equal(run(['a/A.csproj', project('<PackageReference Include="A" Version="1.0.0" PrivateAssets="all" />')], ['b/B.csproj', project(other + ref('a'))]).length, 1, 'a private reference still counts');

    // A shared file applies to every project.
    const shared = (v) => props(`<PackageReference Include="A" Version="${v}" PrivateAssets="all" />`);
    assert.deepEqual(run(['Directory.Build.props', shared('1.0.0')], ['a/A.csproj', project(a)]), []);
    assert.equal(run(['Directory.Build.props', shared('2.0.0')], ['a/A.csproj', project(a)]).length, 1);
    assert.equal(run(['Directory.Build.props', props(a)]).length, 1);
    assert.equal(run(['Directory.Build.props', props('<PackageReference Include="A" Version="1.0.0" PrivateAssets="analyzers;ALL" />')]).length, 0);
    assert.equal(run(['Directory.Build.props', props('<PackageReference Include="A" Version="1.0.0"><PrivateAssets>all</PrivateAssets></PackageReference>')]).length, 0);
    assert.equal(run(['Directory.Build.props', props(a, ` Condition="'$(IsTestProject)' == 'true'"`)]).length, 0);
    assert.equal(run(['Directory.Build.targets', props(a, ` Condition="'$(IsPackable)' != 'true'"`)]).length, 0);
    assert.equal(run(['Directory.Build.props', props(a, ` Condition="'$(IsTestProject)' == 'true' or '$(X)' == 'y'"`)]).length, 1);
    assert.equal(run(['Directory.Build.props', props(a, ` Condition="'$(IsTestProject)' == 'false'"`)]).length, 1);

    const projects = new Map([
        ['a/src/A.csproj', '<Project><PropertyGroup><PackageId>Org.A</PackageId></PropertyGroup></Project>'],
        ['b/src/B.csproj', project('<ProjectReference Include="..\\..\\a\\src\\A.csproj" /><PackageReference Include="Lib" Version="1.0.0" /><PackageReference Include="Tool" Version="1.0.0" PrivateAssets="all" />')],
    ]);
    const nuspec = (id, ...deps) => `<package><metadata><id>${id}</id><dependencies><group>${deps.map((d) => `<dependency id="${d}" version="1.0.0" />`).join('')}</group></dependencies></metadata></package>`;
    projects.set('b/src/B.csproj', projects.get('b/src/B.csproj').replace('<Project Sdk="Microsoft.NET.Sdk">', '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><PackageId>Org.B</PackageId></PropertyGroup>'));
    assert.deepEqual(checkNuspec(nuspec('Org.B', 'Org.A', 'lib'), projects), []);
    assert.equal(checkNuspec(nuspec('Org.B', 'Org.A', 'Tool'), projects).length, 1);
    assert.equal(checkNuspec(nuspec('Org.B', 'Other'), projects).length, 1);
    assert.equal(checkNuspec(nuspec('Org.Unknown'), projects).length, 1);
    console.log('check-package-versions.js self-check passed');
}

function report(errors) {
    for (const { path, message } of errors) console.log(`::error file=${path}::${message}`);
    if (errors.length > 0) process.exit(1);
}

const [mode, packDir] = process.argv.slice(2);
if (mode === 'self-check') {
    selfCheck();
} else if (mode === undefined || mode === 'nuspecs') {
    const paths = execFileSync('git', ['ls-files', '*.csproj', '*.props', '*.targets'], { encoding: 'utf8' }).split('\n').filter(Boolean);
    const files = paths.map((path) => ({ path, xml: readFileSync(path, 'utf8') }));
    report(check(files));
    console.log(`Checked ${files.length} project and shared build files: one version per package, no unprotected shared PackageReference.`);
    if (mode === 'nuspecs') {
        const projects = new Map(files.filter((f) => f.path.endsWith('.csproj')).map((f) => [f.path, f.xml]));
        const packs = readdirSync(packDir).filter((f) => f.endsWith('.nupkg'));
        if (packs.length === 0) report([{ path: packDir, message: 'No .nupkg to check.' }]);
        report(packs.flatMap((f) => checkNuspec(readNuspec(`${packDir}/${f}`), projects)));
        console.log(`Checked the dependencies of ${packs.length} .nuspec files against their projects.`);
    }
} else {
    throw new Error(`Unknown mode '${mode}': expected nuspecs <dir>, self-check, or no argument`);
}

