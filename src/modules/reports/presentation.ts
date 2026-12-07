export const jobStatuses = { QUEUED: "In Warteschlange", RUNNING: "Wird erstellt", READY: "Bereit", FAILED: "Fehlgeschlagen" } as const;

export const jobTones = { QUEUED: "neutral", RUNNING: "neutral", READY: "success", FAILED: "danger" } as const;
