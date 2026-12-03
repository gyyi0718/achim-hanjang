// 아침한장 화면 동작. 사진·정보는 localStorage 에만 저장하고 어디로도 보내지 않습니다.
import * as T from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
import { loadModels, analyze, PARTS, PALETTE, PART_ORDER } from "./ai.js";
import { TYPES } from "./labels.js";

T.env.allowLocalModels = false;
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const KEY = "achimhanjang.v1";

// ---------- 저장소 ----------
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const str = (v) => (typeof v === "string" ? v : "");
// 저장소·백업에서 읽은 값은 믿지 않고 모양을 맞춰서 씀
function normalize(d) {
  const o = isObj(d) ? d : {};
  const profile = {};
  if (isObj(o.profile)) for (const [k, v] of Object.entries(o.profile)) profile[k] = typeof v === "boolean" ? v : str(v);
  const records = (Array.isArray(o.records) ? o.records : [])
    .filter((r) => isObj(r) && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(r.photo || ""))
    .map((r) => ({ date: r.date, time: str(r.time), photo: r.photo, desc: str(r.desc),
      parts: (Array.isArray(r.parts) ? r.parts : []).filter(isObj) }))
    .slice(0, 7);
  const checks = {};
  if (isObj(o.checks)) for (const [k, v] of Object.entries(o.checks)) checks[k] = str(v);
  const m = isObj(o.missing) ? o.missing : {};
  return { profile, records, checks, missing: { lastTime: str(m.lastTime), lastPlace: str(m.lastPlace) } };
}
function load() {
  try { return normalize(JSON.parse(localStorage.getItem(KEY))); } catch { return normalize(null); }
}
let DB = load();
const isQuota = (e) => e && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED" || e.code === 22);
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(DB)); return true; }
  catch (e) {
    if (isQuota(e)) {
      // 용량이 찼을 때만, 복사본에서 오래된 기록을 줄여 보고 성공하면 반영
      const copy = { ...DB, records: [...DB.records] };
      while (copy.records.length > 1) {
        copy.records.pop();
        try { localStorage.setItem(KEY, JSON.stringify(copy)); DB = copy; renderHistory(); toast("저장 공간이 부족해 오래된 기록을 지웠어요"); return true; } catch {}
      }
    }
    toast("저장하지 못했어요: 브라우저 저장 공간이나 개인정보 보호 모드를 확인해 주세요");
    return false;
  }
}
const today = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD (현지 시간)
function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

