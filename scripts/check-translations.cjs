const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
const { load, root } = require('./lib/load-typescript.cjs');
const { catalogs, translate } = load(path.join(root, 'lib/translations/index.ts'));
const { DEFAULT_LANG } = load(path.join(root, 'lib/language.ts'));
const { sourcePolicyViolations } = require('./lib/i18n-source-policy.cjs');
const placeholders = text => [...new Set([...text.matchAll(/\{\{[^{}]*\}\}|\{([a-zA-Z]\w*)\}/g)].flatMap(match => match[1] ? [match[1]] : []))].sort();
assert.equal(DEFAULT_LANG, 'en');
assert.deepEqual(Object.keys(catalogs.en).sort(), Object.keys(catalogs.fr).sort(), 'FR/EN keys must match');
for (const lang of ['en', 'fr']) {
  const file = path.join(root, 'lib/translations', lang + '.json');
  const json = ts.parseJsonText(file, fs.readFileSync(file, 'utf8'));
  const keys = json.statements[0].expression.properties.map(property => property.name.text);
  assert.equal(new Set(keys).size, keys.length, 'Duplicate catalog key: ' + lang);
  for (const [key, text] of Object.entries(catalogs[lang])) {
    assert.equal(typeof text, 'string', key);
    assert(!text.includes('\uFFFD'), 'Invalid Unicode: ' + key);
    assert.deepEqual(placeholders(text), placeholders(catalogs.en[key]), 'Interpolation mismatch: ' + key);
    const args = Object.fromEntries(placeholders(text).map(name => [name, 'fixture']));
    assert.equal(typeof translate(lang, key, args), 'string');
  }
}
assert.equal(translate('en', 'common.save'), 'Save');
assert.equal(translate('fr', 'common.save'), 'Enregistrer');
assert.equal(translate('en', 'support.amountRange', { minimum: '2 €', maximum: '10 €' }), 'From 2 € to 10 €.');
assert.equal(translate('fr', 'support.amountRange', { minimum: '2 €', maximum: '10 €' }), 'De 2 € à 10 €.');
assert.throws(() => translate('fr', 'support.amountRange'), /Missing translation parameter/);
assert.throws(() => translate('en', 'missing.key'), /Unknown translation key/);
const example = 'PromptEditor.write.the.full.prompt.put.the.parts.to';
assert(translate('en', example).includes('{topic}')); assert(translate('fr', example).includes('{sujet}'));
const userValue = '<script>alert(1)</script> {not_another_parameter}';
assert(translate('en', 'support.amountRange', { minimum: userValue, maximum: '10' }).includes(userValue), 'Never reprocess user content');
const original = catalogs.fr['common.save']; delete catalogs.fr['common.save'];
assert.equal(translate('fr', 'common.save'), 'Save'); catalogs.fr['common.save'] = original;
const { timeAgoTranslated, tActivity, tDifficulty, tVersionNote } = load(path.join(root, 'lib/i18n.tsx'));
assert.equal(timeAgoTranslated(new Date().toISOString(), 'en'), 'just now');
assert.equal(timeAgoTranslated(new Date().toISOString(), 'fr'), "à l'instant");
assert.match(timeAgoTranslated(new Date(Date.now() - 800 * 86400000).toISOString(), 'fr'), /2 ans/);
assert.equal(tActivity('rated it 5/5', 'fr'), 'a noté 5/5');
assert.equal(tActivity('User-authored content', 'fr'), 'User-authored content');
assert.equal(tDifficulty('Beginner', 'fr'), 'Débutant');
assert.equal(tVersionNote('Initial version', 'fr'), 'Version initiale');

