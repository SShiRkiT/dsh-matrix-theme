/** Regression tests for the guards themselves; no build, browser, or dependencies. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { collectAuditFiles, inspectFeatureContracts, inspectModuleInitialization, inspectRemovedStreaming, inspectStylesheet, projectRoot, runStaticChecks, scanSecurityText } from './check-static.mjs';

let passed = 0;
function test(name, run) {
  try { run(); passed++; }
  catch (error) { error.message = name + ': ' + error.message; throw error; }
}
const scoped = 'html[data-dsh-matrix]';
const inspect = (css) => inspectStylesheet(css).failures;
const rule = (declaration, selector = scoped + ' .sample') => selector + ' { ' + declaration + ' }';

test('comma-list tails and same-line rules are checked independently', () => {
  assert.ok(inspect(rule('color:red', scoped + ' .ok, textarea')).some((item) => item.includes('unscoped')));
  assert.ok(inspect(rule('color:red') + ' body {color:red}').some((item) => item.includes('unscoped')));
});
test('universal selectors are not exempt from scoping', () => assert.ok(inspect('* {color:red}').length));
test('at-rule descendants cannot bypass the marker', () => assert.ok(inspect('@media (width > 1px) { @supports (display: grid) { body {color:red} } }').length));
test('nested conditional scoped rules are accepted', () => assert.deepEqual(inspect('@media (width > 1px) { @supports (display: grid) { ' + rule('display:grid') + ' } }'), []));
test('root marker attribute order is not significant', () => assert.deepEqual(inspect(rule('color:red', 'html[data-windows-titlebar][data-dsh-matrix]:has(body) > body')), []));
for (const selector of ['html:not([data-dsh-matrix]) body', 'html:has([data-dsh-matrix]) body', 'body [data-dsh-matrix]', scoped + ' + body', scoped + ' ~ body', 'html[data-copy="[data-dsh-matrix]"] body']) {
  test('reject false root gate: ' + selector, () => assert.ok(inspect(rule('color:red', selector)).length));
}
test('functional selector commas do not split branches', () => assert.deepEqual(inspect(rule('color:red', scoped + ' :is(textarea, [contenteditable])')), []));
test('scoped universals and comments remain valid', () => assert.deepEqual(inspect('/* body {} */' + rule('color:red', scoped + ' *')), []));
test('keyframe percentages are valid only in namespaced keyframes', () => {
  assert.deepEqual(inspect('@keyframes mx-test { 0%, 50% {opacity:0} to {opacity:1} }'), []);
  assert.ok(inspect('@keyframes host-test { from {opacity:0} to {opacity:1} }').length);
  assert.ok(inspect('@keyframes mx-test { body {opacity:0} }').length);
});
for (const css of ['@import "remote.css";', '@font-face {font-family:bad}', '@page {margin:0}', scoped + ' {color:red']) {
  test('reject global or unterminated CSS: ' + css, () => assert.ok(inspect(css).length));
}
for (const declaration of ['font-size:12px', 'font-family:serif', 'font:12px serif', '--dsw-font-family:serif']) {
  test('reject typography override: ' + declaration, () => assert.ok(inspect(rule(declaration)).length));
}
test('font inherit is explicitly safe', () => assert.deepEqual(inspect(rule('font:inherit')), []));
for (const property of ['mask-image', '-webkit-mask-image']) {
  test('allow only linear masking on ' + property, () => assert.deepEqual(inspect(rule(property + ':linear-gradient(to bottom,transparent,#000)')), []));
  for (const name of ['radial-gradient', 'conic-gradient', 'repeating-linear-gradient', '-webkit-linear-gradient']) {
    test('reject non-linear mask ' + property + '/' + name, () => assert.ok(inspect(rule(property + ':' + name + '(red,blue)')).length));
  }
}
for (const property of ['background', 'background-image', 'mask', '-webkit-mask', '--fake-mask-image', 'border-image']) {
  test('reject gradient on ' + property, () => assert.ok(inspect(rule(property + ':linear-gradient(red,blue)')).length));
}
test('case-insensitive and whitespace gradient detection', () => assert.ok(inspect(rule('BACKGROUND:LINEAR-GRADIENT (red,blue)')).length));
test('mask allowlisting cannot swallow later background declarations', () => assert.ok(inspect(rule('mask-image:linear-gradient(red,blue); background-image:linear-gradient(red,blue)')).length));
test('escaped function/property spellings fail closed', () => assert.ok(inspect(rule('background:l' + String.fromCharCode(92) + '69near-gradient(red,blue)')).length));
test('semicolons/braces inside data URLs stay inside the value', () => assert.deepEqual(inspect(rule('background:url("data:image/svg+xml;utf8,<svg>{}</svg>");color:red')), []));
for (const selector of [scoped + ' textarea', scoped + '[data-mx-cursor-active="true"] textarea', scoped + '[data-mx-cursor-active="true"] [contenteditable="true"]']) {
  test('global native caret hiding rejected: ' + selector, () => assert.ok(inspect(rule('caret-color:transparent!important', selector)).length));
}
test('caret hiding is active AND composer-specific', () => assert.deepEqual(inspect(rule('caret-color:transparent!important', scoped + '[data-mx-cursor-active="true"] textarea[data-phase]')), []));
test('opaque black caret is not mistaken for transparent', () => assert.deepEqual(inspect(rule('caret-color:#000', scoped + ' textarea')), []));
test('transparent hex/alpha carets also require a composer gate', () => {
  for (const color of ['#0000', '#ffffff00', 'rgba(0,0,0,0)', 'rgb(0 0 0 / 0)', 'hsl(0 0% 0% / 0%)']) assert.ok(inspect(rule('caret-color:' + color)).length);
});

