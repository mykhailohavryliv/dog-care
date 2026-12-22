// Pull request comment of the QA agent: node report.js <playwright json report>
// The agent (env CLAIMS) only lists the criteria. Whether they hold is taken from the test run.
const fs = require("node:fs");

const cell = (s) => String(s).replace(/[\r\n|]+/g, " ").replace(/[<>@`]/g, "").slice(0, 300);

function collect(suite, out = []) {
  for (const spec of suite.specs || [])
    for (const t of spec.tests || [])
      out.push({
        title: spec.title,
        project: t.projectName,
        // a skipped test proves nothing
        ok: t.status === "expected" && (t.results || []).some((r) => r.status === "passed"),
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
      ok: runs.every((r) => r.ok),
      where: runs.map((r) => `${r.project} ${r.ok ? "✓" : "✗"}`).join(", "),
    }));
  };
  const line = (t) => `${t.ok ? "✅" : "❌"} ${cell(t.title)} (${cell(t.where)})`;

  const criteria = ((claims && claims.criteria) || []).map((c) => {
    const proof = byTitle(`${c.id}:`);
    const status = !proof.length ? "⚠️ немає тесту" : proof.every((p) => p.ok) ? "✅" : "❌";
    return { ...c, proof, status };
  });
  const attacks = byTitle("X:");
  const failed = criteria.some((c) => c.status === "❌") || attacks.some((a) => !a.ok);
  const complete = criteria.length > 0 && criteria.every((c) => c.proof.length);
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
