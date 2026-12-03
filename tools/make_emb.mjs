// 옷 종류 설명문의 CLIP 글 임베딩을 미리 계산해 text_emb.json 으로 저장합니다.
// 사용법: node make_emb.mjs <transformers 설치 폴더> <app 폴더>
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
const [, , modDir, appDir] = process.argv;
const T = await import(pathToFileURL(join(modDir, "node_modules/@huggingface/transformers/dist/transformers.node.mjs")).href);
const { TYPES, TEMPLATE } = await import(pathToFileURL(join(appDir, "labels.js")).href);
const { CLIP_MODEL: MODEL } = await import(pathToFileURL(join(appDir, "ai.js")).href);
const tok = await T.AutoTokenizer.from_pretrained(MODEL);
const txt = await T.CLIPTextModelWithProjection.from_pretrained(MODEL, { dtype: "fp32" });
const out = { model: MODEL, parts: {} };
for (const [part, list] of Object.entries(TYPES)) {
  const inputs = tok(list.map(([, en]) => TEMPLATE(en, part)), { padding: "max_length", truncation: true });
  const { text_embeds } = await txt(inputs);
  const n = text_embeds.normalize(2, -1).tolist();
  out.parts[part] = n.map((v) => v.map((x) => +x.toFixed(5)));
}
writeFileSync(join(appDir, "text_emb.json"), JSON.stringify(out));
console.log("ok", Object.fromEntries(Object.entries(out.parts).map(([k, v]) => [k, [v.length, v[0].length]])));
