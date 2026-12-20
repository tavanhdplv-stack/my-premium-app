const fs = require('fs');
let c = fs.readFileSync('app/layout.tsx', 'utf8');
if (!c.includes('tiktok-developers-site-verification')) {
  c = c.replace('<head>', '<head>\n        <meta name="tiktok-developers-site-verification" content="q4BdUC9NnYRfDfmIwEiqcbKFOVR6QuyB" />');
  fs.writeFileSync('app/layout.tsx', c);
  console.log('Successfully added meta tag to app/layout.tsx');
} else {
  console.log('Already present');
}
