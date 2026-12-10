/** Dependency-free source/security guards; deliberately not a browser audit. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Discover, rather than enumerate, files so a newly added engine or README is covered.
export function collectAuditFiles(root) {
  const files = new Set();
  const failures = [];
  const add = (relative) => {
    const absolute = path.join(root, relative);
    if (!fs.existsSync(absolute)) { failures.push(relative + ': required audit input missing'); return; }
    if (fs.lstatSync(absolute).isSymbolicLink()) {
      failures.push(relative + ': symlinks are not allowed in audit inputs'); return;
    }
    files.add(relative.split(path.sep).join('/'));
  };
  const walk = (relative, accept, recursive = true) => {
    const directory = path.join(root, relative);
    if (!fs.existsSync(directory)) { failures.push(relative + ': required audit directory missing'); return; }
    if (fs.lstatSync(directory).isSymbolicLink()) {
      failures.push(relative + ': symlinked audit directories are not allowed'); return;
    }
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const child = path.join(relative, entry.name);
      if (entry.isSymbolicLink()) failures.push(child + ': symlinks are not allowed in audit inputs');
      else if (entry.isDirectory() && recursive) walk(child, accept);
      else if (entry.isFile() && accept(entry.name)) add(child);
    }
  };
  walk('src', () => true);
  walk('scripts', (name) => name.endsWith('.mjs'), false);
  for (const name of fs.readdirSync(root).filter((name) => /^README.*[.]md$/i.test(name))) add(name);
  for (const name of ['lib/client.js', 'lib/index.js', 'package.json', 'cordis.patch.yml', 'skin.json']) add(name);
  return { files: [...files].sort(), failures };
}

// Report rule names, never the matched credential or its surrounding line.
export function scanSecurityText(text, file = '<input>') {
  const rules = [
    ['API credential assignment', /api[_-]?key\s*["']?\s*[:=]/i],
    ['provider credential', /\bsk-(?:proj-)?[a-z0-9_-]{16,}/i],
    ['URL token', /\btoken=[a-z0-9._~-]{20,}/i],
    ['credential literal', /\b(?:access[_-]?token|client[_-]?secret|password|passwd)\s*["']?\s*[:=]\s*["'][^"'\r\n]{8,}["']/i],
    ['GitHub credential', /\b(?:gh[pousr]_[a-z0-9]{30,}|github_pat_[a-z0-9_]{30,})/i],
    ['npm credential', /\bnpm_[a-z0-9]{30,}/i],
    ['cloud access key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
    ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
    ['bearer credential', /\bBearer\s+[a-z0-9._~+/-]{24,}/i],
    ['Windows absolute machine path', /(?:^|[\s"'\x60(=])[a-z]:[\\/][^\s"'\x60<>)]{2,}/im],
    ['user home machine path', /(?:^|[\s"'\x60(=])(?:\/(?:Users|home)\/[^/\s]+\/|\/(?:mnt\/)?[a-z]\/(?:Users|AI[ _-]workstation)\/)/im],
    ['desktop implementation path', /DeepseekHarness[\\/]+Desktop[\\/]+resources/i],
  ];
  // JSON/JS often quote Windows backslashes; normalize without dropping evidence.
  let normalized = text.replace(/\\\\/g, '\\');
  if (/^README.*[.]md$/i.test(path.basename(file))) {
    normalized = normalized.replace(/[a-z]:[\\/]path[\\/]to[\\/]/gi, '<example>/');
  }
  return rules.filter(([, expression]) => expression.test(normalized)).map(([name]) => file + ': forbidden ' + name);
}

function withoutComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
}

// CSS is small and intentionally unnested. Tokenize balanced blocks and values;
// a regex over selector lines misses comma tails, same-line rules and @media.
function splitTopLevel(text, separator) {
  const parts = [];
  let start = 0, depth = 0, brackets = 0, quote = '';
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '\\') { index++; continue; }
    if (quote) { if (char === quote) quote = ''; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '(') depth++;
    else if (char === ')') depth--;
    else if (char === '[') brackets++;
    else if (char === ']') brackets--;
    else if (char === separator && depth === 0 && brackets === 0) {
      parts.push(text.slice(start, index).trim()); start = index + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts;
}

function isScopedSelector(selector) {
  if (!/^html(?=$|[.#[:])/.test(selector)) return false;
  let cursor = 4, marked = false;
  // Only attributes directly on the first html compound may supply the gate;
  // :not([data-dsh-matrix]) and descendant markers do not scope a rule.
  while (cursor < selector.length) {
    if (selector[cursor] === '[') {
      const start = cursor++;
      let quote = '';
      while (cursor < selector.length) {
        const char = selector[cursor++];
        if (char === '\\') { cursor++; continue; }
        if (quote) { if (char === quote) quote = ''; }
        else if (char === '"' || char === "'") quote = char;
        else if (char === ']') break;
      }
      if (/^\[data-dsh-matrix\]$/.test(selector.slice(start, cursor))) marked = true;
    } else if (/[.#]/.test(selector[cursor])) {
      cursor++;
      const token = /^[\w-]+/.exec(selector.slice(cursor));
      if (!token) return false;
      cursor += token[0].length;
    } else if (selector[cursor] === ':') {
      const token = /^::?[\w-]+/.exec(selector.slice(cursor));
      if (!token) return false;
      cursor += token[0].length;
      if (selector[cursor] === '(') {
        let depth = 1, quote = '';
        for (cursor++; cursor < selector.length && depth; cursor++) {
          const char = selector[cursor];
          if (char === '\\') { cursor++; continue; }
          if (quote) { if (char === quote) quote = ''; }
          else if (char === '"' || char === "'") quote = char;
          else if (char === '(') depth++;
          else if (char === ')') depth--;
        }
        if (depth) return false;
      }
    } else break;
  }
  return marked && !/^\s*(?:[+~]|\|\|)/.test(selector.slice(cursor));
}

export function inspectStylesheet(text, file = '<css>') {
  const failures = [];
  const rules = [];
  const css = withoutComments(text);
  const fail = (message) => failures.push(file + ': ' + message);
  function declarations(body, selectors, inKeyframes) {
    const entries = [];
    for (const declaration of splitTopLevel(body, ';').filter(Boolean)) {
      const colon = declaration.indexOf(':');
      if (colon < 1) { fail('invalid declaration: ' + declaration.slice(0, 60)); continue; }
      const property = declaration.slice(0, colon).trim().toLowerCase();
      const value = declaration.slice(colon + 1).trim();
      entries.push({ property, value });
      // CSS escapes and nesting are not used here; fail closed rather than let
      // escaped property/function names bypass typography/gradient guards.
      if (/\\|[{}]/.test(property) || /\\/.test(value)) fail('unsupported escaped or nested CSS declaration');
      if (property === 'font-family' || property === 'font-size' || /^--ds[wh]-font-family$/.test(property)
        || (property === 'font' && !/^(?:inherit|unset|revert|revert-layer)(?:\s*!important)?$/i.test(value))) {
        fail('typography must inherit DSH settings (' + property + ')');
      }
      const gradients = [...value.matchAll(/(?:[a-z-]*gradient)\s*\(/gi)].map((match) => match[0].replace(/\s*\($/, '').toLowerCase());
      if (gradients.length && (!/^(?:-webkit-)?mask-image$/.test(property) || gradients.some((name) => name !== 'linear-gradient'))) {
        fail('only mask-image/-webkit-mask-image may use linear-gradient (' + property + ')');
      }
      if (property === 'caret-color' && /(?:\btransparent\b|^#(?:[\da-f]{3}0|[\da-f]{6}00)\b|^(?:rgba?|hsla?)\([^)]*[,/]\s*0(?:\.0+)?%?\s*\))/i.test(value)) {
        for (const selector of selectors) {
          if (!/\[data-mx-cursor-active(?:\s*=\s*["']?true["']?)?\]/.test(selector)
            || !/\[(?:data-phase|data-composer-input|data-question-key|data-question-scroll)(?:\]|[\s=])/.test(selector)) {
            fail('hidden caret must be active-only and scoped to a composer, never all textareas/editables: ' + selector);
          }
        }
        if (inKeyframes) fail('keyframes may not hide the native caret');
      }
    }
    if (!inKeyframes) rules.push({ selectors, declarations: entries });
  }
  function parse(start, end, inKeyframes = false) {
    let cursor = start;
    while (cursor < end) {
      while (/\s/.test(css[cursor] || '') && cursor < end) cursor++;
      if (cursor >= end) return;
      const headerStart = cursor;
      let quote = '', parens = 0, brackets = 0;
      for (; cursor < end; cursor++) {
        const char = css[cursor];
        if (char === '\\') { cursor++; continue; }
        if (quote) { if (char === quote) quote = ''; continue; }
        if (char === '"' || char === "'") { quote = char; continue; }
        if (char === '(') parens++;
        else if (char === ')') parens--;
        else if (char === '[') brackets++;
        else if (char === ']') brackets--;
        else if (parens === 0 && brackets === 0 && (char === '{' || char === ';')) break;
      }
      if (cursor >= end) { fail('unterminated CSS rule'); return; }
      const header = css.slice(headerStart, cursor).trim();
      if (css[cursor] === ';') { fail('global statement at-rule is not allowed: ' + header); cursor++; continue; }
      const bodyStart = ++cursor;
      let depth = 1;
      quote = '';
      for (; cursor < end; cursor++) {
        const char = css[cursor];
        if (char === '\\') { cursor++; continue; }
        if (quote) { if (char === quote) quote = ''; continue; }
        if (char === '"' || char === "'") { quote = char; continue; }
        if (char === '{') depth++;
        else if (char === '}' && --depth === 0) break;
      }
      if (depth) { fail('unbalanced CSS block: ' + header); return; }
      if (header.startsWith('@')) {
        if (/^@(?:-webkit-)?keyframes\s+mx-[\w-]+$/i.test(header)) parse(bodyStart, cursor, true);
        else if (/^@(?:media|supports|container|layer|starting-style)(?:\s|$)/i.test(header)) parse(bodyStart, cursor, inKeyframes);
        else fail('unsupported/global at-rule: ' + header);
      } else {
        const selectors = splitTopLevel(header, ',');
        for (const selector of selectors) {
          if (inKeyframes) {
            if (!/^(?:from|to|(?:\d+(?:\.\d+)?|\.\d+)%)$/i.test(selector)) fail('invalid keyframe selector: ' + selector);
          } else if (!isScopedSelector(selector) || /\\/.test(selector)) {
            fail('unscoped CSS selector: ' + selector);
          }
        }
        declarations(css.slice(bodyStart, cursor), selectors, inKeyframes);
      }
      cursor++;
    }
  }
  parse(0, css.length);
  return { failures, rules };
}

// Probe every discovered JS module, including modules not yet wired into the entry.
// Like the build probe, this checks initialization purity, not hostile-code isolation.
export function inspectModuleInitialization(sources) {
  const failures = new Set();
  const cache = new Map();
  const owns = (file) => Object.prototype.hasOwnProperty.call(sources, file);
  const reject = (file, message) => {
    failures.add(file + ': ' + message);
    throw new Error('source initialization rejected');
  };
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    if (file.endsWith('.css')) { module.exports = sources[file]; return module.exports; }
    const require = (request) => {
      if (typeof request !== 'string' || !request.startsWith('.')) return reject(file, 'top-level host require is forbidden');
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), request));
      if (!resolved.startsWith('src/')) return reject(file, 'local require escapes source root');
      const target = [resolved, resolved + '.js', resolved + '/index.js'].find(owns);
      if (!target) return reject(file, 'local require target is missing');
      return load(target);
    };
    try {
      const script = new vm.Script('(function(require, module, exports) {\n' + sources[file] + '\n})(require, module, module.exports);', { filename: file });
      script.runInNewContext({ require, module }, { timeout: 1000 });
    } catch {
      // Do not echo source or exception messages: they could contain a secret.
      failures.add(file + ': module initialization must succeed without host dependencies or browser globals');
    }
    return module.exports;
  }
  for (const file of Object.keys(sources).filter((file) => /^src\/.+[.]js$/.test(file)).sort()) load(file);
  return [...failures];
}

// Only direct attributes count as gates: :not/:has arguments must never
// accidentally authorize hiding an unmarked host node.
function directAttributes(selector) {
  const attributes = [];
  let depth = 0;
  for (let index = 0; index < selector.length; index++) {
    if (selector[index] === '[') {
      const start = ++index;
      let quote = '';
      for (; index < selector.length; index++) {
        const char = selector[index];
        if (char === '\\') { index++; continue; }
        if (quote) { if (char === quote) quote = ''; }
        else if (char === '"' || char === "'") quote = char;
        else if (char === ']') break;
      }
      if (!depth) attributes.push(selector.slice(start, index).trim());
    } else if (selector[index] === '(') depth++;
    else if (selector[index] === ')') depth--;
  }
  return attributes;
}

// Streaming renderers were removed entirely. Reject both implementation paths
// and runtime markers in every source input and in the shipped browser bundle.
// Test scripts remain outside this gate so migration fixtures and negative
// examples can name retired APIs without becoming production dependencies.
export function inspectRemovedStreaming(text, file) {
  const relative = String(file).split('\\').join('/').replace(/^[.][/]/, '');
  if (!relative.startsWith('src/') && relative !== 'lib/client.js') return [];
  const retired = [
    'stream-pacer', 'turn-streamer', 'createStreamPacer', 'createProgressiveMirror', 'mountTurnStreamer',
    'data-mx-stream-', 'data-mx-think-stage', 'data-mx-think-staged', 'data-mx-think-source-hidden',
  ];
  const input = (relative + '\n' + text).toLowerCase();
  return retired.filter((token) => input.includes(token.toLowerCase()))
    .map((token) => relative + ': removed streaming artifact is forbidden (' + token + ')');
}

export function inspectFeatureContracts(cssReports, sources) {
  const failures = [];
  const rules = cssReports.flatMap((report) => report.rules);
  const attributeName = (attribute) => attribute.split('=')[0].trim();
  const unbounded = (selector) => directAttributes(selector).some((attribute) => {
    const equal = attribute.indexOf('=');
    return attribute.slice(0, equal).trim() === 'data-mx-think-unbounded'
      && /^(?:"1"|'1'|1)$/.test(attribute.slice(equal + 1).trim());
  });
  for (const kind of ['native-root', 'native']) {
    const marker = 'data-mx-think-' + kind;
    const target = (selector) => {
      if (selector.includes('::')) return false;
      const attributes = directAttributes(selector);
      if (attributes.some((attribute) => attributeName(attribute) === marker)) return true;
      // Before React mounts a body, the owned unbounded root alone gates the
      // header/row sibling fallback; the native body marker does not exist yet.
      return kind === 'native-root' && unbounded(selector)
        && /\[data-disclosure-(?:header|row)\]\s*\+/.test(selector);
    };
    const declarations = new Map();
    const expanded = new Map();
    let expandedRules = 0;
    for (const rule of rules) {
      for (const selector of rule.selectors.filter(target)) {
        const destination = unbounded(selector) ? expanded : declarations;
        if (destination === expanded) expandedRules++;
        for (const { property, value } of rule.declarations) destination.set(property, value.toLowerCase().replace(/\s+/g, ''));
      }
    }
    if (!declarations.has('max-height') || /^(?:none|unset|initial)(?:!important)?$/.test(declarations.get('max-height'))
      || !/^(?:auto|scroll)(?:!important)?$/.test(declarations.get('overflow-y') || '')) {
      failures.push('think preview: ' + kind + ' content must keep max-height and scroll overflow');
    }
    for (const property of ['mask-image', '-webkit-mask-image']) {
      const value = declarations.get(property);
      if (!value || !value.startsWith('linear-gradient(') || [...value.matchAll(/linear-gradient\(/g)].length !== 1
        || !/min\((?:20px,35%|35%,20px)\)/.test(value)
        || !/max\((?:calc\(100%-20px\),65%|65%,calc\(100%-20px\))\)/.test(value)) {
        failures.push('think preview: ' + kind + ' ' + property + ' must use safe min(20px, 35%) / max(calc(100% - 20px), 65%) fades');
      }
    }
    if (!expandedRules) failures.push('think preview: ' + kind + ' requires a direct active unbounded="1" override');
    for (const property of ['max-height', 'mask-image', '-webkit-mask-image']) {
      if (!/^none(?:!important)?$/.test(expanded.get(property) || '')) {
        failures.push('think preview: active unbounded ' + kind + ' must explicitly remove ' + property);
      }
    }
  }
  for (const [file, source] of Object.entries(sources)) {
    if (/(?:\.\s*locale|\[\s*['"]locale['"]\s*\])\s*(?:\?\.|\.)\s*bind\s*\(/.test(source)) failures.push(file + ': use supported host/slot translation, not unsupported locale.bind');
  }
  const think = sources['src/modules/think-preview.js'] || '';
  for (const marker of ['data-mx-think-native-root', 'data-mx-think-native', 'data-mx-think-unbounded']) {
    if (!new RegExp(marker + '(?![\\w-])').test(think)) failures.push('think preview: missing native runtime marker ' + marker);
  }
  if (!/\battachNative\s*\(/.test(think) || !/\bthinkMaxLines\b/.test(think)
    || !/--mx-think-max-height|max-height/.test(think) || !/\bthinkAlwaysExpanded\b/.test(think)) {
    failures.push('think preview: native attachment must retain height limits and the always-expanded path');
  }
  // Structural guards only: behavior tests own exact control count, sections,
  // dependency disabling, numeric units and reset values.
  const panel = sources['src/modules/config-panel.js'] || '';
  for (const [name, pattern] of [
    ['semantic configuration sections', /['"]fieldset['"][\s\S]*['"]legend['"]/],
    ['numeric units', /\bunit\s*:|aria-valuetext/],
    ['disabled dependency controls', /\bdisabled\b/],
    ['reset action', /\breset(?:Settings|Defaults|All)?\b|\breset[A-Z]\w*\b/i],
  ]) if (!pattern.test(panel)) failures.push('config panel: missing ' + name);
  return failures;
}

export function runStaticChecks(root = projectRoot) {
  const { files, failures } = collectAuditFiles(root);
  const sources = {};
  const cssReports = [];
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    failures.push(...scanSecurityText(text, file), ...inspectRemovedStreaming(text, file));
    if (file.startsWith('src/')) sources[file] = text;
    if (/^src\/.+[.]css$/.test(file)) {
      const report = inspectStylesheet(text, file);
      cssReports.push(report);
      failures.push(...report.failures);
    }
  }
  for (const file of ['src/styles/matrix.css', 'src/styles/features.css']) {
    if (!files.includes(file)) failures.push(file + ': required stylesheet missing');
  }
  failures.push(...inspectModuleInitialization(sources));
  failures.push(...inspectFeatureContracts(cssReports, sources));
  return { files, failures };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { files, failures } = runStaticChecks();
  if (failures.length) {
    console.error('FAIL: static/security guards');
    for (const failure of failures) console.error(' - ' + failure);
    process.exitCode = 1;
  } else console.log('OK: static/security guards across ' + files.length + ' discovered files.');
}
