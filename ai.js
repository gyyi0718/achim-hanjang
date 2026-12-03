// 아침한장 AI 분석: 옷 부위 분할(SegFormer) + 부위별 대표 색(k-평균, Lab) + 옷 종류(CLIP 영상-글 유사도)
// 브라우저와 Node 양쪽에서 쓸 수 있도록 transformers 모듈(T)을 인자로 받습니다.
import { TYPES } from "./labels.js";

export const SEG_MODEL = "Xenova/segformer_b2_clothes";
export const CLIP_MODEL = "Xenova/clip-vit-base-patch32"; // 시연 사진 9개 부위 비교에서 mobileclip_s0(2/9)보다 정확(8/9)

export const PARTS = {
  hat:   { ko: "모자",   labels: ["Hat"],                   min: 0.0015, color: "#FFB000" },
  upper: { ko: "상의",   labels: ["Upper-clothes", "Dress"], min: 0.01,   color: "#FF5A1F" },
  lower: { ko: "하의",   labels: ["Pants", "Skirt"],         min: 0.006,  color: "#2BB673" },
  shoes: { ko: "신발",   labels: ["Left-shoe", "Right-shoe"],min: 0.0008, color: "#8E44AD" },
  bag:   { ko: "가방",   labels: ["Bag"],                    min: 0.002,  color: "#E91E63" },
  scarf: { ko: "목도리", labels: ["Scarf"],                  min: 0.002,  color: "#00A3C4" },
};
export const PART_ORDER = ["hat", "scarf", "upper", "lower", "shoes", "bag"];

// 한국어 색 이름표 (sRGB)
export const PALETTE = [
  ["검정색", "#1E1E1E"], ["진회색", "#4A4A4A"], ["회색", "#8C8C8C"], ["밝은 회색", "#C8C8C8"], ["흰색", "#F5F5F5"],
  ["남색", "#1F2A4D"], ["파란색", "#2F5BB7"], ["하늘색", "#8EC3E6"], ["청록색", "#1C7C7D"],
  ["초록색", "#2E7D32"], ["카키색", "#6B6B3A"], ["연두색", "#A6CF5A"],
  ["노란색", "#F2D03B"], ["겨자색", "#C9A227"], ["주황색", "#F08A24"],
  ["빨간색", "#D32F2F"], ["자주색", "#7B1E32"], ["분홍색", "#F2A5B8"],
  ["보라색", "#6A3D9A"], ["연보라색", "#B9A3D6"],
  ["갈색", "#6D4C2F"], ["진갈색", "#3E2A1E"], ["베이지색", "#D8C3A0"],
  // 같은 이름의 다른 톤 (실제 사진은 그늘·조명 때문에 채도가 낮게 찍힘)
  ["베이지색", "#E3D8C6"], ["보라색", "#4F3350"], ["갈색", "#7A6455"], ["자주색", "#5A2430"], ["남색", "#363C58"],
];

