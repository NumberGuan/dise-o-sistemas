import { SortableTable } from "~/components/SortableRows";
import { useConfirmation } from "~/components/ConfirmationDialog";
import PrintVoucher from "~/components/PrintVoucher";
import { useEffect, useState } from "react";
import { Link, useFetcher, useLoaderData } from "react-router";
import { SalesPageHeader } from "~/components/SalesLayout";
import { cashSummary } from "~/data/cash";
import { getSalesData } from "~/data/sales.server";
import { updateCash } from "~/data/cash.server";
import { requireUserAndRole } from "~/utils/session.server";
import type { Route } from "./+types/caja";

const currency = (amount: number) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(amount);
const dateTime = (value: string) => new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", dateStyle: "short", timeStyle: "short" }).format(new Date(value));
const field = "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
const button = "rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-50";
const panelFrame = "rounded-xl border p-5 shadow-sm sm:p-6";
const panel = `${panelFrame} border-gray-200 bg-white`;

export const loader = async ({ request }: Route.LoaderArgs) => {
  await requireUserAndRole(request, ["Administrador", "Ventas"]);
  const data = await getSalesData();
  const sessions = data.cashSessions;
  const requested = new URL(request.url).searchParams.get("caja");
  const session = sessions.find(row => row.id === requested) ?? sessions.find(row => !row.closedAt) ?? sessions[0] ?? null;
  const summary = session ? cashSummary(session, data.receipts) : null;
  return { sessions, session, summary, hasOpen: sessions.some(row => !row.closedAt), legacyCount: data.receipts.filter(receipt => !receipt.cashSessionId && receipt.status === "Registrado").length };
};
export const action = async ({ request }: Route.ActionArgs) => {
  const actor = await requireUserAndRole(request, ["Administrador", "Ventas"]);
  try { return await updateCash(await request.formData(), { id: actor.id, name: actor.name }); }
  catch (error) { return { error: error instanceof Error ? error.message : "No se pudo guardar la operación." }; }
};

