import { describe, expect, it } from "vitest";

import { orderLabel, priceOrder } from "./order";
import { isShopOrder, linesFromLabel, shopStats, toShopOrder, type RawOrder } from "./shopOrders";

const raw = (over: Partial<RawOrder> = {}): RawOrder => ({
  id: 1,
  date: "2026-11-27T11:00:00+01:00",
  checkoutIntentId: 10,
  payer: { firstName: "Léa", lastName: "Martin", email: "lea@example.org" },
  amount: { total: 6000 },
  items: [{ name: "Boutique VCM : 1× Tee-shirt personnalisable Noir L «LÉA 7», 1× Sweat à capuche VCM Parme S" }],
  payments: [{ state: "Authorized" }],
  ...over,
});

describe("commandes boutique", () => {
  it("lit le détail attaché au paiement, flocage compris", () => {
    const o = toShopOrder(raw(), {
      source: "site-boutique",
      donation: 0,
      phone: "0600000000",
      lines: [
        { s: "tee-shirt-personnalisable", c: "Noir", t: "L", f: { name: "LÉA", number: "7" }, q: 1, u: 25 },
        { s: "sweat-capuche-vcm", c: "Parme", t: "S", q: 1, u: 35 },
      ],
    });
    expect(o.source).toBe("metadata");
    expect(o.lines[0]).toMatchObject({ name: "Tee-shirt personnalisable", flocage: { name: "LÉA", number: "7" }, personalizable: true });
    expect(o.lines[1].flocage).toBeUndefined();
    expect(o.customer.phone).toBe("0600000000");
  });

  it("signale un tee-shirt commandé sans prénom ni numéro", () => {
    const o = toShopOrder(raw(), { lines: [{ s: "tee-shirt-personnalisable", c: "Noir", t: "L", f: {}, q: 1, u: 25 }] });
    const stats = shopStats([o]);
    expect(stats.flocages).toHaveLength(1);
    expect(stats.flocages[0].missing).toBe(true);
  });

  it("reconstitue les lignes depuis le libellé, sans détail", () => {
    const lines = linesFromLabel("Boutique VCM : 2× Tee-shirt personnalisable Noir 7-8 ans «JULES 12», 1× Gourde sport isotherme VCM Blanc, 1× Tee-shirt personnalisable Noir M «sans flocage»");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatchObject({ slug: "tee-shirt-personnalisable", color: "Noir", size: "7-8 ans", qty: 2, flocage: { name: "JULES", number: "12" } });
    expect(lines[1]).toMatchObject({ slug: "gourde-sport-vcm", color: "Blanc", size: undefined });
    expect(lines[2].flocage).toBeUndefined();
  });

  it("ne garde que les commandes de la boutique et compte à part les remboursées", () => {
    expect(isShopOrder(raw({ items: [{ name: "MYFFVOLLEY dossier + 1" }] }))).toBe(false);
    const paid = toShopOrder(raw(), null);
    const refunded = toShopOrder(raw({ id: 2, amount: { total: 2100 }, payments: [{ state: "Refunded" }] }), null);
    const s = shopStats([paid, refunded]);
    expect(s.revenue).toBe(60);
    expect(s.orders).toBe(1);
    expect(s.refunded).toBe(1);
    expect(s.refundedAmount).toBe(21);
  });

  it("le libellé HelloAsso indique un tee-shirt sans flocage", () => {
    const r = priceOrder([{ slug: "tee-shirt-personnalisable", color: "Noir", size: "M", flocage: { name: "", number: "" }, qty: 1 }], "gymnase", 0);
    if (!r.ok) throw new Error(r.error);
    expect(r.order.lines[0].flocage).toBeUndefined();
    expect(orderLabel(r.order)).toContain("«sans flocage»");
  });
});