// ---------- 탭 ----------
function showTab(id) {
  $$(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === id));
  $$(".panel").forEach((p) => p.classList.toggle("on", p.id === id));
  if (id === "missing") renderMissing();
  window.scrollTo({ top: 0 });
}
$$(".tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

// ---------- 모델 ----------
let modelsP = null;
function getModels() {
  if (!modelsP) {
    setStatus("AI 준비 중… (처음 한 번만 약 120MB를 내려받아 이 기기에 보관합니다)", 0);
    modelsP = loadModels(T, (r) => setStatus(`AI 내려받는 중… ${Math.round(r * 100)}%`, r * 0.7)).catch((e) => {
      modelsP = null; throw e;
    });
  }
  return modelsP;
}
function setStatus(msg, r) {
  $("#status").textContent = msg;
  if (r != null) $("#bar").style.width = Math.round(r * 100) + "%";
}

// ---------- 사진 → 분석 ----------
let current = null;
let runId = 0;
function supported() {
  try { return typeof OffscreenCanvas !== "undefined" && !!new OffscreenCanvas(1, 1).getContext("2d"); } catch { return false; }
} // { photo(dataURL), parts:[{part,ko,colorName,hex,type,alts,typeP}], desc }

async function fileToCanvas(src, max = 1200) {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  await img.decode();
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c;
}

async function runAnalysis(src) {
  const my = ++runId;
  current = null;
  $("#work").hidden = false;
  $("#parts").innerHTML = ""; $("#legend").innerHTML = ""; $("#desc").value = "";
  $("#save").disabled = true;
  $("#work").scrollIntoView({ behavior: "smooth", block: "start" });
  try {
    if (!supported()) {
      setStatus("이 브라우저에서는 AI 분석을 할 수 없어요. iPhone은 iOS 16.4 이상, 또는 최신 크롬에서 열어 주세요. (어르신 정보·실종 대응 기능은 그대로 쓸 수 있어요)", 0);
      return;
    }
    const base = await fileToCanvas(src);
    if (my !== runId) return;
    drawBase(base);
    const M = await getModels();
    setStatus("옷 부위를 찾는 중…", 0.8);
    await new Promise((r) => setTimeout(r, 30));
    const img = (await T.RawImage.fromCanvas(base)).rgb();
    const parts = await analyze(M, img);
    if (my !== runId) return; // 그사이 다른 사진을 골랐으면 이 결과는 버림
    setStatus(parts.length ? "다 됐어요. 틀린 곳은 눌러서 고쳐 주세요." : "옷을 찾지 못했어요. 머리부터 발끝까지 보이게 다시 찍어 주세요.", 1);
    drawOverlay(base, parts, img.width, img.height);
    const photo = toJpeg(base, 720, 0.8);
    current = { photo, parts: parts.map(({ mask, bbox, ...p }) => p) };
    renderParts();
    $("#save").disabled = !parts.length;
  } catch (e) {
    if (my !== runId) return;
    console.error(e);
    setStatus("분석 중 문제가 생겼어요: " + (e.message || e) + " — 인터넷 연결을 확인하고 다시 시도해 주세요.", 0);
  }
}

function toJpeg(canvas, max, q) {
  const s = Math.min(1, max / Math.max(canvas.width, canvas.height));
  const c = document.createElement("canvas");
  c.width = Math.round(canvas.width * s); c.height = Math.round(canvas.height * s);
  c.getContext("2d").drawImage(canvas, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", q);
}

function drawBase(base) {
  const cv = $("#cv");
  cv.width = base.width; cv.height = base.height;
  cv.getContext("2d").drawImage(base, 0, 0);
}

function drawOverlay(base, parts, W, H) {
  const cv = $("#cv"), ctx = cv.getContext("2d");
  ctx.drawImage(base, 0, 0);
  const id = ctx.getImageData(0, 0, W, H), d = id.data;
  for (const p of parts) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(PARTS[p.part].color.slice(i, i + 2), 16));
    for (let i = 0; i < p.mask.length; i++) if (p.mask[i]) {
      d[i * 4] = d[i * 4] * 0.5 + r * 0.5; d[i * 4 + 1] = d[i * 4 + 1] * 0.5 + g * 0.5; d[i * 4 + 2] = d[i * 4 + 2] * 0.5 + b * 0.5;
    }
  }
  ctx.putImageData(id, 0, 0);
  $("#legend").innerHTML = parts.map((p) => `<span><i style="background:${PARTS[p.part].color}"></i>${p.ko}</span>`).join("");
}

