import "server-only";

import { cache } from "react";
import { unstable_cache } from "next/cache";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";

import { defaultContent } from "./defaults";
import { localizeContent } from "./blob-fallback";
import { imagePathname } from "./images";
import { deepMerge } from "./merge";
import type { DeepPartial, SiteContent } from "./types";

/* ──────────────────────────────────────────────────────────────────────────
 * Server-side content store — the single source of truth for the whole site.
 *
 * Two Vercel Blob stores are involved:
 *  - the PRIVATE store (BLOB_STORE_ID) holds `content.json`. It is read at
 *    render time with `useCache: false`, which bypasses the CDN and therefore
 *    the up-to-60s propagation delay: a save is visible on the very next
 *    request, on every device.
 *  - the PUBLIC store (BLOB_IMAGE_STORE_ID) holds uploaded images, served
 *    straight from the CDN. Pathnames are content hashes, so a long cache is
 *    safe by construction.
 *
 * This is the only module that talks to @vercel/blob.
 * ────────────────────────────────────────────────────────────────────────── */

const CONTENT_PATH = "content.json";

/** One year — safe because image pathnames are content-addressed. */
const IMAGE_CACHE_SECONDS = 31_536_000;

interface ContentEnvelope {
  updatedAt: string;
  content: SiteContent;
}

export interface ContentSnapshot {
  content: SiteContent;
  /** ETag of the stored blob, or null when nothing has been saved yet. */
  etag: string | null;
  updatedAt: string | null;
  /**
   * True quand le store est configuré mais que sa lecture a échoué : le
   * contenu servi est alors celui du code, PAS le contenu publié. Aucune
   * écriture ne doit partir d'un tel état.
   */
  degraded: boolean;
}

/** Snapshot used whenever the blob is missing, unreadable or malformed. */
function fallbackSnapshot(degraded = false): ContentSnapshot {
  return { content: defaultContent, etag: null, updatedAt: null, degraded };
}

/** True once the private content store is wired up. */
function isConfigured(): boolean {
  return Boolean(
    process.env.BLOB_STORE_ID ??
      process.env.BLOB_READ_WRITE_TOKEN,
  );
}

/**
 * Read the live content straight from origin storage, on every request.
 *
 * Deliberately uncached. `useCache: false` bypasses the CDN, so a save is
 * visible on the very next request from any device — which is the whole point
 * of this rewrite. At this traffic level one blob read per render is cheap, and
 * it removes an entire class of "why is my edit not showing" bugs.
 *
 * Never throws: any failure degrades to the built-in defaults so a storage
 * incident can never take the public site down.
 */
export async function readContent(): Promise<ContentSnapshot> {
  if (!isConfigured()) return fallbackSnapshot();

  try {
    const result = await get(CONTENT_PATH, {
      access: "private",
      useCache: false,
    });
    // `null` = aucun content.json encore publié : situation normale.
    if (!result) return fallbackSnapshot();
    if (result.statusCode !== 200) return fallbackSnapshot(true);

    const text = await new Response(result.stream).text();
    const parsed = JSON.parse(text) as Partial<ContentEnvelope>;

    if (!parsed || typeof parsed !== "object" || !parsed.content) {
      console.warn("[content] envelope malformée dans le blob, repli sur les valeurs par défaut");
      return fallbackSnapshot(true);
    }

    return {
      // Merged over the defaults so a payload missing a field — an older
      // export, a hand-edited JSON — degrades to the default value instead of
      // crashing a page on an undefined read.
      content: deepMerge(defaultContent, parsed.content as DeepPartial<SiteContent>),
      etag: result.blob.etag,
      updatedAt: parsed.updatedAt ?? null,
      degraded: false,
    };
  } catch (err) {
    console.warn("[content] lecture du blob impossible, repli sur les valeurs par défaut", err);
    return fallbackSnapshot(true);
  }
}

/**
 * `readContent` mémorisé pour la durée d'UNE requête.
 *
 * `generateMetadata` et le layout ont tous deux besoin du contenu ; sans cette
 * mémorisation, chaque page ferait deux lectures du blob au lieu d'une. La
 * mémoire est vidée à la fin de la requête, donc une publication reste visible
 * immédiatement — exactement comme avec `readContent` seul.
 */
/** Tag du cache de contenu, vidé par chaque enregistrement depuis /admin. */
export const CONTENT_CACHE_TAG = "content";

