// Erste Schritte für neue Nutzer. Der Fortschritt ergibt sich allein aus dem Datenbestand, daher braucht es keinen eigenen
// Zustand. Ein Schritt verlinkt nur, wenn seine Voraussetzung erfüllt ist, sonst würde die Zielseite ins Leere führen.
export type OnboardingState = {
  properties: number; units: number; tenants: number; leases: number; receivables: number;
  firstPropertyId: string | null; vacantUnitId: string | null;
};

export type OnboardingStep = { key: string; title: string; description: string; done: boolean; href: string | null; action: string };

export function onboardingSteps(state: OnboardingState): OnboardingStep[] {
  return [
    { key: "immobilie", title: "Immobilie anlegen", description: "Name und Adresse des Objekts erfassen.",
      done: state.properties > 0, href: "/immobilien/neu", action: "Immobilie anlegen" },
    { key: "einheit", title: "Einheit anlegen", description: "Wohnungen, Gewerbe oder Stellplätze der Immobilie erfassen.",
      done: state.units > 0, href: state.firstPropertyId && `/immobilien/${state.firstPropertyId}/einheit-anlegen`, action: "Einheit anlegen" },
    { key: "mieter", title: "Mieter anlegen", description: "Kontaktdaten der Vertragspartei erfassen.",
      done: state.tenants > 0, href: "/mieter/neu", action: "Mieter anlegen" },
    { key: "vertrag", title: "Mietvertrag anlegen", description: "Einheit und Mieter mit Mietbeginn und erster Mietkondition verbinden.",
      done: state.leases > 0, href: state.vacantUnitId && state.tenants > 0 ? `/einheiten/${state.vacantUnitId}/vertrag-anlegen` : null, action: "Mietvertrag anlegen" },
    { key: "forderungen", title: "Mietforderungen erzeugen", description: "In Finanzen die Sollmiete des Monats buchen und Zahlungen zuordnen.",
      done: state.receivables > 0, href: state.leases > 0 ? "/finanzen" : null, action: "Zu den Finanzen" },
  ];
}
