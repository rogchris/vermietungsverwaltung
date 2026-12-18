import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { eur, type collect } from "./finance";

const financingReportV1 = z.strictObject({
  version: z.literal(1),
  reportedOn: z.iso.date(),
  balance: z.number().nonnegative().nullable(),
  monthlyPayment: z.number().nonnegative().nullable(),
  approximate: z.boolean(),
});
const financingReportV2 = z.strictObject({
  version: z.literal(2),
  reportedOn: z.iso.date(),
  balance: z.string().regex(/^\d+\.\d{2}$/).nullable(),
  monthlyPayment: z.string().regex(/^\d+\.\d{2}$/).nullable(),
  monthlyOwnerCosts: z.string().regex(/^\d+\.\d{2}$/).nullable(),
  rentIsNet: z.boolean(),
  approximate: z.boolean(),
});
const financingReport = z.union([financingReportV1, financingReportV2]);

export type PortfolioBankRow = {
  object: string;
  rent: string;
  valuation: string;
  balance: string;
  payment: string;
};

export function portfolioBankRows(data: Awaited<ReturnType<typeof collect>>): PortfolioBankRow[] {
  return data.items.map((item, index) => {
    const property = data.properties[index];
    const financing = financingReport.safeParse(property.bankFinancing);
    const input = financing.success ? financing.data : undefined;
    const fundingAmount = (value: number | string | null | undefined) =>
      value == null ? "Offen" : (input?.approximate ? "ca. " : "") + eur(new Prisma.Decimal(value)) +
      " · vorläufig (Eigentümerangabe vom " + input?.reportedOn + ")";
    const activeUnits = property.units.filter((unit) => unit.status !== "ARCHIVED");
    const selfUsed = activeUnits.length > 0 && activeUnits.every((unit) =>
      unit.status === "UNRENTABLE" && /^selbst genutzt(?:[.!;\s]|$)/iu.test(unit.features.trim()) &&
      !unit.leases.some((lease) => lease.startsOn.toISOString().slice(0, 10) <= data.date &&
        (!lease.endsOn || lease.endsOn.toISOString().slice(0, 10) >= data.date)),
    );
    const monthly = item.rent ?? item.draftRent;
    const last = item.history.at(-1);
    return {
      object: item.name,
      rent: selfUsed ? "0,00 € · Eigennutzung" : monthly == null ? "Offen" :
        eur(monthly.div(12)) + (item.rent == null ? " · vorläufig (Entwurf)" : " · Vertragsdaten"),
      valuation: item.value == null ? "Offen" :
        eur(item.value) + " · Schätzung" + (item.status === "Veraltet" ? " · veraltet" : "") +
        (last ? " · " + last.date + (last.method === "Manuell" ? " · " + last.source : " · Index") : ""),
      balance: fundingAmount(input?.balance),
      payment: fundingAmount(input?.monthlyPayment),
    };
  });
}

export function renderPortfolioBankRows(rows: PortfolioBankRow[], escape: (text: string) => string) {
  const headers = ["Immobilie", "Kaltmiete / Monat", "Schätzwert", "Restschuld", "Monatsrate"];
  return '<h2>Bestandsübersicht pro Immobilie</h2><table style="table-layout:fixed">' +
    '<thead style="display:table-header-group"><tr>' +
    headers.map((header) => '<th style="width:20%;text-align:left">' + escape(header) + '</th>').join("") +
    '</tr></thead><tbody>' + rows.map((row) => '<tr>' +
      [row.object, row.rent, row.valuation, row.balance, row.payment]
        .map((value) => '<td style="text-align:left;vertical-align:top">' + escape(value) + '</td>').join("") +
    '</tr>').join("") + '</tbody></table>' +
    '<p><small>Vorläufige Entwurfsmieten und Finanzierungsangaben sind separat gekennzeichnet. Schätzwerte sind indikativ. ' +
    'Fehlende Angaben erscheinen als offen.</small></p>';
}
