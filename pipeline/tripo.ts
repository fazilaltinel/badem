// Generates a landmark model with Tripo's API (platform.tripo3d.ai) from reference photographs and saves the
// GLB under raw/models/, ready for `npm run build:models`. The key is read from the environment only:
//   TRIPO_API_KEY=… npm run tripo -- <id> <photo> [<photo> …]
// One photo: image to model. Four (front, left, back, right, as Tripo asks): multiview to model.
// Photos may be local files or http(s) URLs. Nothing is printed of the key.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname } from "node:path";

const API = "https://api.tripo3d.ai/v2/openapi";
const KEY = process.env.TRIPO_API_KEY;
if (!KEY) { console.error("Set TRIPO_API_KEY in your environment first (it is never stored or printed)."); process.exit(1); }
const [id, ...photos] = process.argv.slice(2);
if (!id || !photos.length) { console.error("usage: npm run tripo -- <id> <photo> [<photo> …]"); process.exit(1); }

const auth = { Authorization: `Bearer ${KEY}` };

async function bytesOf(src: string): Promise<{ buf: Buffer; type: string }> {
  if (/^https?:/.test(src)) {
    const r = await fetch(src, { headers: { "User-Agent": "badem-map-builder/0.1" } });
    if (!r.ok) throw new Error(`${src}: HTTP ${r.status}`);
    const ct = r.headers.get("content-type") ?? "";
    return { buf: Buffer.from(await r.arrayBuffer()), type: ct.includes("png") ? "png" : ct.includes("webp") ? "webp" : "jpg" };
  }
  const e = extname(src).slice(1).toLowerCase();
  return { buf: readFileSync(src), type: e === "jpeg" ? "jpg" : e };
}

async function upload(src: string): Promise<{ type: string; file_token: string }> {
  const { buf, type } = await bytesOf(src);
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(buf)], { type: `image/${type === "jpg" ? "jpeg" : type}` }), `ref.${type}`);
  const r = await fetch(`${API}/upload`, { method: "POST", headers: auth, body: form });
  const j = await r.json() as { code: number; data?: { image_token: string }; message?: string };
  if (j.code !== 0 || !j.data) throw new Error(`upload failed: ${j.message ?? r.status}`);
  return { type, file_token: j.data.image_token };
}

const files = [];
for (const p of photos) { files.push(await upload(p)); console.log(`uploaded ${p.length > 70 ? p.slice(0, 67) + "…" : p}`); }
const body = files.length >= 4
  ? { type: "multiview_to_model", files: files.slice(0, 4) }
  : { type: "image_to_model", file: files[0] };
const r = await fetch(`${API}/task`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify(body) });
const t = await r.json() as { code: number; data?: { task_id: string }; message?: string };
if (t.code !== 0 || !t.data) throw new Error(`task failed to start: ${t.message ?? r.status}`);
console.log(`task ${t.data.task_id} started (${body.type})`);

// wait for it: Tripo takes a minute or two
let out: { model?: string; pbr_model?: string; base_model?: string } | undefined;
for (let i = 0; i < 120; i++) {
  await new Promise((res) => setTimeout(res, 5000));
  const s = await (await fetch(`${API}/task/${t.data.task_id}`, { headers: auth })).json() as { data: { status: string; progress?: number; output?: typeof out } };
  process.stdout.write(`\r${s.data.status} ${s.data.progress ?? 0}%   `);
  if (s.data.status === "success") { out = s.data.output; break; }
  if (["failed", "banned", "expired", "cancelled", "unknown"].includes(s.data.status)) throw new Error(`\ntask ${s.data.status}`);
}
console.log("");
const url = out?.pbr_model ?? out?.model ?? out?.base_model;
if (!url) throw new Error("no model in the task's output");
const glb = Buffer.from(await (await fetch(url)).arrayBuffer());
mkdirSync("raw/models", { recursive: true });
writeFileSync(`raw/models/${id}.glb`, glb);
console.log(`saved raw/models/${id}.glb (${(glb.length / 1024 / 1024).toFixed(1)} MB). Next: npm run build:models -- ${id}`);
