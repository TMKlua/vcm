import { NextResponse } from "next/server";

import { isAuthorized } from "@/admin/apiAuth";
import { isShopOrder, shopStats, toShopOrder } from "@/data/shopOrders";
import { checkoutMetadata, isHelloAssoConfigured, listCheckoutOrders } from "@/lib/helloasso";

export const dynamic = "force-dynamic";

/** Première vente de la boutique en ligne : rien d'utile avant. */
const SHOP_OPENED = "2026-11-15T00:00:00";

/**
 * Commandes de la boutique et leurs statistiques, relues sur HelloAsso.
 * Réservé à l'admin (même mot de passe que l'éditeur de contenu).
 */
export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }
  if (!isHelloAssoConfigured()) {
    return NextResponse.json({ error: "HelloAsso n'est pas configuré sur ce serveur." }, { status: 503 });
  }

  try {
    const raw = (await listCheckoutOrders(SHOP_OPENED)).filter((o) => isShopOrder(o));

    // Détail de chaque paiement (tailles, flocages, contact), 5 à la fois.
    const metas: (Record<string, unknown> | null)[] = new Array(raw.length).fill(null);
    for (let i = 0; i < raw.length; i += 5) {
      await Promise.all(
        raw.slice(i, i + 5).map(async (o, j) => {
          if (!o.checkoutIntentId) return;
          try {
            metas[i + j] = await checkoutMetadata(o.checkoutIntentId);
          } catch (err) {
            console.error(`[boutique] détail du paiement ${o.checkoutIntentId} illisible`, err);
          }
        }),
      );
    }

    const orders = raw.map((o, i) => toShopOrder(o, metas[i])).sort((a, b) => b.date.localeCompare(a.date));
    return NextResponse.json(
      { ok: true, orders, stats: shopStats(orders), fetchedAt: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[boutique] lecture des commandes impossible", err);
    return NextResponse.json({ error: "Impossible de lire les commandes sur HelloAsso. Réessayez." }, { status: 502 });
  }
}