const allowedText = new Set(['AM', 'JL', 'SC', 'Axly', 'Axly Teams', 'Axly Community', 'ESC', '/api/mcp/personal', '/w/', 'v', '(n / (n + 5)) × R + (5 / (n + 5)) × C']);
// Regression fixtures: indirect UI copy and exceptions cannot bypass the catalog check.
for (const code of [
  "const labels = { read: 'Read my prompts' };",
  "const tab = { label: 'Billing' };",
  "throw new WorkspaceError('Access refused.');",
  "const view = <button aria-label={`Presentation ${index}`} />;",
  "const view = ['Company', 'Subscription'].map(label => <th>{label}</th>);",
]) assert(sourcePolicyViolations(ts.createSourceFile('fixture.tsx',code,ts.ScriptTarget.Latest,true),'components/fixture.tsx').length>0,code);
assert.deepEqual(sourcePolicyViolations(ts.createSourceFile('fixture.ts','const schema = { enum: [translate(\'en\', \'status.pending\')] };',ts.ScriptTarget.Latest,true),'lib/mcp-fixture.ts').length,1);
assert.equal(sourcePolicyViolations(ts.createSourceFile('fixture.ts',"const result = { status: translate('en','pending') };",ts.ScriptTarget.Latest,true),'lib/mcp-fixture.ts').length,1);
assert.equal(sourcePolicyViolations(ts.createSourceFile('fixture.ts',"const requiredWriteScope = () => translate('en','prompts');",ts.ScriptTarget.Latest,true),'lib/mcp-fixture.ts').length,1);
assert.equal(sourcePolicyViolations(ts.createSourceFile('fixture.ts',"const query = { params: [translate('en','model.any')] };",ts.ScriptTarget.Latest,true),'lib/mcp-fixture.ts').length,1);
assert.deepEqual(sourcePolicyViolations(ts.createSourceFile('fixture.ts',"const result = { error: 'invalid_token', status: 'pending', role: 'owner' };",ts.ScriptTarget.Latest,true),'lib/mcp-fixture.ts'),[]);
let calls = 0;
function files(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(item => item.isDirectory() ? files(path.join(directory, item.name)) : /\.tsx?$/.test(item.name) ? [path.join(directory, item.name)] : []);
}
for (const file of [...['app', 'components', 'lib'].flatMap(directory => files(path.join(root, directory))), path.join(root, 'proxy.ts')].filter(file => !file.includes(path.join('lib', 'translations')))) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const policyErrors = sourcePolicyViolations(source, path.relative(root, file));
  assert.deepEqual(policyErrors, [], policyErrors.join('\n'));
  const label = node => path.relative(root, file) + ':' + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
  function visit(node) {
    if (ts.isCallExpression(node)) {
      const method = node.expression.getText(source), offset = ['translate', 'errText', 'bad'].includes(method) ? 1 : ['t', 'tr'].includes(method) ? 0 : -1;
      if (offset >= 0 && node.arguments[offset]) {
        const key = node.arguments[offset], params = node.arguments[offset + 1];
        if (ts.isStringLiteralLike(key)) {
          assert(Object.hasOwn(catalogs.en, key.text), 'Unknown key at ' + label(node) + ': ' + key.text);
          if (method !== 'bad') assert(!params || !ts.isStringLiteralLike(params), 'Inline bilingual call at ' + label(node));
          const names = placeholders(catalogs.en[key.text]);
          if (names.length && params && ts.isObjectLiteralExpression(params)) {
            const provided = params.properties.map(property => property.name?.getText(source));
            assert(names.every(name => provided.includes(name)), 'Missing interpolation at ' + label(node));
          } else if (names.length) assert(params, 'Missing interpolation at ' + label(node));
          calls++;
        }
      }
    }
    if (ts.isJsxText(node)) {
      const text = node.text.replace(/\s+/g, ' ').trim();
      if (/[A-Za-z\u00c0-\u00ff]/.test(text)) assert(allowedText.has(text), 'Uncatalogued JSX text at ' + label(node) + ': ' + text);
    }
    if (ts.isStringLiteralLike(node) && /[A-Za-z\u00c0-\u00ff]/.test(node.text)) {
      let parent = node.parent, display = true;
      while (parent && !ts.isJsxExpression(parent)) {
        if (ts.isConditionalExpression(parent)) {
          if (node.getStart(source) >= parent.condition.getStart(source) && node.end <= parent.condition.end) display = false;
        } else if (ts.isBinaryExpression(parent)) {
          if (![ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.PlusToken].includes(parent.operatorToken.kind)) display = false;
        } else if (!ts.isParenthesizedExpression(parent)) display = false;
        parent = parent.parent;
      }
      if (parent && display && (!ts.isJsxAttribute(parent.parent) || ['placeholder', 'title', 'aria-label', 'label', 'alt'].includes(parent.parent.name.getText(source)))) {
        assert(allowedText.has(node.text) || ['s', 'FR', 'EN', 'Community', '{comme_ceci}', '{like_this}'].includes(node.text), 'Uncatalogued JSX expression at ' + label(node));
      }
    }
    if (ts.isJsxAttribute(node) && ['placeholder', 'title', 'aria-label', 'label'].includes(node.name.getText(source)) && node.initializer && ts.isStringLiteral(node.initializer)) {
      assert(['AXLY_CUSTOM_SETTING', 'price_…'].includes(node.initializer.text), 'Uncatalogued JSX attribute at ' + label(node));
    }
    if (ts.isObjectLiteralExpression(node)) {
      const entries = node.properties.filter(ts.isPropertyAssignment);
      const french = entries.find(property => property.name.getText(source) === 'fr');
      const english = entries.find(property => property.name.getText(source) === 'en');
      assert(!(french && english && ts.isStringLiteralLike(french.initializer) && ts.isStringLiteralLike(english.initializer)), 'Inline bilingual metadata at ' + label(node));
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
console.log(`PASS catalogs: ${Object.keys(catalogs.en).length} FR/EN keys, ${calls} source references, interpolation, fallback, relative dates, display objects/maps/templates, user-facing exceptions and stable protocol enums.`);