const safeMask = 'linear-gradient(to bottom, transparent, #000 min(20px,35%), #000 max(calc(100% - 20px),65%), transparent)';
const nativeSelectors = scoped + ' [data-mx-think-native-root="1"] [data-disclosure-header] + .body, ' + scoped + ' [data-mx-think-native="1"]';
const boundedCSS = rule('max-height:20em;overflow-y:auto;mask-image:' + safeMask + ';-webkit-mask-image:' + safeMask, nativeSelectors);
const unboundedSelectors = scoped + ' [data-mx-think-unbounded="1"] [data-disclosure-header] + .body, '
  + scoped + ' [data-mx-think-unbounded="1"] [data-mx-think-native="1"]';
const unboundedCSS = rule('max-height:none!important;mask-image:none!important;-webkit-mask-image:none!important', unboundedSelectors);
const featureCSS = boundedCSS + unboundedCSS;
const contractSources = {
  'src/modules/think-preview.js': "const NATIVE='data-mx-think-native'; const ROOT='data-mx-think-native-root'; const EXPANDED='data-mx-think-unbounded'; function attachNative() {} const config={thinkMaxLines:24,thinkAlwaysExpanded:false}; const height='--mx-think-max-height'; module.exports={mountThinkPreview(){return {dispose(){}};}};",
  'src/modules/config-panel.js': "'fieldset' 'legend' unit:'ms' disabled resetSettings",
};
const contracts = (css = featureCSS, sources = contractSources) => inspectFeatureContracts([inspectStylesheet(css)], sources);
test('native-only runtime, first-paint caps, safe fades and active unbounded override pass', () => assert.deepEqual(contracts(), []));
test('native-root and unbounded markers may share the same root compound', () => assert.deepEqual(contracts(boundedCSS + unboundedCSS.replace('[data-mx-think-unbounded="1"] [data-disclosure-header]', '[data-mx-think-native-root="1"][data-mx-think-unbounded="1"] [data-disclosure-header]')), []));
test('native-root marker cannot stand in for the distinct native body marker', () => assert.ok(contracts(featureCSS, { ...contractSources, 'src/modules/think-preview.js': contractSources['src/modules/think-preview.js'].replace("NATIVE='data-mx-think-native'", "NATIVE='missing'") }).some((item) => item.endsWith('data-mx-think-native'))));
test('native height override can inherit mask/overflow from shared rule', () => assert.deepEqual(contracts(featureCSS + rule('max-height:var(--mx-think-max-height)!important', scoped + ' [data-mx-think-native="1"]')), []));
for (const gate of ['[data-mx-think-unbounded]', '[data-mx-think-unbounded="0"]', ':not([data-mx-think-unbounded="1"])', ':has([data-mx-think-unbounded="1"])']) {
  test('unbounded exception rejects an inactive or indirect gate: ' + gate, () => assert.ok(contracts(boundedCSS + unboundedCSS.replaceAll('[data-mx-think-unbounded="1"]', gate)).length));
}
test('unbounded override cannot hide missing default caps', () => assert.ok(contracts(boundedCSS.replace('max-height:20em;', '') + unboundedCSS).length));
test('an unguarded selector sharing an unbounded rule cannot remove default caps', () => assert.ok(contracts(featureCSS + rule('max-height:none;mask-image:none;-webkit-mask-image:none', unboundedSelectors + ', ' + scoped + ' [data-mx-think-native="1"]')).length));
for (const property of ['max-height', 'mask-image', '-webkit-mask-image']) {
  test('unbounded mode must explicitly remove ' + property, () => assert.ok(contracts(boundedCSS + unboundedCSS.replace(property + ':none!important', property + ':inherit')).length));
}
test('a native-only fixture must explicitly include the unbounded gate', () => assert.ok(contracts(boundedCSS).some((item) => item.includes('unbounded'))));
for (const [from, to] of [['min(20px,35%)', '20px'], ['65%', '50%'], ['max-height:20em;', ''], ['overflow-y:auto;', '']]) {
  test('native feature contract rejects missing ' + from, () => assert.ok(contracts(featureCSS.replaceAll(from, to)).length));
}
test('native fades cannot be replaced by multiple mask layers', () => assert.ok(contracts(featureCSS.replaceAll(safeMask, safeMask + ',' + safeMask)).length));
for (const marker of ['data-mx-think-native-root', 'data-mx-think-native']) {
  test('native CSS guard requires ' + marker, () => assert.ok(contracts(featureCSS.replaceAll(marker, 'other-native')).length));
}
for (const token of ['data-mx-think-native-root', 'data-mx-think-native', 'data-mx-think-unbounded', 'attachNative', 'thinkMaxLines', 'thinkAlwaysExpanded', '--mx-think-max-height']) {
  test('native runtime guard rejects missing ' + token, () => assert.ok(contracts(featureCSS, { ...contractSources, 'src/modules/think-preview.js': contractSources['src/modules/think-preview.js'].replaceAll(token, 'missing') }).length));
}
for (const token of ['fieldset', 'unit', 'disabled', 'resetSettings']) {
  test('configuration structural guard rejects missing ' + token, () => assert.ok(contracts(featureCSS, { ...contractSources, 'src/modules/config-panel.js': contractSources['src/modules/config-panel.js'].replace(token, 'missing') }).length));
}
for (const statement of ['ctx.locale.bind(namespace)', 'ctx.locale?.bind(namespace)', 'ctx["locale"].bind(namespace)']) {
  test('unsupported locale API rejected: ' + statement, () => assert.ok(contracts(featureCSS, { ...contractSources, 'src/extra.js': statement }).some((item) => item.includes('locale.bind'))));
}
test('non-bind translation calls are outside this negative API guard', () => assert.deepEqual(contracts(featureCSS, { ...contractSources, 'src/extra.js': 'ctx.locale.text(namespace, key)' }), []));

