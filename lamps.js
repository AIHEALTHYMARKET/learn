/* ═════════ 路燈（住宅區）═════════
   ・天色變暗（夜晚、黃昏、下雨、雷雨、起霧）時自動點亮；天亮就熄滅。
   ・柔和的光：沒有一圈一圈的光圈。燈泡外有柔霧般的光暈；街道上鋪一條順著路面、邊緣漸層消失的暖色光帶，
     廣場、球場、遊戲庭、任務官、湖邊用大範圍、中心最亮往外慢慢淡出的柔光；另外 10 盞真正的點光源跟著角色換到最近的路燈，
     照亮房子、地面與路面，所以路、場地、建築都看得清楚。
   ・夜間另外加一層冷色的「月光」環境補光（隨亮度 v 淡入淡出），讓遠處也看得到，但仍是夜晚的藍色調。
   ・【室內隱藏】進入會議廳（meeting.js 的 setHall(true) 會送出 "hall-indoor" 事件）時，
     所有路燈的柱子、燈頭、光暈、街道光帶、場地柔光都會隱藏，離開會議廳才恢復，室內畫面不會再看到路燈柱子。
   ・【放射狀街區】圓環四個方向各有一條街：setRoad 可以一次傳入「多條」中心線（[[{x,z}...], [{x,z}...]...]），
     也相容舊的單條寫法（[{x,z}...]）。路燈數量上限提高到 1600，住戶多、街道變長也放得下。
   ・用法：const L = createLamps(scene); L.setPoints([{x,z}]); L.setRoad([[{x,z}...], ...]); L.setSpots([{x,z,r}]);
          每幀 L.update(亮度0~1, 焦點x, 焦點z); 結束 L.destroy()
          另有 L.setIndoor(true/false) 可手動切換室內模式（一般不用，會議廳會自動觸發） */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const CAP = 1600, NL = 10, ROAD_W = 78;
