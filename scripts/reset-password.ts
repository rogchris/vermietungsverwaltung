import { stdout } from "node:process";
import { getDb } from "../src/lib/db";
import { resetPassword } from "../src/modules/authentication/password-reset";
import { passwordResetInput } from "../src/modules/authentication/validation";
import { openTerminal } from "./terminal";

async function run() {
  const terminal = openTerminal();
  try {
    const email = await terminal.question("E-Mail des Kontos: ");
    const password = await terminal.newPassword("Neues Passwort (mindestens 14 Zeichen): ");
    const input = passwordResetInput.safeParse({ email, password });
    if (!input.success) throw new Error("Bitte E-Mail-Adresse und Passwortlänge prüfen.");

    await resetPassword(input.data).finally(() => getDb().$disconnect());
    stdout.write("Passwort gespeichert. Alle Sitzungen des Kontos wurden beendet. Der zweite Faktor gilt weiterhin.\n");
  } finally {
    terminal.close();
  }
}

run().catch((error: unknown) => {
  const known = [
    "Ein interaktives Terminal ist erforderlich.",
    "Die Passwörter stimmen nicht überein.",
    "Bitte E-Mail-Adresse und Passwortlänge prüfen.",
    "Zu dieser E-Mail-Adresse gibt es kein Konto mit Passwort.",
  ];
  const message = error instanceof Error && known.includes(error.message)
    ? error.message : "Passwort konnte nicht zurückgesetzt werden. Datenbank und Migration prüfen.";
  console.error(message);
  process.exitCode = 1;
});
