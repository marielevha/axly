// Register only a reviewed inverse. Deployment still verifies the full baseline.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { validateInverse } = require('./deploy-db.cjs');
const [tag, review] = process.argv.slice(2);
if (!/^\d{4}_[a-z0-9_]+$/.test(tag || '') || review !== '--lossless-reviewed') {
  console.error('Usage: node scripts/register-migration-down.cjs <migration_tag> --lossless-reviewed');
  process.exit(1);
}
const directory = path.join(__dirname, '../db/migrations');
const journal = JSON.parse(fs.readFileSync(path.join(directory, 'meta/_journal.json'), 'utf8'));
if (!journal.entries.some(entry => entry.tag === tag)) throw new Error('Unknown migration');
const inverseFile = path.join(directory, 'rollback', tag + '.down.sql');
const sql = fs.readFileSync(inverseFile, 'utf8').replace(/\r\n/g, '\n');
if (!sql.trim()) throw new Error('Empty inverse');
validateInverse(sql);
fs.writeFileSync(inverseFile, sql);
const file = path.join(directory, 'rollback/manifest.json');
const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
manifest.migrations[tag] = { strategy: 'down', lossless: true, sha256: createHash('sha256').update(sql).digest('hex') };
fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n');
console.log('Reviewed inverse registered; validate it with a round-trip database test before deployment.');
