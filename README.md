# FEB HAVEN PATISSERIE — Website & Owner CMS

**Slogan:** DON'T WAIT, CREATE  
**Location:** Abidjan, Côte d’Ivoire  
**WhatsApp:** `+225 01 60 24 44 81`  
**Currency:** CFA Francs (XOF / FCFA)

## Overview
A clean, mobile-first business website and owner CMS built for **FEB HAVEN PATISSERIE** using Node.js (zero external dependencies) and modern vanilla HTML/CSS/ES Modules—ready for both local Node hosting and **Vercel** serverless deployment.

### Included Pages
- **Home (`/`)**, **About Us (`/about`)**, **Our Products / Menu (`/products`)**, **Special Offers (`/offers`)**, **Contact Us (`/contact`)**, and **Owner Admin (`/admin`)**.

## Running Locally
```bash
node server.js
```
Then open `http://localhost:3000`.

## Deploying on Vercel
1. **Via Vercel CLI** (from this project folder):
   ```bash
   npx vercel
   ```
   Follow the prompts to sign in and deploy, then run `npx vercel --prod` for your production URL.
2. **Or via GitHub + Vercel Dashboard**:
   Push this folder to a GitHub repository and import it at [vercel.com/new](https://vercel.com/new) (Framework Preset: **Other**; Output Directory: `public` — [vercel.json](vercel.json) is already configured).

### Permanent Admin Edits on Vercel (Optional)
Vercel's serverless filesystem is read-only across deployments. Out of the box, `/admin` works in-session and includes **Download Menu Backup (JSON)** / **Restore from Backup JSON**. To make live `/admin` changes persist permanently across all visitors on Vercel:
- Add **Upstash Redis** (or **Vercel KV**) in your Vercel project's **Storage** tab (sets `KV_REST_API_URL` & `KV_REST_API_TOKEN` or `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN`).
- Optionally add **Vercel Blob** (`BLOB_READ_WRITE_TOKEN`) for hosted photo uploads (otherwise uploaded photos are automatically compressed and stored inline).
- Optionally set `ADMIN_PASSCODE` and `SESSION_SECRET` in Vercel Environment Variables.