/**
 * Lecture du blob mise en cache entre les requêtes.
 *
 * Avant le 2026-12-08, CHAQUE affichage de page relisait `content.json` dans
 * le store : visiteurs, robots, prefetch… Sur l'offre Hobby, ce volume
 * d'opérations a dépassé le quota et Vercel a suspendu les deux stores.
 * Désormais le blob n'est relu qu'une fois par heure au plus, ou juste après
 * un enregistrement (POST /api/content vide le cache via CONTENT_CACHE_TAG) :
 * une modification reste visible immédiatement.
 *
 * Une lecture dégradée lève une erreur pour ne PAS être mise en cache : la
 * requête suivante retentera le store au lieu de servir le repli une heure.
 */
const readContentCached = unstable_cache(
  async (): Promise<ContentSnapshot> => {
    const snapshot = await readContent();
    if (snapshot.degraded) throw new Error("content store unavailable");
    return snapshot;
  },
  ["vcm-content"],
  { tags: [CONTENT_CACHE_TAG], revalidate: 3600 },
);

export const getContent = cache(async (): Promise<ContentSnapshot> => {
  let snapshot: ContentSnapshot;
  try {
    snapshot = await readContentCached();
  } catch {
    snapshot = fallbackSnapshot(true);
  }
  // Images du store public servies depuis public/images/uploads/ (voir
  // blob-fallback.ts) : le site ne consomme plus de transfert Blob pour elles.
  return { ...snapshot, content: localizeContent(snapshot.content) };
});

export type WriteResult =
  // `etag` is null if the blob could not be re-read right after writing; the
  // next save then simply skips the conflict check rather than failing.
  | { ok: true; etag: string | null; updatedAt: string }
  | { ok: false; reason: "conflict" }
  | { ok: false; reason: "unconfigured" }
  | { ok: false; reason: "unavailable" };

/**
 * Persist new content, guarded by the ETag the caller last read.
 *
 * A mismatched ETag means somebody else saved in the meantime; the write is
 * refused rather than silently overwriting their work.
 */
export async function writeContent(
  content: SiteContent,
  expectedEtag: string | null,
): Promise<WriteResult> {
  if (!isConfigured()) return { ok: false, reason: "unconfigured" };

  // Conflict detection compares the caller's ETag against a freshly read one
  // from `get()` — the same source the caller obtained theirs from.
  //
  // The earlier version handed the caller's ETag to `put({ ifMatch })` instead.
  // That made the check depend on `get()` and `put()` agreeing on ETag format;
  // when they don't, every save from the admin fails with a conflict that no
  // amount of reloading can clear, because reloading just serves the same
  // unusable value again. Comparing like with like cannot fail that way.
  //
  // La comparaison est faite à CHAQUE enregistrement, y compris quand le
  // client n'a pas d'ETag : un admin ouvert pendant une panne du store a
  // chargé les valeurs du code (etag null) et ne doit jamais pouvoir écraser
  // le contenu publié avec elles. Et si le store est illisible, on refuse.
  const current = await readContent();
  if (current.degraded) return { ok: false, reason: "unavailable" };
  if (current.etag !== expectedEtag) {
    return { ok: false, reason: "conflict" };
  }

  const envelope: ContentEnvelope = {
    updatedAt: new Date().toISOString(),
    content,
  };

  try {
    await put(CONTENT_PATH, JSON.stringify(envelope), {
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
    });

    // Re-read so the ETag handed back is a `get()` ETag, directly comparable
    // with what the next save will send.
    const after = await readContent();

    return { ok: true, etag: after.etag, updatedAt: envelope.updatedAt };
  } catch (err) {
    if (err instanceof BlobPreconditionFailedError) {
      return { ok: false, reason: "conflict" };
    }
    throw err;
  }
}

/** True once the public image store is wired up. */
export function isImageStoreConfigured(): boolean {
  return Boolean(process.env.BLOB_IMAGE_STORE_ID);
}

/**
 * Upload an image to the public store and return its URL.
 *
 * Idempotent: the pathname is a hash of the bytes, so re-uploading the same
 * picture overwrites it with identical content and yields the same URL.
 */
export async function uploadImage(
  bytes: Buffer,
  mime: string,
  ext: string,
): Promise<string> {
  const result = await put(imagePathname(bytes, ext), bytes, {
    access: "public",
    storeId: process.env.BLOB_IMAGE_STORE_ID,
    contentType: mime,
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: IMAGE_CACHE_SECONDS,
  });
  return result.url;
}
