const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const outDir = path.join(__dirname, 'out');
const storefrontTargetDir = path.join(__dirname, 'out-storefront');
const adminTargetDir = path.join(__dirname, 'out-admin');
const contactTargetDir = path.join(__dirname, 'out-contact');

console.log('Preparing deployment directories (out-storefront, out-admin & out-contact)...');

function setupShopManagerDirectory(targetDir) {
  const shopManagerHtml = path.join(targetDir, 'shop-manager.html');
  const shopManagerDir = path.join(targetDir, 'shop-manager');
  if (fs.existsSync(shopManagerHtml)) {
    if (!fs.existsSync(shopManagerDir)) {
      fs.mkdirSync(shopManagerDir, { recursive: true });
    }
    fs.copyFileSync(shopManagerHtml, path.join(shopManagerDir, 'index.html'));
    console.log(`✓ Copied shop-manager.html to ${path.relative(__dirname, shopManagerDir)}/index.html`);
  }

  // Also setup shipping directory
  const shippingHtml = path.join(targetDir, 'shipping.html');
  const shippingDir = path.join(targetDir, 'shipping');
  if (fs.existsSync(shippingHtml)) {
    if (!fs.existsSync(shippingDir)) {
      fs.mkdirSync(shippingDir, { recursive: true });
    }
    fs.copyFileSync(shippingHtml, path.join(shippingDir, 'index.html'));
    console.log(`✓ Copied shipping.html to ${path.relative(__dirname, shippingDir)}/index.html`);
  }

  // Also setup order-items directory
  const orderItemsHtml = path.join(targetDir, 'order-items.html');
  const orderItemsDir = path.join(targetDir, 'order-items');
  if (fs.existsSync(orderItemsHtml)) {
    if (!fs.existsSync(orderItemsDir)) {
      fs.mkdirSync(orderItemsDir, { recursive: true });
    }
    fs.copyFileSync(orderItemsHtml, path.join(orderItemsDir, 'index.html'));
    console.log(`✓ Copied order-items.html to ${path.relative(__dirname, orderItemsDir)}/index.html`);
  }

  // Also setup agent portal directory
  const agentHtml = path.join(targetDir, 'agent.html');
  const agentDir = path.join(targetDir, 'agent');
  if (fs.existsSync(agentHtml)) {
    if (!fs.existsSync(agentDir)) {
      fs.mkdirSync(agentDir, { recursive: true });
    }
    fs.copyFileSync(agentHtml, path.join(agentDir, 'index.html'));
    console.log(`✓ Copied agent.html to ${path.relative(__dirname, agentDir)}/index.html`);
  }

  // Also setup stock catalog directory
  const stockHtml = path.join(targetDir, 'stock.html');
  const stockDir = path.join(targetDir, 'stock');
  if (fs.existsSync(stockHtml)) {
    if (!fs.existsSync(stockDir)) {
      fs.mkdirSync(stockDir, { recursive: true });
    }
    fs.copyFileSync(stockHtml, path.join(stockDir, 'index.html'));
    console.log(`✓ Copied stock.html to ${path.relative(__dirname, stockDir)}/index.html`);
  }

  // Also setup public per-shop Contact Link directory (/contact & /contact/<shopSlug>)
  const contactHtml = path.join(targetDir, 'contact.html');
  const contactDir = path.join(targetDir, 'contact');
  if (fs.existsSync(contactHtml)) {
    if (!fs.existsSync(contactDir)) {
      fs.mkdirSync(contactDir, { recursive: true });
    }
    fs.copyFileSync(contactHtml, path.join(contactDir, 'index.html'));
    console.log(`✓ Copied contact.html to ${path.relative(__dirname, contactDir)}/index.html`);
  }

  // Also setup single-use shop invite registration directory (admin target only)
  const registerHtml = path.join(targetDir, 'register.html');
  const registerDir = path.join(targetDir, 'register');
  if (fs.existsSync(registerHtml)) {
    if (!fs.existsSync(registerDir)) {
      fs.mkdirSync(registerDir, { recursive: true });
    }
    fs.copyFileSync(registerHtml, path.join(registerDir, 'index.html'));
    console.log(`✓ Copied register.html to ${path.relative(__dirname, registerDir)}/index.html`);
  }
}

