import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { OnboardingChecklist } from "../../src/components/dashboard/onboarding";
import { onboardingSteps, type OnboardingState } from "../../src/modules/onboarding/steps";

const empty: OnboardingState = { properties: 0, units: 0, tenants: 0, leases: 0, receivables: 0, firstPropertyId: null, vacantUnitId: null };
const propertyId = "11111111-1111-4111-8111-111111111111";
const unitId = "22222222-2222-4222-8222-222222222222";

it("verlinkt bei leerem Bestand nur Schritte ohne offene Voraussetzung", () => {
  const steps = onboardingSteps(empty);
  expect(steps.map((step) => step.done)).toEqual([false, false, false, false, false]);
  expect(steps.map((step) => step.href)).toEqual(["/immobilien/neu", null, "/mieter/neu", null, null]);
});

it("führt mit wachsendem Bestand zum nächsten Schritt", () => {
  const withUnit = onboardingSteps({ ...empty, properties: 1, units: 1, firstPropertyId: propertyId, vacantUnitId: unitId });
  expect(withUnit.map((step) => step.done)).toEqual([true, true, false, false, false]);
  expect(withUnit[1].href).toBe(`/immobilien/${propertyId}/einheit-anlegen`);
  // Ohne Mieter führt der Vertragsschritt noch nicht zum Formular.
  expect(withUnit[3].href).toBeNull();
  const ready = onboardingSteps({ ...empty, properties: 1, units: 1, tenants: 1, firstPropertyId: propertyId, vacantUnitId: unitId });
  expect(ready[3].href).toBe(`/einheiten/${unitId}/vertrag-anlegen`);
  const leased = onboardingSteps({ ...empty, properties: 1, units: 1, tenants: 1, leases: 1, receivables: 1, firstPropertyId: propertyId });
  expect(leased.every((step) => step.done)).toBe(true);
});

it("zeigt Fortschritt, erledigte Schritte für Screenreader und Links nur für Administratoren", () => {
  const steps = onboardingSteps({ ...empty, properties: 1, firstPropertyId: propertyId });
  const admin = renderToStaticMarkup(createElement(OnboardingChecklist, { steps, canEdit: true }));
  expect(admin).toContain("1 von 5 erledigt.");
  expect(admin).toContain("Immobilie anlegen<span class=\"sr-only\"> – erledigt</span>");
  expect(admin).toContain(`href="/immobilien/${propertyId}/einheit-anlegen"`);
  expect(admin).toContain("Erst nach dem vorherigen Schritt möglich.");
  const viewer = renderToStaticMarkup(createElement(OnboardingChecklist, { steps, canEdit: false }));
  expect(viewer).toContain("Ein Administrator richtet den Bestand ein.");
  expect(viewer).not.toContain("<a ");
});
