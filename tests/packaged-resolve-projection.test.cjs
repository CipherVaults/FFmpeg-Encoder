'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const test = require('node:test');
const { createHash } = require('node:crypto');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const { verifySourceCatalogSeals } = require('../src/source-catalog-seals.cjs');
const { projectResolveMembers, verifyPackagedResolve, readPackagedResolve } = require('../src/packaged-resolve-projection.cjs');
const { getResolvePins, getResolvePolicyIdentity, expectedPackagedManifest } = require('../scripts/inspect-packaged-resolve-binding.cjs');

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const regularSource = path.resolve(__dirname, '..');
const locale = 'ui/locale.js', localeCatalog = 'ui/locale-catalog.js', reader = 'src/packaged-resolve-projection.cjs';
const candidateCatalog = path.join(regularSource,'src','encode-preservation-catalog.cjs');
const { REGULAR_WINDOWS_PAIR } = require('../src/regular-windows-runtime.cjs');
const productionCatalog = fs.readFileSync(candidateCatalog, 'utf8');
const currentPolicy = getResolvePolicyIdentity(productionCatalog);
const productionPins = getResolvePins(productionCatalog);
const previousPins = require('./fixtures/resolve-v2-producers.json');
const loader = require('../src/encode-preservation-catalog.cjs');

async function fixture(t, mutateStage = () => {}, useStockScope = false) {
  const root = await fsp.mkdtemp(path.join(await fsp.realpath(os.tmpdir()), 'resolve-asar-'));
  t.after(async () => {
    assert.equal(await fsp.realpath(root), root);
    assert.equal(path.dirname(root), await fsp.realpath(os.tmpdir()));
    assert(path.basename(root).startsWith('resolve-asar-'));
    await fsp.rm(root, { recursive: true, force: true });
  });
  const loose = path.join(root, 'reviewed-loose');
  const stage = path.join(root, 'portable-staging');
  const resourcesPath = path.join(root, 'resources');
  const archive = path.join(resourcesPath, 'app.asar');
  const packagerPath = require.resolve('@electron/packager');
  const packager = await import(pathToFileURL(packagerPath).href);
  const asar = await import(pathToFileURL(createRequire(packagerPath).resolve('@electron/asar')).href);
  await fsp.mkdir(resourcesPath);
  // Preserve the exact earlier input. The current Beta 3 manifest is a different producer.
  const raw = await fsp.readFile(useStockScope ? path.join(regularSource, 'package.json')
    : path.join(__dirname, 'fixtures', 'resolve-alpha1-manifest.json'));
  const approvedHash = expectedPackagedManifest(raw, packager.defaultSanitizePackageJson);
  assert.equal(sha(raw), (useStockScope ? productionPins : previousPins)['package.json'],
    'Each raw manifest matches the corresponding reviewed pin.');
  assert.notEqual(sha(raw), sha(approvedHash), 'Portable sanitizer preserves an intentional raw-byte difference.');

  // Exercise the stock member scope without borrowing mutable live producer bytes.
  const fixtureMembers = useStockScope ? Object.fromEntries(Object.keys(productionPins).map(name =>
    [name, name === 'package.json' ? raw : Buffer.from('stock test fixture for ' + name)])) : {
    'main.js': Buffer.from('src fixture entry bytes'), 'package.json': raw,
    [locale]: Buffer.from('fixed locale fixture'), [localeCatalog]: Buffer.from('fixed locale catalog fixture'),
  };
  if (!useStockScope) for (let index = 0; index < 15; index++) fixtureMembers['src/test-' + index + '.cjs'] = Buffer.from('fixed fixture ' + index);
  fixtureMembers[reader] = fs.readFileSync(path.join(regularSource,reader));
  for (const [name, bytes] of Object.entries(fixtureMembers)) {
    await fsp.mkdir(path.dirname(path.join(loose, name)), { recursive: true });
    await fsp.mkdir(path.dirname(path.join(stage, name)), { recursive: true });
    await fsp.writeFile(path.join(loose, name), bytes);
    await fsp.writeFile(path.join(stage, name), name === 'package.json' ? approvedHash : bytes);
  }
  const sourcePins = Object.fromEntries(Object.entries(fixtureMembers).filter(([name]) => name !== reader).map(([name, bytes]) => [name, sha(bytes)]));
  assert(verifySourceCatalogSeals(sourcePins, loose));
  assert(!verifySourceCatalogSeals(sourcePins, stage), 'Sanitized metadata cannot satisfy original loose source pin.');
  const reference = projectResolveMembers(sourcePins, name => name === 'package.json' ? approvedHash : fixtureMembers[name]);
  await mutateStage(stage);
  await asar.createPackage(stage, archive);
  const info = member => asar.statFile(archive, path.relative(archive, member), false);
  const virtualFs = {
    lstatSync: member => {
      const row = info(member);
      return { size: row.size, isFile: () => !row.link && !row.files && !row.unpacked,
        isDirectory: () => Boolean(row.files && !row.unpacked), isSymbolicLink: () => Boolean(row.link) };
    },
    readFileSync: member => asar.extractFile(archive, path.relative(archive, member), false),
  };
  const runtimeIdentity = useStockScope ? REGULAR_WINDOWS_PAIR : 'f'.repeat(64);
  const policyIdentity = useStockScope ? currentPolicy : 'synthetic-existing-policy';
  const electronVersion = '44.7.0';
  const approval = { schema: 1, policyIdentity, runtimeIdentity, electronVersion,
    packagedEvidenceSha256: sha('hypothetical independent artifact proof, fixture only'), ...reference };
  const args = { approval, sourcePins, resourcesPath, runtimeIdentity, policyIdentity, electronVersion };
  const app = { isPackaged: true, getAppPath: () => archive };
  const fixtureSource = useStockScope ? { root: loose, pins: sourcePins } : null;
  return { args, archive, resourcesPath, app, virtualFs, approvedHash, packager, raw, fixtureSource };
}

