const ts = require('typescript');
const path = require('node:path');
const userErrorClasses = new Set(['WorkspaceError','McpToolError','McpArgumentsError','SecurityError','AccountError','SupportError','MailRequestError','MailAdminError']);
const displayProperties = new Set(['label','title','description','message','hint','placeholder','error']);
const displayAttributes = new Set(['title','aria-label','placeholder','alt','label']);
const brands = new Set(['Axly','Axly Teams','Axly Community','Starter','Team','Business','Pro','Advanced','Stripe','Paddle','PayPal','Creem']);
const technical = /^[a-z][a-z0-9_:.\/-]*$/;
function ancestorVariable(node) {
  for (let current=node; current; current=current.parent) if (ts.isVariableDeclaration(current)) return current.name.getText();
  return '';
}
function sourcePolicyViolations(source, file) {
  const name=file.split(path.sep).join('/'), violations=[];
  // These are example/user content or internal diagnostics, not interface copy.
  const dataFile=name.endsWith('lib/seed-data.ts');
  const report=(node,kind)=>violations.push(`${name}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line+1}: ${kind}`);
  const textAllowed=(text)=>!/[A-Za-z\u00c0-\u00ff]/.test(text)||brands.has(text);
  function visit(node) {
    const variable=ancestorVariable(node);
    const dataContext=dataFile||['PROMPT_IMPORT_EXAMPLE','columns'].includes(variable);
    if (!dataContext && ts.isPropertyAssignment(node) && ts.isStringLiteralLike(node.initializer)) {
      const property=node.name.getText(source).replace(/^['"]|['"]$/g,'');
      const value=node.initializer.text;
      const diagnostic=name.endsWith('lib/mail-queue.ts');
      const analyticsBrand=name.endsWith('lib/analytics-policy.ts')&&value==='Axly Public Prompt';
      if(displayProperties.has(property)&&!textAllowed(value)&&!diagnostic&&!analyticsBrand&&!(property==='error'&&technical.test(value))) report(node,'uncatalogued display property '+property);
      if (/^(labels|oauthScopes|toolDescriptionsFr)$/i.test(variable)&&!textAllowed(value)) report(node,'uncatalogued label map');
    }
    if(ts.isNewExpression(node)&&userErrorClasses.has(node.expression.getText(source))&&node.arguments?.length&&ts.isStringLiteralLike(node.arguments[0])) report(node,'uncatalogued user-facing exception');
    if(ts.isJsxAttribute(node)&&displayAttributes.has(node.name.getText(source))&&node.initializer&&ts.isJsxExpression(node.initializer)) {
      const expression=node.initializer.expression;
      if(expression&&ts.isTemplateExpression(expression)&&[expression.head.text,...expression.templateSpans.map(s=>s.literal.text)].some(text=>/[A-Za-z\u00c0-\u00ff]/.test(text)&&!/^\s*\(?\/[a-z0-9/_?.:#-]*\)?\s*$/i.test(text))) report(node,'uncatalogued display template');
    }
    if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='map'&&ts.isArrayLiteralExpression(node.expression.expression)) {
      for(const value of node.expression.expression.elements) if(ts.isStringLiteralLike(value)&&/^[A-Z\u00c0-\u00de]/.test(value.text)&&!textAllowed(value.text)) report(value,'uncatalogued mapped label');
    }
    if(name.includes('lib/mcp')&&ts.isPropertyAssignment(node)&&node.name.getText(source)==='enum'&&ts.isArrayLiteralExpression(node.initializer)) {
      for(const value of node.initializer.elements) if(ts.isCallExpression(value)&&value.expression.getText(source)==='translate') report(value,'translated protocol enum');
    }
    if(name.includes('lib/mcp')&&ts.isPropertyAssignment(node)&&['name','status','role','scope','method','workspace'].includes(node.name.getText(source))&&ts.isCallExpression(node.initializer)&&node.initializer.expression.getText(source)==='translate') report(node,'translated protocol field');
    if(name.includes('lib/mcp')&&ts.isVariableDeclaration(node)&&node.name.getText(source)==='requiredWriteScope') {
      function checkScope(current) { if(ts.isCallExpression(current)&&current.expression.getText(source)==='translate') report(current,'translated OAuth scope');ts.forEachChild(current,checkScope); }
      if(node.initializer)checkScope(node.initializer);
    }
    if(name.includes('lib/mcp')&&ts.isPropertyAssignment(node)&&node.name.getText(source)==='params'&&ts.isArrayLiteralExpression(node.initializer)) {
      function checkParameters(current) { if(ts.isCallExpression(current)&&current.expression.getText(source)==='translate') report(current,'translated stored protocol data');ts.forEachChild(current,checkParameters); }
      checkParameters(node.initializer);
    }
    ts.forEachChild(node,visit);
  }
  visit(source);return violations;
}
module.exports={sourcePolicyViolations};
