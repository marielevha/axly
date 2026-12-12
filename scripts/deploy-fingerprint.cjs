const { createHash } = require('node:crypto');

// pg_dump emits named object sections. Keep SQL/function order inside each
// object, but ignore OID-dependent object order and COPY heap row order.
function fingerprint(dump) {
  const sections = [];
  let name = 'preamble', lines = [], copy = null, quote = null, blockDepth = 0, escapes = false;
  function scan(line) {
    for (let i = 0; i < line.length; i++) {
      if (quote?.startsWith('$')) {
        if (line.startsWith(quote, i)) { i += quote.length - 1; quote = null; }
      } else if (quote) {
        if (line[i] === quote) { if (line[i + 1] === quote) i++; else quote = null; }
        else if (line[i] === '\\' && quote === "'" && escapes) i++;
      } else if (blockDepth) {
        if (line.startsWith('/*', i)) { blockDepth++; i++; }
        else if (line.startsWith('*/', i)) { blockDepth--; i++; }
      } else if (line.startsWith('--', i)) break;
      else if (line.startsWith('/*', i)) { blockDepth++; i++; }
      else if (line[i] === "'" || line[i] === '"') { quote = line[i]; escapes = quote === "'" && /(?:^|[^a-zA-Z0-9_$])[eE]$/.test(line.slice(0, i)); }
      else if (line[i] === '$') {
        const match = line.slice(i).match(/^\$(?:[a-zA-Z_][a-zA-Z_0-9]*)?\$/);
        if (match) { quote = match[0]; i += quote.length - 1; }
      }
    }
  }
  const flush = () => { sections.push([name, lines.join('\n').trim()]); lines = []; };
  for (const line of dump.split('\n')) {
    if (copy) {
      if (line === '\\.') { lines.push(...copy.sort(), line); copy = null; }
      else copy.push(line);
    } else if (!quote && !blockDepth && /^-- (?:Data for )?Name: /.test(line)) {
      flush(); name = line;
    } else if (!quote && !blockDepth && (line.startsWith('--') || /^\\(?:un)?restrict /.test(line) || !line.trim())) {
      continue;
    } else {
      lines.push(line);
      if (/^COPY .* FROM stdin;$/.test(line)) copy = [];
      else scan(line);
    }
  }
  if (copy) throw new Error('Incomplete COPY archive');
  flush();
  return createHash('sha256').update(JSON.stringify(sections.filter(([, body]) => body).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))))).digest('hex');
}
module.exports = { fingerprint };
if (require.main === module) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', data => { input += data; });
  process.stdin.on('end', () => { try { console.log(fingerprint(input)); } catch { process.exitCode = 1; } });
}
