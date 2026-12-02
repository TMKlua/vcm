"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, Download, ExternalLink, Mail, Phone, RefreshCw, Shirt } from "lucide-react";

import { ADMIN_HEADER } from "../apiAuth";
import { ADMIN_PASSWORD } from "../config";
import { Button, Card, SectionTitle } from "../ui";
import type { ShopOrder, ShopOrderLine, ShopStats } from "@/data/shopOrders";

/* ──────────────────────────────────────────────────────────────────────────
 * Boutique : commandes, chiffre d'affaires, flocages et quantités à
 * commander, relus en direct sur HelloAsso (lecture seule).
 * ────────────────────────────────────────────────────────────────────────── */

interface Payload {
  orders: ShopOrder[];
  stats: ShopStats;
  fetchedAt: string;
}

const euros = (v: number) =>
  v.toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: v % 1 ? 2 : 0 });

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

const fullName = (o: ShopOrder) => `${o.customer.firstName} ${o.customer.lastName}`.trim();

const flocageText = (l: ShopOrderLine) =>
  l.flocage ? [l.flocage.name?.toUpperCase(), l.flocage.number ? `n° ${l.flocage.number}` : ""].filter(Boolean).join(" · ") : "";

const STATUS: Record<ShopOrder["status"], { label: string; className: string }> = {
  paid: { label: "Payée", className: "bg-emerald-500/15 text-emerald-300" },
  refunded: { label: "Remboursée", className: "bg-rose-500/15 text-rose-300" },
  other: { label: "En attente", className: "bg-amber-500/15 text-amber-300" },
};