const retiredTokens = [
  'stream-pacer', 'turn-streamer', 'createStreamPacer', 'createProgressiveMirror', 'mountTurnStreamer',
  'data-mx-stream-', 'data-mx-think-stage', 'data-mx-think-staged', 'data-mx-think-source-hidden',
];
for (const token of retiredTokens) {
  for (const file of ['src/nested/feature.js', 'lib/client.js']) {
    test('production anti-regression rejects ' + token + ' in ' + file, () => assert.ok(inspectRemovedStreaming(token, file).some((item) => item.includes(token))));
  }
}
test('retired module paths are rejected even when their source is empty', () => {
  for (const module of ['stream-pacer', 'turn-streamer']) assert.ok(inspectRemovedStreaming('', 'src/modules/' + module + '.js').length);
});
test('retired markers are forbidden in nested CSS/data and comments, case-insensitively', () => {
  for (const file of ['src/nested/theme.css', 'src/nested/metadata.json', 'src/nested/notes.txt']) assert.ok(inspectRemovedStreaming('/* DATA-MX-STREAM-STAGE */', file).length);
});
test('test migration fixtures and negative token strings remain allowed', () => {
  assert.deepEqual(inspectRemovedStreaming(retiredTokens.join(' '), 'scripts/check-native.mjs'), []);
  assert.deepEqual(inspectRemovedStreaming(retiredTokens.join(' '), 'tests/storage-migration.js'), []);
  assert.deepEqual(inspectRemovedStreaming('thinkStreamSmooth toolStreamSmooth responseStreamSmooth', 'src/store.js'), []);
});
test('native markers and textarea caret mirrors are not retired stream artifacts', () => assert.deepEqual(inspectRemovedStreaming('data-mx-think-native-root data-mx-think-native data-mx-think-unbounded data-dsh-matrix-caret-mirror', 'src/native.js'), []));

