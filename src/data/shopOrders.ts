import { products, retiredProducts, type Product } from "@/data/shop";

/* ──────────────────────────────────────────────────────────────────────────
 * Commandes de la boutique, telles que l'admin les affiche.
 *
 * Source : les commandes HelloAsso de type Checkout, plus le détail que le
 * site attache à chaque paiement (`metadata` : tailles, flocages, contact).
 * Faute de détail, on relit le libellé de la commande (« Boutique VCM : 1× … »).
 * Pas de base de données : HelloAsso reste la seule source de vérité.
 * ────────────────────────────────────────────────────────────────────────── */

/** Libellé de commande posé par orderLabel(). */
export const LABEL_PREFIX = "Boutique VCM : ";

export interface ShopOrderLine {
  slug: string;
  name: string;
  color: string;
  size?: string;
  flocage?: { name?: string; number?: string };
  /** L'article se floque (tee-shirt personnalisable…). */
  personalizable: boolean;
  qty: number;
  /** Prix unitaire en euros. */
  unit: number;
}

export type ShopOrderStatus = "paid" | "refunded" | "other";

export interface ShopOrder {
  id: number;
  intentId?: number;
  date: string;
  status: ShopOrderStatus;
  /** État HelloAsso brut du paiement. */
  paymentState: string;
  /** Montant total en euros. */
  total: number;
  donation: number;
  delivery?: string;
  customer: { firstName: string; lastName: string; email: string; phone?: string };
  licensed?: boolean;
  team?: string;
  player?: string;
  lines: ShopOrderLine[];
  receiptUrl?: string;
  /** D'où vient le détail des articles. */
  source: "metadata" | "label";
}

/** Forme minimale d'une commande HelloAsso, ce qu'on en lit. */
export interface RawOrder {
  id: number;
  date: string;
  checkoutIntentId?: number;
  payer?: { firstName?: string; lastName?: string; email?: string };
  amount?: { total: number };
  items?: { name?: string }[];
  payments?: { state: string; paymentReceiptUrl?: string }[];
}

const ALL_PRODUCTS: Product[] = [...products, ...retiredProducts];
const bySlug = (slug: string) => ALL_PRODUCTS.find((p) => p.slug === slug);

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function isShopOrder(o: RawOrder, meta?: Record<string, unknown> | null): boolean {
  return meta?.source === "site-boutique" || Boolean(o.items?.some((i) => i.name?.startsWith(LABEL_PREFIX)));
}

function statusOf(o: RawOrder): { status: ShopOrderStatus; state: string } {
  const states = (o.payments ?? []).map((p) => p.state);
  const state = states[states.length - 1] ?? "Inconnu";
  if (states.some((s) => s === "Refunded" || s === "Refunding")) return { status: "refunded", state };
  if (states.some((s) => s === "Authorized" || s === "Processed")) return { status: "paid", state };
  return { status: "other", state };
}

function cleanFlocage(f: unknown): ShopOrderLine["flocage"] {
  if (!f || typeof f !== "object") return undefined;
  const { name, number } = f as Record<string, unknown>;
  const out = { name: str(name), number: str(number) };
  return out.name || out.number ? out : undefined;
}

/** Lignes depuis le détail attaché au paiement. */
function linesFromMetadata(raw: unknown): ShopOrderLine[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.map((l: Record<string, unknown>) => {
    const slug = String(l.s ?? "");
    const p = bySlug(slug);
    return {
      slug,
      name: p?.name ?? slug,
      color: String(l.c ?? ""),
      size: str(l.t),
      flocage: cleanFlocage(l.f),
      personalizable: Boolean(p?.personalization),
      qty: num(l.q) || 1,
      unit: num(l.u),
    };
  });
}

/**
 * Lignes relues dans le libellé (« 2× Sweat à capuche VCM Noir L «LÉA 7» »).
 * Le prix unitaire est celui du catalogue actuel.
 */
export function linesFromLabel(label: string): ShopOrderLine[] {
  const body = label.startsWith(LABEL_PREFIX) ? label.slice(LABEL_PREFIX.length) : label;
  const lines: ShopOrderLine[] = [];
  for (const part of body.replace(/…$/, "").split(/, (?=\d+× )/)) {
    const m = /^(\d+)× (.+)$/.exec(part.trim());
    if (!m) continue;
    let rest = m[2];
    let flocage: ShopOrderLine["flocage"];
    const floc = /\s*«([^»]*)»\s*$/.exec(rest);
    if (floc) {
      rest = rest.slice(0, floc.index);
    }
    if (floc && floc[1].trim() !== "sans flocage") {
      const words = floc[1].trim().split(/\s+/);
      const last = words[words.length - 1];
      flocage = /^\d+$/.test(last) ? { name: words.slice(0, -1).join(" ") || undefined, number: last } : { name: floc[1].trim() };
    }
    const p = [...ALL_PRODUCTS].sort((a, b) => b.name.length - a.name.length).find((x) => rest.startsWith(`${x.name} `) || rest === x.name);
    const afterName = p ? rest.slice(p.name.length).trim() : rest;
    const color = p?.colors.map((c) => c.name).sort((a, b) => b.length - a.length).find((c) => afterName.startsWith(c)) ?? "";
    const size = afterName.slice(color.length).trim() || undefined;
    lines.push({
      slug: p?.slug ?? "",
      name: p?.name ?? rest,
      color,
      size,
      flocage,
      personalizable: Boolean(p?.personalization),
      qty: Number(m[1]),
      unit: p?.price ?? 0,
    });
  }
  return lines;
}

