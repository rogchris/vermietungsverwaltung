import { euro } from "@/components/finance/overview";
import { MasterForm, type Field } from "@/components/stammdaten/form";
import { Section } from "@/components/stammdaten/views";
import { unitRepairArchive } from "@/modules/rental-units/repairs";
import { berlinToday } from "@/modules/stammdaten/calendar";
import { displayDate } from "@/modules/stammdaten/presentation";
import { createRepairAction, updateRepairAction } from "../../actions";

type Archive = Awaited<ReturnType<typeof unitRepairArchive>>;
type Expense = Archive["expenses"][number];
type Repair = Archive["repairs"][number];

function repairFields(expenses: Expense[], repair?: Repair): Field[] {
  return [
    { name: "completedOn", label: "Ausgeführt am", type: "date", required: true,
      value: (repair?.completedOn ?? berlinToday()).toISOString().slice(0, 10) },
    { name: "description", label: "Beschreibung der Reparatur", type: "textarea", required: true, maxLength: 500, value: repair?.description },
    { name: "vendor", label: "Dienstleister", maxLength: 160, value: repair?.vendor },
    { name: "expenseId", label: "Verknüpfte Instandhaltungsausgabe", type: "select", value: repair?.expenseId ?? "",
      options: [{ value: "", label: "Keine Ausgabe zuordnen" }, ...expenses.map((expense) => ({
        value: expense.id,
        label: `${displayDate(expense.paidOn)} · ${euro(expense.amount)} · ${expense.description}${expense.voidedOn ? " (storniert)" : ""}`,
      }))] },
  ];
}

function ExpenseDetails({ expense, propertyId, canEdit }: { expense: Expense; propertyId: string; canEdit: boolean }) {
  return <div className="grid min-w-0 gap-1 text-sm">
    <p>{euro(expense.amount)} · bezahlt am {displayDate(expense.paidOn)}{expense.voidedOn && " · storniert"}</p>
    {expense.documents.length > 0 && <ul aria-label="Belege">{expense.documents.map((doc) => <li key={doc.id}>
      <a href={`/api/dokumente/${doc.id}`} download className="break-all text-primary underline">{doc.filename}</a>
    </li>)}</ul>}
    {canEdit && !expense.voidedOn && <a href={`/dokumente?objekt=${propertyId}&ausgabe=${expense.id}`} className="justify-self-start text-primary underline">Beleg hinzufügen</a>}
  </div>;
}

export async function RepairArchive({ unitId, propertyId, canEdit }: { unitId: string; propertyId: string; canEdit: boolean }) {
  const { repairs, expenses } = await unitRepairArchive(unitId);
  const expensesById = new Map(expenses.map((expense) => [expense.id, expense]));
  const assigned = new Set(repairs.map((repair) => repair.expenseId));
  const available = expenses.filter((expense) => !assigned.has(expense.id) && !expense.voidedOn);

  return <div id="reparaturarchiv">
    <Section title="Reparaturarchiv">
      {canEdit && <details className="min-w-0 rounded-xl bg-surface p-4">
        <summary className="cursor-pointer font-medium">Reparatur erfassen</summary>
        <div className="mt-4"><MasterForm action={createRepairAction.bind(null, unitId)}
          hidden={{ requestId: crypto.randomUUID() }} fields={repairFields(available)} submit="Reparatur speichern" /></div>
      </details>}
      {!repairs.length && !available.length && <p className="text-sm text-muted-foreground">Für diese Einheit sind noch keine Reparaturen erfasst.</p>}
      {repairs.map((repair) => {
        const expense = repair.expenseId ? expensesById.get(repair.expenseId) : undefined;
        return <article key={repair.id} className="grid min-w-0 gap-2 rounded-xl bg-surface p-4">
          <h3 className="font-semibold">Ausgeführt am {displayDate(repair.completedOn)}</h3>
          <p className="whitespace-pre-wrap break-words text-sm">{repair.description}</p>
          {(repair.vendor || expense?.vendor) && <p className="break-words text-sm">{repair.vendor || expense?.vendor}</p>}
          {expense && <ExpenseDetails expense={expense} propertyId={propertyId} canEdit={canEdit} />}
          {canEdit && <details>
            <summary className="cursor-pointer text-sm text-primary">Reparatur bearbeiten</summary>
            <div className="mt-3"><MasterForm key={repair.version} action={updateRepairAction.bind(null, unitId, repair.id)}
              hidden={{ version: String(repair.version) }} fields={repairFields(expense ? [expense, ...available] : available, repair)} submit="Änderungen speichern" /></div>
          </details>}
        </article>;
      })}
      {available.length > 0 && <>
        <h3 className="font-semibold">Weitere Instandhaltungsausgaben</h3>
        {available.map((expense) => <article key={expense.id} className="grid min-w-0 gap-2 rounded-xl bg-surface p-4">
          <h4 className="break-words font-medium">{expense.description}</h4>
          {expense.vendor && <p className="break-words text-sm">{expense.vendor}</p>}
          <ExpenseDetails expense={expense} propertyId={propertyId} canEdit={canEdit} />
        </article>)}
      </>}
    </Section>
  </div>;
}
