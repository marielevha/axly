/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.AXLY_TEST_RUN === '1' ? '.tools/next-postgres-test' : '.next',
  turbopack: { root: __dirname },
  async headers() {
    return ['/oauth/authorize', '/mcp/confirm/:id', '/mail/unsubscribe', '/email-admin'].map(source => ({ source, headers: [
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Cache-Control', value: 'no-store' },
    ] }));
  },
  allowedDevOrigins: (() => {
    const origins = ['localhost', '127.0.0.1'];
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (appUrl) {
      try {
        const hostname = new URL(appUrl).hostname;
        if (!origins.includes(hostname)) origins.push(hostname);
      } catch { /* Ignore an unset or invalid public URL during local development. */ }
    }
    return origins;
  })(),
};
module.exports = nextConfig;