test('the exact sanitizer preserves its production transform, with separate immutable raw and ASAR identities', async t => {
  const result = await fixture(t);
  const { args, app, virtualFs, approvedHash, packager, raw } = result;
  assert.deepEqual(virtualFs.readFileSync(path.join(app.getAppPath(), 'package.json')), approvedHash);
  const altered = JSON.parse(raw);
  altered.private = true;
  assert.throws(() => expectedPackagedManifest(Buffer.from(JSON.stringify(altered)), packager.defaultSanitizePackageJson),
    /Review changes to the real Packager transform/);
  assert.equal(readPackagedResolve(args, app, fs, virtualFs), true);
  assert.equal(readPackagedResolve({ ...args, approval: null }, app, fs, virtualFs), false);
  assert.equal(readPackagedResolve({ ...args, policyIdentity: 'different' }, app, fs, virtualFs), false);
  assert.equal(readPackagedResolve({ ...args, runtimeIdentity: 'x' }, app, fs, virtualFs), false);
  assert.equal(readPackagedResolve({ ...args, electronVersion: '44.7.1' }, app, fs, virtualFs), false);
  assert.equal(readPackagedResolve(args, { ...app, isPackaged: false }, fs, virtualFs), false);
  assert.equal(readPackagedResolve(args, { ...app, getAppPath: () => path.join(result.resourcesPath, 'app') }, fs, virtualFs), false);
  const withoutProof = { ...args.approval };
  delete withoutProof.packagedEvidenceSha256;
  assert.equal(verifyPackagedResolve({ ...args, approval: withoutProof }), false);
  await fsp.mkdir(result.archive + '.unpacked');
  assert.equal(readPackagedResolve(args, app, fs, virtualFs), false);
});

test('tampered ASAR producer is refused even when package metadata is unchanged', async t => {
  const result = await fixture(t, stage => fsp.writeFile(path.join(stage, 'main.js'), 'tamper'));
  assert.equal(readPackagedResolve(result.args, result.app, fs, result.virtualFs), false);
});

test('tampered and de-sanitized package metadata are independently refused', async t => {
  const writes = [
    async stage => {
      const file = path.join(stage, 'package.json');
      const data = JSON.parse(await fsp.readFile(file, 'utf8'));
      data.main = 'unapproved-entry.js';
      await fsp.writeFile(file, JSON.stringify(data));
    },
    stage => fsp.copyFile(path.join(regularSource, 'package.json'), path.join(stage, 'package.json')),
  ];
  for (const modify of writes) {
    const result = await fixture(t, modify);
    assert.equal(readPackagedResolve(result.args, result.app, fs, result.virtualFs), false);
  }
});