// ---------- 색 계산 ----------
const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const rgb2hex = (r, g, b) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
function rgb2lab(r, g, b) {
  const f = (c) => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
  const R = f(r), G = f(g), B = f(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const g3 = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = g3(x); y = g3(y); z = g3(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const PAL_LAB = PALETTE.map(([n, h]) => [n, rgb2lab(...hex2rgb(h))]);
export function colorName(r, g, b) {
  const L = rgb2lab(r, g, b);
  let best = null, bd = 1e9;
  for (const [n, P] of PAL_LAB) {
    const d = (L[0] - P[0]) ** 2 * 0.6 + (L[1] - P[1]) ** 2 + (L[2] - P[2]) ** 2; // 밝기 차이는 조금 덜 민감하게(그늘 보정)
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}

// 결정적 k-평균 (Lab 공간). 가장 큰 무리의 평균 RGB를 대표색으로.
function dominant(pixels, k = 3) {
  const n = pixels.length;
  if (!n) return null;
  const lab = pixels.map((p) => rgb2lab(...p));
  // k-means++ 초기화 (첫 중심은 밝기 중앙값 픽셀)
  const order = lab.map((v, i) => [v[0], i]).sort((a, b) => a[0] - b[0]);
  const C = [lab[order[n >> 1][1]].slice()];
  while (C.length < k) {
    let far = 0, fi = 0;
    for (let i = 0; i < n; i++) {
      let m = 1e9;
      for (const c of C) m = Math.min(m, (lab[i][0] - c[0]) ** 2 + (lab[i][1] - c[1]) ** 2 + (lab[i][2] - c[2]) ** 2);
      if (m > far) { far = m; fi = i; }
    }
    C.push(lab[fi].slice());
  }
  const asg = new Int32Array(n);
  for (let it = 0; it < 12; it++) {
    for (let i = 0; i < n; i++) {
      let bd = 1e9, bi = 0;
      for (let j = 0; j < k; j++) {
        const d = (lab[i][0] - C[j][0]) ** 2 + (lab[i][1] - C[j][1]) ** 2 + (lab[i][2] - C[j][2]) ** 2;
        if (d < bd) { bd = d; bi = j; }
      }
      asg[i] = bi;
    }
    const S = Array.from({ length: k }, () => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) { const s = S[asg[i]]; s[0] += lab[i][0]; s[1] += lab[i][1]; s[2] += lab[i][2]; s[3]++; }
    for (let j = 0; j < k; j++) if (S[j][3]) C[j] = [S[j][0] / S[j][3], S[j][1] / S[j][3], S[j][2] / S[j][3]];
  }
  const cnt = new Array(k).fill(0), sum = Array.from({ length: k }, () => [0, 0, 0]);
  for (let i = 0; i < n; i++) { cnt[asg[i]]++; for (let c = 0; c < 3; c++) sum[asg[i]][c] += pixels[i][c]; }
  const top = cnt.indexOf(Math.max(...cnt));
  const rgb = sum[top].map((v) => v / cnt[top]);
  return { rgb, share: cnt[top] / n };
}

// ---------- 모델 ----------
export async function loadModels(T, onProgress = () => {}, base = "") {
  const files = {};
  const cb = (p) => {
    if (p.status === "progress" && p.total) {
      files[p.file + p.name] = [p.loaded, p.total];
      const v = Object.values(files);
      onProgress(v.reduce((a, x) => a + x[0], 0) / v.reduce((a, x) => a + x[1], 0));
    }
  };
  const seg = await T.pipeline("image-segmentation", SEG_MODEL, { dtype: "q8", progress_callback: cb });
  const proc = await T.AutoProcessor.from_pretrained(CLIP_MODEL, { progress_callback: cb });
  const vis = await T.CLIPVisionModelWithProjection.from_pretrained(CLIP_MODEL, { dtype: "q8", progress_callback: cb });
  let emb;
  if (typeof window === "undefined") {
    const fs = await import("node:fs");
    emb = JSON.parse(fs.readFileSync(new URL("./text_emb.json", import.meta.url), "utf8"));
  } else {
    emb = await (await fetch(base + "text_emb.json")).json();
  }
  return { T, seg, proc, vis, emb };
}

// ---------- 분석 ----------
export async function analyze(M, img) {
  const { T } = M;
  const W = img.width, H = img.height, N = W * H;
  const rgba = img.channels === 4 ? img : img.rgba();
  const D = rgba.data;
  const segs = await M.seg(img);
  const byLabel = {};
  for (const s of segs) {
    let m = s.mask;
    if (m.width !== W || m.height !== H) m = await m.resize(W, H, { resample: 0 });
    byLabel[s.label] = m.data;
  }
  const out = [];
  for (const key of PART_ORDER) {
    const P = PARTS[key];
    const masks = P.labels.map((l) => byLabel[l]).filter(Boolean);
    if (!masks.length) continue;
    const mask = new Uint8Array(N);
    let area = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
    const perLabel = P.labels.map(() => 0);
    for (let i = 0; i < N; i++) {
      let on = false;
      for (let j = 0; j < P.labels.length; j++) { const md = byLabel[P.labels[j]]; if (md && md[i] > 127) { on = true; perLabel[j]++; } }
      if (!on) continue;
      mask[i] = 1; area++;
      const x = i % W, y = (i / W) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (area / N < P.min) continue;
    // 색: 테두리 섞임을 줄이려고 상하좌우 이웃도 같은 부위인 픽셀만 표본으로
    const step = Math.max(1, Math.floor(area / 4000));
    const px = [];
    let c = 0;
    for (let i = 0; i < N; i++) {
      if (!mask[i]) continue;
      if (c++ % step) continue;
      const x = i % W;
      if (x === 0 || x === W - 1 || i < W || i >= N - W) continue;
      if (!mask[i - 1] || !mask[i + 1] || !mask[i - W] || !mask[i + W]) continue;
      px.push([D[i * 4], D[i * 4 + 1], D[i * 4 + 2]]);
    }
    if (px.length <= 30) { // 부위가 아주 작으면 테두리 포함 전체 마스크에서 다시 뽑음
      px.length = 0;
      for (let i = 0; i < N; i++) if (mask[i]) px.push([D[i * 4], D[i * 4 + 1], D[i * 4 + 2]]);
    }
    const dom = dominant(px);
    // 종류: 부위 영역을 조금 넓혀 잘라 CLIP 영상 임베딩과 미리 계산한 글 임베딩 비교
    const pad = Math.round(Math.max(x1 - x0, y1 - y0) * (key === "shoes" ? 0.5 : 0.12)) + 4;
    const bx0 = Math.max(0, x0 - pad), by0 = Math.max(0, y0 - pad), bx1 = Math.min(W - 1, x1 + pad), by1 = Math.min(H - 1, y1 + pad);
    // 배경과 다른 옷을 회색으로 가린 뒤 자르면 CLIP 이 해당 옷에만 집중함 (시연 사진 실험: 5/9 → 8/9)
    const ch = img.channels, md = new Uint8ClampedArray(img.data);
    for (let i = 0; i < N; i++) if (!mask[i]) for (let q = 0; q < 3; q++) md[i * ch + q] = 128;
    const crop = await new T.RawImage(md, W, H, ch).crop([bx0, by0, bx1, by1]);
    const inputs = await M.proc(crop);
    const { image_embeds } = await M.vis(inputs);
    const v = image_embeds.normalize(2, -1).tolist()[0];
    const E = M.emb.parts[key];
    const sims = E.map((e) => e.reduce((a, x, i) => a + x * v[i], 0) * 100);
    const mx = Math.max(...sims);
    const ex = sims.map((s) => Math.exp(s - mx));
    const z = ex.reduce((a, b) => a + b, 0);
    let ranked = TYPES[key].map(([ko], i) => ({ ko, p: ex[i] / z }));
    // 하의는 분할 모델이 바지/치마를 이미 구분하므로 그 결과를 따름
    if (key === "lower") {
      const skirt = perLabel[1] > perLabel[0];
      ranked = ranked.filter((r) => (r.ko === "치마") === skirt);
      const zz = ranked.reduce((a, r) => a + r.p, 0); ranked.forEach((r) => (r.p /= zz));
    }
    ranked.sort((a, b) => b.p - a.p);
    // 상의 영역이 대부분 Dress 로 잡히면 긴 옷(코트·원피스)일 가능성이 높다는 힌트
    const dressShare = key === "upper" ? perLabel[1] / area : 0;
    out.push({
      part: key, ko: P.ko,
      hex: rgb2hex(...dom.rgb), colorName: colorName(...dom.rgb), colorShare: +dom.share.toFixed(2),
      type: ranked[0].ko, typeP: +ranked[0].p.toFixed(2), alts: ranked.slice(0, 3),
      area: +(area / N).toFixed(4), bbox: [x0, y0, x1, y1], dressShare: +dressShare.toFixed(2),
      mask,
    });
  }
  return out;
}

export function describe(parts) {
  return parts.map((p) => `${p.colorName} ${p.type}`).join(", ");
}