function safeFilter(src) {
  const base = path.basename(src);
  if (base.startsWith('hal_') && base !== 'hal_logo_official.jpg') return false;
  if (base.startsWith('ref_')) return false;
  if (base === 'payment-qr.jpg') return false;
  if (base.startsWith('__next.')) return false;
  return true;
}

function cleanTargetDir(targetDir) {
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
    return;
  }
  try {
    fs.rmSync(targetDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    fs.mkdirSync(targetDir, { recursive: true });
  } catch (err) {
    // Fallback if Windows/OneDrive locks the top-level directory: clean its contents
    for (const entry of fs.readdirSync(targetDir)) {
      try {
        fs.rmSync(path.join(targetDir, entry), { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      } catch (e) {
        console.warn(`Warning: could not remove stale entry ${entry}:`, e.message);
      }
    }
  }
}

// 1. Prepare out-storefront
cleanTargetDir(storefrontTargetDir);
fs.cpSync(outDir, storefrontTargetDir, { recursive: true, force: true, filter: safeFilter });

const storefrontHtml = path.join(outDir, 'storefront.html');
const targetIndexHtml = path.join(storefrontTargetDir, 'index.html');

if (fs.existsSync(storefrontHtml)) {
  fs.copyFileSync(storefrontHtml, targetIndexHtml);
  console.log('✓ Successfully set storefront.html as index.html in out-storefront');
} else {
  console.error('Error: storefront.html not found in out directory');
  process.exit(1);
}

// Remove admin-only static route artifacts from out-storefront
for (const adminArtifact of [
  'orders.html',
  'orders.txt',
  'shop-manager.html',
  'shop-manager.txt',
  'register.html',
  'register.txt',
]) {
  const p = path.join(storefrontTargetDir, adminArtifact);
  if (fs.existsSync(p)) {
    fs.unlinkSync(p);
  }
}

setupShopManagerDirectory(storefrontTargetDir);
// Ensure admin-only route directories (shop-manager/, orders/, register/) are NOT exposed on public storefront domain
for (const adminDir of ['shop-manager', 'orders', 'register']) {
  const sfAdminDir = path.join(storefrontTargetDir, adminDir);
  if (fs.existsSync(sfAdminDir)) {
    fs.rmSync(sfAdminDir, { recursive: true, force: true });
  }
}

// 2. Prepare out-admin (clean copy without OneDrive reparse point glitch)
cleanTargetDir(adminTargetDir);
fs.cpSync(outDir, adminTargetDir, { recursive: true, force: true, filter: safeFilter });
setupShopManagerDirectory(adminTargetDir);
console.log('✓ Successfully created clean out-admin for admin deployment');

// 2.2 Prepare out-contact (dedicated short Contact Link site: https://contact-la.pages.dev/<shopSlug>)
cleanTargetDir(contactTargetDir);
fs.cpSync(outDir, contactTargetDir, { recursive: true, force: true, filter: safeFilter });
const contactPageHtml = path.join(outDir, 'contact.html');
if (fs.existsSync(contactPageHtml)) {
  fs.copyFileSync(contactPageHtml, path.join(contactTargetDir, 'index.html'));
  console.log('✓ Successfully set contact.html as index.html in out-contact');
}
for (const unusedArtifact of [
  'orders.html',
  'orders.txt',
  'shop-manager.html',
  'shop-manager.txt',
  'register.html',
  'register.txt',
  'agent.html',
  'agent.txt',
  'shipping.html',
  'shipping.txt',
  'order-items.html',
  'order-items.txt',
  'storefront.html',
  'storefront.txt',
  'stock.html',
  'stock.txt',
]) {
  const p = path.join(contactTargetDir, unusedArtifact);
  if (fs.existsSync(p)) fs.unlinkSync(p);
}
for (const unusedDir of ['shop-manager', 'orders', 'register', 'agent', 'shipping', 'order-items', 'storefront', 'stock']) {
  const d = path.join(contactTargetDir, unusedDir);
  if (fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true });
}
console.log('✓ Successfully created clean out-contact for Contact Link deployment');

// 2.5 Sync version.txt across public/out/out-admin/out-storefront with exact EMBEDDED_BUILD_ID in index.html
function syncVersionTxtFromEmbeddedBuildId() {
  const adminIndexPath = path.join(adminTargetDir, 'index.html');
  if (!fs.existsSync(adminIndexPath)) return;
  const html = fs.readFileSync(adminIndexPath, 'utf8');
  const match = html.match(/EMBEDDED_BUILD_ID\s*=\s*"(\d+)"/);
  if (!match) {
    console.warn('Warning: EMBEDDED_BUILD_ID not found in out-admin/index.html; skipping version.txt sync');
    return;
  }
  const embeddedBuildId = match[1];
  for (const targetFile of [
    path.join(__dirname, 'public', 'version.txt'),
    path.join(outDir, 'version.txt'),
    path.join(adminTargetDir, 'version.txt'),
    path.join(storefrontTargetDir, 'version.txt'),
    path.join(contactTargetDir, 'version.txt'),
  ]) {
    if (fs.existsSync(path.dirname(targetFile))) {
      fs.writeFileSync(targetFile, embeddedBuildId, 'utf8');
    }
  }
  console.log(`✓ Synced version.txt to exact EMBEDDED_BUILD_ID (${embeddedBuildId}) across admin, storefront & contact`);
}

syncVersionTxtFromEmbeddedBuildId();

// 3. Generate strict SHA-256 CSP headers (no 'unsafe-inline' / 'unsafe-eval' in script-src)
function collectInlineScriptHashes(rootDir) {
  const hashes = new Set();
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name.endsWith('.html')) {
        const html = fs.readFileSync(full, 'utf8');
        const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
        let match;
        while ((match = re.exec(html)) !== null) {
          const attrs = match[1] || '';
          const body = match[2] || '';
          if (/\bsrc\s*=/i.test(attrs)) continue;
          if (/type\s*=\s*["']application\/(ld\+json|json)["']/i.test(attrs)) continue;
          if (!body.trim()) continue;
          const digest = crypto.createHash('sha256').update(body, 'utf8').digest('base64');
          hashes.add(`'sha256-${digest}'`);
        }
      }
    }
  }
  walk(rootDir);
  return Array.from(hashes).sort();
}

