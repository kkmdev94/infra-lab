// index.html과 src/를 파일 하나로 합친다: dist/infra-lab.html
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const html = read("index.html")
  .replace(/<link rel="stylesheet" href="([^"]+)"\s*\/?>/g, (_, p) => `<style>\n${read(p)}</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, p) => `<script>\n${read(p)}</script>`);
mkdirSync(new URL("dist/", root), { recursive: true });
writeFileSync(new URL("dist/infra-lab.html", root), html);
console.log("dist/infra-lab.html 만들기 완료");