test('the reviewed loose Beta 3 policy and its separately bound package leave previous producers closed', async () => {
  const declaration = /^const RESOLVE_PACKAGED_APPROVAL = Object\.freeze\((\{[\s\S]*?\n\})\);\r?$/m.exec(productionCatalog);
  assert(declaration);
  const proof = JSON.parse(declaration[1]);
  assert.equal(proof.packagedEvidenceSha256, '87b96a1a27691e4b50cb211e10620486c80573fec049a68680edee44a077414f');
  assert.equal(proof.runtimeIdentity, REGULAR_WINDOWS_PAIR);
  assert.equal(proof.policyIdentity, currentPolicy);
  assert.equal(proof.electronVersion, require('../src/packaged-resolve-projection.cjs').ELECTRON_VERSION);
  const members = projectResolveMembers(productionPins, name => fs.readFileSync(path.join(regularSource, name)));
  assert.equal(members.sourcePinsSha256, proof.sourcePinsSha256);
  assert.equal(members.packagedReaderSha256, proof.packagedReaderSha256);
  assert.notEqual(members.packagedManifestSha256, proof.packagedManifestSha256);
  const packager = await import(pathToFileURL(require.resolve('@electron/packager')).href);
  const packaged = projectResolveMembers(productionPins, name => {
    const bytes = fs.readFileSync(path.join(regularSource, name));
    return name === 'package.json' ? expectedPackagedManifest(bytes, packager.defaultSanitizePackageJson) : bytes;
  });
  for (const [key, value] of Object.entries(packaged)) assert.equal(value, proof[key], key);
  assert(!productionCatalog.includes('process.env'));
  assert.equal(verifySourceCatalogSeals(previousPins, regularSource), false);
  assert.equal(verifySourceCatalogSeals(productionPins, regularSource), true);
  assert.equal(loader.loadResolveEncodePolicies().length, 1);
  assert.equal(currentPolicy, loader.RESOLVE_ENCODE_PRESERVATION_POLICY_ID);
  assert.throws(() => getResolvePolicyIdentity(productionCatalog.replace('resolve-color-v3:', 'resolve-color-v2:')));
  assert.deepEqual(loader.loadEncodePreservationPolicies(), []);
});
test('read-only inspector independently checks the portable report and every real ASAR member', async t => {
  const { inspect } = require('../scripts/inspect-packaged-resolve-binding.cjs');
  const { appFiles } = require('../scripts/build-portable.cjs');
  const { REGULAR_WINDOWS_PAIR } = require('../src/regular-windows-runtime.cjs');
  const { archive: previous } = await fixture(t);
  const work = path.dirname(path.dirname(previous));
  const source = path.join(work, 'project');
  const stage = path.join(work, 'build-staged');
  const build = path.join(work, 'verified-portable');
  const directory = path.join(build, 'package', 'FFmpeg Encoder-win32-x64');
  const reportFile = path.join(build, 'build-report.json');
  const archive = path.join(directory, 'resources', 'app.asar');
  const launcher = path.join(directory, 'FFmpeg Encoder.exe');
  const packagerPath = require.resolve('@electron/packager');
  const packager = await import(pathToFileURL(packagerPath).href);
  const asar = await import(pathToFileURL(createRequire(packagerPath).resolve('@electron/asar')).href);
  await fsp.mkdir(path.dirname(archive), { recursive: true });
  const raw = await fsp.readFile(path.join(regularSource, 'package.json'));
  assert.equal(JSON.parse(raw).version, '0.7.0-beta.3');
  assert.notEqual(sha(raw), previousPins['package.json'], 'The older Resolve seal must stay closed for Beta 3.');
  assert.equal(sha(raw), productionPins['package.json']);
  const names = ['main.js','preload.js','package.json','ui/index.html','ui/renderer.js','ui/styles.css',
    'ui/locale.js','ui/locale-catalog.js','ui/desktop.js','ui/desktop.css','assets/app-icon/app-icon.ico','assets/app-icon/app-icon-256.png',
    'assets/app-icon/app-icon.svg','assets/app-icon/LICENSE.txt','assets/app-icon/PROVENANCE.md'];
  for (let i=0; i<15; i++) names.push('src/test-' + i + '.cjs');
  const pins = {};
  for (const name of names) {
    const file = path.join(source, name);
    const bytes = name === 'package.json' ? raw : Buffer.from('verified fixture ' + name);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, bytes);
    if (/^(?:package\.json|main\.js|preload\.js|src\/|ui\/(?:index\.html|renderer\.js|styles\.css))/.test(name)
        || [locale,localeCatalog].includes(name)) pins[name] = sha(bytes);
  }
  await fsp.writeFile(path.join(source, 'src', 'encode-preservation-catalog.cjs'),
    'const RESOLVE_PRODUCERS = Object.freeze(' + JSON.stringify(pins, null, 2) + ');\n'
    + "const RESOLVE_ASSEMBLED_MAINTENANCE = '" + 'a'.repeat(64) + "';\n"
    + "const RESOLVE_ENCODE_PRESERVATION_POLICY_ID = 'regular-windows-9.1-resolve-color-v2:workbench-sha256:'\n  + RESOLVE_ASSEMBLED_MAINTENANCE;\n");
  await fsp.copyFile(path.join(regularSource,reader),path.join(source,reader));
  await fsp.symlink(path.join(regularSource, 'node_modules'), path.join(source, 'node_modules'), 'junction');
  try {
    const files = [];
    for (const name of appFiles(source, JSON.parse(raw))) {
      const bytes = name === 'package.json' ? expectedPackagedManifest(raw, packager.defaultSanitizePackageJson)
        : await fsp.readFile(path.join(source, name));
      const file = path.join(stage, name);
      await fsp.mkdir(path.dirname(file), { recursive: true });
      await fsp.writeFile(file, bytes);
      files.push({ path: name, sizeBytes: bytes.length, sha256: sha(bytes) });
    }
    await asar.createPackage(stage, archive);
    await fsp.writeFile(launcher, 'inert launcher identity');
    const pin = async file => { const bytes = await fsp.readFile(file); return { sizeBytes: bytes.length, sha256: sha(bytes) }; };
    const content = Buffer.from(JSON.stringify({ status: 'build-verified-runtime-acceptance-pending', version: '0.7.0-beta.3',
      runtimeSelection: { enginePair: REGULAR_WINDOWS_PAIR }, tools: { electron: '44.7.0', '@electron/packager': '20.3.0' },
      git: { commit: 'a'.repeat(40) }, packageDir: directory, asar: { ...await pin(archive), files }, executable: await pin(launcher) }));
    await fsp.writeFile(reportFile, content);
    const result = await inspect({ sourceRoot: source, reportFile, reportSha256: sha(content) });
    assert.equal(result.status, 'projection-readback-only-requires-independent-packaged-media-proof');
    assert.deepEqual(result.archive, await pin(archive));
    assert.equal(result.packagedManifestSha256, files.find(row => row.path === 'package.json').sha256);
    await assert.rejects(inspect({ sourceRoot: source, reportFile, reportSha256: '0'.repeat(64) }));
    const mismatch = Buffer.from(JSON.stringify({ ...JSON.parse(content), version: '0.7.0-alpha.1' }));
    await fsp.writeFile(reportFile, mismatch);
    await assert.rejects(inspect({ sourceRoot: source, reportFile, reportSha256: sha(mismatch) }), /version must match/);
    await fsp.writeFile(reportFile, content);
    await fsp.writeFile(path.join(source, 'ui/locale-catalog.js'), 'not the originally packed producer');
    await assert.rejects(inspect({ sourceRoot: source, reportFile, reportSha256: sha(content) }),
      /Existing loose-source qualification must already pass/);
  } finally {
    await fsp.unlink(path.join(source, 'node_modules'));
  }
});


