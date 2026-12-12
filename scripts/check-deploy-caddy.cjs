// Optional real Caddy test: separate process, ports and data directory.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const http = require('node:http'), net = require('node:net');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const { change } = require('./deploy-gate.cjs');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'axly-caddy-test-'));
let caddy, backend;
async function port() {
  const server = net.createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const value = server.address().port; await new Promise(resolve => server.close(resolve)); return value;
}
async function main() {
  const adminPort = await port(), frontPort = await port();
  backend = http.createServer((_req, res) => res.end('healthy'));
  backend.listen(0, '127.0.0.1'); await once(backend, 'listening');
  const health = 'http://127.0.0.1:' + backend.address().port + '/login';
  const config = { admin: { listen: '127.0.0.1:' + adminPort, config: { persist: false } }, apps: { http: { servers: { fixture: { listen: ['127.0.0.1:' + frontPort], automatic_https: { disable: true }, routes: [
    { match: [{ host: ['axly.test'] }], handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: '127.0.0.1:' + backend.address().port }] }] },
    { match: [{ host: ['other.test'] }], handle: [{ handler: 'static_response', body: 'other site' }] }
  ] } } } } };
  const file = path.join(directory, 'caddy.json'); fs.writeFileSync(file, JSON.stringify(config));
  caddy = spawn(process.env.AXLY_TEST_CADDY_BINARY || 'caddy', ['run', '--config', file], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, XDG_CONFIG_HOME: directory, XDG_DATA_HOME: directory } });
  let logs = '', lastStatus;
  caddy.stdout.on('data', data => { logs = (logs + data).slice(-4000); });
  caddy.stderr.on('data', data => { logs = (logs + data).slice(-4000); });
  let failure; caddy.on('error', () => { failure = true; });
  process.env.AXLY_CADDY_ADMIN_URL = 'http://127.0.0.1:' + adminPort;
  let ready = false;
  for (let i = 0; i < 50; i++) {
    if (failure || caddy.exitCode !== null) throw new Error('Isolated Caddy failed to start');
    try { const r = await fetch(process.env.AXLY_CADDY_ADMIN_URL + '/config/', { headers: { Origin: process.env.AXLY_CADDY_ADMIN_URL }, signal: AbortSignal.timeout(1000) }); lastStatus = r.status; if (r.ok) { ready = true; break; } } catch (error) { lastStatus = error.cause?.code || error.name; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert(ready, 'Admin readiness: ' + lastStatus + '; isolated logs: ' + logs);
  // Native HTTP preserves Host; Node fetch rewrites it to the URL's hostname.
  const publicRequest = (host, method = 'GET') => new Promise((resolve, reject) => {
    const request = http.request({ hostname: '127.0.0.1', port: frontPort, method, headers: { Host: host } }, response => {
      let body = ''; response.setEncoding('utf8'); response.on('data', part => { body += part; });
      response.on('end', () => resolve({ status: response.statusCode, text: async () => body }));
    });
    request.on('error', reject); request.setTimeout(5000, () => request.destroy(new Error('Test request timed out'))); request.end();
  });
  assert.equal((await publicRequest('axly.test')).status, 200);
  const state = path.join(directory, 'maintenance.json');
  await change('on', state, health);
  await change('assert', state, health);
  assert.equal((await publicRequest('axly.test')).status, 503);
  assert.equal((await publicRequest('axly.test', 'POST')).status, 503);
  assert.equal(await (await publicRequest('other.test')).text(), 'other site');
  assert.equal((await fetch(health)).status, 200);
  await change('off', state, health);
  assert.equal(await (await publicRequest('axly.test')).text(), 'healthy');
  assert.equal(await (await publicRequest('other.test')).text(), 'other site');
  console.log('PASS real isolated Caddy: maintenance GET/POST, private health and other site preserved.');
}
main().catch(error => { console.error('Isolated Caddy test failed:', error.message); process.exitCode = 1; }).finally(async () => {
  if (caddy?.pid && caddy.exitCode === null) { caddy.kill('SIGTERM'); await Promise.race([once(caddy, 'exit'), new Promise(resolve => setTimeout(resolve, 3000))]); if (caddy.exitCode === null) caddy.kill('SIGKILL'); }
  if (backend) await new Promise(resolve => backend.close(resolve));
  fs.rmSync(directory, { recursive: true, force: true });
});