const moduleSources = {
  'src/index.js': "const helper = require('./nested/helper'); const css = require('./nested/theme.css'); module.exports = { helper, css };",
  'src/nested/helper.js': "module.exports = { apply() { return require('react'); } };",
  'src/nested/theme.css': 'html[data-dsh-matrix] {color:inherit}',
  'src/modules/native-helper.js': 'module.exports = { mount: () => ({ dispose() {} }) };',
};
test('all-source initialization allows local JS/CSS and lazy host dependencies', () => assert.deepEqual(inspectModuleInitialization(moduleSources), []));
test('comments and strings mentioning host require are not calls', () => assert.deepEqual(inspectModuleInitialization({ 'src/safe.js': '// require("react")\nmodule.exports = "require(react)";' }), []));
for (const source of ["require('react')", "const host = require; host('react')", "(() => require('react'))()", "try { require('react'); } catch {}", "require(null)"]) {
  test('new or unreferenced modules cannot make top-level host calls: ' + source, () => assert.ok(inspectModuleInitialization({ ...moduleSources, 'src/modules/orphan.js': source }).some((item) => item.includes('orphan.js: top-level host require'))));
}
for (const [name, source] of [['escape', "require('../../outside')"], ['missing', "require('./missing')"], ['syntax', 'const ='], ['browser', 'document.documentElement']]) {
  test('module initialization rejects ' + name + ' without leaking source', () => assert.ok(inspectModuleInitialization({ 'src/orphan.js': source }).length));
}
test('circular local modules use CommonJS partial exports', () => assert.deepEqual(inspectModuleInitialization({
  'src/a.js': "exports.a = 1; exports.b = require('./b').b;", 'src/b.js': "exports.b = require('./a').a;",
}), []));

