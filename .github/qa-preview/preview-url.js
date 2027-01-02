// Address of the Cloudflare preview of one commit: node preview-url.js <sha>, comments of the pull request on
// stdin, one JSON {login, body} per line. Prints nothing while there is no preview yet.
// Cloudflare keeps the data of its builds in the first line of its comment, as base64 JSON.
const BOT = "cloudflare-workers-and-pages[bot]";

// Only the address of one version (8 hex digits first), never the live address of the Worker.
const PREVIEW = /^https:\/\/[0-9a-f]{8}-dog-care\.[a-z0-9-]+\.workers\.dev$/;

function previewUrl(comments, sha) {
  for (const { login, body } of comments) {
    if (login !== BOT) continue; // anyone can comment
    const data = /^\[cloudflare-bot-data\]: #([A-Za-z0-9+/=]+)/.exec(body);
    if (!data) continue;
    let rows;
    try {
      rows = JSON.parse(Buffer.from(data[1], "base64").toString()).rows;
    } catch {
      continue;
    }
    for (const row of Array.isArray(rows) ? rows : []) {
      if (row.commit_hash !== sha) continue;
      const url = (row.deployment_urls || []).find((u) => PREVIEW.test(u));
      if (url) return url;
    }
  }
  return "";
}

if (require.main === module) {
  const lines = require("node:fs").readFileSync(0, "utf8").split("\n").filter(Boolean);
  process.stdout.write(previewUrl(lines.map((l) => JSON.parse(l)), process.argv[2]));
}

module.exports = { previewUrl };
