import { leaseDraft } from "@/modules/leases/draft-rent";
import { Details, Section } from "./views";

const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
function calendar(value: string) {
  return value.split("-").reverse().join(".");
}

export function LeaseDraft({ value }: { value: unknown }) {
  if (value == null) return null;
  const parsed = leaseDraft.safeParse(value);
  if (!parsed.success) {
    return <Section title="Mietvertragsentwurf"><p>Die hinterlegten Entwurfsdaten können nicht angezeigt werden.</p></Section>;
  }
  const draft = parsed.data;
  const rent = euro.format(draft.baseRent);
  let start = "Offen";
  if (draft.startsOn) start = calendar(draft.startsOn);
  else if (draft.startYear) start = "ca. " + draft.startYear + " · Tag und Monat offen";
  else if (draft.availableStartDates) {
    start = "Zuordnung offen · " + draft.availableStartDates.map(calendar).join(" oder ");
  }
  const deposit = draft.deposit !== undefined ? euro.format(draft.deposit)
    : draft.depositMonths ? draft.depositMonths + " Monatskaltmieten" : "Offen";
  return (
    <Section title="Mietvertragsentwurf">
      <p className="text-sm text-muted-foreground">Arbeitsentwurf zur Prüfung. Er erzeugt keine Mietforderungen und fließt nicht in Vertragsmieten ein.</p>
      <Details entries={[
        ["Vertragspartei", draft.party + " · Platzhalter"],
        ["Mietbeginn", start],
        ["Vertragsdauer", draft.indefinite ? "Unbefristet laut Checkliste" : "Offen"],
        ["Monatliche Nettokaltmiete", draft.through ? rent + " bis " + calendar(draft.through) : rent],
        ...(draft.nextRent ? [["Neue Nettokaltmiete", euro.format(draft.nextRent.amount) + " ab " + calendar(draft.nextRent.from)] as [string, string]] : []),
        ...(draft.parkingRent !== undefined ? [["Stellplatzanteil in der Gesamtkaltmiete", euro.format(draft.parkingRent)] as [string, string]] : []),
        ...(draft.warmRentReported !== undefined ? [["Warmmiete laut Checkliste", euro.format(draft.warmRentReported)] as [string, string]] : []),
        ["Fälligkeitstag", draft.dueDay ? "Zum " + draft.dueDay + ". des Monats" : "Offen"],
        ...(draft.combinedCharges !== undefined
          ? [["Betriebs- und Heizkosten zusammen", euro.format(draft.combinedCharges) + " monatlich · ohne Aufteilung"] as [string, string]]
          : [
              ["Betriebskosten und Zahlungsart", draft.operatingAdvance === undefined ? "Offen" : euro.format(draft.operatingAdvance) + " monatlich als Vorauszahlung"] as [string, string],
              ["Heizkosten und Zahlungsart", draft.heatingPaidDirectly ? "Zahlt der Mieter direkt" : "Offen"] as [string, string],
            ]),
        ["Kaution", deposit + (draft.depositReportedPresent ? " · laut Checkliste vorhanden" : "")],
        ...(draft.parkingIncluded ? [["Stellplatzvertrag", "Stellplatz ist in der Kaltmiete enthalten."] as [string, string]] : []),
        ...(draft.parkingAssignmentOpen ? [["Stellplatzvertrag", "Offen, ob der Stellplatz zum selben Vertrag gehört."] as [string, string]] : []),
      ]} />
    </Section>
  );
}
