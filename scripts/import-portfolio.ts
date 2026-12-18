import "dotenv/config";
import { readFile } from "node:fs/promises";
import { stdout, stderr } from "node:process";
import { z } from "zod";
import { currentPortfolioSummary } from "../src/modules/portfolio-transfer/portfolio-summary";
import { importPortfolio, planPortfolioImport } from "../src/modules/portfolio-transfer/portfolio-import";
import { portfolioImportFileSchema } from "../src/modules/portfolio-transfer/portfolio-import-schema";
import { getDb } from "../src/lib/db";

type Options = { file?: string; actorId?: string; dryRun: boolean; help: boolean };

function parseOptions(args: string[]): Options {
  const options: Options = { dryRun: false, help: false };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--file" || arg === "--actor-id") {
      const value = args[++index];
      if (!value || value.startsWith("--")) throw new Error(`Wert für ${arg} fehlt.`);
      if (arg === "--file") options.file = value;
      else options.actorId = value;
    } else throw new Error("Unbekannte Option.");
  }
  return options;
}

function help() {
  stdout.write("Verwendung: npm run portfolio:import -- --file <JSON-Datei> [--actor-id <UUID>] [--dry-run]\n");
  stdout.write("Ohne --dry-run ist --actor-id für die Audit-Zuordnung erforderlich.\n");
}

async function run() {
  const options = parseOptions(process.argv.slice(2));
  if (options.help) return help();
  if (!options.file) throw new Error("--file ist erforderlich.");
  if (!options.dryRun && !z.uuid().safeParse(options.actorId).success) throw new Error("Für einen Import ist --actor-id mit einer UUID erforderlich.");
  const bytes = await readFile(options.file);
  if (!bytes.length || bytes.length > 5_000_000) throw new Error("Die JSON-Datei ist leer oder überschreitet 5 MB.");
  let raw: unknown;
  try { raw = JSON.parse(bytes.toString("utf8")); } catch { throw new Error("Die Datei enthält kein gültiges JSON."); }
  const parsed = portfolioImportFileSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".") || "Datei"}: ${issue.message}`);
    throw new Error("Importdatei ungültig:\n" + issues.join("\n"));
  }

  try {
    if (options.dryRun) {
      const plan = await planPortfolioImport(parsed.data);
      stdout.write(JSON.stringify({ mode: "dry-run", alreadyImported: plan.alreadyImported, plan: plan.summary }, null, 2) + "\n");
      return;
    }
    const result = await importPortfolio(options.actorId!, parsed.data);
    const portfolio = await currentPortfolioSummary();
    stdout.write(JSON.stringify({ result, portfolioSummary: portfolio }, null, 2) + "\n");
  } finally {
    await getDb().$disconnect();
  }
}

run().catch((error: unknown) => {
  stderr.write((error instanceof Error ? error.message : "Portfolioimport fehlgeschlagen.") + "\n");
  process.exitCode = 1;
});