// Compose synthetic credentials/paths so audit inputs never contain real-looking
// leaks simply to test the leak scanner. No fixture text is echoed on failure.
const fakeSecret = ['sk', '-', 'x'.repeat(32)].join('');
const machinePath = ['D', ':', String.fromCharCode(92), 'private-machine', String.fromCharCode(92), 'repo'].join('');
const leaks = [
  ['api', '_key', ': "', 'x'.repeat(24), '"'].join(''), fakeSecret,
  ['client', '_secret', ': "', 'x'.repeat(24), '"'].join(''),
  ['pass', 'word', '="', 'x'.repeat(24), '"'].join(''),
  ['?', 'token', '=', 'x'.repeat(30)].join(''),
  ['ghp', '_', 'x'.repeat(36)].join(''), ['github', '_pat_', 'x'.repeat(40)].join(''),
  ['npm', '_', 'x'.repeat(36)].join(''), ['AK', 'IA', 'A'.repeat(16)].join(''),
  ['-----BEGIN ', 'PRIVATE KEY-----'].join(''), ['Bearer', ' ', 'x'.repeat(30)].join(''),
  machinePath,
  ['/', 'Users', '/private-person/project/'].join(''), ['/', 'home', '/private-person/project/'].join(''),
];
for (let index = 0; index < leaks.length; index++) test('security rule catches synthetic leak #' + index, () => assert.ok(scanSecurityText(leaks[index]).length));
test('diagnostics never repeat a credential', () => assert.ok(scanSecurityText(fakeSecret).every((message) => !message.includes(fakeSecret))));
test('safe package metadata does not trip credential checks', () => assert.deepEqual(scanSecurityText('{"name":"dsh-matrix-theme","version":"1.0.0"}'), []));
const examplePath = ['D', ':', '/path/to/example'].join('');
test('README path/to placeholder is allowed, source paths are not', () => {
  assert.deepEqual(scanSecurityText(examplePath, 'README.en.md'), []);
  assert.ok(scanSecurityText(examplePath, 'src/example.js').length);
});
test('escaped JSON Windows paths are still detected', () => assert.ok(scanSecurityText(JSON.stringify(machinePath)).length));
function withAuditFixture(run) {
  const prefix = 'matrix-static-';
  const temporary = path.resolve(os.tmpdir());
  const root = fs.mkdtempSync(path.join(temporary, prefix));
  const fixture = {
    ...moduleSources,
    'src/nested/settings.json': '{}',
    'src/modules/think-preview.js': contractSources['src/modules/think-preview.js'],
    'src/modules/config-panel.js': "'fieldset'; 'legend'; const control = { unit:'ms', disabled:false }; function resetSettings() {}",
    'src/styles/matrix.css': rule('color:inherit'),
    'src/styles/features.css': featureCSS,
    'scripts/check-new-engine.mjs': '// discovered automatically',
    'lib/client.js': '', 'lib/index.js': '', 'package.json': '{}', 'cordis.patch.yml': '', 'skin.json': '{}',
  };
  try {
    for (const [file, text] of Object.entries(fixture)) {
      const absolute = path.join(root, file);
      fs.mkdirSync(path.dirname(absolute), { recursive: true });
      fs.writeFileSync(absolute, text);
    }
    run(root);
  } finally {
    assert.equal(path.dirname(root), temporary);
    assert.ok(path.basename(root).startsWith(prefix));
    fs.rmSync(root, { recursive: true, force: true });
  }
}
test('all-source audit passes an independent dependency-free native fixture', () => withAuditFixture((root) => assert.deepEqual(runStaticChecks(root).failures, [])));
for (const file of ['src/nested/retired.txt', 'lib/client.js']) {
  test('integrated audit rejects retired production tokens in ' + file, () => withAuditFixture((root) => {
    fs.writeFileSync(path.join(root, file), '/* ' + retiredTokens.join(' ') + ' */');
    const audit = runStaticChecks(root);
    assert.ok(audit.files.includes(file));
    for (const token of retiredTokens) assert.ok(audit.failures.some((item) => item.startsWith(file + ':') && item.includes('removed streaming artifact') && item.includes(token)));
  }));
}
test('integrated audit rejects an empty retired module by filename', () => withAuditFixture((root) => {
  fs.writeFileSync(path.join(root, 'src/modules/stream-pacer.js'), '');
  assert.ok(runStaticChecks(root).failures.some((item) => item.startsWith('src/modules/stream-pacer.js:') && item.includes('removed streaming artifact')));
}));
test('integrated audit allows migration keys and negative examples in test scripts', () => withAuditFixture((root) => {
  fs.writeFileSync(path.join(root, 'scripts/check-migration.mjs'), '// thinkStreamSmooth toolStreamSmooth responseStreamSmooth ' + retiredTokens.join(' '));
  assert.deepEqual(runStaticChecks(root).failures, []);
}));
test('new nested CSS keeps root, mask-only and security gates; orphan JS keeps host gate', () => withAuditFixture((root) => {
  const cssFile = 'src/nested/native.css';
  const jsFile = 'src/nested/orphan.js';
  fs.writeFileSync(path.join(root, cssFile), '/* ' + fakeSecret + ' */ body { background:linear-gradient(red,blue); }');
  fs.writeFileSync(path.join(root, jsFile), "try { require('react'); } catch {}\n// " + machinePath);
  const audit = runStaticChecks(root);
  assert.ok(audit.files.includes(cssFile));
  assert.ok(audit.files.includes(jsFile));
  for (const message of ['unscoped CSS', 'only mask-image', 'provider credential']) assert.ok(audit.failures.some((item) => item.startsWith(cssFile + ':') && item.includes(message)));
  for (const message of ['top-level host require', 'Windows absolute machine path']) assert.ok(audit.failures.some((item) => item.startsWith(jsFile + ':') && item.includes(message)));
  assert.ok(audit.failures.every((item) => !item.includes(fakeSecret) && !item.includes(machinePath)));
}));
test('module failure diagnostics never repeat a credential', () => assert.ok(inspectModuleInitialization({ 'src/leak.js': 'throw new Error(' + JSON.stringify(fakeSecret) + ')' }).every((message) => !message.includes(fakeSecret))));
test('discovery covers all current matching files, including nested modules and styles', () => {
  const { files, failures } = collectAuditFiles(projectRoot);
  assert.deepEqual(failures, []);
  const discovered = new Set(files);
  for (const relative of fs.readdirSync(projectRoot, { recursive: true }).map((file) => String(file).split(path.sep).join('/'))) {
    if (/^(?:src\/.+|scripts\/[^/]+[.]mjs|README[^/]*[.]md|lib\/client[.]js|package[.]json)$/i.test(relative) && fs.statSync(path.join(projectRoot, relative)).isFile()) {
      assert.ok(discovered.has(relative), 'missing audit coverage: ' + relative);
    }
  }
  for (const required of ['src/styles/matrix.css', 'src/styles/features.css', 'lib/client.js', 'package.json', 'scripts/build.mjs', 'scripts/check.mjs']) assert.ok(discovered.has(required));
});
console.log('OK: ' + passed + ' static/security guard regressions (parser, gradients, carets, fades, native caps/unbounded gates, removed-stream rejection, config, secrets, module initialization and recursive discovery).');