function catalogInPackagedMain({ approval, app, archive, originalFs = fs, virtualFs, fixtureSource, host = {}, missingReader = false, stockApproval = false }) {
  const vm = require('node:vm');
  const requireFromCatalog = createRequire(candidateCatalog);
  const realReader = require('../src/packaged-resolve-projection.cjs');
  const module = { exports: {} };
  let source = productionCatalog;
  if (fixtureSource) {
    source = source.replace(/^const RESOLVE_PRODUCERS = Object\.freeze\(\{[\s\S]*?\}\);$/m,
      'const RESOLVE_PRODUCERS = Object.freeze(' + JSON.stringify(fixtureSource.pins) + ');');
    assert.notEqual(source, productionCatalog);
  }
  const slot = /^const RESOLVE_PACKAGED_APPROVAL = Object\.freeze\(\{[\s\S]*?\n\}\);\r?$/m;
  assert.match(source, slot);
  if (!stockApproval) source = source.replace(slot, 'const RESOLVE_PACKAGED_APPROVAL = ' + JSON.stringify(approval ?? null) + ';');
  const processSnapshot = { type:'browser', platform:'win32', arch:'x64',
    resourcesPath:path.dirname(archive), versions:{ electron:'44.7.0' }, ...host };
  vm.compileFunction(source, ['require','module','exports','process'], { filename:candidateCatalog })(
    name => {
      if (name === 'electron') return { app };
      if (name === './source-catalog-seals.cjs' && fixtureSource) return {
        verifySourceCatalogSeals: pins => verifySourceCatalogSeals(pins, fixtureSource.root),
      };
      if (name === './packaged-resolve-projection.cjs' && missingReader) throw Error('Missing reader module');
      if (name === './packaged-resolve-projection.cjs') return {
        readPackagedResolve: (args, current) => realReader.readPackagedResolve(args,current,originalFs,virtualFs),
      };
      return requireFromCatalog(name);
    }, module, module.exports, processSnapshot);
  return module.exports.loadResolveEncodePolicies();
}

