<div align="center">

<img src="apps/mobile/assets/images/mascot.png" alt="Gullak mascot, a smiling clay piggy bank" width="128" />

# Gulलक · Gullak

**Every rupee, sorted on its own.**

A free expense tracker for India. Your bank already texts you after every payment;<br/>
Gullak turns that SMS into a sorted, totalled expense. No bank login, nothing to type.

[![Website](https://img.shields.io/website?url=https%3A%2F%2Fgullak.sparkstudio.co.in&label=gullak.sparkstudio.co.in&up_message=live&style=for-the-badge&color=E8743B)](https://gullak.sparkstudio.co.in)
[![Latest release](https://img.shields.io/github/v/release/piyushdhoka/gullak?style=for-the-badge&label=Android%20APK&logo=android&logoColor=white&color=3DDC84)](https://github.com/piyushdhoka/gullak/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/piyushdhoka/gullak/total?style=for-the-badge&label=downloads&color=1c0f0c)](https://github.com/piyushdhoka/gullak/releases)

![iPhone](https://img.shields.io/badge/iPhone-web%20app%20%2B%20Shortcut-000000?style=flat-square&logo=apple&logoColor=white)
![Android](https://img.shields.io/badge/Android-APK-3DDC84?style=flat-square&logo=android&logoColor=white)
![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000020?style=flat-square&logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React%20Native-0.88-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Edge-3FCF8E?style=flat-square&logo=supabase&logoColor=white)
![Tests](https://img.shields.io/badge/tests-235%20passing-brightgreen?style=flat-square&logo=vitest&logoColor=white)
![SMS never stored](https://img.shields.io/badge/privacy-SMS%20never%20stored-8A2BE2?style=flat-square&logo=shieldsdotio&logoColor=white)
[![License](https://img.shields.io/github/license/piyushdhoka/gullak?style=flat-square)](LICENSE)

[**Get Gullak**](https://gullak.sparkstudio.co.in/install) · [How it works](https://gullak.sparkstudio.co.in/how-it-works) · [Features](https://gullak.sparkstudio.co.in/features) · [Privacy](https://gullak.sparkstudio.co.in/privacy) · [FAQ](https://gullak.sparkstudio.co.in/faq)

</div>

---

## ✨ What it does

| | |
|---|---|
| 📩 **Reads the SMS your bank sends** | GPay, PhonePe, Paytm, CRED, BHIM, cards, NEFT/IMPS, ATM, refunds, salary. HDFC, SBI, ICICI, Axis, Kotak and more. |
| 🏷️ **Sorts every payment** | Known merchants, your own choices per payee, smart rules, and an AI guess only for readable shop names. |
| 🔔 **A note for every payment** | Amount, who, and the category, seconds after you pay. |
| 🧾 **Scans receipts** | Photograph a bill; it's read on your phone and Add fills itself in. |
| 🎯 **Budgets that fill up** | Per category, with a warning before you go over. |
| 🏺 **Savings jars** | Goals with a deadline and the weekly amount you need. And yes, the jar breaks when you hit it. |
| 🔁 **Subscriptions** | Spots repeating payments (rent, OTT, SIPs, EMIs) and when they're next due. |
| 💬 **Gullu** | Ask about your money in plain words: "How much did I spend on chai this month?" |

## 📱 Get it

<table>
<tr>
<th width="50%">iPhone</th>
<th width="50%">Android</th>
</tr>
<tr>
<td valign="top">

1. Open **[gullak.sparkstudio.co.in](https://gullak.sparkstudio.co.in)** in Safari.
2. **Share › Add to Home Screen**.
3. Sign up, then follow **Setup** to add one Shortcuts automation that passes each new SMS (its text, time and sender) to Gullak. Messages from people are dropped without being read.

No App Store needed; it updates itself.

</td>
<td valign="top">

1. **[Download gullak.apk](https://github.com/piyushdhoka/gullak/releases/latest/download/gullak.apk)**.
2. Open it and allow your browser to install unknown apps if asked.
3. Sign in and turn on **Read bank SMS** in Setup.

Payments appear on their own, even with the app closed. Not on the Play Store; the app tells you when an update is out.

</td>
</tr>
</table>

## ⚙️ How it works

```mermaid
flowchart LR
    pay([You pay]) --> sms[Bank SMS]
    sms --> android["Android app<br/>reads the SMS on the phone"]
    sms --> iphone["iPhone Shortcut<br/>forwards the SMS"]
    android -- "payment only<br/>(amount, payee, bank, time)" --> ingest[[Supabase ingest]]
    iphone -- "read in memory,<br/>never saved" --> ingest
    ingest --> db[(Postgres<br/>row-level security)]
    ingest --> notify[🔔 notification]
    db --> app[Gullak app & website]
```

## 🔒 Privacy, in one line

**Gullak keeps the payment an SMS describes, never the SMS.** On Android the SMS is read on your phone and only the payment details are sent. On iPhone the forwarded text is read in memory and dropped. There are no ads and no trackers. Read the full [privacy policy](https://gullak.sparkstudio.co.in/privacy), or check the code: [`packages/core/src/ingest-core.ts`](packages/core/src/ingest-core.ts), [`apps/mobile/src/lib/sms.ts`](apps/mobile/src/lib/sms.ts).

## 🧱 Tech stack

| Layer | What |
|---|---|
| App | [Expo](https://expo.dev) SDK 58, Expo Router, React Native (Android) and React Native Web (iPhone PWA and website) |
| Shared logic | [`@gullak/core`](packages/core): SMS parser, categoriser, capture pipeline, stats, jars, receipt parser, notification copy. Pure TypeScript that runs in Deno, React Native and Node. |
| Android native | Expo modules in Kotlin: SMS receiver plus a headless background sync ([`sms-inbox`](apps/mobile/modules/sms-inbox)); on-device ML Kit receipt reader ([`receipt-reader`](apps/mobile/modules/receipt-reader)) |
| Backend | [Supabase](https://supabase.com): Postgres with row-level security, Auth, Realtime, Edge Functions (`ingest`, `ask`, `why`, `config`) |
| AI | Google Gemini for category guesses on readable shop names; Groq (Gemini as a fallback) for Gullu |
| Hosting | Static web export on AWS (Caddy on EC2 behind CloudFront); Android builds on EAS; releases on GitHub |

## 🗂️ Repository

```
apps/mobile        Expo app: Android APK, iPhone PWA and the public website
  ├─ src/app          routes (Expo Router): (site) public pages, (tabs) the app
  ├─ src/components   screens' building blocks; landing.web.tsx is the website
  ├─ src/lib          data, SMS sync, notifications, receipts, push
  └─ modules          native Android modules (sms-inbox, receipt-reader)
packages/core      @gullak/core: parser, categoriser, pipeline (shared everywhere, fully tested)
supabase           migrations + Edge Functions
infra              deploy script and server setup for the website
docs               architecture, design, features, setup
```

## 🛠️ Develop

```bash
npm install          # all workspaces
npm run web          # website + PWA dev server → http://localhost:8081
npm test             # parser, categoriser, pipeline, stats, SMS sync tests
npm run typecheck    # app, core and Edge Functions
npm run lint
```

The app talks to the hosted Supabase project by default. Copy `apps/mobile/.env.example` to point it at your own.

### Ship an Android release

```bash
cd apps/mobile
# 1. bump "version" in app.json (e.g. 1.1.2)
npx eas-cli@latest build -p android --profile apk
# 2. publish the APK as gullak.apk on a release tagged v<version>
gh release create v1.1.2 gullak.apk --title "Gullak 1.1.2 for Android"
```

Phones on older versions see **Update available** in Setup.

## 👥 Made by

[Piyush Dhoka](https://piyush.sparkstudio.co.in/) · [Vedant Pandhare](https://vedant.sparkstudio.co.in/) · [Aadarsh Pathre](https://aadarsh.sparkstudio.co.in/)

<div align="center">
<sub>Made in India for every rupee 🪙</sub>
</div>
