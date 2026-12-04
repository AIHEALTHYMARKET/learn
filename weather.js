/* ═════════ 即時天氣：依「柔佛・峇株巴轄（Batu Pahat）」的真實天氣＋日出日落，改變遊戲場景 ═════════
   ・資料來源：Open-Meteo（免費、免金鑰），每 10 分鐘更新一次，並暫存在瀏覽器；連不上時沿用上一次的資料（沒有資料＝晴天）。
   ・天空：程式繪製的擬真天空（大氣漸層、日出日落霞光、太陽與月亮的光暈、星空、會飄動且有明暗立體感的雲層），
     雲量、雨量、起霧都會改變天空。
   ・【已移除場景霧氣】scene.fog 的距離霧不再縮短視野（遠方的房子、場館永遠看得清楚）；
     下雨、起霧仍會改變天空顏色與光線，只是不再用霧遮住遠景。
   ・降雨：雨絲依雨量變化（毛毛雨 → 大雨），雷雨會打閃電。
   ・光線：陽光、環境光隨時間與雲量、雨量變暗；進到室內時恢復正常亮度。
   ・測試：在瀏覽器主控台輸入 __gameWeather.force("heavy")，可強制套用：
       clear 晴、cloudy 多雲、overcast 陰、drizzle 毛毛雨、rain 下雨、heavy 大雨、storm 雷雨、fog 霧、dusk 黃昏、night 夜晚；
       __gameWeather.force(null) 取消。
   用法：const wx = createWeatherFx({ scene, sun, hemi, sky, fog }); 每幀 wx.update(dt, camera, indoor); 結束 wx.destroy() */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

export const PLACE = { name: "峇株巴轄", lat: 1.8548, lon: 102.9325 };
const API = `https://api.open-meteo.com/v1/forecast?latitude=${PLACE.lat}&longitude=${PLACE.lon}&current=temperature_2m,precipitation,rain,weather_code,cloud_cover,wind_speed_10m&daily=sunrise,sunset&timezone=Asia%2FKuala_Lumpur&forecast_days=1`;
const CACHE = "unfinished.weather.v1", EVERY = 10 * 60 * 1000;
const NO_FOG_NEAR = 1e5, NO_FOG_FAR = 2e5;      // 霧的起點／終點推到非常遠＝等於沒有霧
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ───────── 資料：抓取、快取、強制測試 ───────── */
let data = null, force = null, timer = 0, fetchedAt = 0;
const hm = s => { const m = /T(\d\d):(\d\d)/.exec(String(s || "")); return m ? (+m[1]) * 60 + (+m[2]) : null; };
function parse(j) {
  const c = j && j.current; if (!c) return null;
  const d = j.daily || {};
  return { code: c.weather_code | 0, precip: Number(c.precipitation) || 0, rain: Number(c.rain) || 0, cloud: clamp(Number(c.cloud_cover) || 0, 0, 100), wind: Number(c.wind_speed_10m) || 0, temp: typeof c.temperature_2m === "number" ? c.temperature_2m : null, rise: hm(d.sunrise && d.sunrise[0]), set: hm(d.sunset && d.sunset[0]) };
}
async function load() {
  try {
    const r = await fetch(API, { cache: "no-store" }); if (!r.ok) throw new Error("HTTP " + r.status);
    const d = parse(await r.json()); if (!d) throw new Error("格式錯誤");
    data = d; fetchedAt = Date.now();
    try { localStorage.setItem(CACHE, JSON.stringify({ t: fetchedAt, d })); } catch (_) { /* 忽略 */ }
  } catch (e) { console.warn("天氣讀取失敗，沿用上次資料", e.message || e); }
}
export function startWeather() {
  if (timer) return;
  try { const c = JSON.parse(localStorage.getItem(CACHE) || "null"); if (c && c.d && Date.now() - c.t < 3 * 3600e3) { data = c.d; fetchedAt = c.t; } } catch (_) { /* 忽略 */ }
  if (!data || Date.now() - fetchedAt > EVERY) load();
  timer = setInterval(load, EVERY);
}
const FORCE = {
  clear: { code: 0, cloud: 8, precip: 0 }, cloudy: { code: 2, cloud: 55, precip: 0 }, overcast: { code: 3, cloud: 95, precip: 0 },
  drizzle: { code: 51, cloud: 85, precip: 0.3 }, rain: { code: 63, cloud: 92, precip: 3.5 }, heavy: { code: 65, cloud: 100, precip: 14 },
  storm: { code: 95, cloud: 100, precip: 18, wind: 25 }, fog: { code: 45, cloud: 70, precip: 0 },
  dusk: { code: 1, cloud: 25, precip: 0, mins: -1 }, night: { code: 0, cloud: 10, precip: 0, mins: 23 * 60 }
};
export function setForce(name) {
  if (!name) { force = null; return; }
  const f = FORCE[name]; if (!f) { console.warn("可用：" + Object.keys(FORCE).join(", ")); return; }
  force = { ...f };
}
if (typeof window !== "undefined") window.__gameWeather = { force: setForce, data: () => data };