export function toShopOrder(o: RawOrder, meta?: Record<string, unknown> | null): ShopOrder {
  const { status, state } = statusOf(o);
  const fromMeta = linesFromMetadata(meta?.lines);
  const label = o.items?.find((i) => i.name?.startsWith(LABEL_PREFIX))?.name ?? "";
  return {
    id: o.id,
    intentId: o.checkoutIntentId,
    date: o.date,
    status,
    paymentState: state,
    total: num(o.amount?.total) / 100,
    donation: num(meta?.donation),
    delivery: str(meta?.delivery),
    customer: {
      firstName: o.payer?.firstName ?? "",
      lastName: o.payer?.lastName ?? "",
      email: o.payer?.email ?? "",
      phone: str(meta?.phone),
    },
    licensed: typeof meta?.licensed === "boolean" ? meta.licensed : undefined,
    team: str(meta?.team),
    player: str(meta?.player),
    lines: fromMeta ?? linesFromLabel(label),
    receiptUrl: o.payments?.find((p) => p.paymentReceiptUrl)?.paymentReceiptUrl,
    source: fromMeta ? "metadata" : "label",
  };
}

/* ── Statistiques ───────────────────────────────────────────────────────── */

export interface ProductStat {
  slug: string;
  name: string;
  qty: number;
  revenue: number;
  /** Quantités par « couleur · taille », pour passer commande au fournisseur. */
  variants: { color: string; size?: string; qty: number }[];
}

export interface FlocageRow {
  orderId: number;
  date: string;
  customer: string;
  phone?: string;
  email: string;
  team?: string;
  product: string;
  color: string;
  size?: string;
  name?: string;
  number?: string;
  qty: number;
  /** Article floquable commandé sans prénom ni numéro. */
  missing: boolean;
}

export interface ShopStats {
  revenue: number;
  orders: number;
  refunded: number;
  refundedAmount: number;
  items: number;
  averageBasket: number;
  donations: number;
  products: ProductStat[];
  flocages: FlocageRow[];
  /** Chiffre d'affaires par jour (AAAA-MM-JJ), commandes payées. */
  daily: { day: string; revenue: number; orders: number }[];
}

export function shopStats(orders: ShopOrder[]): ShopStats {
  const paid = orders.filter((o) => o.status === "paid");
  const refunded = orders.filter((o) => o.status === "refunded");
  const revenue = paid.reduce((s, o) => s + o.total, 0);
  const items = paid.reduce((s, o) => s + o.lines.reduce((n, l) => n + l.qty, 0), 0);

  const byProduct = new Map<string, ProductStat>();
  const flocages: FlocageRow[] = [];
  const daily = new Map<string, { revenue: number; orders: number }>();

  for (const o of paid) {
    const day = o.date.slice(0, 10);
    const d = daily.get(day) ?? { revenue: 0, orders: 0 };
    daily.set(day, { revenue: d.revenue + o.total, orders: d.orders + 1 });

    for (const l of o.lines) {
      const key = l.slug || l.name;
      const stat = byProduct.get(key) ?? { slug: l.slug, name: l.name, qty: 0, revenue: 0, variants: [] };
      stat.qty += l.qty;
      stat.revenue += l.unit * l.qty;
      const v = stat.variants.find((x) => x.color === l.color && x.size === l.size);
      if (v) v.qty += l.qty;
      else stat.variants.push({ color: l.color, size: l.size, qty: l.qty });
      byProduct.set(key, stat);

      if (l.personalizable || l.flocage) {
        flocages.push({
          orderId: o.id,
          date: o.date,
          customer: `${o.customer.firstName} ${o.customer.lastName}`.trim(),
          phone: o.customer.phone,
          email: o.customer.email,
          team: o.team,
          product: l.name,
          color: l.color,
          size: l.size,
          name: l.flocage?.name,
          number: l.flocage?.number,
          qty: l.qty,
          missing: !l.flocage,
        });
      }
    }
  }

  const sizeRank = (s?: string) => {
    const order = ["5-6 ans", "7-8 ans", "9-11 ans", "12-13 ans", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];
    const i = s ? order.indexOf(s) : -1;
    return i === -1 ? 99 : i;
  };
  const productList = [...byProduct.values()]
    .map((p) => ({ ...p, variants: p.variants.sort((a, b) => a.color.localeCompare(b.color) || sizeRank(a.size) - sizeRank(b.size)) }))
    .sort((a, b) => b.qty - a.qty);

  return {
    revenue,
    orders: paid.length,
    refunded: refunded.length,
    refundedAmount: refunded.reduce((s, o) => s + o.total, 0),
    items,
    averageBasket: paid.length ? revenue / paid.length : 0,
    donations: paid.reduce((s, o) => s + o.donation, 0),
    products: productList,
    flocages,
    daily: [...daily.entries()].map(([day, v]) => ({ day, ...v })).sort((a, b) => a.day.localeCompare(b.day)),
  };
}