test('stock loader binds 110 fixture producers and requires separate ASAR approval', async t => {
  const f = await fixture(t, () => {}, true);
  assert.equal(Object.keys(f.args.sourcePins).length,110);
  assert.equal(catalogInPackagedMain(f).length,0);
  assert.equal(catalogInPackagedMain({ ...f, fixtureSource: null, stockApproval: true }).length, 0,
    'The reviewed producer map cannot enable synthetic ASAR members.');
  const approved = { ...f, approval:f.args.approval };
  const rows = catalogInPackagedMain(approved);
  assert.equal(rows.length,1);
  assert.equal(rows[0].evidenceIds.length,12);
  assert.equal(catalogInPackagedMain({ ...approved, fixtureSource: null }).length, 0,
    'Fixture approval cannot enable the live catalog.');
  assert.equal(rows[0].evidenceIds.at(-1),'resolve-packaged:sha256:' + f.args.approval.packagedEvidenceSha256);
  for (const host of [{platform:'linux'},{arch:'arm64'},{versions:{electron:'44.7.1'}},{resourcesPath:'.'}])
    assert.equal(catalogInPackagedMain({...approved,host}).length,0);
  assert.equal(catalogInPackagedMain({...approved,app:{isPackaged:true,getAppPath:()=>f.resourcesPath}}).length,0);
  assert.equal(catalogInPackagedMain({...approved,missingReader:true}).length,0);
  const loose = catalogInPackagedMain({...approved,app:{isPackaged:false}});
  assert.equal(loose.length, 1);
  assert.equal(loose[0].evidenceIds.length, 11);
  assert.deepEqual(loose[0].evidenceIds, rows[0].evidenceIds.slice(0, -1));
  assert.equal(catalogInPackagedMain({...approved,approval:{ ...f.args.approval, packagedReaderSha256:'0'.repeat(64) }}).length,0);
});

test('stock fixture rejects tampered locale, desktop controls or wrapped reader and rejects noncanonical member names', async t => {
  for (const name of [locale,localeCatalog,'ui/desktop.js','ui/desktop.css',reader]) {
    const f = await fixture(t, async stage => {
      const file = path.join(stage,name);
      const bytes = await fsp.readFile(file); bytes[0] ^= 1;
      await fsp.writeFile(file,bytes);
    },true);
    assert.equal(catalogInPackagedMain({...f,approval:f.args.approval}).length,0,name);
  }
  const f = await fixture(t, () => {}, true);
  for (const name of ['ui/locale-extra.js','ui/locale.js\n','ui/../ui/locale.js','ui\\locale.js'])
    assert.equal(readPackagedResolve({...f.args,sourcePins:{...f.args.sourcePins,[name]:'a'.repeat(64)}},f.app,fs,f.virtualFs),false,name);
});
