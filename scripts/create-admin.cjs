const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { load, root } = require('./lib/load-typescript.cjs');
function validate(email, name, password) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error('Adresse e-mail invalide.');
  if (name.length < 2 || name.length > 80) throw new Error('Le nom doit contenir entre 2 et 80 caracteres.');
  if (password.length < 12 || password.length > 128) throw new Error('Le mot de passe doit contenir entre 12 et 128 caracteres.');
}
async function createAdmin(pool, auth, { email, name, password }, postgres) {
  email = email.trim().toLowerCase(); name = name.trim(); validate(email, name, password);
  await auth.ensureInternalAuth();
  const hash = await auth.passwordHash(password);
  const client = postgres ? await pool.connect() : pool;
  try {
    if (postgres) { await client.query('BEGIN'); await client.query('LOCK TABLE internal_users IN EXCLUSIVE MODE'); }
    else client.database.exec('BEGIN IMMEDIATE');
    const existing = (await client.query('SELECT id,role FROM internal_users WHERE email=$1', [email])).rows[0];
    let created = false;
    if (existing) {
      if (existing.role !== 'Administrateur') throw new Error('Un compte non administrateur utilise deja cet e-mail. Aucune modification effectuee.');
    } else {
      const id = randomUUID(), at = new Date().toISOString();
      await client.query("INSERT INTO internal_users (id,email,name,password_hash,role,created_at) VALUES ($1,$2,$3,$4,'Administrateur',$5)", [id,email,name,hash,at]);
      await client.query("INSERT INTO internal_user_state (user_id,status) VALUES ($1,'active')", [id]);
      await client.query('INSERT INTO internal_account_events (id,actor_email,target_email,action,detail,created_at) VALUES ($1,$2,$3,$4,$5,$6)', [randomUUID(),'cli',email,'admin.created','Creation via admin:create',at]);
      created = true;
    }
    if (postgres) await client.query('COMMIT'); else client.database.exec('COMMIT');
    return { created, email };
  } catch (error) { if (postgres) await client.query('ROLLBACK'); else client.database.exec('ROLLBACK'); throw error; }
  finally { if (postgres) client.release(); }
}
async function main() {
  const { parseArgs } = require('node:util');
  const { values } = parseArgs({ options: { email: { type:'string' }, name: { type:'string' }, password: { type:'string' }, help: { type:'boolean' } } });
  if (values.help) { console.log('npm run admin:create -- --email admin@example.com --name "Admin Axly" [--password "VotreMotDePasse"]\nSans --password : saisie masquee, ou AXLY_ADMIN_PASSWORD. Aucun compte existant n\'est modifie.'); return; }
  require('@next/env').loadEnvConfig(root, true, { info() {}, error() {} });
  let email = values.email ?? process.env.AXLY_ADMIN_EMAIL, name = values.name ?? process.env.AXLY_ADMIN_NAME ?? 'Admin Axly', password = values.password ?? process.env.AXLY_ADMIN_PASSWORD;
  delete values.password;
  delete process.env.AXLY_ADMIN_PASSWORD;
  if ((!email || !password) && !process.stdin.isTTY) throw new Error('Fournir --email et --password, les variables AXLY_ADMIN_EMAIL et AXLY_ADMIN_PASSWORD, ou utiliser un terminal interactif.');
  if (!email || !password) {
    const { Writable } = require('node:stream');
    const { createInterface } = require('node:readline/promises');
    let hidden = false;
    const output = new Writable({ write(chunk, encoding, callback) { if (!hidden) process.stdout.write(chunk, encoding); callback(); } });
    const rl = createInterface({ input:process.stdin, output, terminal:true });
    try {
      if (!email) email = await rl.question('E-mail administrateur : ');
      if (!password) {
        process.stdout.write('Mot de passe (12 caracteres minimum) : '); hidden=true;
        password=await rl.question(''); hidden=false; process.stdout.write('\n');
        process.stdout.write('Confirmer le mot de passe : '); hidden=true;
        const confirmation=await rl.question(''); hidden=false; process.stdout.write('\n');
        if (password !== confirmation) throw new Error('Les mots de passe ne correspondent pas.');
      }
    } finally { hidden=false; rl.close(); }
  }
  const pool = load(path.join(root,'lib/db.ts')).getIdentityPool();
  try {
    const auth = load(path.join(root,'lib/auth/internal.ts'));
    const result = await createAdmin(pool,auth,{email,name,password},process.env.DB_PROVIDER === 'postgres');
    console.log(result.created ? `Administrateur cree : ${result.email}` : `Administrateur deja present : ${result.email}. Mot de passe inchange.`);
  } finally { password=undefined; if (pool.end) await pool.end(); else pool.database.close(); }
}
module.exports = { createAdmin, validate };
if (require.main === module) main().catch(error => { console.error(error.code ? `Creation impossible (${error.code}). Verifiez la connexion et les migrations.` : error.message); process.exitCode=1; });
