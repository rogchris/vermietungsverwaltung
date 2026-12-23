import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

export function openTerminal() {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error("Ein interaktives Terminal ist erforderlich.");

  let hidden = false;
  const output = new Writable({
    write(chunk, _encoding, callback) {
      if (!hidden) stdout.write(chunk);
      callback();
    },
  });
  const prompt = createInterface({ input: stdin, output, terminal: true, historySize: 0 });
  async function password(label: string) {
    stdout.write(label);
    hidden = true;
    try {
      return await prompt.question("");
    } finally {
      hidden = false;
      stdout.write("\n");
    }
  }

  return {
    question: (label: string) => prompt.question(label),
    async newPassword(label: string) {
      const first = await password(label);
      if (first !== await password("Passwort wiederholen: ")) throw new Error("Die Passwörter stimmen nicht überein.");
      return first;
    },
    close: () => prompt.close(),
  };
}