export default function ShopOrders() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | ShopOrder["status"]>("all");
  const [query, setQuery] = useState("");

  // Les mises à jour d'état n'ont lieu qu'après la réponse (jamais dans le corps de l'effet).
  const fetchOrders = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/boutique", { headers: { [ADMIN_HEADER]: ADMIN_PASSWORD }, cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Lecture des commandes impossible.");
      setData(json as Payload);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lecture des commandes impossible.");
    } finally {
      setLoading(false);
    }
  }, []);

  function load() {
    setLoading(true);
    void fetchOrders();
  }

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.orders ?? []).filter(
      (o) =>
        (filter === "all" || o.status === filter) &&
        (!q ||
          [fullName(o), o.customer.email, o.customer.phone, o.team, o.player, String(o.id), ...o.lines.map((l) => `${l.name} ${l.flocage?.name ?? ""}`)]
            .join(" ")
            .toLowerCase()
            .includes(q)),
    );
  }, [data, filter, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionTitle
          title="Boutique"
          description="Commandes passées sur le site, relues en direct sur HelloAsso. Rien n'est modifiable ici : les remboursements se font sur HelloAsso."
        />
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => data && downloadCsv(data.orders)} disabled={!data?.orders.length}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button variant="secondary" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Actualiser
          </Button>
        </div>
      </div>

      {error && (
        <Card className="border-rose-500/40 text-sm text-rose-200">{error}</Card>
      )}
      {!data && loading && <p className="text-sm text-white/50">Lecture des commandes sur HelloAsso…</p>}

      {data && (
        <>
          <p className="-mt-3 text-xs text-white/40">Mis à jour le {dateTime(data.fetchedAt)}</p>

          {/* Chiffres clés */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Chiffre d'affaires" value={euros(data.stats.revenue)} hint={data.stats.donations ? `dont ${euros(data.stats.donations)} de dons` : "commandes payées"} />
            <Kpi label="Commandes payées" value={String(data.stats.orders)} hint={data.stats.refunded ? `${data.stats.refunded} remboursée${data.stats.refunded > 1 ? "s" : ""} (${euros(data.stats.refundedAmount)})` : "aucune remboursée"} />
            <Kpi label="Panier moyen" value={euros(Math.round(data.stats.averageBasket * 100) / 100)} />
            <Kpi label="Articles vendus" value={String(data.stats.items)} />
          </div>

          {/* Flocages */}
          <Card className="space-y-4">
            <div className="flex items-center gap-2">
              <Shirt className="h-5 w-5 text-[#a855f7]" />
              <h3 className="font-semibold text-white">Flocages à réaliser</h3>
              <span className="text-xs text-white/40">({data.stats.flocages.reduce((n, f) => n + f.qty, 0)} article{data.stats.flocages.length > 1 ? "s" : ""})</span>
            </div>
            {data.stats.flocages.length === 0 ? (
              <p className="text-sm text-white/50">Aucun article personnalisé commandé pour l&apos;instant.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[36rem] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-white/40">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Prénom</th>
                      <th className="py-2 pr-3 font-medium">N°</th>
                      <th className="py-2 pr-3 font-medium">Article</th>
                      <th className="py-2 pr-3 font-medium">Taille</th>
                      <th className="py-2 pr-3 font-medium">Qté</th>
                      <th className="py-2 font-medium">Client</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {data.stats.flocages.map((f, i) => (
                      <tr key={`${f.orderId}-${i}`} className="align-top">
                        {f.missing ? (
                          <td colSpan={2} className="py-2.5 pr-3">
                            <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/15 px-2 py-1 text-xs font-medium text-amber-200">
                              <AlertTriangle className="h-3.5 w-3.5" /> Non renseigné, à demander
                            </span>
                          </td>
                        ) : (
                          <>
                            <td className="py-2.5 pr-3 font-display text-base uppercase text-white">{f.name ?? "-"}</td>
                            <td className="py-2.5 pr-3 font-display text-base text-white">{f.number ?? "-"}</td>
                          </>
                        )}
                        <td className="py-2.5 pr-3 text-white/80">{f.product} <span className="text-white/40">{f.color}</span></td>
                        <td className="py-2.5 pr-3 text-white/80">{f.size ?? "-"}</td>
                        <td className="py-2.5 pr-3 text-white/80">{f.qty}</td>
                        <td className="py-2.5 text-white/80">
                          <span className="block">{f.customer}{f.team ? <span className="text-white/40"> · {f.team}</span> : null}</span>
                          <ContactLinks phone={f.phone} email={f.email} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Quantités par article */}
          <Card className="space-y-4">
            <h3 className="font-semibold text-white">Quantités à commander</h3>
            <p className="-mt-2 text-xs text-white/40">Commandes payées uniquement, par article, coloris et taille.</p>
            {data.stats.products.length === 0 ? (
              <p className="text-sm text-white/50">Aucune vente pour l&apos;instant.</p>
            ) : (
              <ul className="divide-y divide-white/5">
                {data.stats.products.map((p) => (
                  <li key={p.slug || p.name} className="py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-medium text-white">{p.name}</span>
                      <span className="shrink-0 text-sm text-white/60">
                        <span className="font-semibold text-white">{p.qty}</span> vendu{p.qty > 1 ? "s" : ""} · {euros(p.revenue)}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {p.variants.map((v) => (
                        <span key={`${v.color}|${v.size}`} className="rounded-md bg-white/5 px-2 py-1 text-xs text-white/70">
                          {[v.color, v.size].filter(Boolean).join(" · ")} <span className="font-semibold text-white">× {v.qty}</span>
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Commandes */}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-semibold text-white">Commandes ({visible.length})</h3>
              <div className="flex flex-wrap gap-2">
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Rechercher un nom, un article…"
                  aria-label="Rechercher une commande"
                  className="w-56 rounded-lg border border-white/15 bg-[#0a0418] px-3 py-1.5 text-sm text-white outline-none placeholder:text-white/30 focus:border-[#a855f7]"
                />
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value as typeof filter)}
                  aria-label="Filtrer par état"
                  className="rounded-lg border border-white/15 bg-[#0a0418] px-3 py-1.5 text-sm text-white outline-none focus:border-[#a855f7]"
                >
                  <option value="all">Toutes</option>
                  <option value="paid">Payées</option>
                  <option value="refunded">Remboursées</option>
                  <option value="other">En attente</option>
                </select>
              </div>
            </div>
            {visible.length === 0 ? (
              <p className="text-sm text-white/50">Aucune commande.</p>
            ) : (
              <ul className="space-y-2">
                {visible.map((o) => <OrderRow key={o.id} order={o} />)}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="!p-4">
      <p className="text-xs uppercase tracking-wide text-white/50">{label}</p>
      <p className="mt-1 font-display text-2xl text-white">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-white/40">{hint}</p>}
    </Card>
  );
}

function ContactLinks({ phone, email }: { phone?: string; email?: string }) {
  return (
    <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs">
      {phone && (
        <a href={`tel:${phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 text-[#c4b5fd] hover:underline">
          <Phone className="h-3 w-3" /> {phone}
        </a>
      )}
      {email && (
        <a href={`mailto:${email}`} className="inline-flex items-center gap-1 text-[#c4b5fd] hover:underline">
          <Mail className="h-3 w-3" /> {email}
        </a>
      )}
    </span>
  );
}

function OrderRow({ order: o }: { order: ShopOrder }) {
  const [open, setOpen] = useState(false);
  const status = STATUS[o.status];
  const missing = o.status === "paid" && o.lines.some((l) => l.personalizable && !l.flocage);
  return (
    <li className="rounded-xl border border-white/10 bg-white/[0.02]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a855f7]/40"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-white">{fullName(o) || "Client"}</span>
            <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${status.className}`}>{status.label}</span>
            {missing && (
              <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-200">
                <AlertTriangle className="h-3 w-3" /> Flocage à demander
              </span>
            )}
          </span>
          <span className="block truncate text-xs text-white/50">
            {dateTime(o.date)} · {o.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")}
          </span>
        </span>
        <span className="shrink-0 font-semibold text-white">{euros(o.total)}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-white/40 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="space-y-4 border-t border-white/10 px-4 py-4 text-sm">
          <table className="w-full text-left">
            <tbody className="divide-y divide-white/5">
              {o.lines.map((l, i) => (
                <tr key={i} className="align-top">
                  <td className="py-2 pr-3 text-white/60">{l.qty}×</td>
                  <td className="py-2 pr-3 text-white">
                    {l.name}
                    <span className="block text-xs text-white/50">{[l.color, l.size && `Taille ${l.size}`].filter(Boolean).join(" · ")}</span>
                    {l.flocage ? (
                      <span className="mt-1 inline-block rounded-md bg-[#7c3aed]/25 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-[#e9d5ff]">
                        Flocage : {flocageText(l)}
                      </span>
                    ) : l.personalizable ? (
                      <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-xs text-amber-200">
                        <AlertTriangle className="h-3 w-3" /> Pas de prénom ni de numéro indiqué
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2 text-right text-white/80">{euros(l.unit * l.qty)}</td>
                </tr>
              ))}
              {o.donation > 0 && (
                <tr>
                  <td />
                  <td className="py-2 pr-3 text-white/60">Don au club</td>
                  <td className="py-2 text-right text-white/80">{euros(o.donation)}</td>
                </tr>
              )}
            </tbody>
          </table>

          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            <Info label="Contact">
              <ContactLinks phone={o.customer.phone} email={o.customer.email} />
            </Info>
            <Info label="Remise">{o.delivery ?? "-"}</Info>
            <Info label="Licencié">
              {o.licensed === undefined ? "-" : o.licensed ? `Oui${o.player ? ` · ${o.player}` : ""}${o.team ? ` · ${o.team}` : ""}` : "Non"}
            </Info>
            <Info label="HelloAsso">
              Commande n° {o.id} · {o.paymentState}
              {o.receiptUrl && (
                <a href={o.receiptUrl} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-1 text-[#c4b5fd] hover:underline">
                  Reçu <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </Info>
          </dl>
          {o.source === "label" && (
            <p className="text-xs text-white/40">Détail reconstitué depuis le libellé HelloAsso (prix unitaires du catalogue actuel).</p>
          )}
        </div>
      )}
    </li>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-white/40">{label}</dt>
      <dd className="text-white/80">{children}</dd>
    </div>
  );
}

/* ── Export ─────────────────────────────────────────────────────────────── */

/** Une ligne par article, séparateur « ; » et BOM pour qu'Excel lise les accents. */
function downloadCsv(orders: ShopOrder[]) {
  const head = ["Date", "Commande", "État", "Prénom", "Nom", "E-mail", "Téléphone", "Licencié", "Équipe", "Joueur", "Remise", "Article", "Coloris", "Taille", "Flocage prénom", "Flocage numéro", "Quantité", "Prix unitaire", "Total ligne", "Don", "Total commande"];
  const rows = orders.flatMap((o) =>
    o.lines.map((l, i) => [
      dateTime(o.date),
      o.id,
      STATUS[o.status].label,
      o.customer.firstName,
      o.customer.lastName,
      o.customer.email,
      o.customer.phone ?? "",
      o.licensed === undefined ? "" : o.licensed ? "Oui" : "Non",
      o.team ?? "",
      o.player ?? "",
      o.delivery ?? "",
      l.name,
      l.color,
      l.size ?? "",
      l.flocage?.name ?? (l.personalizable ? "À DEMANDER" : ""),
      l.flocage?.number ?? "",
      l.qty,
      l.unit,
      l.unit * l.qty,
      i === 0 ? o.donation : "",
      i === 0 ? o.total : "",
    ]),
  );
  const cell = (v: unknown) => {
    const s = typeof v === "number" ? String(v).replace(".", ",") : String(v ?? "");
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "﻿" + [head, ...rows].map((r) => r.map(cell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `commandes-boutique-vcm-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
