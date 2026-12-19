// Checks where the packages' versions are written: in each .csproj for runtime dependencies, in Directory.Build.props
// for build-only tools (CONTRIBUTING.md, "Dependency updates"). Fails when:
//   1. one package has two versions, anywhere in the .csproj, .props and .targets files;
//   2. a PackageReference in a .props or .targets file has neither PrivateAssets="all" nor a condition limiting it to
//      projects that aren't packed (IsTestProject or IsPackable). Such a reference would reach every package's .nuspec.
// Usage:
//   node tools/check-package-versions.js              checks the tracked files
//   node tools/check-package-versions.js self-check
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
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

function check(files) {
    const errors = [];
    const versions = new Map();
    for (const { path, xml } of files) {
        const shared = /\.(props|targets)$/i.test(path);
        for (const element of elements(parse(xml))) {
            if (element.name !== 'PackageReference' || !element.attrs.Include) continue;
            const id = element.attrs.Include;
            const version = value(element, 'Version') ?? value(element, 'VersionOverride');
            if (version) {
                const key = id.toLowerCase();
                versions.set(key, [...(versions.get(key) ?? []), { id, version, path }]);
            }
            if (!shared) continue;
            const privateAssets = (value(element, 'PrivateAssets') ?? '').split(';').map((s) => s.trim().toLowerCase());
            if (!privateAssets.includes('all') && !conditions(element).some(limitsToUnpacked)) {
                errors.push({ path, message: `PackageReference ${id} has neither PrivateAssets="all" nor a condition limiting it to test projects (IsTestProject) or unpacked projects (IsPackable). A runtime dependency belongs in the .csproj of the packages that use it.` });
            }
        }
    }
    for (const entries of versions.values()) {
        if (new Set(entries.map((e) => e.version)).size > 1) {
            const where = entries.map((e) => `${e.path} ${e.version}`).join(', ');
            errors.push({ path: entries[0].path, message: `${entries[0].id} has more than one version: ${where}. Use one version everywhere.` });
        }
    }
    return errors;
}

function selfCheck() {
    const project = (body) => `<Project Sdk="Microsoft.NET.Sdk"><ItemGroup>${body}</ItemGroup></Project>`;
    const props = (body, condition = '') => `<Project><!-- <PackageReference Include="Commented" /> --><ItemGroup${condition}>${body}</ItemGroup></Project>`;
    const run = (...files) => check(files.map(([path, xml]) => ({ path, xml }))).map((e) => e.message);
    const a = '<PackageReference Include="A" Version="1.0.0" />';

    assert.deepEqual(run(['p1.csproj', project(a)], ['p2.csproj', project(a)]), []);
    assert.equal(run(['p1.csproj', project(a)], ['p2.csproj', project('<PackageReference Include="a" Version="2.0.0" />')]).length, 1);
    assert.equal(run(['p1.csproj', project(a + '<PackageReference Include="A"><Version>2.0.0</Version></PackageReference>')]).length, 1);
    assert.equal(run(['Directory.Build.props', props(a)]).length, 1);
    assert.equal(run(['Directory.Build.props', props('<PackageReference Include="A" Version="1.0.0" PrivateAssets="analyzers;ALL" />')]).length, 0);
    assert.equal(run(['Directory.Build.props', props('<PackageReference Include="A" Version="1.0.0"><PrivateAssets>all</PrivateAssets></PackageReference>')]).length, 0);
    assert.equal(run(['Directory.Build.props', props(a, ` Condition="'$(IsTestProject)' == 'true'"`)]).length, 0);
    assert.equal(run(['Directory.Build.targets', props(a, ` Condition="'$(IsPackable)' != 'true'"`)]).length, 0);
    assert.equal(run(['Directory.Build.props', props(a, ` Condition="'$(IsTestProject)' == 'true' or '$(X)' == 'y'"`)]).length, 1);
    assert.equal(run(['Directory.Build.props', props(a, ` Condition="'$(IsTestProject)' == 'false'"`)]).length, 1);
    console.log('check-package-versions.js self-check passed');
}

const [mode] = process.argv.slice(2);
if (mode === 'self-check') {
    selfCheck();
} else if (mode === undefined) {
    const paths = execFileSync('git', ['ls-files', '*.csproj', '*.props', '*.targets'], { encoding: 'utf8' }).split('\n').filter(Boolean);
    const errors = check(paths.map((path) => ({ path, xml: readFileSync(path, 'utf8') })));
    for (const { path, message } of errors) console.log(`::error file=${path}::${message}`);
    if (errors.length > 0) process.exit(1);
    console.log(`Checked ${paths.length} project and shared build files: one version per package, no unprotected shared PackageReference.`);
} else {
    throw new Error(`Unknown mode '${mode}': expected self-check, or no argument`);
}
