import { randomUUID } from "node:crypto";
import { verifyPassword } from "better-auth/crypto";
import { afterAll, expect, it } from "vitest";
import { getDb } from "../../src/lib/db";
import { resetPassword } from "../../src/modules/authentication/password-reset";
import { masterDataFixture } from "../support/master-data-fixture";

const db = getDb();
afterAll(() => db.$disconnect());
const password = "Synthetisches Ersatzpasswort 2026";

const session = (userId: string) => db.session.create({ data: {
  id: randomUUID(), token: randomUUID(), userId, mfaVerified: true, expiresAt: new Date(Date.now() + 60_000),
} });

it("setzt das Passwort zurück, beendet nur die Sitzungen des Kontos und behält den zweiten Faktor", async () => {
  const user = await masterDataFixture(true);
  const other = await masterDataFixture(true);
  try {
    await db.user.update({ where: { id: user.id }, data: { twoFactorEnabled: true } });
    await db.twoFactor.create({ data: { id: randomUUID(), userId: user.id, secret: "synthetisch", backupCodes: "synthetisch", verified: true } });
    await db.verification.create({ data: { id: randomUUID(), identifier: "2fa-" + randomUUID(), value: user.id, expiresAt: new Date(Date.now() + 60_000) } });
    await session(user.id);
    await session(other.id);

    await resetPassword({ email: " " + user.email.toUpperCase() + " ", password });

    const row = await db.user.findUniqueOrThrow({ where: { id: user.id }, include: { accounts: true, sessions: true, twoFactors: true } });
    expect(await verifyPassword({ hash: row.accounts[0].password!, password })).toBe(true);
    expect(await verifyPassword({ hash: row.accounts[0].password!, password: user.password })).toBe(false);
    expect(row.sessions).toHaveLength(0);
    expect(row.twoFactorEnabled).toBe(true);
    expect(row.twoFactors).toHaveLength(1);
    expect(await db.verification.count({ where: { value: user.id } })).toBe(0);
    expect(await db.auditEvent.count({ where: { action: "auth.password_reset", targetId: user.id, actorId: null } })).toBe(1);
    const untouched = await db.user.findUniqueOrThrow({ where: { id: other.id }, include: { accounts: true, sessions: true } });
    expect(await verifyPassword({ hash: untouched.accounts[0].password!, password: other.password })).toBe(true);
    expect(untouched.sessions).toHaveLength(1);
  } finally {
    await db.auditEvent.deleteMany({ where: { targetId: user.id } });
    await user.dispose();
    await other.dispose();
  }
});

it("weist unbekannte Konten, Konten ohne Passwort und zu kurze Passwörter ohne Änderung ab", async () => {
  const user = await masterDataFixture(true);
  const withoutPassword = await masterDataFixture();
  try {
    await session(user.id);
    await session(withoutPassword.id);
    await expect(resetPassword({ email: randomUUID() + "@example.invalid", password })).rejects.toThrow("kein Konto");
    await expect(resetPassword({ email: withoutPassword.email, password })).rejects.toThrow("kein Konto");
    await expect(resetPassword({ email: user.email, password: "zu kurz" })).rejects.toThrow();
    const row = await db.user.findUniqueOrThrow({ where: { id: user.id }, include: { accounts: true, sessions: true } });
    expect(await verifyPassword({ hash: row.accounts[0].password!, password: user.password })).toBe(true);
    expect(row.sessions).toHaveLength(1);
    expect(await db.session.count({ where: { userId: withoutPassword.id } })).toBe(1);
    expect(await db.auditEvent.count({ where: { targetId: { in: [user.id, withoutPassword.id] } } })).toBe(0);
  } finally {
    await user.dispose();
    await withoutPassword.dispose();
  }
});
