import { hashPassword } from "better-auth/crypto";
import { getDb } from "@/lib/db";
import { passwordResetInput } from "./validation";

export async function resetPassword(rawInput: unknown) {
  const { email, password } = passwordResetInput.parse(rawInput);
  const hash = await hashPassword(password);

  await getDb().$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { email }, select: { id: true } });
    const updated = user && await tx.account.updateMany({
      where: { userId: user.id, providerId: "credential" }, data: { password: hash },
    });
    if (!user || updated?.count !== 1) throw new Error("Zu dieser E-Mail-Adresse gibt es kein Konto mit Passwort.");
    // Sitzungen und offene Faktorbestätigungen stammen noch aus Anmeldungen mit dem alten Passwort.
    await tx.session.deleteMany({ where: { userId: user.id } });
    await tx.verification.deleteMany({ where: { value: user.id } });
    // Der Befehl läuft ohne angemeldetes Konto. Daher bleibt der Akteur leer.
    await tx.auditEvent.create({ data: { action: "auth.password_reset", targetType: "User", targetId: user.id } });
  });
}