// 馬來西亞（UTC+8）現在是幾點幾分
const klMins = () => { const k = new Date(Date.now() + 8 * 3600e3); return k.getUTCHours() * 60 + k.getUTCMinutes() + k.getUTCSeconds() / 60; };

/* 把原始資料換算成「場景用的目標值」 */
function target() {
  const d = force ? { rise: null, set: null, wind: 8, temp: null, rain: 0, ...force } : (data || { code: 0, precip: 0, cloud: 15, wind: 6, temp: null, rise: null, set: null });
  const rise = d.rise != null ? d.rise : 7 * 60, set = d.set != null ? d.set : 19 * 60 + 20;
  let mins = klMins();
  if (force && force.mins != null) mins = force.mins < 0 ? set - 5 : force.mins;
  const code = d.code | 0, p = d.precip || 0;
  const byCode = { 51: 0.15, 53: 0.25, 55: 0.35, 56: 0.25, 57: 0.4, 61: 0.35, 63: 0.6, 65: 0.9, 66: 0.5, 67: 0.8, 80: 0.45, 81: 0.7, 82: 1, 95: 0.85, 96: 0.95, 99: 1 }[code] || 0;
  const rain = clamp(Math.max(byCode, Math.min(1, p / 8)), 0, 1);
  const storm = code >= 95 ? 1 : 0, fog = code === 45 || code === 48 ? 0.8 : 0;
  let cloud = d.cloud / 100;
  cloud = Math.max(cloud, code === 3 ? 0.88 : code === 2 ? 0.5 : code === 1 ? 0.2 : 0, rain > 0 ? 0.78 + 0.2 * rain : 0, fog ? 0.7 : 0);
  const fromRise = mins - rise, toSet = set - mins;
  const L = sstep(-30, 40, fromRise) * sstep(-30, 40, toSet);                 // 白天亮度 0（夜）～1（日）
  const G = clamp(Math.exp(-Math.pow(fromRise / 38, 2)) + Math.exp(-Math.pow(toSet / 38, 2)), 0, 1);   // 日出日落的霞光
  return { rain, storm, fog, cloud: clamp(cloud, 0, 1), wind: d.wind || 0, L, G, mins, rise, set, temp: d.temp, code };
}

/* 畫面左上角的文字 */
export function weatherLabel() {
  startWeather();
  if (!data && !force) return `🌤 ${PLACE.name}（天氣載入中）`;
  const T = target(), night = T.L < 0.25;
  let icon, name;
  if (T.storm) { icon = "⛈"; name = "雷雨"; }
  else if (T.rain >= 0.8) { icon = "🌧"; name = "大雨"; }
  else if (T.rain >= 0.45) { icon = "🌧"; name = "下雨"; }
  else if (T.rain >= 0.12) { icon = "🌦"; name = T.rain < 0.3 ? "毛毛雨" : "小雨"; }
  else if (T.fog) { icon = "🌫"; name = "起霧"; }
  else if (T.cloud >= 0.8) { icon = "☁"; name = "陰天"; }
  else if (T.cloud >= 0.4) { icon = night ? "☁" : "⛅"; name = "多雲"; }
  else { icon = night ? "🌙" : "☀"; name = night ? "夜晚晴朗" : "晴朗"; }
  return `${icon} ${PLACE.name} ${name}${T.temp != null ? " " + Math.round(T.temp) + "°C" : ""}`;
}

