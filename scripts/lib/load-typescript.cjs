const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..'), modules = new Map();
function load(file) {
  if (modules.has(file)) return modules.get(file).exports;
  const mod = { exports: {} }; modules.set(file, mod);
  const localRequire = createRequire(file);
  const requireSource = name => {
    const target = name.startsWith('@/') ? path.join(root, name.slice(2)) : name.startsWith('.') ? path.resolve(path.dirname(file), name) : null;
    if (target && fs.existsSync(target + '.ts')) return load(target + '.ts');
    if (target && fs.existsSync(target + '.tsx')) return load(target + '.tsx');
    if (target && fs.existsSync(path.join(target, 'index.ts'))) return load(path.join(target, 'index.ts'));
    return localRequire(name);
  };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(requireSource, mod, mod.exports, file, path.dirname(file));
  return mod.exports;
}
module.exports = { load, root };
