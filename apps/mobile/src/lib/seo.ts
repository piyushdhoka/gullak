// Search/share metadata for the public website. Pure data and helpers (no React, no browser APIs):
// route files use pageMetadata() in generateMetadata(), the landing pages use the JSON-LD builders.
// Facts here must match the page copy: Gullak reads bank SMS forwarded by an iPhone Shortcut or read by the
// Android app on the phone, never stores SMS text, there is no bank login, and it is free.

import type { Metadata } from 'expo-router/server';

import { APK_URL, APP_NAME, MAKER, MAKERS, TAGLINE_EN, WORDMARK_TEXT } from './app';

export const SITE_URL = 'https://gullak.sparkstudio.co.in';
/**
 * The link-preview image, built by `npm run og` from scripts/og/og.html. 1200×630 PNG under 300 KB, content kept
 * in the middle square: shows on WhatsApp, iMessage, X, LinkedIn, Facebook, Slack, Discord and Telegram.
 * Social sites cache it by URL: give a changed image a new file name.
 */
export const OG_IMAGE = {
  url: `${SITE_URL}/og.png`,
  secureUrl: `${SITE_URL}/og.png`,
  type: 'image/png',
  width: 1200,
  height: 630,
  alt: 'Gullak: every rupee, sorted on its own. Free for iPhone and Android, no bank login.',
};

export const SITE_DESCRIPTION =
  'Gullak turns the SMS your bank already sends into sorted expenses. Pay with GPay, PhonePe or a card and it is recorded automatically. No bank login, SMS never stored, free on iPhone and Android.';

export type PageKey = 'home' | 'how-it-works' | 'features' | 'faq' | 'install' | 'privacy';

export const PAGES: Record<PageKey, { path: string; name: string; title: string; description: string }> = {
  home: {
    path: '/',
    name: 'Home',
    title: 'Gullak: expense tracker that reads your bank SMS',
    description: SITE_DESCRIPTION,
  },
  'how-it-works': {
    path: '/how-it-works',
    name: 'How it works',
    title: 'How Gullak works: bank SMS to sorted expenses',
    description:
      'You pay, your bank sends its usual SMS, your phone passes it on (the Android app reads it on the phone; on iPhone a Shortcut forwards it), and Gullak sorts the amount, payee and category for you.',
  },
  features: {
    path: '/features',
    name: 'Features',
    title: 'Features: automatic expenses, budgets, jars and Gullu',
    description:
      'Automatic categories from bank SMS, a notification for every payment, budgets that fill up, savings jars, and Gullu, a chat assistant for your spending. No bank login.',
  },
  faq: {
    path: '/faq',
    name: 'FAQ',
    title: 'Gullak FAQ: privacy, banks, Android and installing',
    description:
      'Does Gullak read personal messages? Which banks work? Is there an Android app? Short answers.',
  },
  install: {
    path: '/install',
    name: 'Install',
    title: 'Install Gullak on iPhone or Android',
    description:
      'iPhone: open Gullak in Safari, tap Share, Add to Home Screen. Android: download the Gullak app and turn on bank SMS.',
  },
  privacy: {
    path: '/privacy',
    name: 'Privacy policy',
    title: 'Privacy policy · Gullak never stores your SMS',
    description:
      'Gullak keeps the payment an SMS describes, never the SMS. On Android the SMS is read on your phone. Open source, no ads, no trackers.',
  },
};

const maker = { name: MAKER.name, url: MAKER.url };

/** Everything a route's generateMetadata() needs: title, description, canonical, Open Graph, Twitter and the maker credit. */
export function pageMetadata(key: PageKey): Metadata {
  const p = PAGES[key];
  const url = p.path === '/' ? `${SITE_URL}/` : `${SITE_URL}${p.path}`;
  return {
    title: p.title,
    description: p.description,
    applicationName: APP_NAME,
    authors: maker,
    creator: MAKER.name,
    robots: 'index, follow, max-image-preview:large',
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      siteName: APP_NAME,
      locale: 'en_IN',
      url,
      title: p.title,
      description: p.description,
      images: [OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title: p.title,
      description: p.description,
      images: [{ url: OG_IMAGE.url, alt: OG_IMAGE.alt }],
    },
  };
}

/** Sign-in and account pages: useful to people, not worth indexing. */
export function accountMetadata(title: string): Metadata {
  return {
    title: `${title} · ${APP_NAME}`,
    description: SITE_DESCRIPTION,
    authors: maker,
    creator: MAKER.name,
    robots: 'noindex, nofollow',
  };
}

/** Pages inside the signed-in app. */
export function appMetadata(title: string): Metadata {
  return { title: `${title} · ${APP_NAME}`, robots: 'noindex, nofollow', authors: maker, creator: MAKER.name };
}

/* ---------------- shared copy (rendered on the pages and in the structured data) ---------------- */

export const STEPS = [
  { title: 'You pay', text: 'GPay, PhonePe, a card, anything. Your bank sends its usual SMS a moment later.' },
  {
    title: 'Your phone passes it on',
    text: 'On Android, the Gullak app reads the bank SMS on your phone, even when it’s closed. On iPhone, a Shortcuts automation forwards it. Either way: no tap, no app to open.',
  },
  {
    title: 'Gullak sorts it',
    text: 'Amount, payee and category are read out, duplicates skipped, and a notification confirms it.',
  },
];

