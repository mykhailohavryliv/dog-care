# dog-care

Static site (index.html, admin.html, grooming.html) plus one serverless
function (`api/send-telegram.js`) that keeps the Telegram bot token off the
client. Deploy the whole repo as a single Vercel project — Vercel serves the
HTML/assets as static files and auto-detects `api/*.js` as functions.

## Deploy

1. `vercel` (from repo root) or import the repo via the Vercel dashboard.
2. In the project's Environment Variables, add:
   - `TELEGRAM_BOT_TOKEN` — get a fresh one from @BotFather (the old one
     leaked into git history and must be treated as compromised).
   - `TELEGRAM_CHAT_ID`
   - `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` — Cloudinary → Settings →
     API Keys. Photo uploads in the admin are signed by `/api/cloudinary-sign`
     (admins only). Then delete or disable the old unsigned upload preset
     `dog_care_unsigned` (Settings → Upload → Upload presets), otherwise
     anyone who knows its name can still upload.
3. `vercel --prod` (or redeploy from the dashboard) after adding the env vars.
   Recommended: in Vercel → Firewall add a rate-limit rule for the path
   `/api/send-telegram` (e.g. 10 requests / 10 min per IP). The function has its
   own per-instance limit, but instances don't share it.
4. Paste `firestore.rules` into the Firebase Console (Firestore → Rules → Publish).
   The admin needs the current rules for drafts and history; with older rules it
   opens read-only and says so.
5. Open `admin.html`: the first visit creates the first admin account; more
   admins are added in its «Адміни» tab.

## Deploy to Cloudflare

The same repo also runs on Cloudflare Workers (`wrangler.jsonc`, `cloudflare/worker.mjs`); Vercel is
not affected.

1. Cloudflare → Workers & Pages → `dog-care` is connected to this GitHub repo and deploys every push
   to `main`.
2. In the Worker's Settings → Variables and Secrets add, with type **Secret**: `TELEGRAM_BOT_TOKEN`,
   `TELEGRAM_CHAT_ID`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
3. Lead form limit: 5 per minute per IP (`ratelimits` in `wrangler.jsonc`) plus the function's own
   limit. Both are approximate.

Local run: `npm install`, then `npm run dev:cloudflare`.

## Editing the site (admin.html)

Every change goes into a **draft** first — visitors see nothing until you
publish.

- **Зберегти** saves your edits as a draft (shared by all admins).
- **👁 Перегляд** opens the site with drafts applied (only for a signed-in
  admin; there's a banner at the top).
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