/* ───────── 場景效果 ───────── */
const SKY_VS = "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const SKY_FS = `
uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 moonDir; uniform vec3 sunCol; uniform vec3 moonCol; uniform vec3 amb;
uniform float cover; uniform float dark; uniform float starAmt; uniform float flash; uniform float uTime; uniform vec2 wind; uniform float fogA;
varying vec3 vDir;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.07 + vec2(13.0, 7.0); a *= 0.5; } return s; }
void main(){
  vec3 d = normalize(vDir); float y = d.y;
  // 大氣漸層：地平線霧氣色（與地面的霧完全相同）→ 天頂色
  float t = smoothstep(0.0, 1.0, pow(clamp(y, 0.0, 1.0), 0.5));
  vec3 col = mix(hor, top, t);
  col = mix(col, hor, exp(-max(y, 0.0) * 7.0) * 0.55);          // 地平線附近的霧氣帶
  if (y <= 0.0) col = hor;
  // 太陽、月亮的光暈與圓盤
  float sd = max(dot(d, sunDir), 0.0), md = max(dot(d, moonDir), 0.0);
  float ccl = 1.0 - cover * 0.8;
  col += sunCol * (pow(sd, 5.0) * 0.2 + pow(sd, 40.0) * 0.38 + pow(sd, 700.0) * 2.2) * ccl * smoothstep(-0.02, 0.08, y + 0.04);
  col += moonCol * (pow(md, 8.0) * 0.18 + pow(md, 900.0) * 3.0) * ccl;
  // 星星
  if (starAmt > 0.01 && y > 0.02) {
    vec2 uv = vec2(atan(d.z, d.x) * 95.0, y * 140.0); vec2 c = floor(uv), f = fract(uv) - 0.5;
    float h = hash(c), on = step(0.972, h);
    vec2 off = (vec2(hash(c + 3.1), hash(c + 7.7)) - 0.5) * 0.6;
    float st = on * smoothstep(0.16, 0.0, length(f - off)) * (0.55 + 0.45 * sin(uTime * 3.0 + h * 90.0));
    col += vec3(0.9, 0.95, 1.0) * st * starAmt * smoothstep(0.02, 0.25, y);
  }
  // 雲層：用透視投影到一個很高的平面上，越靠地平線越密、越小
  if (y > 0.0 && cover > 0.02) {
    vec2 cuv = d.xz / (y * 0.85 + 0.13) * 0.5 + wind * uTime;
    float dens = fbm(cuv) * 0.72 + fbm(cuv * 2.7 + 5.0) * 0.28;
    float th = mix(0.74, 0.28, cover);
    float c = smoothstep(th, th + 0.2, dens);
    float dens2 = fbm(cuv + sunDir.xz * 0.14) * 0.72 + fbm((cuv + sunDir.xz * 0.14) * 2.7 + 5.0) * 0.28;
    float lit = clamp((dens - dens2) * 3.2 + 0.62, 0.0, 1.0);        // 朝向太陽的邊緣較亮、底部較暗
    vec3 cLight = mix(vec3(1.0), sunCol * 0.55 + 0.55, 0.45);
    vec3 cDark = mix(vec3(0.58, 0.63, 0.72), vec3(0.2, 0.22, 0.27), dark);
    vec3 cc = mix(cDark, cLight, lit * (1.0 - dark * 0.85)) * amb;
    cc += vec3(flash) * 0.8;
    float body = smoothstep(th + 0.1, th + 0.38, dens);               // 雲的厚處更暗，帶出立體感
    cc *= 1.0 - body * 0.18 * (1.0 - lit);
    c *= smoothstep(0.0, 0.14, y);                                    // 靠近地平線逐漸融入霧氣
    col = mix(col, cc, c * (1.0 - fogA * 0.5));
  }
  col += vec3(flash) * 0.35;
  gl_FragColor = vec4(col, 1.0);
}`;

export function createWeatherFx(o) {
  startWeather();
  const { scene, sun, hemi, sky, fog } = o;
  const h0 = hemi.intensity, s0 = sun.intensity, hc0 = hemi.color.clone(), hg0 = hemi.groundColor.clone(), sc0 = sun.color.clone();
  if (fog) { fog.near = NO_FOG_NEAR; fog.far = NO_FOG_FAR; }     // 一開始就關掉距離霧

  const skyG = new THREE.Group(); skyG.frustumCulled = false; scene.add(skyG);   // 跟著鏡頭走
  const U = {
    top: { value: new THREE.Color("#5aaef5") }, hor: { value: new THREE.Color("#b5e2ff") }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, moonDir: { value: new THREE.Vector3(0, -1, 0) },
    sunCol: { value: new THREE.Color("#fff1d0") }, moonCol: { value: new THREE.Color("#cfd9ff") }, amb: { value: new THREE.Color("#ffffff") },
    cover: { value: 0 }, dark: { value: 0 }, starAmt: { value: 0 }, flash: { value: 0 }, uTime: { value: 0 }, wind: { value: new THREE.Vector2(0.004, 0.0015) }, fogA: { value: 0 }
  };
  const domeMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 20), domeMat); dome.renderOrder = -3; dome.frustumCulled = false; skyG.add(dome);

  // 雨
  const MAXD = 1500, BOX = 560, RH = 300;
  const rp = new Float32Array(MAXD * 6), rx = new Float32Array(MAXD), ry = new Float32Array(MAXD), rz = new Float32Array(MAXD), rv = new Float32Array(MAXD);
  const seed = i => { rx[i] = (Math.random() - 0.5) * BOX; rz[i] = (Math.random() - 0.5) * BOX; rv[i] = 0.85 + Math.random() * 0.4; };
  for (let i = 0; i < MAXD; i++) { seed(i); ry[i] = Math.random() * RH; }
  const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.BufferAttribute(rp, 3)); rg.setDrawRange(0, 0);
  const rainMat = new THREE.LineBasicMaterial({ color: "#d6e8ff", transparent: true, opacity: 0.4, depthWrite: false, fog: false });
  const rain = new THREE.LineSegments(rg, rainMat); rain.frustumCulled = false; scene.add(rain);

  const S = { rain: 0, storm: 0, fog: 0, cloud: 0 }; let first = true, flash = 0, flashT = 5, windPush = 0, clockT = 0;
  const C = { top: new THREE.Color(), hor: new THREE.Color(), gTop: new THREE.Color(), gHor: new THREE.Color(), tmp: new THREE.Color() };
  const P = {
    dayTop: new THREE.Color("#3f95ec"), dayHor: new THREE.Color("#bfe4ff"), nightTop: new THREE.Color("#02040e"), nightHor: new THREE.Color("#121c42"),
    duskTop: new THREE.Color("#4b5aa8"), duskHor: new THREE.Color("#ff9a64"), grayTop: new THREE.Color("#808b99"), grayHor: new THREE.Color("#a9b3be"),
    moonL: new THREE.Color("#8fa4d8"), duskL: new THREE.Color("#ffb070"), nightHem: new THREE.Color("#5a6fa8"), nightGnd: new THREE.Color("#2a3a38"),
    sunDay: new THREE.Color("#fff1d0"), sunDusk: new THREE.Color("#ff9448")
  };
  const sst = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  let indoor = false, lampV = 0;
  const dirAt = (v, u) => { const a = Math.PI * clamp(u, -0.15, 1.15); return v.set(Math.cos(a) * 0.9, Math.sin(a) * 0.78 + 0.02, 0.4).normalize(); };

  function update(dt, cam, inside) {
    dt = clamp(dt || 0.016, 0, 0.1);
    const T = target(), k = first ? 1 - 0 : 1 - Math.exp(-dt * 0.6); first = false;
    for (const key of ["rain", "storm", "fog", "cloud"]) S[key] += (T[key] - S[key]) * k;
    indoor = !!inside;
    skyG.visible = rain.visible = !indoor;
    if (indoor) {   // 室內：光線恢復原樣
      hemi.intensity = h0; sun.intensity = s0; hemi.color.copy(hc0); hemi.groundColor.copy(hg0); sun.color.copy(sc0); return;
    }
    const { L, G } = T;
    lampV = clamp(Math.max((0.92 - L) / 0.55, S.rain * 0.95, S.storm, S.fog * 0.8, S.cloud > 0.8 ? 0.35 : 0), 0, 1);   // 路燈亮度：天暗、下雨、起霧都會點亮
    const cm = clamp(S.cloud * 0.9 + S.fog * 0.5, 0, 1);

    // 閃電（雷雨）
    if (S.storm > 0.5) { flashT -= dt; if (flashT <= 0) { flash = 1; flashT = 4 + Math.random() * 9; if (Math.random() < 0.5) setTimeout(() => { flash = Math.max(flash, 0.8); }, 140); } }
    flash *= Math.exp(-dt * 7);

    // 天空顏色：夜 ↔ 日，加上日出日落的霞光，再依雲量／雨量染成灰色
    C.top.copy(P.nightTop).lerp(P.dayTop, L); C.hor.copy(P.nightHor).lerp(P.dayHor, L);
    const gl = G * (1 - 0.7 * S.cloud);
    C.top.lerp(P.duskTop, gl * 0.55); C.hor.lerp(P.duskHor, gl * 0.85);
    const ls = 0.1 + 0.9 * L, dark = 1 - 0.3 * S.rain;
    C.gTop.copy(P.grayTop).multiplyScalar(ls * dark); C.gHor.copy(P.grayHor).multiplyScalar(ls * dark);
    C.top.lerp(C.gTop, cm * 0.8); C.hor.lerp(C.gHor, clamp(cm * 0.85 + S.fog * 0.3, 0, 1));
    if (flash > 0.02) { C.tmp.set("#e8f0ff"); C.top.lerp(C.tmp, flash * 0.5); C.hor.lerp(C.tmp, flash * 0.6); }
    U.top.value.copy(C.top); U.hor.value.copy(C.hor);
    if (sky) sky.copy(C.hor);
    if (fog) { fog.color.copy(C.hor); fog.near = NO_FOG_NEAR; fog.far = NO_FOG_FAR; }     // 顏色照樣跟著天空，但距離固定在很遠＝沒有霧

    // 太陽、月亮位置（連續弧線）
    const dayLen = Math.max(60, T.set - T.rise), mm = T.mins < T.rise ? T.mins + 1440 : T.mins;
    const us = (mm - T.rise) / dayLen, nightLen = 1440 - dayLen, um = (mm - T.set) / nightLen;
    dirAt(U.sunDir.value, us); dirAt(U.moonDir.value, um < 0 ? -0.15 : um);
    const sunVis = sst(-0.1, 0.06, U.sunDir.value.y), moonVis = sst(-0.1, 0.06, U.moonDir.value.y) * (1 - L);
    U.sunCol.value.copy(P.sunDay).lerp(P.sunDusk, clamp(gl * 1.3, 0, 1)).multiplyScalar(sunVis);
    U.moonCol.value.set("#cfd9ff").multiplyScalar(moonVis);
    U.cover.value = S.cloud; U.dark.value = clamp(S.rain * 0.85 + S.storm * 0.3, 0, 1); U.fogA.value = S.fog; U.flash.value = flash;
    U.starAmt.value = clamp((1 - L * 1.4) * (1 - S.cloud * 1.2), 0, 1);
    C.tmp.setRGB(0.1, 0.12, 0.2).lerp(C.gTop.setRGB(1, 1, 1), L); C.tmp.lerp(C.gHor.setRGB(1, 0.64, 0.5), gl * 0.55); U.amb.value.copy(C.tmp);
    clockT += dt; U.uTime.value = clockT; const wsp = 0.0035 * (1 + T.wind / 18); U.wind.value.set(wsp, wsp * 0.4);
    skyG.position.copy(cam.position);

    // 光線
    hemi.intensity = h0 * (0.64 + 0.36 * L) * (1 - 0.16 * cm) * (1 - 0.14 * S.rain) + flash * 1.1;
    sun.intensity = s0 * (0.3 + 0.7 * L) * (1 - 0.5 * cm) * (1 - 0.25 * S.rain) + flash * 0.9;
    hemi.color.copy(P.nightHem).lerp(hc0, L); hemi.groundColor.copy(P.nightGnd).lerp(hg0, L);
    sun.color.copy(P.moonL).lerp(sc0, L); sun.color.lerp(P.duskL, gl * 0.7);

    // 雨：數量與長度隨雨量；風讓雨絲稍微傾斜
    const act = S.rain < 0.04 ? 0 : Math.round(MAXD * Math.pow(S.rain, 0.8));
    rg.setDrawRange(0, act * 2);
    if (act > 0) {
      windPush += (clamp(T.wind / 30, 0, 1) * 0.4 + S.storm * 0.15 - windPush) * 0.02;
      const sp2 = 300 + 220 * S.rain, len = 8 + 10 * S.rain, wx = len * (0.12 + windPush);
      for (let i = 0; i < act; i++) {
        ry[i] -= sp2 * rv[i] * dt; if (ry[i] < 0) { ry[i] += RH; seed(i); }
        const j = i * 6; rp[j] = rx[i]; rp[j + 1] = ry[i]; rp[j + 2] = rz[i]; rp[j + 3] = rx[i] - wx; rp[j + 4] = ry[i] - len; rp[j + 5] = rz[i];
      }
      rg.attributes.position.needsUpdate = true;
      rain.position.set(cam.position.x, 0, cam.position.z);
      rainMat.opacity = 0.22 + 0.34 * S.rain; rainMat.color.set("#dbeaff").lerp(C.tmp.set("#5d6b86"), 1 - L);
    }
  }

  return {
    update, lamp: () => (indoor ? 0 : lampV),
    destroy() {
      scene.remove(skyG, rain);
      dome.geometry.dispose(); domeMat.dispose(); rg.dispose(); rainMat.dispose();
      hemi.intensity = h0; sun.intensity = s0; hemi.color.copy(hc0); hemi.groundColor.copy(hg0); sun.color.copy(sc0);
    }
  };
}