export const FAQS = [
  {
    q: 'What is Gullak?',
    a: 'A free expense tracker for India. Your bank already texts you after every payment; Gullak turns that SMS into a sorted, totalled expense, with budgets, savings jars and Gullu, a chat that answers questions about your spending. No bank login, nothing to type.',
  },
  {
    q: 'Does Gullak read my personal messages?',
    a: 'No. Gullak never stores the text of any SMS. On Android the app reads only bank senders, on your phone, and sends just the payment. On iPhone your Shortcut forwards messages; personal ones are dropped at once and bank ones become a payment, with the SMS itself not saved.',
  },
  {
    q: 'Which banks and apps does it work with?',
    a: 'Any UPI app (GPay, PhonePe, Paytm, CRED, BHIM) and cards, because it reads the SMS your bank sends. HDFC, SBI, ICICI, Axis, Kotak, Yes, IDFC FIRST and more are supported. If a bank SMS isn’t understood, you get it back on your phone to add by hand, so nothing is lost.',
  },
  {
    q: 'Is it on Android?',
    a: 'Yes. Download the Gullak app from this site. It reads bank SMS on your phone and records each payment within seconds, even with the app closed.',
  },
  {
    q: 'What about UPI Lite and cash?',
    a: 'UPI Lite payments usually don’t send an SMS, so they can’t be picked up automatically. You can add those by hand.',
  },
];

export const INSTALL_STEPS = [
  { name: 'Open Gullak in Safari', text: 'Open this site in Safari on your iPhone.' },
  { name: 'Add to Home Screen', text: 'Tap Share, choose Add to Home Screen, then Add.' },
  { name: 'Create your account', text: 'Open Gullak from your Home Screen and create your account.' },
];

export const INSTALL_STEPS_ANDROID = [
  { name: 'Download the app', text: 'Tap Download for Android. It saves gullak.apk.' },
  { name: 'Install it', text: 'Open the file. If Android asks, allow your browser to install unknown apps, then tap Install.' },
  {
    name: 'Turn on bank SMS',
    text: 'Open Gullak, sign in, and turn on Read bank SMS in Setup. Payments then appear on their own, even with the app closed.',
  },
];

/* ---------------- JSON-LD ---------------- */

const person = { '@type': 'Person', ...maker };
const people = MAKERS.map((m) => ({ '@type': 'Person', name: m.name, ...(m.url ? { url: m.url } : {}) }));
const REPO_URL = 'https://github.com/piyushdhoka/gullak';
const org = { '@id': `${SITE_URL}/#org` };

/** The app itself: free, Android (an APK from this site) and iPhone (a Home Screen web app). */
export function appLd() {
  return {
    '@context': 'https://schema.org',
    '@type': ['MobileApplication', 'WebApplication'],
    '@id': `${SITE_URL}/#app`,
    name: APP_NAME,
    alternateName: WORDMARK_TEXT,
    url: `${SITE_URL}/`,
    description: SITE_DESCRIPTION,
    slogan: TAGLINE_EN,
    applicationCategory: 'FinanceApplication',
    applicationSubCategory: 'Expense tracker',
    operatingSystem: 'Android, iOS',
    downloadUrl: APK_URL,
    installUrl: `${SITE_URL}/install`,
    browserRequirements: 'iPhone: Safari (adds Gullak to the Home Screen). Android: the Gullak app (APK).',
    countriesSupported: 'IN',
    inLanguage: 'en-IN',
    isAccessibleForFree: true,
    image: OG_IMAGE.url,
    screenshot: OG_IMAGE.url,
    featureList: [
      'Expenses recorded automatically from bank SMS',
      'Works with GPay, PhonePe, Paytm, CRED, BHIM and cards',
      'A notification for every payment',
      'Budgets per category',
      'Savings jars',
      'Gullu, a chat assistant for your spending',
      'No bank login; SMS text is never stored',
    ],
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
    creator: people,
    author: people,
    publisher: org,
  };
}

/** The site (gives search results the site name "Gullak"). */
export function websiteLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    name: APP_NAME,
    alternateName: [WORDMARK_TEXT, 'Gullak expense tracker'],
    url: `${SITE_URL}/`,
    description: SITE_DESCRIPTION,
    inLanguage: 'en-IN',
    publisher: org,
  };
}

export function organizationLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${SITE_URL}/#org`,
    name: APP_NAME,
    url: `${SITE_URL}/`,
    logo: `${SITE_URL}/icon-512.png`,
    sameAs: [REPO_URL],
    founder: people,
  };
}

/** Home › this page, for the page's breadcrumb trail in search results. */
export function breadcrumbLd(key: Exclude<PageKey, 'home'>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: APP_NAME, item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: PAGES[key].name, item: `${SITE_URL}${PAGES[key].path}` },
    ],
  };
}

export function faqLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };
}

export function howToLd(name: string, steps: { name: string; text: string }[], path: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name,
    url: `${SITE_URL}${path}`,
    step: steps.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, name: s.name, text: s.text })),
    author: person,
  };
}
