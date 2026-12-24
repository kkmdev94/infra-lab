// 개발용 서버. 이 컴퓨터에서만 접속된다: http://localhost:5173
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };
const port = Number(process.env.PORT) || 5173;
createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    const file = normalize(join(root, path === "/" ? "index.html" : path));
    const type = TYPES[extname(file)];
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep) || !type) throw new Error("not found");
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" }).end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("찾을 수 없습니다");
  }
}).listen(port, "127.0.0.1", () => console.log(`http://localhost:${port} 에서 열어 보세요`));
