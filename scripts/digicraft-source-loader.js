/**
 * Digicraft Source Loader
 * digicraft-source-loader: 2
 *
 * Dev-only Turbopack loader, platform-owned. Tags every DOM element written
 * in JSX with the place it was written, so the visual editor knows which
 * line of code produced what the user clicked:
 *
 *   <h1 className="…">  →  <h1 className="…" data-dc-src="app/page.tsx:42:7">
 *
 * List items also carry their React key, so the editor can tell the copies
 * a .map() renders apart and change only the ones the user picked:
 *
 *   <a key={link.href}>  →  <a key={link.href} data-dc-key={String(link.href)} data-dc-src="…">
 *
 * next.config.js only registers it when the preview is started with
 * DIGICRAFT_EDITOR_SOURCE=1, so `next build` (deploys) never runs it.
 *
 * The version line above is read by lib/services/visual-editor-migrate.ts:
 * bump it whenever this file changes so existing projects get the new copy.
 */

const path = require("path");

let ts = null;
try {
  ts = require("typescript");
} catch (_err) {
  // No TypeScript in this project: files pass through untagged and the
  // editor falls back to describing elements by their place in the page.
}

const PROJECT_ROOT = path.join(__dirname, "..");
const SOURCE_DIRS = ["app/", "components/", "src/"];
const ATTRIBUTE = "data-dc-src";
const KEY_ATTRIBUTE = "data-dc-key";

/** Project-relative POSIX path of a file the loader should tag, else null. */
function taggablePath(resourcePath) {
  const rel = path.relative(PROJECT_ROOT, resourcePath).split(path.sep).join("/");
  if (rel.startsWith("..") || rel.includes("node_modules/")) return null;
  if (!SOURCE_DIRS.some((dir) => rel.startsWith(dir))) return null;
  return rel;
}

function isDomTag(tagName) {
  return ts.isIdentifier(tagName) && /^[a-z]/.test(tagName.text);
}

function shouldTag(node) {
  if (!isDomTag(node.tagName)) return false;
  const props = node.attributes.properties;
  // A spread written last can override our attribute; don't claim a place
  // the rendered element may not carry.
  if (props.length > 0 && ts.isJsxSpreadAttribute(props[props.length - 1])) return false;
  return !props.some(
    (p) => ts.isJsxAttribute(p) && p.name.getText() === ATTRIBUTE,
  );
}

/** The expression of a `key={…}` attribute, as source text, if any. */
function keyExpression(node, sf) {
  const key = node.attributes.properties.find(
    (p) => ts.isJsxAttribute(p) && p.name.getText(sf) === "key",
  );
  const init = key && key.initializer;
  if (!init) return null;
  if (ts.isStringLiteral(init)) return JSON.stringify(init.text);
  if (ts.isJsxExpression(init) && init.expression) return init.expression.getText(sf);
  return null;
}

/**
 * Add data-dc-src (and data-dc-key on keyed ones) to each DOM element in `source`. Inserts text only (no
 * reprint), so everything before an insertion keeps its line and column.
 */
function tagSource(source, relPath) {
  if (!ts || source.indexOf("<") === -1) return source;
  const kind = relPath.endsWith(".jsx") ? ts.ScriptKind.JSX : ts.ScriptKind.TSX;
  const sf = ts.createSourceFile(relPath, source, ts.ScriptTarget.Latest, true, kind);
  const safePath = relPath.replace(/"/g, "");
  const inserts = [];

  (function visit(node) {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && shouldTag(node)) {
      const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
      const key = keyExpression(node, sf);
      inserts.push({
        at: node.attributes.end,
        text:
          (key ? ` ${KEY_ATTRIBUTE}={String(${key})}` : "") +
          ` ${ATTRIBUTE}="${safePath}:${pos.line + 1}:${pos.character + 1}"`,
      });
    }
    ts.forEachChild(node, visit);
  })(sf);

  if (inserts.length === 0) return source;
  let out = source;
  for (let i = inserts.length - 1; i >= 0; i--) {
    out = out.slice(0, inserts[i].at) + inserts[i].text + out.slice(inserts[i].at);
  }
  return out;
}

function digicraftSourceLoader(source) {
  const rel = taggablePath(this.resourcePath);
  if (!rel) return source;
  try {
    return tagSource(source, rel);
  } catch (_err) {
    return source;
  }
}

module.exports = digicraftSourceLoader;
module.exports.tagSource = tagSource;
module.exports.taggablePath = taggablePath;
