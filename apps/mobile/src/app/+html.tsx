import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

import { ANALYTICS_SETUP, UMAMI } from '@/lib/analytics';

// Web-only root HTML (static rendering). Runs in Node, no browser APIs here.

// Runs before the first paint: tags the page with the phone's OS so the website shows one install path
// (iPhone: Add to Home Screen; Android: the APK) without a flash. On Android, Chrome's "Install app" prompt
// for this site is cancelled: the web app is for iPhone, Android has its own app.
const DETECT_OS = `(function(){try{var u=navigator.userAgent,d=document.documentElement;if(/android/i.test(u)){d.setAttribute('data-os','android');addEventListener('beforeinstallprompt',function(e){e.preventDefault();});}else if(/iphone|ipad|ipod/i.test(u)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)){d.setAttribute('data-os','ios');}}catch(e){}})();`;
export default function Root({ children }: PropsWithChildren) {
  const { headNodes, bodyNodes, htmlAttributes, bodyAttributes } = useServerDocumentContext();
  return (
    <html lang="en-IN" {...htmlAttributes} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <script dangerouslySetInnerHTML={{ __html: DETECT_OS }} />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no" />
        {/* Title, description, canonical, Open Graph and Twitter tags come from each route's generateMetadata() (src/lib/seo.ts). */}

        {/* The main text font: fetch every above-the-fold font early; with font-display: block the first paint waits for them instead of flashing a fallback. */}
        <link rel="preload" href="/fonts/geist-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        {/* The rupee sign lives in the latin-ext subset, so that file is needed on first paint too. */}
        <link rel="preload" href="/fonts/geist-latin-ext.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/jersey-10.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/noto-devanagari.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />

        {/* Installable web app (Add to Home Screen) */}
        <link rel="manifest" href="/manifest.json" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Gulलक" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="theme-color" content="#FCEFD9" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#140C09" media="(prefers-color-scheme: dark)" />
        <meta name="format-detection" content="telephone=no" />

        {/* Website analytics (Umami): public pages and download taps only, live site only. See src/lib/analytics.ts. */}
        <script dangerouslySetInnerHTML={{ __html: ANALYTICS_SETUP }} />
        <script defer src={UMAMI.src} data-website-id={UMAMI.websiteId} data-domains={UMAMI.domain} data-before-send="gullakBeforeSend" />

        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
