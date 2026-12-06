import { beforeEach, describe, expect, it, vi } from "vitest";

/* Le verrou d'écriture : un admin ouvert pendant une panne du store a chargé
 * les valeurs du code. Son enregistrement ne doit jamais écraser le contenu
 * publié. */

vi.mock("server-only", () => ({}));

const blob = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
}));

vi.mock("@vercel/blob", () => ({
  get: blob.get,
  put: blob.put,
  BlobPreconditionFailedError: class extends Error {},
}));

import { defaultContent } from "./defaults";
import { readContent, writeContent } from "./store";

function stored(etag: string) {
  return {
    statusCode: 200,
    stream: new Response(JSON.stringify({ updatedAt: "x", content: {} })).body,
    blob: { etag },
  };
}

describe("writeContent", () => {
  beforeEach(() => {
    vi.stubEnv("BLOB_STORE_ID", "store_test");
    blob.get.mockReset();
    blob.put.mockReset();
  });

  it("refuse d'écrire quand le store est illisible", async () => {
    blob.get.mockRejectedValue(new Error("Your store is blocked"));

    expect((await readContent()).degraded).toBe(true);
    const result = await writeContent(defaultContent, null);

    expect(result).toEqual({ ok: false, reason: "unavailable" });
    expect(blob.put).not.toHaveBeenCalled();
  });

  it("refuse un client sans ETag alors qu'un contenu est publié", async () => {
    blob.get.mockResolvedValue(stored('"abc"'));

    const result = await writeContent(defaultContent, null);

    expect(result).toEqual({ ok: false, reason: "conflict" });
    expect(blob.put).not.toHaveBeenCalled();
  });

  it("écrit quand l'ETag correspond", async () => {
    blob.get.mockImplementation(async () => stored('"abc"'));
    blob.put.mockResolvedValue({});

    const result = await writeContent(defaultContent, '"abc"');

    expect(result.ok).toBe(true);
    expect(blob.put).toHaveBeenCalledOnce();
  });

  it("autorise la toute première publication (aucun content.json)", async () => {
    blob.get.mockResolvedValue(null);
    blob.put.mockResolvedValue({});

    const result = await writeContent(defaultContent, null);

    expect(result.ok).toBe(true);
  });
});
