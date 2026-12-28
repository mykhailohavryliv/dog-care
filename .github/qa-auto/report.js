// Pull request comment of the QA agent: node report.js <playwright json report>
// The agent (env CLAIMS) only lists the criteria. Whether they hold is taken from the test run.
const fs = require("node:fs");

const cell = (s) => String(s).replace(/[\r\n|]+/g, " ").replace(/[<>@`]/g, "").slice(0, 300);

// passed | failed | skipped. A skipped test proves nothing, but it is not a failure either:
// tests that are meant for one device only are skipped in the other projects.
function stateOf(t) {
  if (t.status === "skipped") return "skipped";
  if (t.status === "unexpected") return "failed";
  // "expected" and "flaky" (passed on a retry) both ended with a pass
  return (t.results || []).some((r) => r.status === "passed") ? "passed" : "failed";
}

const MARK = { passed: "✓", failed: "✗", skipped: "–" };
const ICON = { passed: "✅", failed: "❌", skipped: "⏭️" };
const combine = (states) =>
  states.includes("failed") ? "failed" : states.includes("passed") ? "passed" : "skipped";

function collect(suite, out = []) {
  for (const spec of suite.specs || [])
    for (const t of spec.tests || [])
      out.push({
        title: spec.title,
        project: t.projectName,
        state: stateOf(t),
      });
  for (const s of suite.suites || []) collect(s, out);
  return out;
}

function report({ claims, results, issue, runUrl }) {
  const tests = collect(results || {});
  const byTitle = (prefix) => {
    const m = new Map();
    for (const t of tests.filter((x) => x.title.startsWith(prefix)))
      m.set(t.title, [...(m.get(t.title) || []), t]);
    return [...m].map(([title, runs]) => ({
      title: title.slice(prefix.length).trim(),
      state: combine(runs.map((r) => r.state)),
      where: runs.map((r) => `${r.project} ${MARK[r.state]}`).join(", "),
    }));
  };
  const line = (t) => `${ICON[t.state]} ${cell(t.title)} (${cell(t.where)})`;

  const criteria = ((claims && claims.criteria) || []).map((c) => {
    const proof = byTitle(`${c.id}:`);
    const state = combine(proof.map((p) => p.state));
    const status = !proof.length
      ? "⚠️ немає тесту"
      : state === "skipped"
        ? "⏭️ не запускався"
        : ICON[state];
    return { ...c, proof, status };
  });
  const attacks = byTitle("X:");
  const failed = criteria.some((c) => c.status === "❌") || attacks.some((a) => a.state === "failed");
  const complete = criteria.length > 0 && criteria.every((c) => c.proof.length && c.status !== "⏭️ не запускався");
  const verdict = failed
    ? "❌ знайдено проблеми"
    : complete
      ? "✅ критерії виконано"
      : "⚠️ перевірено не все";

  const out = [`## QA auto: ${verdict}`, "", `Задача #${issue}. Результати взято з окремого запуску тестів, а не зі слів агента.`, ""];
  if (criteria.length) {
    out.push("| Критерій | Результат | Доказ |", "| --- | --- | --- |");
    for (const c of criteria)
      out.push(`| ${cell(c.id)}. ${cell(c.text)} | ${c.status} | ${c.proof.map(line).join("<br>") || "—"} |`);
  } else out.push("Агент не повернув списку критеріїв, перевірте вручну.");
  if (tests.some((t) => t.state === "skipped")) out.push("", "✓ пройшов, ✗ провалився, – пропущено в цьому проєкті.");
  if (attacks.length) out.push("", "**Спроби зламати**", "", ...attacks.map((a) => `- ${line(a)}`));
  const rest = (claims && claims.not_checked) || [];
  if (rest.length) out.push("", "**Перевірити людині**", "", ...rest.map((r) => `- ${cell(r)}`));
  out.push("", `[Тести й trace помилок](${runUrl})`);
  return out.join("\n");
}

const readJson = (get) => {
  try {
    return JSON.parse(get());
  } catch {
    return null;
  }
};

if (require.main === module)
  console.log(
    report({
      claims: readJson(() => process.env.CLAIMS),
      results: readJson(() => fs.readFileSync(process.argv[2], "utf8")),
      issue: process.env.ISSUE,
      runUrl: process.env.RUN_URL,
    }),
  );

module.exports = { report, cell };
