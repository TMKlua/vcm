/* ──────────────────────────────────────────────────────────────────────────
 * Repli local des images du store Blob public.
 *
 * Le 2026-12-06, Vercel a bloqué le store public des images (403 « Your store
 * is blocked ») : logo, photos d'équipes, logos partenaires, photos d'actus…
 * tout ce qui avait été envoyé depuis /admin a cessé de s'afficher.
 *
 * Les images ont été récupérées et versionnées dans `public/images/uploads/`,
 * sous le MÊME nom de fichier (hash du contenu). Ce module réécrit, à la
 * lecture, chaque URL du store vers sa copie locale : le site ne dépend plus
 * de ce store pour ces images, qu'il soit bloqué ou non.
 *
 * Depuis le 2026-12-08, le contenu publié et ses 56 images sont aussi
 * versionnés (`live-snapshot.json` + `public/images/uploads/`) : si le store
 * redevient indisponible, le site retombe sur cette version, complète.
 * ────────────────────────────────────────────────────────────────────────── */

import localUploads from "./local-uploads.json";

const BLOB_IMAGES_PREFIX =
  "https://xupnff3lpqpqd5zu.public.blob.vercel-storage.com/images/";

const LOCAL_UPLOADS_PREFIX = "/images/uploads/";

/**
 * Fichiers présents dans `public/images/uploads/` : toutes les images
 * référencées par le contenu publié au 2026-11-23, téléchargées le
 * 2026-12-08. Régénérer cette liste après chaque re-synchronisation.
 */
const RECOVERED = new Set<string>(localUploads);

function blobFileName(url: string): string | null {
  return url.startsWith(BLOB_IMAGES_PREFIX)
    ? url.slice(BLOB_IMAGES_PREFIX.length)
    : null;
}

/** URL locale si l'image a été récupérée, sinon l'URL d'origine. */
export function localizeImageUrl(url: string): string {
  const name = blobFileName(url);
  return name !== null && RECOVERED.has(name) ? LOCAL_UPLOADS_PREFIX + name : url;
}

/** Réécrit en profondeur toutes les URL récupérées d'un contenu. */
export function localizeContent<T>(value: T): T {
  if (typeof value === "string") return localizeImageUrl(value) as T;
  if (Array.isArray(value)) return value.map(localizeContent) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = localizeContent(v);
    return out as T;
  }
  return value;
}