const COLOR_NAMES = [...new Set(PALETTE.map(([n]) => n))];
function renderParts() {
  const box = $("#parts");
  box.innerHTML = "";
  current.parts.forEach((p, idx) => {
    const el = document.createElement("div");
    el.className = "part";
    const types = TYPES[p.part].map(([ko]) => ko);
    if (!types.includes(p.type)) types.unshift(p.type);
    el.innerHTML = `
      <div class="k">${p.ko}</div>
      <div><span class="sw" style="background:${p.hex}"></span><b>${p.colorName} ${p.type}</b></div>
      <select data-f="colorName" aria-label="${p.ko} 색">${COLOR_NAMES.map((n) => `<option ${n === p.colorName ? "selected" : ""}>${n}</option>`).join("")}</select>
      <select data-f="type" aria-label="${p.ko} 종류">${types.map((n) => `<option ${n === p.type ? "selected" : ""}>${n}</option>`).join("")}</select>
      <input data-f="note" placeholder="덧붙일 말 (예: 줄무늬, 로고)" value="${esc(p.note || "")}">
      <div class="conf ${(p.typeP || 0) < 0.6 && !p.edited ? "warn" : ""}">AI 확신도 ${Math.round((p.typeP || 0) * 100)}%${(p.typeP || 0) < 0.6 && !p.edited ? ` · 확인해 주세요 (${(p.alts || []).slice(0, 2).map((a) => a.ko).join(" 또는 ")}?)` : ""}</div>
      <button class="chip danger" data-del>이 부위 빼기</button>`;
    el.querySelectorAll("[data-f]").forEach((inp) => inp.addEventListener("input", () => {
      p[inp.dataset.f] = inp.value; p.edited = true;
      el.querySelector("b").textContent = `${p.colorName} ${p.type}`;
      $("#desc").value = describeParts(current.parts);
    }));
    el.querySelector("[data-del]").addEventListener("click", () => {
      current.parts.splice(idx, 1); renderParts();
    });
    box.appendChild(el);
  });
  $("#desc").value = describeParts(current.parts);
}
function describeParts(parts) {
  return parts.map((p) => `${p.colorName} ${p.type}${p.note ? `(${p.note})` : ""}`).join(", ");
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

$("#photo").addEventListener("change", (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const url = URL.createObjectURL(f);
  runAnalysis(url).finally(() => URL.revokeObjectURL(url));
  e.target.value = "";
});
$$("[data-demo]").forEach((b) => b.addEventListener("click", () => runAnalysis(b.dataset.demo)));

$("#save").addEventListener("click", () => {
  if (!current || !current.parts.length) return;
  const rec = { date: today(), time: new Date().toISOString(), photo: current.photo, parts: current.parts, desc: $("#desc").value.trim() };
  DB.records = [rec, ...DB.records.filter((r) => r.date !== rec.date)].slice(0, 7);
  if (persist()) { toast("오늘 옷차림을 저장했어요"); renderHistory(); }
});

function renderHistory() {
  const h = $("#history");
  if (!DB.records.length) { h.innerHTML = `<p class="muted">아직 기록이 없어요.</p>`; return; }
  h.innerHTML = "";
  for (const r of DB.records) {
    const box = document.createElement("div");
    box.className = "hitem" + (r.date === today() ? " today" : "");
    const im = document.createElement("img");
    im.src = r.photo; im.alt = `${r.date} 옷차림`;
    const d = document.createElement("div"), b = document.createElement("b");
    b.textContent = r.date === today() ? "오늘" : r.date.slice(5).replace("-", "/");
    d.append(b, document.createTextNode(r.desc));
    box.append(im, d);
    h.appendChild(box);
  }
}

// ---------- 어르신 정보 ----------
const pf = $("#pf");
function fillProfile() {
  for (const el of pf.elements) {
    if (!el.name) continue;
    if (el.type === "checkbox") el.checked = !!DB.profile[el.name];
    else el.value = DB.profile[el.name] || "";
  }
}
$("#pfsave").addEventListener("click", () => {
  const p = {};
  for (const el of pf.elements) if (el.name) p[el.name] = el.type === "checkbox" ? el.checked : el.value.trim();
  DB.profile = p;
  if (persist()) toast("어르신 정보를 저장했어요");
});
$("#export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(DB)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `아침한장_백업_${today()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
$("#import").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!isObj(d) || !Array.isArray(d.records)) throw new Error("형식이 맞지 않음");
    const prev = DB;
    DB = normalize(d);
    if (!persist()) { DB = prev; return; }
    fillProfile(); renderHistory(); toast("백업을 불러왔어요");
  } catch (err) { toast("백업 파일을 읽지 못했어요"); }
  e.target.value = "";
});
$("#wipe").addEventListener("click", () => {
  const b = $("#wipe");
  if (b.dataset.armed) {
    try { localStorage.removeItem(KEY); } catch {}
    DB = normalize(null);
    runId++; current = null;
    $("#work").hidden = true; $("#parts").innerHTML = ""; $("#desc").value = "";
    $("#lastTime").value = ""; $("#lastPlace").value = "";
    fillProfile(); renderHistory(); toast("모두 지웠어요");
    delete b.dataset.armed; b.textContent = "🗑️ 모두 지우기";
  } else {
    b.dataset.armed = "1"; b.textContent = "⚠️ 한 번 더 누르면 모두 지워집니다";
    setTimeout(() => { delete b.dataset.armed; b.textContent = "🗑️ 모두 지우기"; }, 5000);
  }
});

