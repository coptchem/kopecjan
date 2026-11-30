/**
 * Evaluation of the assistant against tests/rag/eval.json (docs/04-rag-spec.md, Evaluation).
 *
 * Retrieval (default, no LLM call, runs in CI):
 * - prints hit@1, hit@3, MRR and the score gap between answerable and off-topic questions
 * - CI gate: hit@3 at least MIN_HIT3, no answerable question stopped by the threshold, and
 *   every nevim case marked by "threshold" stays below it (fallback without a model call).
 *   Single misses are listed but do not fail the build, so the set can contain hard cases.
 *
 * Answers (--answers, calls Claude, needs ANTHROPIC_API_KEY, a few cents at most):
 * - answer cases: the model answers and cites an expected document
 * - nevim cases that pass retrieval: the model replies NO_ANSWER
 *
 * Usage: pnpm test:rag                     (Linux or the Docker wrapper on Windows)
 *        pnpm test:rag --verbose            scores per question, to tune RAG_SCORE_THRESHOLD
 *        pnpm eval:rag                      retrieval + answers
 *        pnpm eval:rag --out report.md      also writes a Markdown report
 */
import { readFileSync, writeFileSync } from "node:fs";
import { answer, isConfigured } from "../lib/rag/answer";
import { embedQuery } from "../lib/rag/embed";
import { loadIndex } from "../lib/rag/index";
import { search, selectContext, threshold, type Hit } from "../lib/rag/retrieve";

/** Minimum share of answerable questions with an expected document in the top 3. */
const MIN_HIT3 = 0.9;

type Case =
  | { q: string; type: "answer"; slugs: string[] }
  | { q: string; type: "nevim"; by: "threshold" | "model" };

type Row = {
  c: Case;
  best: number;
  slugs: string[];
  rank: number | null; // 1-based rank of the first expected document, answer cases only
  passes: boolean; // best score >= threshold, the question reaches the model
  ok: boolean;
  model?: { kind: string; cited: string[]; text: string; ok: boolean };
};

