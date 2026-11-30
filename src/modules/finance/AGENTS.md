# Finanzen

- Die [Finanzregeln](../../../docs/FINANCE.md) für Berliner Kalendertage, anteilige Forderungen, Rundung und Stichtage anwenden. Die Berechnung in [calculation.ts](calculation.ts) und die Auswertung in [report.ts](report.ts) für die gemeinsame Nutzung durch Oberfläche und Berichte erhalten.
- Wiederholte Forderungsläufe dürfen keine zweite Ursprungsforderung anlegen. Korrekturen als neue Revision erfassen und Originalbeträge über Stornos und Snapshots nachvollziehbar halten.
- Zahlungszuordnungen auf dasselbe Objekt begrenzen. Buchungen, Zuordnungen und zugehörige Auditereignisse gemeinsam serialisierbar schreiben. Ungültige Teilbuchungen vollständig zurückrollen.
- Überbuchungen verhindern und Restbeträge als unverteiltes Guthaben erhalten. Zahlungen am Eingangstag erfassen. Vor einer Forderungskorrektur aktive Zuordnungen lösen und Stornos mit Betrag, Datum und Begründung erhalten.
- Soll, Ist, offene Forderungen, Rückstände, Guthaben und Cashflow nach Zeitraum und Stichtag unterscheiden. Planwerte getrennt vom Ist ausweisen und fehlende Berechnungsgrundlagen sichtbar machen.