function buildStrictCsp(scriptHashes, target) {
  const scriptSrc = ["'self'", ...scriptHashes].join(' ');
  const connectSrc =
    target === 'storefront' || target === 'contact'
      ? "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.workers.dev wss://*.workers.dev https://*.r2.dev"
      : "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.workers.dev wss://*.workers.dev https://*.r2.dev https://graph.facebook.com https://*.facebook.com https://open.tiktokapis.com";
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob: https:",
    connectSrc,
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "upgrade-insecure-requests",
  ].join('; ');
}

function writeCloudflarePagesFiles(target, dir, strictCsp) {
  const headersLines = [
    '# Auto-generated by prepare_storefront.js for Cloudflare Pages',
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: SAMEORIGIN',
    '  X-XSS-Protection: 1; mode=block',
    '  Strict-Transport-Security: max-age=63072000; includeSubDomains; preload',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  Permissions-Policy: camera=(self), microphone=(), geolocation=()',
    `  Content-Security-Policy: ${strictCsp}`,
    '',
    '/_next/static/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/version.txt',
    '  Cache-Control: no-cache, no-store, must-revalidate',
    '',
    '/sw.js',
    '  Cache-Control: no-cache, no-store, must-revalidate',
    '',
    '/*.html',
    '  Cache-Control: no-cache, no-store, must-revalidate',
    '',
  ];
  fs.writeFileSync(path.join(dir, '_headers'), headersLines.join('\n'), 'utf8');

  // Cloudflare Pages _worker.js (Advanced Mode) for true HTTP 200 internal rewrites on
  // short links (/s/<code>, /i/<code>, /r/<code>, /contact/<shop>, /c/<shop>) while preserving strict security/CSP headers.
  const workerRoutes =
    target === 'contact'
      ? `    if (/^\\/(?:(?:contact|c)\\/)?[0-9a-zA-Z_-]+\\/?$/.test(p) && !p.startsWith('/_next/')) {
      res = await env.ASSETS.fetch(new Request(new URL('/', url), request));
    } else {
      res = await env.ASSETS.fetch(request);
    }`
      : target === 'admin'
      ? `    if (/^\\/s\\/[0-9a-zA-Z_-]+\\/?$/.test(p)) {
      res = await env.ASSETS.fetch(new Request(new URL('/shipping', url), request));
    } else if (/^\\/i\\/[0-9a-zA-Z_-]+\\/?$/.test(p)) {
      res = await env.ASSETS.fetch(new Request(new URL('/order-items', url), request));
    } else if (/^\\/r\\/[0-9a-zA-Z_-]+\\/?$/.test(p)) {
      res = await env.ASSETS.fetch(new Request(new URL('/register', url), request));
    } else if (/^\\/(?:contact|c)\\/[0-9a-zA-Z_-]+\\/?$/.test(p)) {
      res = await env.ASSETS.fetch(new Request(new URL('/contact', url), request));
    } else {
      res = await env.ASSETS.fetch(request);
    }`
      : `    if (/^\\/s\\/[0-9a-zA-Z_-]+\\/?$/.test(p)) {
      res = await env.ASSETS.fetch(new Request(new URL('/shipping', url), request));
    } else if (/^\\/i\\/[0-9a-zA-Z_-]+\\/?$/.test(p)) {
      res = await env.ASSETS.fetch(new Request(new URL('/order-items', url), request));
    } else if (/^\\/(?:contact|c)\\/[0-9a-zA-Z_-]+\\/?$/.test(p)) {
      res = await env.ASSETS.fetch(new Request(new URL('/contact', url), request));
    } else {
      res = await env.ASSETS.fetch(request);
    }`;

  const workerSource = `// Auto-generated by prepare_storefront.js for Cloudflare Pages (${target})
const STRICT_CSP = ${JSON.stringify(strictCsp)};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;
    let res;
${workerRoutes}

    const headers = new Headers(res.headers);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('X-Frame-Options', 'SAMEORIGIN');
    headers.set('X-XSS-Protection', '1; mode=block');
    headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    headers.set('Content-Security-Policy', STRICT_CSP);

    if (p.startsWith('/_next/static/')) {
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (
      p === '/version.txt' ||
      p === '/sw.js' ||
      p.endsWith('.html') ||
      (headers.get('Content-Type') || '').includes('text/html')
    ) {
      headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    }

    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  },
};
`;
  fs.writeFileSync(path.join(dir, '_worker.js'), workerSource, 'utf8');
  // Remove _redirects so _worker.js handles all short-link rewrites cleanly without 302 conflicts
  const redirectsPath = path.join(dir, '_redirects');
  if (fs.existsSync(redirectsPath)) {
    fs.unlinkSync(redirectsPath);
  }
  console.log(`✓ Generated Cloudflare Pages _headers and _worker.js for "${target}"`);
}

