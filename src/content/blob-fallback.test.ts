import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { localizeContent, localizeImageUrl } from "./blob-fallback";
import localUploads from "./local-uploads.json";
import snapshot from "./live-snapshot.json";

const BLOB = "https://xupnff3lpqpqd5zu.public.blob.vercel-storage.com/images/";

describe("blob-fallback", () => {
  it("réécrit une image du store vers public/images/uploads", () => {
    expect(localizeImageUrl(BLOB + "ca45c96c19d69b96.webp")).toBe(
      "/images/uploads/ca45c96c19d69b96.webp",
    );
  });

  it("laisse intactes les autres URL, y compris un upload inconnu", () => {
    expect(localizeImageUrl("/images/hero/hero-1.jpg")).toBe("/images/hero/hero-1.jpg");
    expect(localizeImageUrl(BLOB + "inconnu.jpg")).toBe(BLOB + "inconnu.jpg");
  });

  it("réécrit en profondeur", () => {
    expect(localizeContent({ a: [{ image: BLOB + "ca45c96c19d69b96.webp" }] })).toEqual({
      a: [{ image: "/images/uploads/ca45c96c19d69b96.webp" }],
    });
  });

  it("chaque fichier de la liste existe dans public/images/uploads", () => {
    expect(localUploads.length).toBeGreaterThan(0);
    for (const name of localUploads) {
      expect(existsSync(join(process.cwd(), "public/images/uploads", name))).toBe(true);
    }
  });

  it("le snapshot n'utilise que des images locales, toutes présentes", () => {
    const json = JSON.stringify(snapshot);
    expect(json).not.toContain("vercel-storage.com");
    const paths = json.match(/\/images\/uploads\/[^"]+/g) ?? [];
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths) {
      expect(existsSync(join(process.cwd(), "public", p))).toBe(true);
    }
  });
});
