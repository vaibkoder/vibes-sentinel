import type { Survey } from "./types";

// Every JSON file in /surveys becomes a survey. Newest (by opensAt, then file name) first.
const modules = import.meta.glob<{ default: Survey }>("../surveys/*.json", { eager: true });

export const surveys: Survey[] = Object.values(modules)
  .map((m) => m.default)
  .sort((a, b) => (b.opensAt ?? "").localeCompare(a.opensAt ?? ""));

export function getSurvey(id: string): Survey | undefined {
  return surveys.find((s) => s.id === id);
}