function syncStrictCspAndPagesConfig() {
  const targetDirs = {
    admin: adminTargetDir,
    storefront: storefrontTargetDir,
    contact: contactTargetDir,
  };
  const cspByTarget = {};

  for (const [target, dir] of Object.entries(targetDirs)) {
    if (!fs.existsSync(dir)) continue;
    const hashes = collectInlineScriptHashes(dir);
    const strictCsp = buildStrictCsp(hashes, target);
    cspByTarget[target] = { strictCsp, hashCount: hashes.length };
    writeCloudflarePagesFiles(target, dir, strictCsp);
  }

  const firebaseJsonPath = path.join(__dirname, 'firebase.json');
  if (!fs.existsSync(firebaseJsonPath)) return;
  const cfg = JSON.parse(fs.readFileSync(firebaseJsonPath, 'utf8'));
  let updatedCount = 0;

  for (const site of cfg.hosting || []) {
    const entry = cspByTarget[site.target];
    if (!entry) continue;
    for (const rule of site.headers || []) {
      if (rule.source !== '**') continue;
      for (const h of rule.headers || []) {
        if (h.key === 'Content-Security-Policy') {
          h.value = entry.strictCsp;
          updatedCount++;
          console.log(`✓ Synced strict CSP for "${site.target}" (${entry.hashCount} SHA-256 script hashes, no unsafe-inline/unsafe-eval)`);
        }
      }
    }
  }

  if (updatedCount > 0) {
    fs.writeFileSync(firebaseJsonPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
  }
}

syncStrictCspAndPagesConfig();

console.log('✓ Both out-storefront and out-admin are ready for Firebase Hosting & Cloudflare Pages!');
