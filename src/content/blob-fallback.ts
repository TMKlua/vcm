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
 * Sept photos de sous-équipes jeunes n'ont pas pu être récupérées. Leur URL
 * est conservée telle quelle dans le contenu (pour qu'un enregistrement depuis
 * /admin ne l'efface pas : elle remarchera si le store est débloqué), mais
 * l'affichage les masque tant que le store renvoie une erreur.
 * ────────────────────────────────────────────────────────────────────────── */

const BLOB_IMAGES_PREFIX =
  "https://xupnff3lpqpqd5zu.public.blob.vercel-storage.com/images/";

const LOCAL_UPLOADS_PREFIX = "/images/uploads/";

/** Fichiers présents dans `public/images/uploads/`. */
const RECOVERED = new Set([
  "053ff03393195a6e.jpg",
  "212de015aa6ea690.jpg",
  "56cbec4ccb41f0cd.jpg",
  "678e95455b7e6698.jpg",
  "6c4e2ee202fed3a5.jpg",
  "80dd4879c62fdc97.jpg",
  "9c090e65cc2f3cd2.jpg",
  "a2c959a421161e04.jpg",
  "aadf49f80e86fc46.jpg",
  "ae02e44139d57dd2.jpg",
  "b095d4e6ce697400.jpg",
  "c9b3f9a634313b9a.jpg",
  "c9db49693240b57d.jpg",
  "ca45c96c19d69b96.webp",
  "d32ba8be217dce45.jpg",
  "d7d7d02884f536f3.jpg",
  "f1d3054e272b822c.jpg",
]);

/** Images du store introuvables ailleurs (photos des sous-équipes jeunes). */
const LOST = new Set([
  "35d91248af09e52e.jpg",
  "735b31a6995d951b.jpg",
  "997d8ef2e983a715.jpg",
  "b3e9d0c00241e6b8.jpg",
  "c1b4aa53d35d30d6.jpg",
  "fef3d8af48347bea.jpg",
  "ffc38cf385ef92f1.jpg",
]);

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

/** True pour une image du store qu'on sait indisponible. */
export function isLostImage(url: string | undefined | null): boolean {
  if (!url) return false;
  const name = blobFileName(url);
  return name !== null && LOST.has(name);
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
