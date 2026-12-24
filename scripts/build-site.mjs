import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const url = process.argv[2];
const origin = URL.parse(url)?.origin;
if (
  !origin?.startsWith("https://") ||
  ![origin, origin + "/"].includes(url) ||
  !/^[a-z0-9.-]+(:[0-9]+)?$/.test(new URL(origin).host)
)
  throw Error(
    "Use a bare HTTPS site origin, for example npm run build:site -- https://www.example.org",
  );
const src = fileURLToPath(new URL("../site/", import.meta.url));
const dest = "site-dist";
const html = readFileSync(join(src, "index.html"), "utf8")
  .replace(
    "<head>",
    `<head>
    <link rel="canonical" href="${origin}/" />
    <meta property="og:url" content="${origin}/" />`,
  )
  .replaceAll(
    "https://raw.githubusercontent.com/formnyx/formnyx/main/site/assets/",
    origin + "/assets/",
  )
  .replace(
    '"@type": "SoftwareSourceCode",',
    `"@type": "SoftwareSourceCode",
        "url": "${origin}/",
        "image": "${origin}/assets/social.png",`,
  );

mkdirSync(join(dest, "assets"), { recursive: true });
for (const file of [
  "styles.css",
  "demo.js",
  "assets/icon.svg",
  "assets/studio.png",
  "assets/alerts.png",
  "assets/social.png",
])
  copyFileSync(join(src, file), join(dest, file));
const write = (file, content) => writeFileSync(join(dest, file), content);
write("index.html", html);
write(
  "robots.txt",
  `User-agent: *
Allow: /
Sitemap: ${origin}/sitemap.xml
`,
);
write(
  "sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${origin}/</loc></url>
</urlset>
`,
);
console.log("Static project site prepared in site-dist for " + origin);
