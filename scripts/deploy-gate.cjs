// Temporary host-scoped Caddy maintenance. No Caddyfile or other site's routes
// are replaced. ETag prevents overwriting concurrent configuration changes.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');

function maintenanceRoute(id, hosts) {
  return { '@id': id, match: [{ host: hosts }], handle: [{ handler: 'static_response', status_code: 503,
    headers: { 'Content-Type': ['text/plain; charset=utf-8'], 'Retry-After': ['120'], 'Cache-Control': ['no-store'] },
    body: 'Axly is being updated. Please try again in a few moments. / Axly se met à jour. À très vite !' }], terminal: true };
}
function discoverScopes(servers, upstream) {
  const scopes = {};
  function walk(routes, hosts, inherited = []) {
    for (const route of routes || []) {
      // Caddy matcher sets are OR'ed. One hostless alternative is a catch-all.
      const local = route.match?.every(match => match.host?.length) ? route.match.flatMap(match => match.host) : [];
      const scoped = local.length ? local : inherited;
      for (const handler of route.handle || []) {
        if (handler.handler === 'reverse_proxy' && handler.upstreams?.some(item => upstream.includes(item.dial))) {
          // Refuse catch-all / wildcard hosts: their isolation needs explicit configuration.
          if (!scoped.length || scoped.some(host => !/^[a-z0-9.-]+$/i.test(host))) throw new Error('Unscoped application proxy');
          scoped.forEach(host => hosts.add(host));
        }
        if (handler.routes) walk(handler.routes, hosts, scoped);
      }
    }
  }
  for (const [name, server] of Object.entries(servers)) {
    const hosts = new Set(); walk(server.routes, hosts);
    if (hosts.size) scopes[name] = [...hosts].sort();
  }
  if (!Object.keys(scopes).length) throw new Error('Application reverse proxy not found');
  return scopes;
}
function discover(servers, upstream) { return [...new Set(Object.values(discoverScopes(servers, upstream)).flat())].sort(); }
async function change(mode, stateFile, healthUrl, fetcher = fetch) {
  const endpoint = new URL(process.env.AXLY_CADDY_ADMIN_URL || 'http://127.0.0.1:2019');
  if (endpoint.protocol !== 'http:' || !['127.0.0.1', '[::1]', 'localhost'].includes(endpoint.hostname) || endpoint.username || endpoint.password || endpoint.pathname !== '/') throw new Error('Caddy admin must be local');
  const health = new URL(healthUrl);
  if (!['127.0.0.1', '[::1]', 'localhost'].includes(health.hostname) || health.protocol !== 'http:') throw new Error('Health endpoint must be local');
  const port = health.port || '80';
  const upstream = [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`];
  const id = 'axly-maintenance-' + createHash('sha256').update(upstream.join(',')).digest('hex').slice(0, 16);
  const routeId = name => id + '-' + createHash('sha256').update(name).digest('hex').slice(0, 12);
  const url = new URL('/config/apps/http/servers', endpoint);
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetcher(url, { headers: { Origin: endpoint.origin }, signal: AbortSignal.timeout(10000) });
    if (!response.ok || !response.headers.get('etag')) throw new Error('Caddy configuration unavailable');
    const etag = response.headers.get('etag'), servers = await response.json();
    const existing = Object.values(servers).filter(server => server.routes?.some(route => route['@id']?.startsWith(id + '-')));
    if (mode === 'on') {
      if (existing.length) throw new Error('Previous maintenance still active; manual recovery required');
      const scopes = discoverScopes(servers, upstream);
      // Save intent before requesting Caddy, so a lost response stays fail-closed.
      fs.writeFileSync(stateFile, JSON.stringify({ id, scopes, endpoint: endpoint.href, healthUrl }), { mode: 0o600, flag: attempt ? 'w' : 'wx' });
      for (const [name, hosts] of Object.entries(scopes)) {
        // @id values must be globally unique in Caddy.
        servers[name].routes = [maintenanceRoute(routeId(name), hosts), ...(servers[name].routes || [])];
      }
    } else if (mode === 'off' || mode === 'assert') {
      const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      if (state.id !== id || state.endpoint !== endpoint.href) throw new Error('Maintenance state mismatch');
      if (!isDeepStrictEqual(discoverScopes(servers, upstream), state.scopes)) throw new Error('Application routing changed during maintenance');
      let count = 0;
      for (const [name, server] of Object.entries(servers)) {
        const gates = (server.routes || []).filter(route => route['@id']?.startsWith(id + '-'));
        if (!state.scopes[name]) { if (gates.length) throw new Error('Unexpected maintenance route'); continue; }
        if (gates.length !== 1 || !isDeepStrictEqual(gates[0], maintenanceRoute(routeId(name), state.scopes[name])) || server.routes[0] !== gates[0]) throw new Error('Maintenance gate missing or changed');
        count++;
        if (mode === 'off') server.routes = server.routes.filter(route => !route['@id']?.startsWith(id + '-'));
      }
      if (!count) throw new Error('No HTTP servers');
      if (mode === 'assert') return;
    } else throw new Error('Unknown maintenance command');
    const result = await fetcher(url, { method: 'PATCH', headers: { Origin: endpoint.origin, 'Content-Type': 'application/json', 'If-Match': etag }, body: JSON.stringify(servers), signal: AbortSignal.timeout(10000) });
    if (result.status === 412) continue;
    if (!result.ok) throw new Error('Caddy rejected maintenance update');
    return;
  }
  throw new Error('Concurrent Caddy updates');
}
module.exports = { change, discover, maintenanceRoute };
if (require.main === module) {
  const [mode, stateFile, health] = process.argv.slice(2);
  if (!path.isAbsolute(stateFile || '')) throw new Error('Absolute state path required');
  change(mode, stateFile, health).catch(() => { console.error('Maintenance gate operation failed; public access must remain closed.'); process.exitCode = 1; });
}
