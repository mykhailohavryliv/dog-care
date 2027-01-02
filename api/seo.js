// /robots.txt and /sitemap.xml (routed here in cloudflare/worker.mjs). Built per request from the
// host, so absolute URLs are right on the production domain without hard-coding it.

const PAGES = ["/", "/grooming.html", "/privacy.html"];

module.exports = function handler(req, res) {
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  const base = "https://" + host;
  const file = req.query && req.query.file;
  res.setHeader("Cache-Control", "public, max-age=3600");

  if (file === "robots") {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.status(200).send(
      ["User-agent: *", "Allow: /", "Disallow: /admin.html", "Disallow: /api/", "", `Sitemap: ${base}/sitemap.xml`, ""].join("\n"),
    );
    return;
  }
  if (file === "sitemap") {
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.status(200).send(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        PAGES.map((p) => `  <url><loc>${base}${p}</loc></url>`).join("\n") +
        "\n</urlset>\n",
    );
    return;
  }
  res.status(404).send("Not found");
};