const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)} %` : "n/a");

async function ask(q: string, hits: Hit[]) {
  let text = "";
  const out = await answer(q, hits, (t) => (text += t), new AbortController().signal);
  if (out.kind === "error") return { kind: `error_${out.code}`, cited: [], text, tokens: 0 };
  const cited =
    out.kind === "answer"
      ? [...new Set((out.sources ?? []).map((n) => hits[n - 1]?.chunk.slug).filter(Boolean))]
      : [];
  return {
    kind: out.kind,
    cited: cited as string[],
    text: text.trim(),
    tokens: out.inputTokens + out.outputTokens,
  };
}

async function main() {
  const verbose = process.argv.includes("--verbose");
  const withAnswers = process.argv.includes("--answers");
  const outIdx = process.argv.indexOf("--out");
  const outFile = outIdx > 0 ? process.argv[outIdx + 1] : undefined;
  if (withAnswers && !isConfigured()) {
    console.error("eval-rag: --answers needs ANTHROPIC_API_KEY");
    process.exit(1);
  }

  const { cases } = JSON.parse(readFileSync("tests/rag/eval.json", "utf8")) as { cases: Case[] };
  const { chunks } = loadIndex();
  const min = threshold();
  const rows: Row[] = [];
  let tokens = 0;

  for (const c of cases) {
    const hits = search(await embedQuery(c.q), chunks);
    const best = hits[0]?.similarity ?? 0;
    const slugs = [...new Set(hits.map((h) => h.chunk.slug))];
    const passes = best >= min;
    let rank: number | null = null;
    let ok: boolean;
    if (c.type === "answer") {
      const i = slugs.findIndex((s) => c.slugs.includes(s));
      rank = i >= 0 ? i + 1 : null;
      ok = passes && rank !== null && rank <= 3;
    } else {
      ok = c.by === "model" || !passes;
    }
    const row: Row = { c, best, slugs, rank, passes, ok };

    if (withAnswers && passes) {
      const r = await ask(c.q, selectContext(hits, min));
      tokens += r.tokens;
      const modelOk =
        c.type === "answer"
          ? r.kind === "answer" &&
            (r.cited.length === 0 || r.cited.some((s) => c.slugs.includes(s)))
          : r.kind === "fallback";
      row.model = { kind: r.kind, cited: r.cited, text: r.text, ok: modelOk };
    }
    rows.push(row);
    if (verbose) {
      const m = row.model ? `  model=${row.model.kind}${row.model.ok ? "" : " (WRONG)"}` : "";
      console.log(
        `${row.ok ? "ok  " : "FAIL"} ${best.toFixed(3)} ${c.type === "answer" ? `rank=${rank ?? "-"}` : `nevim/${c.by}`} ${slugs.slice(0, 3).join(",")}${m}  ${c.q}`,
      );
    }
  }

  // ---- metrics
  const ans = rows.filter((r) => r.c.type === "answer");
  const nev = rows.filter((r) => r.c.type === "nevim");
  const hit1 = ans.filter((r) => r.rank === 1).length;
  const hit3 = ans.filter((r) => r.rank !== null && r.rank <= 3).length;
  const mrr = ans.reduce((s, r) => s + (r.rank ? 1 / r.rank : 0), 0) / (ans.length || 1);
  const falseNevim = ans.filter((r) => !r.passes).length;
  const stoppedByThreshold = nev.filter((r) => !r.passes).length;
  const lowestAnswer = Math.min(...ans.map((r) => r.best));
  const highestOff = Math.max(
    ...nev.filter((r) => r.c.type === "nevim" && r.c.by === "threshold").map((r) => r.best),
  );

  const lines = [
    `## RAG evaluation (${new Date().toISOString().slice(0, 10)})`,
    "",
    `Threshold ${min}, ${ans.length} answerable and ${nev.length} "nevím" questions.`,
    "",
    "### Retrieval",
    "",
    "| metric | value |",
    "|---|---|",
    `| hit@1 | ${pct(hit1, ans.length)} (${hit1}/${ans.length}) |`,
    `| hit@3 | ${pct(hit3, ans.length)} (${hit3}/${ans.length}) |`,
    `| MRR | ${mrr.toFixed(3)} |`,
    `| answerable stopped by threshold (false "nevím") | ${falseNevim} |`,
    `| "nevím" stopped by threshold, no model call | ${stoppedByThreshold}/${nev.length} |`,
    `| score gap: lowest answerable vs highest off-topic | ${lowestAnswer.toFixed(3)} vs ${highestOff.toFixed(3)} |`,
  ];

  const judged = rows.filter((r) => r.model);
  if (withAnswers) {
    const ansJ = judged.filter((r) => r.c.type === "answer");
    const nevJ = judged.filter((r) => r.c.type === "nevim");
    const nevOk = nevJ.filter((r) => r.model!.ok).length + stoppedByThreshold;
    lines.push(
      "",
      "### Answers (Claude)",
      "",
      "| metric | value |",
      "|---|---|",
      `| answerable: answered with a correct source | ${pct(ansJ.filter((r) => r.model!.ok).length, ans.length)} (${ansJ.filter((r) => r.model!.ok).length}/${ans.length}) |`,
      `| answerable: model said "nevím" | ${ansJ.filter((r) => r.model!.kind === "fallback").length} |`,
      `| "nevím" overall (threshold or model) | ${pct(nevOk, nev.length)} (${nevOk}/${nev.length}) |`,
      `| "nevím" questions the model answered anyway | ${nevJ.filter((r) => !r.model!.ok).length} |`,
      `| tokens (input + output) | ${tokens} |`,
    );
    const wrong = judged.filter((r) => !r.model!.ok);
    if (wrong.length) {
      lines.push("", "#### Wrong model outcomes", "");
      for (const r of wrong) {
        lines.push(
          `- **${r.c.q}** (expected ${r.c.type}): ${r.model!.kind}, cited ${r.model!.cited.join(", ") || "nothing"}`,
          `  > ${r.model!.text.replace(/\n+/g, " ").slice(0, 300) || "(no text)"}`,
        );
      }
    }
  }

  const failures = rows.filter((r) => !r.ok);
  const gate = [
    hit3 / (ans.length || 1) < MIN_HIT3 && `hit@3 below ${MIN_HIT3 * 100} %`,
    falseNevim > 0 && "an answerable question is stopped by the threshold",
    failures.some((r) => r.c.type === "nevim") && "an off-topic question passes the threshold",
  ].filter(Boolean);
  if (failures.length) {
    lines.push("", "### Retrieval misses", "");
    for (const r of failures)
      lines.push(`- ${r.c.q}: best ${r.best.toFixed(3)}, top 3 ${r.slugs.slice(0, 3).join(", ")}`);
  }

  const report = lines.join("\n") + "\n";
  console.log(report);
  if (outFile) writeFileSync(outFile, report);
  if (gate.length) {
    console.error(`test-rag: FAILED, ${gate.join("; ")}`);
    process.exit(1);
  }
  console.log(`test-rag: gate passed (hit@3 >= ${MIN_HIT3 * 100} %, threshold checks)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
