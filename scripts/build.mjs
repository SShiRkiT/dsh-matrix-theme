/** Zero-dependency CommonJS packer for the host's classic-script loader. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(root, 'src');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const verifyOnly = process.argv.includes('--check');
if (process.argv.slice(2).some((argument) => argument !== '--check')) throw new Error('Usage: node scripts/build.mjs [--check]');
const sources = [];
function collect(directory) {
  if (fs.lstatSync(directory).isSymbolicLink()) throw new Error('Symlinked source directory is not allowed');
  for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const absolute = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error('Symlinked source is not allowed: ' + path.relative(root, absolute));
    if (entry.isDirectory()) collect(absolute);
    else if (/\.(?:js|css)$/.test(entry.name)) {
      const id = './' + path.relative(sourceRoot, absolute).split(path.sep).join('/');
      const text = fs.readFileSync(absolute, 'utf8');
      const body = entry.name.endsWith('.css') ? 'module.exports = ' + JSON.stringify(text) + ';' : text;
      new vm.Script('(function(require, module, exports) {\n' + body + '\n})', { filename: id });
      sources.push(JSON.stringify(id) + ': function(require, module, exports) {\n' + body + '\n}');
    }
  }
}
function createRuntime(hostRequire, modules) {
  const cache = Object.create(null);
  const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  function load(request, parent = './index.js') {
    if (!request.startsWith('.')) return hostRequire(request);
    const parts = parent.split('/').slice(0, -1);
    for (const part of request.split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') {
        if (parts.length <= 1) throw new Error('Module escapes source root: ' + request);
        parts.pop();
      } else parts.push(part);
    }
    const resolved = parts.join('/');
    const id = [resolved, resolved + '.js', resolved + '/index.js'].find((candidate) => owns(modules, candidate));
    if (!id) throw new Error('Unknown local module: ' + request + ' from ' + parent);
    if (owns(cache, id)) return cache[id].exports;
    const module = { exports: {} };
    cache[id] = module;
    try { modules[id]((name) => load(name, id), module, module.exports); }
    catch (error) { delete cache[id]; throw error; }
    return module.exports;
  }
  const exports = load('./index.js');
  Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
  return exports;
}
collect(sourceRoot);
const output = 'window.__ModuleLoader__.load({\n  id: ' + JSON.stringify(pkg.name) + ',\n' +
  '  factory: function(hostRequire) {\n    var modules = {\n' + sources.join(',\n') + '\n    };\n' +
  '    return (' + createRuntime.toString() + ')(hostRequire, modules);\n  }\n});\n';

// Evaluate the registration and entry without supplying any host dependencies.
let registration;
vm.runInNewContext(output, {
  window: { __ModuleLoader__: { load: (value) => { registration = value; } } }, console,
}, { filename: 'lib/client.js' });
if (!registration) throw new Error('built bundle did not register a module factory');
const exportsProbe = registration.factory((name) => { throw new Error('unexpected require(' + name + ')'); });
for (const key of ['inject', 'apply', 'MATRIX_TOKENS', 'INTERNALS']) {
  if (!(key in exportsProbe)) throw new Error('Missing browser export: ' + key);
}
const clientFile = path.join(root, 'lib', 'client.js');
if (verifyOnly) {
  if (!fs.existsSync(clientFile) || fs.readFileSync(clientFile, 'utf8') !== output) {
    throw new Error('lib/client.js is stale or missing; run npm run build before npm run check');
  }
  console.log('OK: lib/client.js exactly matches current sources (' + Buffer.byteLength(output) + ' bytes).');
} else {
  // A production build only writes its declared browser artifact, not local
  // preview/debug files outside the source/scripts/lib task boundary.
  const directory = path.dirname(clientFile);
  if ((fs.existsSync(directory) && fs.lstatSync(directory).isSymbolicLink())
    || (fs.existsSync(clientFile) && fs.lstatSync(clientFile).isSymbolicLink())) throw new Error('Symlinked build output is not allowed');
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(clientFile, output);
  console.log('built lib/client.js (' + Buffer.byteLength(output) + ' bytes) as ' + pkg.name);
}
