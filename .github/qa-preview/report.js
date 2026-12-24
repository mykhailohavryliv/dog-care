// Pull request comment of the preview agent: node report.js <folder with screenshots>
// There is no second run here as in ../qa-auto/report.js: the result is what the agent saw. So an "ok" counts
// only with a screenshot that is really there.
const fs = require("node:fs");
const path = require("node:path");
const { cell } = require("../qa-auto/report.js");

function report({ claims, files, preview, runUrl }) {
  const cases = ((claims && claims.cases) || []).map((c) => {
    const shots = (c.screenshots || []).map((s) => path.basename(String(s))).filter((s) => files.includes(s));
    const status = c.result === "problem" ? "❌" : c.result === "ok" && shots.length ? "✅" : "⚠️";
    return { ...c, shots, status };
  });
  const verdict = cases.some((c) => c.status === "❌")
    ? "❌ знайдено проблеми"
    : cases.length && cases.every((c) => c.status === "✅")
      ? "✅ проблем не видно"
      : "⚠️ перевірено не все";

  const out = [`## QA preview: ${verdict}`, "", `Агент пройшов кейси в браузері на ${cell(preview)}. Результат – його спостереження, доказ – знімки екрана.`, ""];
  if (cases.length) {
    out.push("| Кейс | Результат | Що видно | Знімки |", "| --- | --- | --- | --- |");
    for (const c of cases)
      out.push(`| ${cell(c.id)}. ${cell(c.title)} | ${c.status} | ${cell(c.saw)} | ${c.shots.map(cell).join("<br>") || "немає"} |`);
  } else out.push("Агент не повернув жодного кейсу, перевірте вручну.");
  for (const c of cases.filter((x) => x.status === "❌"))
    out.push("", `**${cell(c.id)}: як повторити**`, "", ...(c.steps || []).map((s, i) => `${i + 1}. ${cell(s)}`));
  const rest = (claims && claims.not_checked) || [];
  if (rest.length) out.push("", "**Перевірити людині**", "", ...rest.map((r) => `- ${cell(r)}`));
  out.push("", `[Знімки екрана](${runUrl}) – артефакт \`qa-preview-evidence\``);
  return out.join("\n");
}

if (require.main === module) {
  let claims = null;
  try {
    claims = JSON.parse(process.env.CLAIMS);
  } catch {}
  const dir = process.argv[2];
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).size > 0) : [];
  let text = report({ claims, files, preview: process.env.PREVIEW_ORIGIN, runUrl: process.env.RUN_URL });
  // the comment is public
  for (const secret of [process.env.VERCEL_BYPASS, process.env.QA_EMAIL])
    if (secret) text = text.replaceAll(secret, "***");
  console.log(text);
}

module.exports = { report };
