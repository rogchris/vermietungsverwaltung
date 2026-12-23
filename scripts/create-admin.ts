import { stdout } from "node:process";
import { getDb } from "../src/lib/db";
import { bootstrapAdmin } from "../src/modules/authentication/bootstrap";
import { adminInput } from "../src/modules/authentication/validation";
import { openTerminal } from "./terminal";

async function run() {
  const terminal = openTerminal();
  try {
    const name = await terminal.question("Name: ");
    const email = await terminal.question("E-Mail: ");
    const password = await terminal.newPassword("Passwort (mindestens 14 Zeichen): ");
    const input = adminInput.safeParse({ name, email, password });
    if (!input.success) throw new Error("Bitte Name, E-Mail-Adresse und Passwortlänge prüfen.");

    await bootstrapAdmin(input.data).finally(() => getDb().$disconnect());
    stdout.write("Administratorkonto erstellt. Bei der ersten Anmeldung wird MFA eingerichtet.\n");
  } finally {
    terminal.close();
  }
}

run().catch((error: unknown) => {
  const known = [
    "Ein interaktives Terminal ist erforderlich.",
    "Die Passwörter stimmen nicht überein.",
    "Bitte Name, E-Mail-Adresse und Passwortlänge prüfen.",
    "Die Administratoreinrichtung wurde bereits ausgeführt.",
  ];
  const message = error instanceof Error && known.includes(error.message)
    ? error.message : "Administratorkonto konnte nicht erstellt werden. Datenbank und Migration prüfen.";
  console.error(message);
  process.exitCode = 1;
});
