import type { Metadata, Viewport } from "next";
import { Noto_Sans_Lao } from "next/font/google";
import localFont from "next/font/local";
import { ThemeProvider } from "./components/ThemeProvider";
import { ErrorBoundary } from "./components/ErrorBoundary";
import RumMonitor from "./components/RumMonitor";
import "./globals.css";

const notoSansLao = Noto_Sans_Lao({
  subsets: ["lao", "latin"],
  weight: ["400", "600", "700"],
  display: "swap",
  variable: "--font-lao",
});

const geistSans = localFont({
  src: "./Geist.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-geist-sans",
});

const geistMono = localFont({
  src: "./GeistMono.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: "PreOrder - ລະບົບຈັດການອໍເດີ",
  description: "ລະບົບຈັດການອໍເດີແລະຄລັງສາງສໍາລັບ PreOrder",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: [
      { url: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "PreOrder",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F6F8" },
    { media: "(prefers-color-scheme: dark)", color: "#030712" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const embeddedBuildId = process.env.NEXT_PUBLIC_APP_BUILD_ID || "";
  return (
    <html
      lang="lo"
      suppressHydrationWarning
      className={`${notoSansLao.variable} ${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <meta name="tiktok-developers-site-verification" content="q4BdUC9NnYRfDfmIwEiqcbKFOVR6QuyB" />
        {/* ── Prevent auto-zoom on input focus & seamless auto-update check ── */}
        <script dangerouslySetInnerHTML={{ __html: `
(function() {
  var EMBEDDED_BUILD_ID = ${JSON.stringify(embeddedBuildId)};

  // Clean temporary cache-buster query param (_v) while preserving ?id=, ?shop=, etc.
  try {
    var cleanUrl = new URL(window.location.href);
    if (cleanUrl.searchParams.has('_v')) {
      cleanUrl.searchParams.delete('_v');
      window.history.replaceState(window.history.state, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    }
  } catch (_) {}

  // ── Early PWA Install Prompt Capture & SW Registration ──
  window.__pwaPrompt = null;
  window.addEventListener('beforeinstallprompt', function(e) {
    e.preventDefault();
    window.__pwaPrompt = e;
    try { window.dispatchEvent(new CustomEvent('pwa-prompt-ready')); } catch (_) {}
  });
  var swReg = null;
  if ('serviceWorker' in navigator) {
    var hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', function() {
      if (hadController && !reloadingNow) {
        checkVersion(true);
      }
      hadController = true;
    });
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(function(reg) {
      swReg = reg;
      if (reg.waiting) {
        try { reg.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (_) {}
      }
      reg.addEventListener('updatefound', function() {
        var nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', function() {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            try { nw.postMessage({ type: 'SKIP_WAITING' }); } catch (_) {}
          }
        });
      });
      reg.update().catch(function() {});
    }).catch(function() {});
  }

  var TAGS = /^(INPUT|TEXTAREA|SELECT)$/;

  // Seamless auto-update check (compares server version.txt against in-memory EMBEDDED_BUILD_ID)
  var checkingVersion = false;
  var reloadingNow = false;
  function showUpdatingToast() {
    try {
      if (!document.body || document.getElementById('__auto_upd_pill')) return;
      var el = document.createElement('div');
      el.id = '__auto_upd_pill';
      el.textContent = '✨ ພົບເວີຊັນໃໝ່ · ກຳລັງອັບເດດອັດຕະໂນມັດ...';
      el.setAttribute(
        'style',
        'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:99999;background:#0f172a;color:#fff;padding:10px 18px;border-radius:999px;font-size:12.5px;font-weight:700;box-shadow:0 10px 30px rgba(0,0,0,0.28);white-space:nowrap;pointer-events:none;'
      );
      document.body.appendChild(el);
    } catch (_) {}
  }

  function performHardRefresh(nextVersion) {
    if (reloadingNow) return;
    try {
      var prevKey = sessionStorage.getItem('__reloaded_ver') || '';
      var prevTs = Number(sessionStorage.getItem('__reloaded_ver_ts') || '0');
      if (prevKey === nextVersion && Date.now() - prevTs < 15000) return;
      sessionStorage.setItem('__reloaded_ver', nextVersion);
      sessionStorage.setItem('__reloaded_ver_ts', String(Date.now()));
    } catch (_) {}
    reloadingNow = true;
    showUpdatingToast();
    try { localStorage.setItem('app_version', nextVersion); } catch (_) {}
    try { localStorage.setItem('app_build_version', nextVersion); } catch (_) {}

    var clearCachesPromise = ('caches' in window)
      ? caches.keys().then(function(keys) {
          return Promise.all(keys.map(function(k) { return caches.delete(k); }));
        }).catch(function() {})
      : Promise.resolve();

    clearCachesPromise.finally(function() {
      setTimeout(function() {
        try {
          var nextUrl = new URL(window.location.href);
          nextUrl.searchParams.set('_v', nextVersion);
          window.location.replace(nextUrl.toString());
        } catch (_) {
          window.location.reload();
        }
      }, 350);
    });
  }

  function checkVersion(allowWhileTyping) {
    if (checkingVersion || reloadingNow) return;
    if (!allowWhileTyping && document.activeElement && TAGS.test(document.activeElement.tagName)) {
      return;
    }
    checkingVersion = true;
    if (swReg && swReg.update) {
      swReg.update().catch(function() {});
    }
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var verTimer = ctrl ? setTimeout(function() { ctrl.abort(); }, 6000) : null;
    fetch('/version.txt?t=' + Date.now(), {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate' },
      signal: ctrl ? ctrl.signal : undefined
    })
      .then(function(res) { return res.ok ? res.text() : ''; })
      .then(function(text) {
        var serverVersion = (text || '').trim();
        if (!/^[0-9]{10,16}$/.test(serverVersion)) return;
        var localVersion = '';
        try { localVersion = localStorage.getItem('app_version') || ''; } catch (_) {}

        var isOutdatedHtml = Boolean(EMBEDDED_BUILD_ID && serverVersion !== EMBEDDED_BUILD_ID);
        var isNewerThanLocal = Boolean(localVersion && serverVersion !== localVersion);
        if (isOutdatedHtml || isNewerThanLocal) {
          performHardRefresh(serverVersion);
        } else if (!localVersion) {
          try { localStorage.setItem('app_version', serverVersion); } catch (_) {}
        }
      })
      .catch(function() {})
      .finally(function() { if (verTimer) clearTimeout(verTimer); checkingVersion = false; });
  }

  checkVersion(true);
  document.addEventListener('visibilitychange', function() {
    if (document.visibilityState === 'visible') checkVersion(true);
  });
  window.addEventListener('focus', function() { checkVersion(true); });
  window.addEventListener('online', function() { checkVersion(true); });
  window.addEventListener('pageshow', function(e) {
    if (e && e.persisted) {
      checkVersion(true);
    }
  });
  setInterval(function() {
    if (document.visibilityState === 'visible') checkVersion(false);
  }, 12000);
})();
        `}} />
      </head>
      <body className="min-h-full flex flex-col font-lao transition-colors duration-300">
        <ThemeProvider>
          <ErrorBoundary>
            {/* Japanese-modern background: washi paper + faint seigaiha (青海波) waves + soft sakura / indigo washes */}
            <div className="fixed inset-0 -z-10 bg-[var(--background)] overflow-hidden pointer-events-none select-none" aria-hidden="true">
              <svg className="absolute inset-0 w-full h-full" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <pattern id="preorder-seigaiha" width="60" height="30" patternUnits="userSpaceOnUse">
                    <g className="fill-none stroke-stone-700/[0.09] dark:stroke-slate-200/[0.07]" strokeWidth="0.8">
                      {/* back row */}
                      <g>
              <path d="M0 15A30 30 0 0 1 60 15Z" style={{ fill: 'var(--background)' }} />
              <path d="M0 15A30 30 0 0 1 60 15" />
              <path d="M7 15A23 23 0 0 1 53 15" />
              <path d="M14 15A16 16 0 0 1 46 15" />
              <path d="M21 15A9 9 0 0 1 39 15" />
            </g>
                      <g>
              <path d="M-60 15A30 30 0 0 1 0 15Z" style={{ fill: 'var(--background)' }} />
              <path d="M-60 15A30 30 0 0 1 0 15" />
              <path d="M-53 15A23 23 0 0 1 -7 15" />
              <path d="M-46 15A16 16 0 0 1 -14 15" />
              <path d="M-39 15A9 9 0 0 1 -21 15" />
            </g>
                      <g>
              <path d="M60 15A30 30 0 0 1 120 15Z" style={{ fill: 'var(--background)' }} />
              <path d="M60 15A30 30 0 0 1 120 15" />
              <path d="M67 15A23 23 0 0 1 113 15" />
              <path d="M74 15A16 16 0 0 1 106 15" />
              <path d="M81 15A9 9 0 0 1 99 15" />
            </g>
                      {/* front row */}
                      <g>
              <path d="M-30 30A30 30 0 0 1 30 30Z" style={{ fill: 'var(--background)' }} />
              <path d="M-30 30A30 30 0 0 1 30 30" />
              <path d="M-23 30A23 23 0 0 1 23 30" />
              <path d="M-16 30A16 16 0 0 1 16 30" />
              <path d="M-9 30A9 9 0 0 1 9 30" />
            </g>
                      <g>
              <path d="M30 30A30 30 0 0 1 90 30Z" style={{ fill: 'var(--background)' }} />
              <path d="M30 30A30 30 0 0 1 90 30" />
              <path d="M37 30A23 23 0 0 1 83 30" />
              <path d="M44 30A16 16 0 0 1 76 30" />
              <path d="M51 30A9 9 0 0 1 69 30" />
            </g>
                    </g>
                  </pattern>
                  <linearGradient id="preorder-wave-fade" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="white" stopOpacity="0" />
                    <stop offset="0.55" stopColor="white" stopOpacity="0.55" />
                    <stop offset="1" stopColor="white" stopOpacity="1" />
                  </linearGradient>
                  <mask id="preorder-wave-mask">
                    <rect width="100%" height="100%" fill="url(#preorder-wave-fade)" />
                  </mask>
                </defs>
                {/* waves fade in toward the bottom so content areas stay calm */}
                <rect width="100%" height="100%" fill="url(#preorder-seigaiha)" mask="url(#preorder-wave-mask)" />
              </svg>
              <div className="absolute -top-32 -left-24 w-[420px] h-[420px] rounded-full bg-rose-200/40 dark:bg-rose-500/10 blur-3xl" />
              <div className="absolute top-1/3 -right-32 w-[380px] h-[380px] rounded-full bg-indigo-200/30 dark:bg-indigo-500/10 blur-3xl" />
              <div className="absolute -bottom-40 left-1/4 w-[460px] h-[460px] rounded-full bg-amber-100/50 dark:bg-amber-400/5 blur-3xl" />
            </div>
            
            <div className="relative z-0 flex flex-col min-h-screen">
              <RumMonitor />
              {children}
            </div>
          </ErrorBoundary>
        </ThemeProvider>
      </body>
    </html>
  );
}
