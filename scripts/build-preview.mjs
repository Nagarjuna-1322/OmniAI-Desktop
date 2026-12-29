// Produce one self-contained offline HTML file from the actual Vite production bundle.
import { readFile, readdir, writeFile } from "node:fs/promises";
const assets = await readdir("dist/assets");
const js = assets.filter(x => x.endsWith(".js"));
const css = assets.filter(x => x.endsWith(".css"));
if (js.length !== 1 || css.length !== 1) throw Error("Expected a single JS and CSS bundle");
const script = (await readFile("dist/assets/" + js[0], "utf8")).replace(/<\/script/gi, "<\\/script");
const styles = (await readFile("dist/assets/" + css[0], "utf8")).replace(/<\/style/gi, "<\\/style");
const output = process.argv[2] || "Keybot-Interactive-Preview.html";
await writeFile(output, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
<title>Keybot interactive desktop preview</title><style>${styles}</style></head>
<body><div id="root"></div><script type="module">${script}</script></body></html>`);
console.log("Created " + output);
