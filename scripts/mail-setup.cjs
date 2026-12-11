const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const file = path.resolve(__dirname, '..', '.env');
if (!fs.existsSync(file)) fs.copyFileSync(path.resolve(__dirname, '..', '.env.example'), file);
let source = fs.readFileSync(file, 'utf8');
const defaults = { AXLY_MAIL_PROVIDER: 'resend', AXLY_MAIL_ENABLED: 'false', AXLY_MAIL_FROM: '"Axly <notifications@axly-prompt.com>"', AXLY_MAIL_REPLY_TO: '', RESEND_API_KEY: '', RESEND_WEBHOOK_SECRET: '' };
for (const [key, value] of Object.entries(defaults)) if (!new RegExp('^\\s*(?:export\\s+)?' + key + '\\s*=', 'm').test(source)) source += `\n${key}=${value}`;
const existing = source.match(/^\s*(?:export\s+)?AXLY_MAIL_ENCRYPTION_KEY\s*=(.*)$/m);
if (!existing || !existing[1].trim().replace(/^['"]|['"]$/g, '')) {
  const line = 'AXLY_MAIL_ENCRYPTION_KEY=' + randomBytes(32).toString('base64');
  source = existing ? source.replace(/^\s*(?:export\s+)?AXLY_MAIL_ENCRYPTION_KEY\s*=.*$/m, '\n' + line) : source + '\n' + line;
}
fs.writeFileSync(file, source.endsWith('\n') ? source : source + '\n', { mode: 0o600 });
console.log('Mail settings prepared in .env. Existing values preserved; encryption key is never printed. Configure Resend and DNS before enabling delivery.');