export default function Caja() {
  const { sessions, session, summary, hasOpen, legacyCount } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const pending = fetcher.state !== "idle";
  const [counted, setCounted] = useState("");
  const requestConfirmation = useConfirmation();
  useEffect(() => { setCounted(""); }, [session?.id, session?.closedAt]);
  const difference = counted !== "" && Number.isFinite(Number(counted)) && summary ? Math.round((Number(counted) - summary.expected) * 100) / 100 : null;
  const rows = session && summary ? [
    ...summary.receipts.map(receipt => ({ id: receipt.id, at: receipt.registeredAt ?? `${receipt.date}T12:00:00Z`, concept: `${receipt.number}${receipt.advanceOrderId ? " · Seña de evento" : " · Cobro de cliente"}`, method: receipt.payments.map(payment => `${payment.method}: ${currency(payment.amount)}`).join(" · "), actor: receipt.registeredBy?.name ?? "Sin registrar", amount: receipt.total, tone: "income" as const })),
    ...session.movements.map(movement => ({ id: movement.id, at: movement.at, concept: movement.concept, method: `${movement.kind} · Efectivo`, actor: movement.actor.name, amount: movement.kind === "Ingreso" ? movement.amount : -movement.amount, tone: movement.kind === "Egreso" ? "expense" as const : "income" as const })),
  ].sort((a, b) => b.at.localeCompare(a.at)) : [];

  const movementTable = (print = false) => <div className="overflow-x-auto"><SortableTable
      rows={rows}
      className="w-full text-left text-sm"
      headClassName="border-b border-gray-200 bg-gray-50 text-gray-500"
      bodyClassName="divide-y divide-gray-100"
      newest="Fecha / hora"
      print={print}
      columns={[
        [["Fecha / hora", row => row.at], "px-3 py-3 font-medium"],
        [["Concepto", row => row.concept], "px-3 py-3 font-medium"],
        [["Medio / tipo", row => row.method], "px-3 py-3 font-medium"],
        [["Registrado por", row => row.actor], "px-3 py-3 font-medium"],
        [["Importe", row => row.amount], "px-3 py-3 font-medium"],
      ]}
    >
      {mapRows => <>
        {mapRows(row => <tr key={row.id}><td className="whitespace-nowrap px-3 py-3">{dateTime(row.at)}</td><td className="px-3 py-3">{row.concept}</td><td className="px-3 py-3 text-gray-600">{row.method}</td><td className="px-3 py-3">{row.actor}</td><td className={`whitespace-nowrap px-3 py-3 text-right font-semibold ${row.tone === "expense" ? "text-red-700" : "text-emerald-700"}`}>{currency(row.amount)}</td></tr>)}{!rows.length && <tr><td colSpan={5} className="px-3 py-10 text-center text-gray-500">Todavía no hay movimientos en esta caja.</td></tr>}
      </>}
    </SortableTable></div>;

  return <div className="caja-page mx-auto max-w-7xl space-y-6 px-4 py-8 text-gray-900 sm:px-6 lg:px-8">
    <SalesPageHeader title="Caja" description="Controlá los cobros del turno, registrá movimientos y realizá el cierre con arqueo." action={<Link to="/ventas/recibos" className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium hover:bg-gray-50">Ir a recibos</Link>} />
    {fetcher.data && fetcher.state === "idle" && <p role={"error" in fetcher.data ? "alert" : "status"} className={`rounded-lg border p-4 text-sm ${"error" in fetcher.data ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{"error" in fetcher.data ? fetcher.data.error : fetcher.data.message}</p>}
    {!hasOpen && <section className={`create-form create-form-panel ${panel}`}><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Abrir un nuevo turno</h2><p className="mt-1 text-sm text-gray-500">Ingresá el efectivo disponible al iniciar. Una sola caja puede permanecer abierta.</p></div></div><fetcher.Form method="post" className="mt-4 flex flex-wrap items-end gap-3"><input type="hidden" name="intent" value="open" /><label className="text-sm font-medium">Saldo inicial en efectivo (ARS)<input required name="opening" type="number" min="0" max="9999999999.99" step="0.01" defaultValue="0" className={field} /></label><button disabled={pending} className={button}>Abrir caja</button></fetcher.Form></section>}
    {hasOpen && session?.closedAt && <Link to="/ventas/caja" className="block rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-800">Hay una caja abierta. Volver al turno actual →</Link>}
    {legacyCount > 0 && <p className="rounded-lg bg-[var(--pasta-list-heading)] p-3 text-xs leading-5 text-gray-600">Hay {legacyCount} recibos históricos sin caja asignada. Se conservan en Recibos y no forman parte de estos turnos. Solo los nuevos cobros registrados con caja abierta se incorporan automáticamente.</p>}
    {session && summary && <>
      <section className={panel}><div className="flex flex-wrap items-center justify-between gap-4"><div><div className="flex items-center gap-3"><h2 className="text-lg font-semibold">{session.number}</h2><span className={`rounded-full px-3 py-1 text-xs font-medium ${session.closedAt ? "bg-[var(--pasta-tint-strong)] text-gray-700" : "bg-emerald-100 text-emerald-800"}`}>{session.closedAt ? "Cerrada" : "Abierta"}</span></div><p className="mt-2 text-sm text-gray-500">Apertura: {dateTime(session.openedAt)} · {session.openedBy.name}</p>{session.closedAt && <p className="mt-1 text-sm text-gray-500">Cierre: {dateTime(session.closedAt)} · {session.closedBy?.name}</p>}</div>{session.closedAt && summary && <PrintVoucher title="Cierre de caja" document={{ number: session.number, date: session.closedAt.slice(0, 10), status: "Cerrada", observations: session.notes }} recipient={session.closedBy?.name} recipientLabel="Responsable del cierre" details={[{ label: "Apertura", value: `${dateTime(session.openedAt)} · ${session.openedBy.name}` }, { label: "Cierre", value: dateTime(session.closedAt) }, ...[{ label: "Saldo inicial", value: session.opening }, { label: "Cobros en efectivo", value: summary.cashCollected }, { label: "Otros ingresos", value: summary.income }, { label: "Egresos", value: summary.expense }, { label: "Efectivo esperado", value: summary.expected }, { label: "Efectivo contado", value: session.counted ?? 0 }, { label: "Diferencia", value: session.difference ?? 0 }].map(row => ({ label: row.label, value: currency(row.value) }))]} signature><section><h2>Cobros por medio de pago</h2>{summary.byMethod.map(row => <p key={row.method}>{row.method}: {currency(row.amount)}</p>)}</section><h2>Movimientos del turno</h2>{movementTable(true)}</PrintVoucher>}</div></section>
      <section aria-label="Resumen de caja" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[{ label: "Saldo inicial", value: session.opening }, { label: "Cobros · todos los medios", value: summary.collected }, { label: "Egresos en efectivo", value: summary.expense }, { label: "Efectivo esperado", value: summary.expected }].map(card => <div key={card.label} className={panel}><p className="text-sm text-gray-500">{card.label}</p><p className={`mt-2 text-2xl font-semibold ${card.label === "Cobros · todos los medios" ? "text-emerald-700" : card.label === "Egresos en efectivo" ? "text-red-700" : "text-amber-800"}`}>{currency(card.value)}</p></div>)}</section>
      <div className="grid gap-6 lg:grid-cols-3"><section className={`${panel} lg:col-span-2`}><h2 className="mb-4 font-semibold">Movimientos del turno</h2>{movementTable()}</section><section className={panel}><h2 className="font-semibold">Cobros por medio de pago</h2><ul className="mt-4 divide-y divide-gray-100">{summary.byMethod.map(row => <li key={row.method} className="flex justify-between gap-3 py-3 text-sm"><span>{row.method}</span><strong>{currency(row.amount)}</strong></li>)}</ul>{!summary.byMethod.length && <p className="mt-5 text-sm text-gray-500">Sin cobros registrados.</p>}<dl className="mt-5 space-y-3 border-t border-gray-200 pt-4 text-sm"><div className="flex justify-between"><dt>Otros ingresos en efectivo</dt><dd>{currency(summary.income)}</dd></div><div className="flex justify-between"><dt>Recibos registrados</dt><dd>{summary.receipts.length}</dd></div></dl><p className="mt-5 text-xs leading-5 text-gray-500">El arqueo incluye saldo inicial + cobros en Efectivo + ingresos manuales − egresos. Los demás medios se informan por separado.</p></section></div>
      {!session.closedAt ? <div className="grid gap-6 lg:grid-cols-2"><section className={`create-form create-form-panel ${panel}`}><h2 className="font-semibold">Registrar movimiento en efectivo</h2><p className="mt-1 text-sm text-gray-500">Retiros, gastos, reintegros o aportes de efectivo. Los cobros de clientes se registran desde Recibos.</p><fetcher.Form key={`${session.id}:${session.movements.length}`} method="post" className="mt-5 space-y-4"><input type="hidden" name="intent" value="movement" /><input type="hidden" name="sessionId" value={session.id} /><label className="block text-sm font-medium">Tipo<select name="kind" className={field}><option>Ingreso</option><option>Egreso</option></select></label><label className="block text-sm font-medium">Importe (ARS)<input required name="amount" type="number" min="0.01" max="9999999999.99" step="0.01" className={field} /></label><label className="block text-sm font-medium">Concepto<input required name="concept" maxLength={300} className={field} placeholder="Ej.: retiro de efectivo para depósito" /></label><button disabled={pending} className={button}>Registrar movimiento</button></fetcher.Form></section>
      <section className={`${panelFrame} border-[var(--pasta-tint-line)] bg-[var(--pasta-form-surface)]`}><h2 className="font-semibold">Arqueo y cierre de caja</h2><p className="mt-1 text-sm text-gray-500">Contá el efectivo físico y comparalo con el saldo esperado.</p><fetcher.Form method="post" data-confirm-skip onSubmit={event => {
        event.preventDefault();
        if (pending || difference === null) return;
        const formData = new FormData(event.currentTarget);
        requestConfirmation({
          title: "¿Confirmás el cierre de caja?",
          description: "El cierre del turno es definitivo. Los movimientos se conservarán para consulta.",
          confirmLabel: "Cerrar caja",
          onConfirm: () => {
            formData.set("confirm", "yes");
            void fetcher.submit(formData, { method: "post" });
          },
        });
      }} className="mt-5 space-y-4"><input type="hidden" name="intent" value="close" /><input type="hidden" name="sessionId" value={session.id} /><input type="hidden" name="expected" value={summary.expected} /><input type="hidden" name="revision" value={`${summary.receipts.length}:${session.movements.length}`} /><label className="block text-sm font-medium">Efectivo contado (ARS)<input required type="number" name="counted" min="0" max="9999999999.99" step="0.01" value={counted} onChange={event => setCounted(event.target.value)} className={field} /></label><p aria-live="polite" className={`rounded-lg p-3 text-sm font-medium ${difference === null || difference === 0 ? "bg-[var(--pasta-list-heading)] text-gray-700" : "bg-amber-50 text-amber-800"}`}>{difference === null ? "Ingresá el efectivo contado para calcular la diferencia." : difference === 0 ? "Caja equilibrada · Sin diferencias" : `${difference > 0 ? "Sobrante" : "Faltante"}: ${currency(Math.abs(difference))}`}</p><label className="block text-sm font-medium">Observaciones {difference !== null && difference !== 0 ? "(obligatorias por diferencia)" : "(opcionales)"}<textarea name="notes" maxLength={2000} required={difference !== null && difference !== 0} rows={3} className={field} /></label><button disabled={pending || difference === null} className={button}>Confirmar cierre de caja</button></fetcher.Form></section></div> : <section className={panel}><h2 className="font-semibold">Resultado del arqueo</h2><dl className="mt-4 grid gap-4 sm:grid-cols-3">{[{ label: "Efectivo esperado", value: summary.expected }, { label: "Efectivo contado", value: session.counted ?? 0 }, { label: "Diferencia (contado − esperado)", value: session.difference ?? 0 }].map(row => <div key={row.label}><dt className="text-sm text-gray-500">{row.label}</dt><dd className="mt-1 text-xl font-semibold">{currency(row.value)}</dd></div>)}</dl>{session.notes && <p className="mt-5 whitespace-pre-wrap rounded-lg bg-[var(--pasta-list-heading)] p-4 text-sm">{session.notes}</p>}<p className="mt-4 text-xs text-gray-500">Cierre definitivo. Los movimientos de este turno se conservan para consulta.</p></section>}
    </>}
    <section className={panel}><h2 className="font-semibold">Historial de cajas</h2><div className="mt-4 overflow-x-auto"><SortableTable
        rows={sessions}
        className="w-full whitespace-nowrap text-left text-sm"
        headClassName="border-b border-gray-200 text-gray-500"
        bodyClassName="divide-y divide-gray-100"
        newest="Apertura"
        tieBreaker={row => row.number}
        columns={[
          [["Caja", row => row.number], "px-3 py-3 font-medium"],
          [["Apertura", row => row.openedAt], "px-3 py-3 font-medium"],
          [["Responsable", row => row.openedBy.name], "px-3 py-3 font-medium"],
          [["Estado", row => row.closedAt ? 'Cerrada' : 'Abierta'], "px-3 py-3 font-medium"],
          [["Diferencia", row => row.difference], "px-3 py-3 font-medium"],
          ["", "px-3 py-3 font-medium"],
        ]}
      >
        {mapRows => <>
          {mapRows(row => <tr key={row.id} className={session?.id === row.id ? "bg-amber-50/50" : ""}><td className="px-3 py-3 font-semibold">{row.number}</td><td className="px-3 py-3">{dateTime(row.openedAt)}</td><td className="px-3 py-3">{row.openedBy.name}</td><td className="px-3 py-3">{row.closedAt ? "Cerrada" : "Abierta"}</td><td className="px-3 py-3">{row.difference === undefined ? "—" : currency(row.difference)}</td><td className="px-3 py-3"><Link to={`?caja=${encodeURIComponent(row.id)}`} className="font-medium text-amber-700 hover:underline">Ver detalle</Link></td></tr>)}{!sessions.length && <tr><td colSpan={6} className="py-8 text-center text-gray-500">No hay turnos registrados. Abrí tu primera caja para comenzar.</td></tr>}
        </>}
      </SortableTable></div></section>

  </div>;
}