// ---------- 실종 ----------
const latest = () => DB.records[0] || null;
function elapsedText() {
  const v = $("#lastTime").value;
  if (!v) return "";
  const ms = Date.now() - new Date(v).getTime();
  if (ms < 0) return "";
  const m = Math.floor(ms / 60000);
  return m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간 ${m % 60}분`;
}
function fmtTime(v, absolute = false) {
  if (!v) return "";
  const d = new Date(v);
  const sameDay = !absolute && d.toDateString() === new Date().toDateString();
  const hh = d.getHours(), mm = String(d.getMinutes()).padStart(2, "0");
  const ap = hh < 12 ? "오전" : "오후", h12 = hh % 12 || 12;
  return `${sameDay ? "오늘" : `${d.getMonth() + 1}월 ${d.getDate()}일`} ${ap} ${h12}시 ${mm}분`;
}
function buildScript() {
  const p = DB.profile, r = latest();
  const L = [];
  L.push(`치매 어르신이 실종되어 신고합니다.`);
  const who = [p.name, [p.sex, p.age && `만 ${p.age}세`].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  L.push(`· 누구: ${who || "(어르신 정보 탭에서 이름·나이를 적어 두세요)"}`);
  const body = [p.height && `키 ${p.height}cm`, p.body, p.hair].filter(Boolean).join(", ");
  if (body) L.push(`· 생김새: ${body}`);
  const t = $("#lastTime").value, el = elapsedText();
  L.push(`· 마지막으로 본 때: ${t ? `${fmtTime(t)}${el ? ` (${el} 전)` : ""}` : "(시간을 적어 주세요)"}`);
  L.push(`· 마지막으로 본 곳: ${$("#lastPlace").value.trim() || "(장소를 적어 주세요)"}`);
  if (r) L.push(`· ${r.date === today() ? "오늘" : r.date.slice(5).replace("-", "/") + "에 찍은"} 옷차림: ${r.desc}`);
  else L.push(`· 옷차림: (오늘 사진이 없어요. 기억나는 대로 말해 주세요)`);
  if (p.marks) L.push(`· 특징: ${p.marks}`);
  if (p.phone) L.push(`· 어르신 휴대폰: ${p.phone} (위치 조회를 요청합니다)`);
  L.push(`· 신고자(보호자) 연락처: ${p.guardian || "(내 번호)"}`);
  L.push(`· 실종 전 지문 등 사전등록: ${p.safe182 ? "했습니다" : "안 했습니다 / 모름"}`);
  const places = (p.places || "").split("\n").map((s) => s.trim()).filter(Boolean);
  const past = (p.past || "").split("\n").map((s) => s.trim()).filter(Boolean);
  if (places.length || past.length) L.push(`· 가실 만한 곳: ${[...places, ...past].join(", ")}`);
  return L.join("\n");
}

function wrap(ctx, text, x, y, maxW, lh, maxLines = 99) {
  const words = text.split(" ");
  let line = "", n = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + " " + words[i] : words[i];
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y); y += lh; line = words[i];
      if (++n >= maxLines - 1) { line = words.slice(i).join(" "); break; }
    } else line = test;
  }
  // 마지막 줄이 넘치면 글자 단위로 자르기
  while (ctx.measureText(line).width > maxW && line.length > 1) line = line.slice(0, -2) + "…";
  ctx.fillText(line, x, y);
  return y + lh;
}

async function drawFlyer() {
  const c = $("#flyer"), W = 1080, H = 1350;
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  const p = DB.profile, r = latest();
  ctx.fillStyle = "#FFF8E7"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#F0433A"; ctx.fillRect(0, 0, W, 190);
  ctx.fillStyle = "#fff"; ctx.textBaseline = "top";
  ctx.font = "900 96px 'Noto Sans KR', sans-serif"; ctx.fillText("사람을 찾습니다", 60, 30);
  ctx.font = "700 40px 'Noto Sans KR', sans-serif"; ctx.fillText("치매 어르신 · 보시면 112에 신고해 주세요", 62, 136);
  // 사진
  const px = 60, py = 230, pw = 440, ph = 640;
  ctx.fillStyle = "#eee"; ctx.fillRect(px, py, pw, ph);
  if (r) {
    const im = new Image(); im.src = r.photo; await im.decode();
    const s = Math.max(pw / im.width, ph / im.height), dw = im.width * s, dh = im.height * s;
    ctx.save(); ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip();
    ctx.drawImage(im, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh); ctx.restore();
    ctx.fillStyle = "#2B2118"; ctx.font = "700 28px 'Noto Sans KR', sans-serif";
    ctx.fillText(`${r.date.replace(/-/g, ".")} 아침 모습`, px, py + ph + 12);
  } else {
    ctx.fillStyle = "#7A6A58"; ctx.font = "700 32px 'Noto Sans KR', sans-serif"; ctx.fillText("사진 없음", px + 150, py + 300);
  }
  // 정보
  let x = 540, y = 230;
  const mw = W - x - 60;
  ctx.fillStyle = "#2B2118";
  ctx.font = "900 56px 'Noto Sans KR', sans-serif";
  y = wrap(ctx, p.name || "이름", x, y, mw, 70, 2);
  ctx.font = "700 38px 'Noto Sans KR', sans-serif";
  y = wrap(ctx, [p.sex, p.age && `만 ${p.age}세`, p.height && `${p.height}cm`, p.body].filter(Boolean).join(" · ") || "성별·나이", x, y + 6, mw, 50, 2);
  const block = (title, text, lines) => {
    if (!text) return;
    ctx.fillStyle = "#C2410C"; ctx.font = "900 32px 'Noto Sans KR', sans-serif"; ctx.fillText(title, x, y + 18); y += 62;
    ctx.fillStyle = "#2B2118"; ctx.font = "500 33px 'Noto Sans KR', sans-serif"; y = wrap(ctx, text, x, y, mw, 46, lines);
  };
  block("옷차림", r ? r.desc : "", 6);
  block("특징", [p.hair, p.marks].filter(Boolean).join(", "), 4);
  const t = $("#lastTime").value, lp = $("#lastPlace").value.trim();
  block("마지막 목격", [t && fmtTime(t, true), lp].filter(Boolean).join(", "), 3);
  // 하단 연락처
  ctx.fillStyle = "#FFD23F"; ctx.fillRect(0, H - 230, W, 230);
  ctx.fillStyle = "#2B2118"; ctx.font = "900 64px 'Noto Sans KR', sans-serif";
  ctx.fillText("112 또는", 60, H - 200);
  ctx.fillText(p.guardian ? `가족 ${p.guardian}` : "가족 연락처", 60, H - 120);
  ctx.font = "500 24px 'Noto Sans KR', sans-serif"; ctx.fillStyle = "#5B3A00";
  ctx.fillText("아침한장으로 만든 전단", W - 290, H - 40);
}

function placeLink(q) {
  return `https://map.naver.com/p/search/${encodeURIComponent(q)}`;
}
function renderChecklist() {
  const p = DB.profile;
  const lines = (s) => (s || "").split("\n").map((v) => v.trim()).filter(Boolean);
  const lp = $("#lastPlace").value.trim();
  const groups = [
    ["마지막으로 본 곳 주변", lp ? [`${lp} 주변 (반경 1km 먼저)`] : []],
    ["자주 가시는 곳", lines(p.places)],
    ["예전 집·직장·고향", lines(p.past)],
    ["놓치기 쉬운 곳", ["집 안·옥상·지하주차장·창고", "아파트 단지 안·경비실에 물어보기", "가까운 버스정류장·지하철역", "동네 병원·약국·경로당"]],
  ];
  const ul = $("#checklist");
  ul.innerHTML = "";
  for (const [g, items] of groups) {
    if (!items.length) continue;
    const h = document.createElement("li"); h.className = "grp"; h.textContent = g; ul.appendChild(h);
    for (const it of items) {
      const li = document.createElement("li");
      const on = !!DB.checks[it];
      li.className = on ? "done" : "";
      const showMap = g !== "놓치기 쉬운 곳";
      li.innerHTML = `<input type="checkbox" ${on ? "checked" : ""} aria-label="${esc(it)} 확인"><span>${esc(it)}</span>${showMap ? `<a href="${placeLink(it.replace(/ 주변.*$/, ""))}" target="_blank" rel="noopener">지도</a>` : ""}`;
      li.querySelector("input").addEventListener("change", (e) => {
        if (e.target.checked) DB.checks[it] = new Date().toISOString(); else delete DB.checks[it];
        li.className = e.target.checked ? "done" : ""; persist();
      });
      ul.appendChild(li);
    }
  }
}

