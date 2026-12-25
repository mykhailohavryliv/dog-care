# dog-care

Website of the Dog Care dog school and grooming salon: static pages (`index.html`, `grooming.html`,
`privacy.html`, `404.html`), an admin panel for editing their content (`admin.html`) and three small
server handlers in `api/`: `send-telegram.js` sends booking requests to Telegram (the bot token stays
on the server), `cloudinary-sign.js` signs photo uploads for admins, `seo.js` builds `robots.txt` and
`sitemap.xml`.

The site runs on **Cloudflare Workers** only. Vercel is being switched off (#84); until then its old
project still builds previews from GitHub. Content lives in Firebase (Firestore), photos in Cloudinary.

## Hosting (Cloudflare)

Config: `wrangler.jsonc`, entry point `cloudflare/worker.mjs` (runs the `api/*.js` handlers and serves the
videos; everything else is static files).

1. Cloudflare → Workers & Pages → `dog-care` is connected to this GitHub repo: every push to `main`
   deploys, every pull request gets a preview URL (without secrets, so its forms don't send).
2. In the Worker's Settings → Variables and Secrets add, with type **Secret**:
   - `TELEGRAM_BOT_TOKEN` — from @BotFather. An old token leaked into git history: it must be revoked
     and replaced (#34, #82).
   - `TELEGRAM_CHAT_ID`
   - `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` — Cloudinary → Settings → API Keys. Photo uploads
     in the admin are signed by `/api/cloudinary-sign` (admins only).
   - optional `CLOUDINARY_CLOUD_NAME`, if the photos move to another Cloudinary account.
3. Lead form limit: 5 per minute per IP (`ratelimits` in `wrangler.jsonc`) plus the handler's own
   limit. Both are approximate; on the site's own domain add a Cloudflare rate-limiting rule for
   `/api/send-telegram` (#86).
4. A new domain of the live site must be added to `LIVE_HOSTS` in `assets/js/firebase-config.js` before
   it opens to visitors, otherwise it shows the test content (#87).

Values of keys and tokens never go into the code, issues or pull requests.

## Firebase

There are two Firebase projects: the live one, used only by the addresses in `LIVE_HOSTS`, and a test
one for everything else (previews, localhost). Accounts, content and rules are separate.

1. Paste `firestore.rules` into the Firebase Console of **both** projects (Firestore → Rules →
   Publish), and again after every change of the file. The admin needs the current rules for drafts
   and history; with older rules it opens read-only and says so.
2. Open `admin.html`: in a project without admins the first visit creates the first admin account;
   more admins are added in its «Адміни» tab.

## Development

Needs Node 24 and Python 3 (the browser tests serve the pages with `python3 -m http.server`).

```
npm ci                                   # once, and after the dependencies change
npx playwright install chromium webkit   # once
npm run dev:cloudflare                   # local site with the API; secrets in .dev.vars (git-ignored)
npm test                                 # unit tests
npm run test:e2e                         # browser tests (Chromium and WebKit, desktop and mobile)
npm run build:home                       # after editing src/home.jsx; commit assets/js/home.js too
```

How tasks are done — one issue, one small pull request with a test, what the agents in `.github/` do —
and how the code is organised is described in [CLAUDE.md](CLAUDE.md).

## Editing the site (admin.html)

Every change goes into a **draft** first — visitors see nothing until you
publish.

- **Зберегти** saves your edits as a draft (shared by all admins).
- **👁 Перегляд** opens the site with drafts applied (only for a signed-in
  admin; a note in the bottom-left corner says so).
- **🚀 Опублікувати** shows what changed per section and makes it live. The
  previous version is kept in **🕘 Історія**, where any version can be
  restored as a draft.

What lives where:

| Tab | Edits |
| --- | --- |
| 🏠 Головна | Menu, hero, «Про школу», section headings, process steps, «Кінолог на виїзд», marquee, testimonials and YouTube videos, contact form, sign-up popup, footer, SEO |
| 🦴 Послуги, 👥 Команда, 💰 Ціни | Service tabs, team cards, price cards of the home page |
| ✂️ Грумінг | Everything on grooming.html: hero, before/after, rules, prices, gallery, steps, groomer, FAQ, footer, booking form, SEO |
| 📞 Контакти | Address, phones, email, hours, social links — shared by both pages |
| 🕘 Історія | Past versions, JSON backup download and import (import goes into drafts) |
| 🔐 Адміни | Who can sign in |

Text tips: in headings `*word*` is highlighted, `**word**` is bold and a new
line becomes a line break. Photos are uploaded to Cloudinary; «Повернути
стандартне» puts the original photo back. Link previews in Telegram/Facebook
use the defaults written in each page's `<head>`, not the SEO fields.
