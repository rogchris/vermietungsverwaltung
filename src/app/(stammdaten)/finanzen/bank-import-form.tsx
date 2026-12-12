"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { previewBankCsv, confirmBankRow } from "./bank-actions";

type Preview = Awaited<ReturnType<typeof previewBankCsv>>;
type BankRow = NonNullable<Preview["rows"]>[number];
type Due = NonNullable<Preview["dues"]>[number];

const control = "w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm";
const euros = (amount: string) => amount.replace(".", ",") + " €";
const cents = (amount: string) => BigInt(amount.replace(".", ""));

function BankRowForm({ row, dues, propertyId }: { row: BankRow; dues: Due[]; propertyId: string }) {
  const [result, confirm, pending] = useActionState(confirmBankRow.bind(null, propertyId, row), {});
  const [receivableId, setReceivableId] = useState("");
  const [allocation, setAllocation] = useState("");
  const suggestion = dues.find((due) => due.id === row.suggestedId);

  return <article className="grid min-w-0 gap-3 rounded-xl border border-border p-3">
    <h3 className="font-semibold">{row.receivedOn.split("-").reverse().join(".")} · {euros(row.amount)}</h3>
    <p className="break-all text-xs text-muted-foreground">Umsatz-ID: {row.reference}</p>
    {row.note && <p className="break-words text-sm">{row.note}</p>}
    {row.imported ? <p className="text-sm">Bereits verarbeitet.</p>
      : result.saved ? <p role="status" className="text-sm">Zahlung gebucht.</p>
      : dues.length ? <form action={confirm} className="grid min-w-0 gap-3">
        {row.ambiguous && <p className="text-sm">Mehrere Forderungen passen zum Betrag. Bitte prüfe die Zuordnung.</p>}
        {suggestion && <p className="text-sm">Vorschlag mit gleichem offenen Betrag im Buchungsmonat: {suggestion.label}</p>}
        <label className="grid min-w-0 gap-1 text-sm">
          Offene Forderung
          <select className={control} name="receivableId" value={receivableId} required onChange={(event) => {
            setReceivableId(event.target.value);
            const due = dues.find((item) => item.id === event.target.value);
            setAllocation(due ? (cents(row.amount) <= cents(due.available) ? row.amount : due.available).replace(".", ",") : "");
          }}>
            <option value="">Bitte auswählen</option>
            {dues.map((due) => <option key={due.id} value={due.id}>{due.label} · offen {euros(due.available)}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">
          Zuordnungsbetrag (EUR)
          <input className={control} name="allocatedAmount" inputMode="decimal" maxLength={17}
            required value={allocation} onChange={(event) => setAllocation(event.target.value)} />
        </label>
        {result.message && <p role="alert" className="text-sm text-danger">{result.message}</p>}
        <Button type="submit" className="justify-self-start" disabled={pending}>{pending ? "Bucht …" : "Zahlung buchen"}</Button>
      </form> : <p className="text-sm">Für dieses Objekt gibt es keine offenen Forderungen.</p>}
  </article>;
}

export function BankImportForm({ propertyId }: { propertyId: string }) {
  const [preview, upload, pending] = useActionState(previewBankCsv.bind(null, propertyId), {});
  const [revision, setRevision] = useState(0);

  return <div className="grid min-w-0 gap-4">
    <form action={upload} className="grid min-w-0 gap-3" onSubmit={() => setRevision((value) => value + 1)}>
      <p className="text-sm">UTF-8-CSV mit Semikolon und höchstens 250 Umsätzen. Die Umsatz-ID muss je Bankumsatz eindeutig und in späteren Auszügen identisch sein. Bei mehreren Konten kann ein stabiles Kontokürzel Teil der ID sein.</p>
      <code className="break-all text-xs">Umsatz-ID;Buchungsdatum;Betrag;Währung;Verwendungszweck</code>
      <p className="text-sm">Datum als TT.MM.JJJJ oder JJJJ-MM-TT, Währung EUR. Gleiche die Vorschau mit bereits manuell erfassten Zahlungen ab.</p>
      <label className="grid min-w-0 gap-1 text-sm">Kontoauszug (CSV)
        <input type="file" name="file" accept=".csv,text/csv" className={control} required />
      </label>
      <Button type="submit" className="justify-self-start" disabled={pending}>{pending ? "Lädt …" : "Vorschau anzeigen"}</Button>
    </form>
    {preview.message && <p role="alert" className="text-sm text-danger">{preview.message}</p>}
    {!pending && preview.rows && <>
      <p role="status" className="text-sm">{preview.rows.length} Zahlungseingänge · {preview.debits} Ausgänge übersprungen.</p>
      {preview.rows.map((row) => <BankRowForm key={revision + ":" + row.reference} propertyId={propertyId} row={row} dues={preview.dues ?? []} />)}
    </>}
  </div>;
}
