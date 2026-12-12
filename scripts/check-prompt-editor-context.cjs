// Render the real editor with isolated membership/features fixtures. No API writes.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ts = require('typescript'), React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { load, root } = require('./lib/load-typescript.cjs');
const { translate } = load(path.join(root, 'lib/translations/index.ts'));
const source = fs.readFileSync(path.join(__dirname, '../components/axly/PromptEditor.tsx'), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
function render(fixture) {
  const calls = [];
  let contextState = false;
  const noop = () => null;
  const mod = { exports: {} };
  vm.runInNewContext(code, { exports: mod.exports, module: mod, require(name) {
    if (name === 'react') return { ...React, useState(initial) {
      // The first nullable state is the URL-derived workspace, normally set on mount.
      if (initial === null && !contextState) { contextState = true; return React.useState(fixture.slug); }
      return React.useState(initial);
    } };
    if (name === 'react/jsx-runtime') return require(name);
    if (name === 'lucide-react') return new Proxy({}, { get: () => noop });
    if (name.endsWith('/AppFeatures')) return { useAppFeatures: () => ({ communityOnly: fixture.only }) };
    if (name.endsWith('/workspace-client')) return { currentWorkspaceSlug: () => fixture.slug };
    if (name.endsWith('/client')) return { apiSend() { throw Error('Unexpected write'); }, useApi(url) {
      if (url) calls.push(url);
      const data = url === '/api/me' ? { email: 'member@test.invalid' }
        : url === '/api/workspaces' ? { workspaces: fixture.memberships }
        : url?.startsWith('/api/workspaces/') ? { workspace: { name: 'Example Team' }, teams: [], members: [] }
        : { challenges: [] };
      return { data: url ? data : undefined, loading: false, error: null };
    } };
    if (name.endsWith('/translations')) return { translate };
    if (name.endsWith('/i18n')) return { useI18n: () => ({ lang: fixture.lang, t: (key, params) => translate(fixture.lang, key, params) }), tDifficulty: value => value };
    if (name.endsWith('/types')) return { DIFFICULTIES: ['Beginner', 'Intermediate', 'Advanced'] };
    if (name.endsWith('/utils')) return { cn: (...args) => args.filter(Boolean).join(' ') };
    if (name.endsWith('/variableTypes')) return { VARIABLE_TYPE_META: {}, variableTypeMeta: () => ({}) };
    return new Proxy({}, { get: () => noop });
  } });
  const html = renderToStaticMarkup(React.createElement(mod.exports.PromptEditor, { categories: [], onCancel() {}, onSaved() {} }));
  return { html, calls };
}
let cases = 0;
for (const lang of ['en', 'fr']) {
  const publicTitle = lang === 'fr' ? 'Axly Community · compte personnel' : 'Axly Community · personal account';
  for (const fixture of [
    { only: true, slug: null, memberships: [{ slug: 'example' }], visible: false },
    { only: false, slug: null, memberships: [], visible: false },
    { only: false, slug: null, memberships: [{ slug: 'example' }], visible: true },
    { only: false, slug: 'example', memberships: [{ slug: 'example' }], visible: true },
  ]) {
    const { html, calls } = render({ ...fixture, lang });
    const privateTitle = lang === 'fr' ? 'Example Team · publication privée' : 'Example Team · private publication';
    assert.equal(html.includes(publicTitle) || html.includes(privateTitle), fixture.visible);
    if (fixture.visible) assert(html.includes(fixture.slug ? privateTitle : publicTitle));
    if (fixture.slug) {
      assert(html.includes(lang === 'fr' ? 'Ce prompt reste dans votre espace' : 'This prompt stays in your workspace'));
      assert(html.includes(lang === 'fr' ? 'Toute l’organisation' : 'Entire organization'));
      assert(html.includes(lang === 'fr' ? 'Destinataires du prompt professionnel' : 'Professional prompt audience'));
    }
    if (fixture.only || fixture.slug) assert(!calls.includes('/api/workspaces'));
    if (lang === 'en') assert(!html.includes('Choisissez explicitement') && !html.includes('publication privée'));
    cases++;
  }
}
console.log(`PASS prompt editor context: ${cases} Community/Teams scenarios in French and English; no API writes.`);