const MOON = 0.85;   // 夜間月光補光的最大強度（想更亮就調高、想更暗就調低）
function softTex(kind) {
  const cv = document.createElement("canvas"); let x;
  if (kind === "radial") {
    cv.width = cv.height = 128; x = cv.getContext("2d");
    const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 10; i++) { const t = i / 10; gr.addColorStop(t, `rgba(255,255,255,${Math.pow(1 - t, 2.4).toFixed(3)})`); }
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  } else {   // 橫向漸層（用在街道光帶：中間亮、兩邊慢慢淡出）
    cv.width = 128; cv.height = 4; x = cv.getContext("2d");
    const gr = x.createLinearGradient(0, 0, 128, 0);
    for (let i = 0; i <= 12; i++) { const t = i / 12, a = Math.pow(Math.max(0, 1 - Math.abs(t * 2 - 1)), 1.6); gr.addColorStop(t, `rgba(255,255,255,${a.toFixed(3)})`); }
    x.fillStyle = gr; x.fillRect(0, 0, 128, 4);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createLamps(scene) {
  const g = new THREE.Group(); scene.add(g);
  const post = new THREE.CylinderGeometry(0.9, 1.3, 30, 6); post.translate(0, 15, 0);
  const arm = new THREE.CylinderGeometry(3.2, 4.4, 2.4, 8); arm.translate(0, 31.4, 0);
  const head = new THREE.SphereGeometry(3.6, 10, 8); head.translate(0, 28.5, 0);
  const dark = new THREE.MeshLambertMaterial({ color: "#2b3345" });
  const bulb = new THREE.MeshBasicMaterial({ color: "#7a7560", fog: false });
  const posts = new THREE.InstancedMesh(post, dark, CAP), arms = new THREE.InstancedMesh(arm, dark, CAP), heads = new THREE.InstancedMesh(head, bulb, CAP);
  for (const m of [posts, arms, heads]) { m.frustumCulled = false; m.count = 0; g.add(m); }
  const radial = softTex("radial"), strip = softTex("strip");
  // 夜間月光：冷藍色的半球光，讓遠處的房子、地面也看得到
  const moon = new THREE.HemisphereLight("#9db4f0", "#3b4668", 0); g.add(moon);
  // 燈泡外的柔霧光暈
  const hg = new THREE.BufferGeometry(), haloMat = new THREE.PointsMaterial({ map: radial, color: "#ffd48a", size: 52, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const halo = new THREE.Points(hg, haloMat); halo.frustumCulled = false; g.add(halo);
  // 街道光帶、場地柔光
  const sMat = new THREE.MeshBasicMaterial({ map: strip, color: "#ffd9a0", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide, fog: false });
  const spMat = new THREE.MeshBasicMaterial({ map: radial, color: "#ffd9a0", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, fog: false });
  let ribbon = null, spots = null, spGeo = null;
  const lights = Array.from({ length: NL }, () => { const l = new THREE.PointLight("#ffd9a0", 0, 420, 1); g.add(l); return l; });
  let pts = [], indoor = false;
  const M = new THREE.Matrix4(), cOff = new THREE.Color("#7a7560"), cOn = new THREE.Color("#fff3b8");

  /* 室內模式：進會議廳時隱藏柱子、燈頭、光暈與地面光帶（點光源與月光不動，室內亮度不變） */
  function setIndoor(on) {
    indoor = !!on;
    posts.visible = arms.visible = heads.visible = !indoor;
  }
  const onIndoor = e => setIndoor(!!(e && e.detail && e.detail.on));
  window.addEventListener("hall-indoor", onIndoor);

  function setPoints(list) {
    pts = list.slice(0, CAP); const n = pts.length, pos = new Float32Array(n * 3);
    pts.forEach((p, i) => { M.makeTranslation(p.x, 0, p.z); posts.setMatrixAt(i, M); arms.setMatrixAt(i, M); heads.setMatrixAt(i, M); pos[i * 3] = p.x; pos[i * 3 + 1] = 29; pos[i * 3 + 2] = p.z; });
    for (const m of [posts, arms, heads]) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    hg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); hg.computeBoundingSphere();
  }
  // 順著每條街的中心線鋪一條光帶。roads：[[{x,z}...], ...]（也相容單條 [{x,z}...]），每條由廣場往外
  function setRoad(roads) {
    if (ribbon) { g.remove(ribbon); ribbon.geometry.dispose(); ribbon = null; }
    if (!roads || !roads.length) return;
    const list = Array.isArray(roads[0]) ? roads : [roads];
    const pos = [], uv = [], idx = []; let base = 0;
    for (const c of list) {
      if (!c || c.length < 2) continue;
      c.forEach((p, i) => {
        const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
        pos.push(p.x + nx * ROAD_W, 0.9, p.z + nz * ROAD_W, p.x - nx * ROAD_W, 0.9, p.z - nz * ROAD_W); uv.push(0, i, 1, i);
        if (i < c.length - 1) { const k = base + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      });
      base += c.length * 2;
    }
    if (!idx.length) return;
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    ribbon = new THREE.Mesh(geo, sMat); ribbon.frustumCulled = false; ribbon.renderOrder = 2; g.add(ribbon);
  }
  // 廣場、球場等大範圍柔光：list = [{x,z,r}]
  function setSpots(list) {
    if (spots) { g.remove(spots); spGeo.dispose(); spots = null; }
    if (!list || !list.length) return;
    const pos = [], uv = [], idx = [];
    list.forEach((s, i) => { const k = i * 4; pos.push(s.x - s.r, 0.8, s.z - s.r, s.x + s.r, 0.8, s.z - s.r, s.x + s.r, 0.8, s.z + s.r, s.x - s.r, 0.8, s.z + s.r); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(k, k + 2, k + 1, k, k + 3, k + 2); });
    spGeo = new THREE.BufferGeometry(); spGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); spGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); spGeo.setIndex(idx);
    spots = new THREE.Mesh(spGeo, spMat); spots.frustumCulled = false; spots.renderOrder = 2; g.add(spots);
  }
  function update(v, fx, fz) {
    v = Math.max(0, Math.min(1, v || 0));
    bulb.color.copy(cOff).lerp(cOn, v); haloMat.opacity = 0.7 * v; sMat.opacity = 0.42 * v; spMat.opacity = 0.32 * v;
    moon.intensity = MOON * v;
    const vis = v > 0.01 && !indoor;                                   // 室內不顯示光暈／光帶／柔光
    halo.visible = vis; if (ribbon) ribbon.visible = vis; if (spots) spots.visible = vis;
    if (v < 0.01 || !pts.length) { lights.forEach(l => { l.intensity = 0; }); return; }
    const best = [];
    for (let i = 0; i < pts.length; i++) {
      const dx = pts[i].x - fx, dz = pts[i].z - fz, d = dx * dx + dz * dz;
      if (best.length < NL) { best.push({ i, d }); best.sort((a, b) => a.d - b.d); } else if (d < best[NL - 1].d) { best[NL - 1] = { i, d }; best.sort((a, b) => a.d - b.d); }
    }
    lights.forEach((l, k) => { const b = best[k]; if (!b) { l.intensity = 0; return; } l.position.set(pts[b.i].x, 34, pts[b.i].z); l.intensity = 38 * v; });
  }
  return {
    setPoints, setRoad, setSpots, setIndoor, update,
    destroy() {
      window.removeEventListener("hall-indoor", onIndoor);
      scene.remove(g); [post, arm, head, hg].forEach(x => x.dispose()); [dark, bulb, haloMat, sMat, spMat, radial, strip].forEach(x => x.dispose());
      [posts, arms, heads].forEach(m => m.dispose()); if (ribbon) ribbon.geometry.dispose(); if (spGeo) spGeo.dispose(); lights.forEach(l => l.dispose?.()); moon.dispose?.();
    }
  };
}
