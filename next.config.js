/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {
    root: __dirname,
    // Visual editor source tags, previews only (digicraft-source-loader).
    ...(process.env.DIGICRAFT_EDITOR_SOURCE === '1' &&
      require('fs').existsSync(require('path').join(__dirname, 'scripts/digicraft-source-loader.js')) && {
      rules: {
        '*.tsx': { loaders: [require.resolve('./scripts/digicraft-source-loader.js')] },
        '*.jsx': { loaders: [require.resolve('./scripts/digicraft-source-loader.js')] },
      },
    }),
  },
  allowedDevOrigins: (() => { const o = ['*.leyton-cognitx.com', 'leyton-cognitx.com', 'digicraft.build', '*.digicraft.build', '**.digicraft.build']; try { const u = process.env.NEXT_PUBLIC_APP_URL || process.env.PREVIEW_PUBLIC_HOST || ''; const h = u.includes('://') ? new URL(u).hostname : u.split(':')[0]; if (h && !o.includes(h)) o.push(h); } catch (e) {} return o; })(),
};

module.exports = nextConfig;