function renderMissing() {
  const m = DB.missing || {};
  if (!$("#lastTime").value && m.lastTime) $("#lastTime").value = m.lastTime;
  if (!$("#lastPlace").value && m.lastPlace) $("#lastPlace").value = m.lastPlace;
  updateMissing();
  renderChecklist();
}
async function updateMissing() {
  const el = elapsedText();
  $("#elapsed").textContent = `경과 시간: ${el || "-"}`;
  $("#script").textContent = buildScript();
  await document.fonts.ready;
  drawFlyer();
}
for (const id of ["#lastTime", "#lastPlace"]) {
  $(id).addEventListener("input", () => {
    DB.missing = { lastTime: $("#lastTime").value, lastPlace: $("#lastPlace").value };
    persist(); updateMissing();
  });
}
$("#lastPlace").addEventListener("change", renderChecklist);
setInterval(() => { if ($("#missing").classList.contains("on")) updateMissing(); }, 30000);

$$("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
  const text = $("#" + b.dataset.copy).textContent;
  try { await navigator.clipboard.writeText(text); toast("복사했어요"); }
  catch { toast("복사가 안 되면 글을 길게 눌러 복사해 주세요"); }
}));

function flyerBlob() {
  return new Promise((res) => $("#flyer").toBlob(res, "image/png"));
}
$("#dlFlyer").addEventListener("click", async () => {
  const b = await flyerBlob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b); a.download = `실종전단_${today()}.png`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
$("#share").addEventListener("click", async () => {
  const b = await flyerBlob();
  const file = new File([b], `실종전단_${today()}.png`, { type: "image/png" });
  const data = { files: [file], title: "사람을 찾습니다", text: buildScript() };
  if (navigator.canShare && navigator.canShare(data)) {
    try { await navigator.share(data); } catch {}
  } else {
    $("#dlFlyer").click();
    toast("이 기기는 바로 보내기를 지원하지 않아 이미지로 저장했어요");
  }
});

// ---------- 시작 ----------
fillProfile();
renderHistory();
if (location.hash === "#missing") showTab("missing");
