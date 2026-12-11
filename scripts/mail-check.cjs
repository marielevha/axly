const path = require('node:path');
const { load, root } = require('./lib/load-typescript.cjs');
require('@next/env').loadEnvConfig(root, process.env.NODE_ENV === 'development', { info() {}, error() {} });
const { mailConfiguration } = load(path.join(root, 'lib/mail-config.ts'));
const c = mailConfiguration();
console.log(JSON.stringify({ provider:c.provider,enabled:c.enabled,ready:c.ready,sender:c.from,apiKeyConfigured:c.apiKeyReady,encryptionConfigured:c.encryptionReady,publicUrlValid:c.appUrlReady,webhookConfigured:c.webhookReady }, null, 2));
