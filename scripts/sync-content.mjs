#!/usr/bin/env node
/* ──────────────────────────────────────────────────────────────────────────
 * npm run sync — remet en dur dans le dépôt le contenu publié depuis /admin.
 *
 * 1. Lit le contenu brut via GET /api/content (en-tête admin).
 * 2. Télécharge chaque image du store Blob qu'il référence dans
 *    public/images/uploads/ (même nom de fichier : hash du contenu).
 * 3. Réécrit src/content/live-snapshot.json (chemins locaux) et
 *    src/content/local-uploads.json (liste des images locales).
 *
 * Il ne reste qu'à vérifier (`npm test`, `npm run build`) puis committer.
 * Si le store Blob redevient indisponible, le site affichera cette version.
 * ────────────────────────────────────────────────────────────────────────── */

import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SITE = process.env.VCM_SITE_URL ?? "https://www.volleymarseillan.com";
const ADMIN_HEADER = "x-vcm-admin";
const ADMIN_PASSWORD = "vcm-admin-2026"; // déjà public : src/admin/config.ts
const BLOB_PREFIX = "https://xupnff3lpqpqd5zu.public.blob.vercel-storage.com/images/";
const UPLOADS = "public/images/uploads";

const res = await fetch(`${SITE}/api/content`, {
  headers: { [ADMIN_HEADER]: ADMIN_PASSWORD },
});
if (!res.ok) throw new Error(`GET /api/content : HTTP ${res.status}`);
const { content, updatedAt } = await res.json();
if (!content) throw new Error("Réponse sans contenu");

const urls = new Set();
const walk = (v) => {
  if (typeof v === "string") {
    if (v.startsWith(BLOB_PREFIX)) {
      urls.add(v);
      return `/images/uploads/${v.slice(BLOB_PREFIX.length)}`;
    }
    return v;
  }
  if (Array.isArray(v)) return v.map(walk);
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
  }
  return v;
};
const local = walk(content);

let downloaded = 0;
for (const url of urls) {
  const name = url.slice(BLOB_PREFIX.length);
  const dest = join(UPLOADS, name);
  if (existsSync(dest)) continue; // nom = hash du contenu : déjà à jour
  const img = await fetch(url);
  if (!img.ok) throw new Error(`${url} : HTTP ${img.status}`);
  writeFileSync(dest, Buffer.from(await img.arrayBuffer()));
  downloaded++;
}

const json = JSON.stringify(local, null, 2);
if (json.includes("vercel-storage.com")) throw new Error("URL Blob restante");
writeFileSync("src/content/live-snapshot.json", json + "\n");

const names = readdirSync(UPLOADS).filter((n) => !n.startsWith(".")).sort();
writeFileSync("src/content/local-uploads.json", JSON.stringify(names, null, 2) + "\n");

console.log(
  `Contenu du ${updatedAt} — ${urls.size} images référencées, ${downloaded} nouvelles, ${names.length} en local.`,
);
