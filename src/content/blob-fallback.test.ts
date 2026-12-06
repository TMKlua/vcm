import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { isLostImage, localizeContent, localizeImageUrl } from "./blob-fallback";
import snapshot from "./live-snapshot.json";

const BLOB = "https://xupnff3lpqpqd5zu.public.blob.vercel-storage.com/images/";

describe("blob-fallback", () => {
  it("réécrit une image récupérée vers public/images/uploads", () => {
    expect(localizeImageUrl(BLOB + "ca45c96c19d69b96.webp")).toBe(
      "/images/uploads/ca45c96c19d69b96.webp",
    );
  });

  it("laisse intactes les autres URL", () => {
    expect(localizeImageUrl("/images/hero/hero-1.jpg")).toBe("/images/hero/hero-1.jpg");
    expect(localizeImageUrl(BLOB + "735b31a6995d951b.jpg")).toBe(BLOB + "735b31a6995d951b.jpg");
  });

  it("signale les images perdues", () => {
    expect(isLostImage(BLOB + "735b31a6995d951b.jpg")).toBe(true);
    expect(isLostImage(BLOB + "ca45c96c19d69b96.webp")).toBe(false);
    expect(isLostImage(undefined)).toBe(false);
  });

  it("chaque URL du store dans le snapshot est soit récupérée (fichier présent), soit connue perdue", () => {
    const urls = JSON.stringify(snapshot).match(/https:\/\/xupnff[^"]*/g) ?? [];
    expect(urls.length).toBeGreaterThan(0);
    const localized = JSON.stringify(localizeContent(snapshot));
    for (const url of urls) {
      if (isLostImage(url)) continue;
      const local = localizeImageUrl(url);
      expect(local).not.toBe(url);
      expect(existsSync(join(process.cwd(), "public", local))).toBe(true);
      expect(localized).not.toContain(url);
    }
  });
});
