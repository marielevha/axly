/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.AXLY_TEST_RUN === '1' ? '.tools/next-postgres-test' : '.next',
  turbopack: { root: __dirname },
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
