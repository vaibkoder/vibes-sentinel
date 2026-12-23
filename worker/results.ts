import { normOptions } from "../shared/logic";
import type { Answers, QuestionResult, Survey } from "../shared/types";

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function median(sorted: number[]): number {
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function aggregate(survey: Survey, rows: Answers[]): QuestionResult[] {
  return survey.questions.map((q): QuestionResult => {
    const values = rows.map((r) => r[q.id]).filter((v) => v !== undefined);
    const answered = values.length;

    switch (q.type) {
      case "single":
      case "multi": {
        const options = normOptions(q.options).map((o) => ({
          value: o.value,
          label: o.label,
          count: values.filter((v) => (Array.isArray(v) ? v.includes(o.value) : v === o.value)).length,
        }));
        return { id: q.id, type: q.type, title: q.title, answered, options };
      }
      case "scale": {
        const nums = values as number[];
        const counts = Array.from({ length: q.max - q.min + 1 }, (_, i) => nums.filter((n) => n === q.min + i).length);
        const mean = answered ? nums.reduce((s, n) => s + n, 0) / answered : 0;
        return { id: q.id, type: "scale", title: q.title, answered, min: q.min, max: q.max, minLabel: q.minLabel, maxLabel: q.maxLabel, counts, mean };
      }
      case "slider": {
        const nums = (values as number[]).slice().sort((a, b) => a - b);
        const span = q.max - q.min || 1;
        const n = 10;
        const buckets = Array.from({ length: n }, (_, i) => ({ from: q.min + (span * i) / n, to: q.min + (span * (i + 1)) / n, count: 0 }));
        for (const v of nums) buckets[Math.min(n - 1, Math.floor(((v - q.min) / span) * n))].count++;
        return {
          id: q.id,
          type: "slider",
          title: q.title,
          answered,
          prefix: q.prefix,
          suffix: q.suffix,
          step: q.step ?? 1,
          median: answered ? median(nums) : 0,
          mean: answered ? nums.reduce((s, x) => s + x, 0) / answered : 0,
          low: nums[0] ?? 0,
          high: nums[nums.length - 1] ?? 0,
          buckets,
        };
      }
      case "ranking": {
        const lists = values as string[][];
        const options = normOptions(q.options)
          .map((o) => ({
            value: o.value,
            label: o.label,
            avgRank: answered ? lists.reduce((s, l) => s + l.indexOf(o.value) + 1, 0) / answered : 0,
            firsts: lists.filter((l) => l[0] === o.value).length,
          }))
          .sort((a, b) => a.avgRank - b.avgRank);
        return { id: q.id, type: "ranking", title: q.title, answered, options };
      }
      case "text":
        return { id: q.id, type: "text", title: q.title, answered, texts: shuffle(values as string[]) };
    }
  });
}
