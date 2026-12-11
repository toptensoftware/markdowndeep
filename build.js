// MarkdownDeep build and release script
//
//   node build.js             Build the library, minify the JavaScript, sync
//                             NodePackage and make the packages in ./Build
//   node build.js --release   As above, then tag the commit and create a GitHub
//                             Release with the packages attached. The "Publish"
//                             workflow (.github/workflows/publish.yml) then
//                             pushes them to nuget.org and npm using Trusted
//                             Publishing.
//
// Versions are set by hand before a release:
//   NuGet: <version> in the three .nuspec files (and the Sample's dependency)
//   npm:   "version" in NodePackage/package.json
//
// Needs: Visual Studio with MSBuild and the .NET 3.5 targeting pack, nuget.exe
// on the path, node/npm, and gh (for --release).

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = __dirname;
const release = process.argv.includes('--release');

function run(cmd, args, opts)
{
    console.log(`> ${cmd} ${args.join(' ')}`);
    execFileSync(cmd, args, Object.assign({ stdio: 'inherit', cwd: root, shell: false }, opts));
}

function capture(cmd, args, opts)
{
    return execFileSync(cmd, args, Object.assign({ cwd: root, encoding: 'utf8' }, opts)).trim();
}

function fail(msg)
{
    console.error(`\nError: ${msg}`);
    process.exit(1);
}

function gitDirty()
{
    return capture('git', ['status', '--porcelain']);
}

// Versions
function nuspecVersion(file)
{
    const m = fs.readFileSync(path.join(root, file), 'utf8').match(/<version>([^<]+)<\/version>/);
    if (!m) fail(`no <version> in ${file}`);
    return m[1];
}
const nuspecs = ['MarkdownDeep/MarkdownDeep.nuspec', 'MarkdownDeepJS/MarkdownDeepJS.nuspec', 'MarkdownDeepJS/MarkdownDeepSample.nuspec'];
const nugetVersion = nuspecVersion(nuspecs[0]);
for (const f of nuspecs)
{
    if (nuspecVersion(f) !== nugetVersion)
        fail(`${f} has version ${nuspecVersion(f)}, expected ${nugetVersion}`);
}
const sampleDep = fs.readFileSync(path.join(root, nuspecs[2]), 'utf8').match(/<dependency id="MarkdownDeep.Full" version="([^"]+)"/);
if (!sampleDep || sampleDep[1] !== nugetVersion)
    fail(`MarkdownDeepSample.nuspec should depend on MarkdownDeep.Full ${nugetVersion}`);
const npmVersion = JSON.parse(fs.readFileSync(path.join(root, 'NodePackage/package.json'), 'utf8')).version;
const tag = `v${nugetVersion}`;
console.log(`NuGet version ${nugetVersion}, npm version ${npmVersion}`);

if (release)
{
    if (gitDirty())
        fail('working tree has uncommitted changes');
    if (capture('git', ['tag', '-l', tag]))
        fail(`tag ${tag} already exists`);
}

// Build the .NET library (the project's own post-build NuGet pack is suppressed)
const vswhere = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
const msbuild = capture(vswhere, ['-latest', '-requires', 'Microsoft.Component.MSBuild', '-find', 'MSBuild\\**\\Bin\\MSBuild.exe']).split(/\r?\n/)[0];
if (!msbuild)
    fail('MSBuild not found');
run(msbuild, ['MarkdownDeep/MarkdownDeep.csproj', '-t:Rebuild', '-p:Configuration=Release', '-p:PostBuildEvent=', '-v:m', '-nologo']);

// Minify the JavaScript
const mm = path.join(root, 'Tools', 'mm.exe');
for (const f of ['MarkdownDeep.js', 'MarkdownDeepEditor.js', 'MarkdownDeepEditorUI.js', 'MarkdownDeepLib.js'])
    run(mm, ['-nologo', f], { cwd: path.join(root, 'MarkdownDeepJS') });

// Sync NodePackage from MarkdownDeepJS (what makenpm.bat used to do)
const js = path.join(root, 'MarkdownDeepJS');
const node = path.join(root, 'NodePackage');
fs.copyFileSync(path.join(js, 'MarkdownDeep.js'), path.join(node, 'MarkdownDeep.js'));
for (const f of fs.readdirSync(js))
{
    if ((f.startsWith('MarkdownDeep') && f.endsWith('.js')) || f.startsWith('mdd_'))
        fs.copyFileSync(path.join(js, f), path.join(node, 'clientSide', f));
}

// The regenerated files must already be committed, so the tag matches what ships
if (release && gitDirty())
{
    run('git', ['status', '--short']);
    fail('the build changed the files above: commit them, then run again');
}

// Packages
const out = path.join(root, 'Build');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
for (const f of nuspecs)
    run('nuget', ['pack', path.basename(f), '-OutputDirectory', out, '-NonInteractive'], { cwd: path.join(root, path.dirname(f)) });
run('npm', ['pack', '--pack-destination', out], { cwd: node, shell: true });

const packages = fs.readdirSync(out).map(f => path.join('Build', f));
console.log('\nPackages:\n  ' + packages.join('\n  '));

if (!release)
{
    console.log('\nBuild only. Run with --release to tag and create the GitHub Release.');
    process.exit(0);
}

// Tag and release
run('git', ['tag', '-a', tag, '-m', `MarkdownDeep ${nugetVersion} (npm ${npmVersion})`]);
run('git', ['push', 'origin', tag]);
run('gh', ['release', 'create', tag, ...packages,
    '--title', `MarkdownDeep ${nugetVersion}`,
    '--notes', `NuGet: MarkdownDeep.NET, MarkdownDeep.Full, MarkdownDeep.Full.Sample ${nugetVersion}\nnpm: markdowndeep ${npmVersion}`]);
console.log(`\nReleased ${tag}. The Publish workflow now pushes the packages to nuget.org and npm.`);
