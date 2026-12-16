/* ==========================================================
   TERRA: logika halaman (skrip klasik, jalan langsung dari file:///)
   Data lokal datang dari tag <script> di index.html:
     window.COUNTRIES_GEOJSON  batas negara
     window.TERRA_CONTENT      konten terverifikasi 6 negara + metadata foto
     window.TERRA_TEXTURES     tekstur bumi (Data URI)
   Isi file ini:
   1. Pengaturan   2. Fungsi bantu   3. Globe   4. Dossier hero
   5. Pencarian    6. Beranda        7. Negara  8. Dialog, rute, mulai
   ========================================================== */

/* ---------- 1. Pengaturan & state ---------- */
const WIKI = "https://id.wikipedia.org/wiki/";
const COMMONS = "https://commons.wikimedia.org/wiki/Special:FilePath/";
const CONTINENTS = {
  "Asia": { name: "Asia", roman: "I", view: [34, 95, 2.0] },
  "Europe": { name: "Eropa", roman: "II", view: [50, 15, 1.8] },
  "Africa": { name: "Afrika", roman: "III", view: [3, 20, 2.0] },
  "North America": { name: "Amerika Utara", roman: "IV", view: [45, -100, 2.1] },
  "South America": { name: "Amerika Selatan", roman: "V", view: [-15, -60, 2.0] },
  "Oceania": { name: "Oseania", roman: "VI", view: [-25, 140, 2.0] }
};
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const regionNames = new Intl.DisplayNames(["id"], { type: "region" });
const numberFormat = new Intl.NumberFormat("id-ID");
const content = window.TERRA_CONTENT;

const state = {
  countries: [], byId: {}, hoveredId: null, selectedId: null, continent: null,
  rotate: true,                 // pilihan pengguna: rotasi otomatis
  cameFromHome: false, homeScroll: 0, prevHash: location.hash, pendingFocus: null,
  scenes: {}, heroVisible: true, heroActive: true, homeAlt: 0
};
let globe = null;
let requestToken = 0;           // mencegah respons lama menimpa negara yang sedang dibuka
let previewToken = 0;           // sama, untuk pratinjau di hero
const attribution = new Map(Object.entries(content.images || {}));   // berkas -> {artist, license, licenseUrl}
const $ = (selector, root = document) => root.querySelector(selector);

/* ---------- 2. Fungsi bantu ---------- */

// Membuat elemen DOM. Teks selalu lewat textContent, jadi isi API tidak pernah dianggap HTML.
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "text") el.textContent = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    el.append(child.nodeType ? child : document.createTextNode(child));
  }
  return el;
}
const icon = (name, size = 18) => { const ns = "http://www.w3.org/2000/svg"; const svg = document.createElementNS(ns, "svg"); svg.setAttribute("width", size); svg.setAttribute("height", size); svg.setAttribute("aria-hidden", "true"); const use = document.createElementNS(ns, "use"); use.setAttribute("href", "#i-" + name); svg.append(use); return svg; };
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const normalizeText = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const countryName = (id) => state.byId[id]?.name || id;
const continentName = (key) => CONTINENTS[key]?.name || "Antarktika";
const shorten = (text, max) => {
  if (text.length <= max) return text;
  const cut = text.slice(0, max), end = cut.lastIndexOf(". ");
  return end > 60 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, "") + "…";
};
// Menghapus catatan lafal beraksara non-Latin dalam kurung agar ringkasan mudah dibaca
const cleanIntro = (t) => t.replace(/\s*\([^()]*[\u0600-\u06FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF][^()]*\)/g, "").replace(/\s+/g, " ").trim();
const formatCoords = ([lat, lng]) => `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? "U" : "S"}, ${Math.abs(lng).toFixed(2)}° ${lng >= 0 ? "T" : "B"}`;

// fetch JSON hanya untuk API jarak jauh (Wikipedia, Wikidata). Cache memori + sessionStorage; permintaan kembar digabung.
const requestCache = new Map();
function fetchJson(url) {
  if (requestCache.has(url)) return requestCache.get(url);
  const promise = (async () => {
    try { const stored = sessionStorage.getItem("terra:" + url); if (stored) return JSON.parse(stored); } catch (e) { /* abaikan */ }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);      // respons lambat dianggap gagal
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.json();
      try { sessionStorage.setItem("terra:" + url, JSON.stringify(data)); } catch (e) { /* penuh */ }
      return data;
    } finally { clearTimeout(timer); }
  })();
  requestCache.set(url, promise);
  promise.catch(() => requestCache.delete(url));
  return promise;
}
const apiUrl = (host, params) => `https://${host}/w/api.php?` + new URLSearchParams({ format: "json", origin: "*", ...params });

/* Foto: berkas lokal di assets/images dipakai dulu; bila tidak ada, ambil dari Wikimedia Commons. */
const commonsFile = (file, width) => COMMONS + encodeURIComponent(file) + (width ? "?width=" + width : "");
const commonsPage = (file) => "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(file.replace(/ /g, "_"));
const imageSource = (file, width) => content.images?.[file]?.local || commonsFile(file, width);

function photo(file, alt, { width = 960, eager = false } = {}) {
  const wrapper = h("div", { class: "ph" });
  const img = h("img", { alt, decoding: "async" });
  if (!eager) img.loading = "lazy";
  img.addEventListener("load", () => img.classList.add("loaded"));
  img.addEventListener("error", () => {
    if (!img.dataset.remote) { img.dataset.remote = "1"; img.src = commonsFile(file, width); }   // cadangan jarak jauh
    else { wrapper.classList.add("broken"); img.remove(); }
  });
  img.src = imageSource(file, width);
  wrapper.append(img);
  if (img.complete && img.naturalWidth) img.classList.add("loaded");
  return wrapper;
}

// Keterangan foto bergaya dokumenter: pencipta + lisensi. Data lokal tampil langsung; sisanya diisi dari Commons.
function credit(file) {
  const el = h("p", { class: "credit", "data-file": file }, "Foto: ", h("a", { href: commonsPage(file), target: "_blank", rel: "noopener", text: "Wikimedia Commons" }));
  paintCredit(el);
  return el;
}
function paintCredit(el) {
  const info = attribution.get(el.dataset.file);
  if (!info || !info.license) return;
  el.replaceChildren("Foto: ", info.artist || "pencipta tidak tercatat", ", ",
    info.licenseUrl ? h("a", { href: info.licenseUrl, target: "_blank", rel: "noopener", text: info.license }) : info.license,
    " · ", h("a", { href: commonsPage(el.dataset.file), target: "_blank", rel: "noopener", text: "Commons" }));
}
const fillCredits = (root = document) => root.querySelectorAll(".credit[data-file]").forEach(paintCredit);

async function loadAttribution(files) {
  const missing = [...new Set(files)].filter((f) => !attribution.get(f)?.license);
  for (let i = 0; i < missing.length; i += 40) {
    const batch = missing.slice(i, i + 40);
    try {
      const data = await fetchJson(apiUrl("commons.wikimedia.org", {
        action: "query", prop: "imageinfo", iiprop: "extmetadata", iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl",
        titles: batch.map((f) => "File:" + f).join("|")
      }));
      const fromTitle = {};
      for (const f of batch) fromTitle["File:" + f.replace(/_/g, " ")] = f;
      for (const n of data.query.normalized || []) if (fromTitle[n.from]) fromTitle[n.to] = fromTitle[n.from];
      for (const page of Object.values(data.query.pages)) {
        const meta = page.imageinfo?.[0]?.extmetadata, file = fromTitle[page.title];
        if (!meta || !file) continue;
        const artist = new DOMParser().parseFromString(meta.Artist?.value || "", "text/html").body.textContent.trim().slice(0, 90);
        attribution.set(file, { artist, license: meta.LicenseShortName?.value || "lisensi: lihat Commons", licenseUrl: meta.LicenseUrl?.value || "" });
      }
    } catch (e) { /* keterangan dasar tetap tampil */ }
  }
  fillCredits();
}

// Animasi muncul saat di-scroll
const revealObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add("in"); revealObserver.unobserve(entry.target); }
}, { threshold: 0.1, rootMargin: "0px 0px -5% 0px" });
const observeReveals = (root = document) => root.querySelectorAll(".reveal:not(.in)").forEach((el) => revealObserver.observe(el));


/* ---------- 3. Atmosfer: derau prosedural untuk awan dan debu angkasa ---------- */
// Derau nilai yang bisa diulang (tileable) digambar ke canvas. Tanpa gambar luar, ringan, dan aman di file:///.
function noiseCanvas(w, h, { seed = 1, cells = 3, octaves = 5, gain = 0.52, low = 0.45, high = 0.85, rgb = [255, 255, 255], maxAlpha = 1 }) {
  let s = seed;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const lattices = [];
  for (let o = 0; o < octaves; o++) { const n = cells * 2 ** o, g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = random(); lattices.push({ n, g }); }
  let norm = 0, amp = 1;
  for (let o = 0; o < octaves; o++) { norm += amp; amp *= gain; }
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d"), image = ctx.createImageData(w, h), data = image.data;
  const smooth = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0, a = 1;
      for (const { n, g } of lattices) {
        const fx = (x / w) * n, fy = (y / h) * n, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = smooth(fx - x0), ty = smooth(fy - y0);
        const x1 = (x0 + 1) % n, y1 = (y0 + 1) % n, xa = x0 % n, ya = y0 % n;
        const top = g[ya * n + xa] * (1 - tx) + g[ya * n + x1] * tx, bottom = g[y1 * n + xa] * (1 - tx) + g[y1 * n + x1] * tx;
        v += (top * (1 - ty) + bottom * ty) * a; a *= gain;
      }
      const t = Math.min(1, Math.max(0, (v / norm - low) / (high - low))), i = (y * w + x) * 4;
      data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = Math.round(smooth(t) * 255 * maxAlpha);
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// Dua lapis debu angkasa (dingin dan hangat) yang melayang pelan di belakang globe
function buildSpaceDust() {
  const cool = noiseCanvas(384, 384, { seed: 11, cells: 2, octaves: 5, low: 0.42, high: 0.8, rgb: [118, 150, 192], maxAlpha: 0.55 });
  const warm = noiseCanvas(384, 384, { seed: 29, cells: 3, octaves: 4, low: 0.5, high: 0.85, rgb: [196, 160, 108], maxAlpha: 0.4 });
  $("#dust1").style.backgroundImage = `url(${cool.toDataURL()})`;
  $("#dust2").style.backgroundImage = `url(${warm.toDataURL()})`;
}

// Bintang kecil dan jarang (acak yang selalu sama)
function drawSky() {
  const canvas = $("#sky"), box = canvas.parentElement;
  const w = canvas.width = box.clientWidth, hgt = canvas.height = box.clientHeight;
  const ctx = canvas.getContext("2d");
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < Math.round(w * hgt / 5600); i++) {
    ctx.globalAlpha = 0.15 + random() * 0.6;
    ctx.fillStyle = random() > 0.85 ? "#e7d3a8" : "#f1ede3";
    ctx.beginPath(); ctx.arc(random() * w, random() * hgt, 0.3 + random() * 0.9, 0, 7); ctx.fill();
  }
}

// Paralaks halus mengikuti pointer; berhenti sendiri saat posisi sudah sampai
function initParallax() {
  const hero = $("#jelajahi");
  if (reduceMotion || !window.matchMedia("(pointer: fine)").matches) return;
  let tx = 0, ty = 0, x = 0, y = 0, running = false;
  const step = () => {
    x += (tx - x) * 0.06; y += (ty - y) * 0.06;
    hero.style.setProperty("--mx", x.toFixed(3)); hero.style.setProperty("--my", y.toFixed(3));
    if (Math.abs(tx - x) + Math.abs(ty - y) > 0.002 && !hero.classList.contains("is-paused")) requestAnimationFrame(step); else running = false;
  };
  hero.addEventListener("pointermove", (e) => {
    const r = hero.getBoundingClientRect();
    tx = ((e.clientX - r.left) / r.width - 0.5) * 2; ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    if (!running) { running = true; requestAnimationFrame(step); }
  });
}

/* ---------- 4. Globe ---------- */
function webglAvailable() {
  try { const canvas = document.createElement("canvas"); return !!(canvas.getContext("webgl2") || canvas.getContext("webgl")); }
  catch (e) { return false; }
}
const altitudeFor = (country) => Math.min(2.0, 1.0 + Math.sqrt(country.size) / 60);
const homeAltitude = () => state.homeAlt || 2.3;
const flyTo = (lat, lng, altitude, ms = 1300) => globe && globe.pointOfView({ lat, lng, altitude }, reduceMotion ? 0 : ms);

// Lapisan awan 3D: bola kedua sedikit lebih besar dari bumi, tekstur dari derau, berputar lebih lambat dari bumi.
// Tidak ikut deteksi negara (raycast dimatikan). Bila gagal, hero tetap memakai kabut CSS.
function addClouds() {
  try {
    let earth = null;
    globe.scene().traverse((o) => { if (!earth && o.isMesh && o.geometry && o.geometry.type === "SphereGeometry" && o.material && o.material.map) earth = o; });
    if (!earth) return;
    const sheet = noiseCanvas(1024, 512, { seed: 5, cells: 3, octaves: 6, gain: 0.55, low: 0.53, high: 0.82, maxAlpha: 0.9 });
    // Pudarkan di dekat kutub supaya awan tidak menyempit menjadi titik (distorsi proyeksi equirectangular)
    const mask = sheet.getContext("2d"), fade = mask.createLinearGradient(0, 0, 0, sheet.height);
    for (const [at, alpha] of [[0, 0], [0.16, 1], [0.84, 1], [1, 0]]) fade.addColorStop(at, "rgba(0,0,0," + alpha + ")");
    mask.globalCompositeOperation = "destination-in"; mask.fillStyle = fade; mask.fillRect(0, 0, sheet.width, sheet.height);
    const texture = new earth.material.map.constructor(sheet);
    texture.needsUpdate = true;
    const material = new earth.material.constructor({ map: texture, transparent: true, opacity: 0.42, depthWrite: false });
    const clouds = new earth.constructor(new earth.geometry.constructor(globe.getGlobeRadius() * 1.014, 72, 72), material);
    clouds.raycast = () => {};
    globe.scene().add(clouds);
    let last = performance.now();
    const turn = (now) => {
      if (state.heroActive && !reduceMotion) clouds.rotation.y += (now - last) * 0.0000055;
      last = now; requestAnimationFrame(turn);
    };
    requestAnimationFrame(turn);
    state.clouds = clouds;
  } catch (e) { console.warn("Lapisan awan dilewati:", e); }
}

// Hero aktif hanya bila terlihat dan tab dibuka: jeda globe, awan, dan animasi latar
function setHeroActive() {
  const active = state.heroVisible && !document.hidden && !$("#view-home").hidden;
  state.heroActive = active;
  $("#jelajahi").classList.toggle("is-paused", !active);
  if (globe) active ? globe.resumeAnimation() : globe.pauseAnimation();
}

function initGlobe(features) {
  const status = $("#globe-status");
  if (typeof Globe !== "function" || !webglAvailable()) {
    status.textContent = "Globe 3D tidak tersedia di perangkat ini. Indeks benua dan pencarian tetap berfungsi penuh.";
    status.style.pointerEvents = "none";
    return;
  }
  const featuredIds = new Set(content.featuredOrder);
  const stage = $("#globe-stage");
  let interacting = false, resumeTimer = 0, readoutPending = false;

  const capColor = (f) => f.properties.id === state.selectedId ? "rgba(189,164,119,.55)"
    : f.properties.id === state.hoveredId ? "rgba(189,164,119,.35)"
    : featuredIds.has(f.properties.id) ? "rgba(189,164,119,.17)" : "rgba(255,255,255,.012)";
  const altitude = (f) => f.properties.id === state.selectedId ? 0.05 : f.properties.id === state.hoveredId ? 0.025 : 0.006;
  const refresh = () => globe.polygonCapColor(capColor).polygonAltitude(altitude);
  const spin = () => { controls.autoRotate = state.rotate && !state.selectedId && !interacting && !reduceMotion; };

  globe = Globe()($("#globe"))
    .width(stage.clientWidth || 700).height(stage.clientHeight || 700)
    .globeImageUrl(window.TERRA_TEXTURES.earth)        // Data URI: aman untuk WebGL di file:///
    .bumpImageUrl(window.TERRA_TEXTURES.bump)
    .backgroundColor("rgba(0,0,0,0)")
    .showAtmosphere(true).atmosphereColor("#6f9fe6").atmosphereAltitude(0.2)
    .polygonsData(features)
    .polygonCapColor(capColor).polygonAltitude(altitude)
    .polygonSideColor(() => "rgba(189,164,119,.22)")
    .polygonStrokeColor(() => "rgba(241,237,227,.26)")
    .polygonsTransitionDuration(200)
    .polygonLabel((f) => `<div class="globe-tip">${escapeHtml(countryName(f.properties.id))}<small>${escapeHtml(continentName(f.properties.continent))}</small></div>`)
    .onPolygonHover((f) => {
      state.hoveredId = f ? f.properties.id : null;
      $("#globe canvas").style.cursor = f ? "pointer" : "grab";
      controls.autoRotate = state.rotate && !f && !state.selectedId && !interacting && !reduceMotion;
      refresh();
    })
    .onPolygonClick((f) => focusCountry(f.properties.id))
    .ringsData([]).ringColor(() => (t) => `rgba(189,164,119,${1 - t})`).ringMaxRadius(3).ringPropagationSpeed(2).ringRepeatPeriod(1400)
    .onGlobeReady(() => { status.classList.add("done"); setTimeout(addClouds, 50); });

  // Pencahayaan: cahaya terarah dari kiri atas, sisi gelap bumi tersisa sedikit (efek terminator)
  globe.scene().traverse((o) => {
    if (o.isAmbientLight) o.intensity *= 0.5;
    if (o.isDirectionalLight) { o.position.set(-1.2, 0.8, 0.9); o.intensity *= 1.3; }
  });

  const controls = globe.controls();
  controls.enableDamping = true; controls.minDistance = 125; controls.maxDistance = 700; controls.zoomSpeed = 0.7; controls.autoRotateSpeed = 0.4;
  spin();
  controls.addEventListener("start", () => { interacting = true; controls.autoRotate = false; clearTimeout(resumeTimer); });
  controls.addEventListener("end", () => { interacting = false; clearTimeout(resumeTimer); resumeTimer = setTimeout(spin, 4500); });
  controls.addEventListener("change", () => {
    if (readoutPending) return;
    readoutPending = true;
    requestAnimationFrame(() => {
      readoutPending = false;
      const { lat, lng, altitude } = globe.pointOfView();
      $("#readout").textContent = `${Math.abs(lat).toFixed(1).padStart(4, "0")}° ${lat >= 0 ? "U" : "S"}   ${Math.abs(lng).toFixed(1).padStart(5, "0")}° ${lng >= 0 ? "T" : "B"}   ALT ${altitude.toFixed(2)}`;
    });
  });

  // Bumi di tengah ruang bebas antara judul dan dock. Kamera digeser lewat view offset agar pusatnya pas,
  // ketinggian kamera dihitung dari ruang yang tersedia supaya bumi selalu utuh terlihat.
  const fitGlobe = () => {
    const hero = $("#jelajahi"), W = hero.clientWidth, H = hero.clientHeight;
    if (!W || !H) return;
    const box = hero.getBoundingClientRect();
    const top = $("#hero-titlebox").getBoundingClientRect().bottom - box.top + 6;
    const bottom = $("#hero-dock").getBoundingClientRect().top - box.top - 4;
    const free = Math.max(160, bottom - top);
    const diameter = Math.min(free * 0.97, W * 0.9);
    const centerY = top + free / 2;
    globe.width(W).height(H);
    globe.camera().setViewOffset(W, H, 0, -(centerY - H / 2), W, H);
    const tanHalf = Math.tan((globe.camera().fov * Math.PI) / 360);
    const t = (diameter / H) * tanHalf, sinTheta = t / Math.sqrt(1 + t * t);
    state.homeAlt = 1 / sinTheta - 1;
    hero.style.setProperty("--gy", centerY + "px");
    if (!state.selectedId && !state.continent) globe.pointOfView({ altitude: state.homeAlt });
  };
  new ResizeObserver(() => { fitGlobe(); drawSky(); }).observe($("#jelajahi"));
  globe.pointOfView({ lat: 14, lng: 100, altitude: 2.3 });
  fitGlobe();
  new IntersectionObserver(([entry]) => { state.heroVisible = entry.isIntersecting; setHeroActive(); }, { threshold: 0.05 }).observe($("#jelajahi"));
  document.addEventListener("visibilitychange", setHeroActive);
  setTimeout(() => { if (!status.classList.contains("done")) status.textContent = "Globe belum selesai dimuat. Indeks benua dan pencarian tetap bisa dipakai."; }, 15000);

  Object.assign(state, { refreshGlobe: refresh, spinGlobe: spin, fitGlobe });

  // Toolbar di bawah bumi
  const zoom = (factor) => { const pov = globe.pointOfView(); globe.pointOfView({ altitude: Math.min(5, Math.max(0.4, pov.altitude * factor)) }, reduceMotion ? 0 : 500); };
  $("#zoom-in").addEventListener("click", () => zoom(0.78));
  $("#zoom-out").addEventListener("click", () => zoom(1.28));
  $("#globe-reset").addEventListener("click", resetGlobe);
  $("#rotate-toggle").addEventListener("click", () => {
    state.rotate = !state.rotate;
    const button = $("#rotate-toggle");
    button.setAttribute("aria-pressed", state.rotate);
    button.setAttribute("aria-label", state.rotate ? "Jeda rotasi otomatis" : "Nyalakan rotasi otomatis");
    button.replaceChildren(icon(state.rotate ? "pause" : "rotate", 20));
    spin();
  });
  const fsButton = $("#fullscreen-toggle");
  if (!document.documentElement.requestFullscreen) fsButton.hidden = true;
  fsButton.addEventListener("click", () => { if (document.fullscreenElement) document.exitFullscreen(); else $("#jelajahi").requestFullscreen().catch(() => {}); });
  document.addEventListener("fullscreenchange", () => {
    const on = !!document.fullscreenElement;
    fsButton.setAttribute("aria-pressed", on); fsButton.setAttribute("aria-label", on ? "Keluar layar penuh" : "Layar penuh");
    fsButton.replaceChildren(icon(on ? "collapse" : "expand", 20));
  });
}

function resetGlobe() {
  state.selectedId = null; state.hoveredId = null; state.continent = null;
  if (state.refreshGlobe) { state.refreshGlobe(); state.spinGlobe(); globe.ringsData([]); }
  flyTo(14, 100, homeAltitude());
  showDossier("idle");
  paintContinentIndex();
}

/* ---------- 5. Panel di bawah globe: daftar benua dan pratinjau negara ---------- */
function showDossier(view) {
  $("#dossier").hidden = view === "idle";
}

function buildContinentIndex() {
  const nav = $("#continent-index");
  for (const [key, info] of Object.entries(CONTINENTS)) {
    nav.append(h("button", { type: "button", "data-key": key, "aria-pressed": "false", onclick: () => selectContinent(key) }, h("b", { text: info.roman }), info.name));
  }
}
function paintContinentIndex() {
  for (const button of $("#continent-index").children) button.setAttribute("aria-pressed", button.dataset.key === state.continent);
}

// Memilih benua: kamera menuju wilayahnya, panel menampilkan daftar negara
function selectContinent(key) {
  if (state.continent === key) { resetGlobe(); return; }
  state.continent = key; state.selectedId = null;
  paintContinentIndex();
  const list = state.countries.filter((c) => c.continent === key);
  $("#dossier-body").replaceChildren(
    h("div", { class: "dz-head" }, h("h2", { text: CONTINENTS[key].name }), h("p", { class: "source", text: list.length + " negara" }),
      h("button", { type: "button", class: "link-button", onclick: resetGlobe, text: "Tutup" })),
    h("ul", { class: "dz-list" }, list.map((c) => h("li", {}, h("button", { type: "button", text: c.name, onclick: () => focusCountry(c.id) })))));
  showDossier("continent");
  if (globe) { state.refreshGlobe(); globe.controls().autoRotate = false; globe.ringsData([]); const [lat, lng] = CONTINENTS[key].view; flyTo(lat, lng, Math.min(state.homeAlt || 2.3, 2.3) * 0.92); }
  scrollToHero();
}

function scrollToHero() {
  const hero = $("#jelajahi");
  if (hero.getBoundingClientRect().top < -80 || hero.getBoundingClientRect().bottom < window.innerHeight * 0.5) hero.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
}

// Memilih negara di globe/pencarian/daftar: sorot, kamera menuju negara, tampilkan pratinjau
function focusCountry(id) {
  const country = state.byId[id];
  if (!country) return;
  if (!$("#view-country").hidden) { state.pendingFocus = id; location.hash = "#jelajahi"; return; }   // dari tampilan negara: kembali ke globe dulu
  state.selectedId = id; state.continent = country.continent;
  paintContinentIndex(); closeMenu();
  if (globe) { state.refreshGlobe(); globe.controls().autoRotate = false; globe.ringsData([]); flyTo(country.lat, country.lng, Math.max(altitudeFor(country), (state.homeAlt || 2.3) * 0.9), 1200); }
  renderPreview(id);
  scrollToHero();
}

function renderPreview(id) {
  const country = state.byId[id], local = content.countries[id] || {};
  const token = ++previewToken, stale = () => token !== previewToken;
  const flagSlot = h("span"), photoSlot = h("div", { class: "dz-photo" });
  const capital = h("p", { class: "dz-capital" }), intro = h("p", { class: "dz-intro", text: "Memuat ringkasan…" });
  const source = h("p", { class: "dz-source" });
  $("#dossier-body").replaceChildren(h("div", { class: "dz-country" },
    photoSlot,
    h("div", { class: "dz-text" },
      h("p", { class: "dz-meta" }, flagSlot, continentName(country.continent)),
      h("h2", { class: "dz-name", text: country.name }), capital, intro, source),
    h("div", { class: "dz-actions" },
      h("a", { class: "btn primary", href: "#/negara/" + id }, "Buka Catatan Lengkap", icon("arrow")),
      h("button", { type: "button", class: "link-button", onclick: closePreview, text: "Tutup" }))));
  showDossier("country");

  const setPhoto = (file, alt) => { photoSlot.replaceChildren(photo(file, alt, { width: 960, eager: true }), credit(file)); loadAttribution([file]); };
  if (local.hero) setPhoto(local.hero.file, local.hero.alt);
  if (local.facts) capital.textContent = "Ibu kota: " + local.facts.capital;
  intro.textContent = local.blurb || intro.textContent;

  fetchFacts(country).then((facts) => {
    if (stale() || !facts) return;
    if (facts.capitals.length) capital.textContent = "Ibu kota: " + facts.capitals.join(", ");
    if (facts.flagFile) flagSlot.replaceWith(h("img", { class: "flag", src: commonsFile(facts.flagFile, 120), alt: "Bendera " + country.name, width: 26 }));
    return fetchIntro(facts, local);
  }).then((result) => {
    if (stale() || !result) return;
    intro.textContent = cleanIntro(result.text);
    source.replaceChildren("Sumber: ", h("a", { href: result.url, target: "_blank", rel: "noopener", text: result.lang === "id" ? "Wikipedia Indonesia" : "Wikipedia (Inggris)" }));
  }).catch(() => { if (!stale() && !local.blurb) intro.textContent = "Ringkasan tidak dapat dimuat. Buka catatan lengkap untuk mencoba lagi."; });

  if (!local.hero) fetchLandmarks(country, local).then((items) => { if (!stale() && items[0]) setPhoto(items[0].file, items[0].alt); }).catch(() => {});
}
function closePreview() {
  state.selectedId = null; previewToken++;
  if (state.refreshGlobe) { state.refreshGlobe(); state.spinGlobe(); }
  if (state.continent) { const key = state.continent; state.continent = null; selectContinent(key); }   // kembali ke daftar benua
  else showDossier("idle");
}

// Ringkasan pendek (intro) artikel untuk pratinjau
async function fetchIntro(facts, local) {
  const candidates = [];
  const idTitle = facts?.wikiTitleId || local.wikiTitle;
  if (idTitle) candidates.push({ lang: "id", title: idTitle });
  if (facts?.wikiTitleEn) candidates.push({ lang: "en", title: facts.wikiTitleEn });
  for (const { lang, title } of candidates) {
    const data = await fetchJson(apiUrl(lang + ".wikipedia.org", { action: "query", prop: "extracts|info", exintro: 1, explaintext: 1, exsentences: 3, redirects: 1, inprop: "url", titles: title }));
    const page = Object.values(data.query.pages)[0];
    if (page && page.extract) return { lang, text: page.extract.replace(/\s+/g, " ").trim(), url: page.fullurl };
  }
  return null;
}

/* ---------- 6. Pencarian negara ---------- */
function initSearch() {
  const input = $("#country-search"), box = $("#search-results");
  let matches = [], active = -1;
  const close = () => { box.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); active = -1; };
  const paint = () => {
    box.replaceChildren();
    if (!matches.length) box.append(h("li", { class: "empty", role: "option", text: "Negara tidak ditemukan" }));
    matches.forEach((c, i) => box.append(h("li", {
      role: "option", id: "opt-" + i, "aria-selected": i === active,
      onmousedown: (e) => { e.preventDefault(); choose(c); }          // mousedown agar terpilih sebelum input kehilangan fokus
    }, h("span", { text: c.name }), h("small", { text: continentName(c.continent) }))));
    box.hidden = false; input.setAttribute("aria-expanded", "true");
    if (active >= 0) input.setAttribute("aria-activedescendant", "opt-" + active);
  };
  const choose = (country) => { input.value = ""; close(); input.blur(); focusCountry(country.id); };

  input.addEventListener("input", () => {
    const q = normalizeText(input.value.trim());
    if (!q) return close();
    const scored = [];
    for (const c of state.countries) {
      if (c.search.some((term) => term.startsWith(q))) scored.push([0, c]);
      else if (c.search.some((term) => term.includes(q))) scored.push([1, c]);
    }
    matches = scored.sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name, "id")).slice(0, 8).map((x) => x[1]);
    active = matches.length ? 0 : -1; paint();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { close(); return; }
    if (box.hidden || !matches.length) return;
    if (event.key === "ArrowDown") { active = (active + 1) % matches.length; paint(); event.preventDefault(); }
    else if (event.key === "ArrowUp") { active = (active - 1 + matches.length) % matches.length; paint(); event.preventDefault(); }
    else if (event.key === "Enter") { choose(matches[Math.max(active, 0)]); event.preventDefault(); }
  });
  input.addEventListener("blur", close);
}
function focusSearch() {
  if (window.innerWidth <= 900) { $("#site-nav").classList.add("open"); $("#menu-toggle").setAttribute("aria-expanded", "true"); }
  $("#country-search").focus();
}


/* ---------- 7. Pameran sinematik (peradaban dan landmark) ---------- */
// Komposisi tiap adegan ditentukan manual menurut foto: sisi teks (left/right) dan titik fokus gambar.
const CIV_SCENES = [
  { iso: "IDN", title: "Peradaban Nusantara", cat: "Asia Tenggara", side: "right", pos: "28% 58%", posM: "46% 60%" },
  { iso: "EGY", title: "Mesir Kuno", cat: "Afrika Utara", side: "left", pos: "62% 72%", posM: "75% 70%" },
  { iso: "JPN", title: "Peradaban Jepang", cat: "Asia Timur", side: "left", pos: "78% 40%", posM: "88% 40%" },
  { iso: "GRC", title: "Yunani Kuno", cat: "Eropa Selatan", side: "right", pos: "22% 35%", posM: "24% 40%" },
  { iso: "ITA", title: "Romawi", cat: "Eropa Selatan", side: "right", pos: "14% 30%", posM: "18% 35%" },
  { iso: "CHN", title: "Peradaban Tiongkok", cat: "Asia Timur", side: "right", pos: "30% 60%", posM: "34% 60%" }
];
// Landmark: kunci "iso:indeks" mengacu ke content.countries
const LM_ART = {
  "IDN:0": { side: "right", pos: "30% 40%", posM: "42% 45%" }, "EGY:0": { side: "left", pos: "55% 55%", posM: "50% 55%" }, "CHN:0": { side: "right", pos: "30% 55%", posM: "28% 55%" },
  "ITA:0": { side: "right", pos: "12% 40%", posM: "12% 40%" }, "IND:0": { side: "left", pos: "62% 55%", posM: "50% 55%" }, "KHM:0": { side: "left", pos: "58% 40%", posM: "50% 40%" }, "POL:0": { side: "left", pos: "60% 62%", posM: "56% 62%" }
};

// Membangun satu pameran. items: [{file, alt, cat, title, era, text, side, pos, actions}]
function buildScenes(root, { number, label, items, autoMs = 8000 }) {
  const count = items.length, pad = (n) => String(n).padStart(2, "0");
  let index = -1, timer = 0, playing = !reduceMotion, inView = false;

  const scenes = items.map((item, i) => h("article", { class: "scene", "data-side": item.side, "data-top": item.top ? "1" : null, style: "--pos:" + item.pos + ";--pos-m:" + (item.posM || item.pos), role: "group", "aria-roledescription": "slide", "aria-label": `${i + 1} dari ${count}: ${item.title}` },
    h("div", { class: "scene-media" }, photo(item.file, item.alt, { width: 1920, eager: i === 0 })),
    h("div", { class: "scene-shade" }),
    h("div", { class: "scene-copy" },
      h("span", { class: "scene-num", "aria-hidden": "true", text: pad(i + 1) }),
      h("p", { class: "scene-cat", text: item.cat }),
      h("h3", { class: "scene-title", text: item.title }),
      item.era ? h("p", { class: "scene-era", text: item.era }) : null,
      h("p", { class: "scene-text", text: item.text }),
      h("div", { class: "scene-actions" }, item.actions),
      credit(item.file))));

  const list = h("div", { class: "scene-list", tabindex: "0", "aria-live": "off", "aria-label": label + ". Gunakan panah kiri dan kanan untuk berpindah." }, scenes);
  const segs = items.map((item, i) => h("button", { type: "button", class: "seg", "aria-label": "Ke slide " + (i + 1) + ": " + item.title, onclick: () => go(i) }, h("i")));
  const thumbs = items.map((item, i) => h("button", { type: "button", class: "thumb", "aria-label": item.title, onclick: () => go(i) },
    h("img", { src: imageSource(item.file, 480), alt: "", loading: "lazy", decoding: "async" })));
  const counter = h("p", { class: "scenes-count", "aria-hidden": "true" });
  const playButton = h("button", { type: "button", class: "icon-button", onclick: () => { playing = !playing; paintPlay(); refreshAuto(); } });
  const paintPlay = () => { playButton.setAttribute("aria-pressed", String(playing)); playButton.setAttribute("aria-label", playing ? "Jeda slideshow otomatis" : "Putar slideshow otomatis"); playButton.replaceChildren(icon(playing ? "pause" : "play", 20)); };
  const prevButton = h("button", { type: "button", class: "icon-button", "aria-label": "Slide sebelumnya", onclick: () => go(index - 1) }, icon("left", 20));
  const nextButton = h("button", { type: "button", class: "icon-button", "aria-label": "Slide berikutnya", onclick: () => go(index + 1) }, icon("arrow", 20));

  root.replaceChildren(
    h("div", { class: "scenes-head" },
      h("h2", {}, h("span", { text: number }), label),
      h("span", { class: "scene-hint" }, "Panah kiri dan kanan, atau geser")),
    list,
    h("div", { class: "scenes-bar" }, counter, h("div", { class: "scenes-progress" }, segs),
      h("div", { class: "scenes-tools" }, h("div", { class: "thumbs" }, thumbs), h("div", { class: "scenes-arrows" }, playButton, prevButton, nextButton))));
  root.style.setProperty("--dur", autoMs + "ms");
  paintPlay();

  function refreshAuto() {
    clearTimeout(timer);
    root.classList.remove("auto");
    if (playing && inView && !document.hidden) { void root.offsetWidth; root.classList.add("auto"); timer = setTimeout(() => go(index + 1), autoMs); }
  }
  function go(n) {
    n = (n + count) % count;
    if (n === index) return;
    if (index >= 0) { scenes[index].classList.remove("on"); scenes[index].setAttribute("aria-hidden", "true"); }
    index = n;
    scenes[n].classList.add("on"); scenes[n].removeAttribute("aria-hidden");
    segs.forEach((s, i) => s.classList.toggle("on", i === n));
    thumbs.forEach((t, i) => { t.classList.toggle("on", i === n); t.toggleAttribute("aria-current", i === n); });
    counter.replaceChildren(pad(n + 1), h("small", { text: "/ " + pad(count) }));
    for (const j of [n + 1, n - 1]) scenes[(j + count) % count].querySelector("img")?.setAttribute("loading", "eager");   // siapkan tetangga
    refreshAuto();
  }
  root.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") { go(index + 1); e.preventDefault(); }
    else if (e.key === "ArrowLeft") { go(index - 1); e.preventDefault(); }
  });
  // Geser di layar sentuh atau drag mouse
  let startX = 0, startY = 0;
  list.addEventListener("pointerdown", (e) => { startX = e.clientX; startY = e.clientY; });
  list.addEventListener("pointerup", (e) => {
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(index + (dx < 0 ? 1 : -1));
  });
  new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; refreshAuto(); }, { threshold: 0.5 }).observe(root);
  document.addEventListener("visibilitychange", refreshAuto);
  go(0);
  return { go, count, get index() { return index; } };
}

function buildCivilizations() {
  const items = CIV_SCENES.map((scene) => {
    const data = content.countries[scene.iso];
    return { ...scene, file: data.hero.file, alt: data.hero.alt, era: data.era, text: data.blurb,
      actions: [h("a", { class: "btn primary", href: "#/negara/" + scene.iso }, "Jelajahi Peradaban", icon("arrow"))] };
  });
  state.scenes.civ = buildScenes($("#peradaban"), { number: "02", label: "Jejak Peradaban", items, autoMs: 8000 });
}

function buildLandmarks() {
  const items = content.homeLandmarks.map((ref) => {
    const item = content.countries[ref.iso]?.landmarks?.[ref.index];
    if (!item) return null;
    const art = LM_ART[ref.iso + ":" + ref.index] || { side: "left", pos: "50% 50%" };
    return { ...art, file: item.file, alt: item.alt, cat: countryName(ref.iso) + (item.place ? "  ·  " + item.place : ""), title: item.name,
      era: item.period, text: item.text,
      actions: [h("button", { type: "button", class: "btn primary", onclick: () => openLandmark(item, ref.iso) }, "Baca Landmark", icon("arrow")),
        item.coords ? h("button", { type: "button", class: "link-button", onclick: () => showOnGlobe(item), text: "Lihat di globe" }) : null] };
  }).filter(Boolean);
  state.scenes.lm = buildScenes($("#landmark"), { number: "03", label: "Landmark Bersejarah", items, autoMs: 9000 });
}

// Linimasa vertikal: peristiwa dirujuk dari linimasa negara (iso + indeks) agar tidak ada teks ganda
function buildTimeline() {
  const list = $("#tl-list");
  for (const ref of content.homeTimeline) {
    const country = content.countries[ref.iso], event = country.timeline[ref.i];
    list.append(h("li", { class: "tl-row" },
      h("div", { class: "tl-when" }, h("p", { class: "tl-year", text: event.year }), h("p", { class: "tl-where", text: countryName(ref.iso) })),
      h("div", { class: "tl-body" },
        ref.file ? [photo(ref.file, ref.alt, { width: 960 }), credit(ref.file)] : null,
        h("p", { class: "tl-text", text: event.text }),
        h("div", { class: "tl-links" },
          h("a", { class: "link-button", href: WIKI + country.historyTitle, target: "_blank", rel: "noopener", text: "Sumber" }),
          h("a", { class: "link-button", href: "#/negara/" + ref.iso, text: "Buka " + countryName(ref.iso) })))));
  }
  const io = new IntersectionObserver((entries) => { for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }, { threshold: 0.2 });
  [...list.children].forEach((row) => io.observe(row));
}

// Direktori bergaya indeks atlas: kelompok huruf, bendera, penyaring pencarian dan benua
function buildDirectory() {
  const groups = $("#dir-groups"), chips = $("#dir-chips");
  const letters = {};
  for (const c of state.countries) (letters[c.name.charAt(0).toUpperCase()] ||= []).push(c);
  for (const letter of Object.keys(letters).sort((a, b) => a.localeCompare(b, "id"))) {
    groups.append(h("section", { class: "dir-letter" },
      h("h3", { text: letter }),
      h("ul", {}, letters[letter].map((c) => h("li", { "data-search": c.search.join(" "), "data-continent": c.continent },
        h("button", { type: "button", onclick: () => focusCountry(c.id) },
          /^[A-Za-z]{2}$/.test(c.iso2) ? h("img", { class: "flag-sm", src: "https://flagcdn.com/w40/" + c.iso2.toLowerCase() + ".png", alt: "", loading: "lazy", width: 24, height: 17, onerror: (e) => { e.target.style.visibility = "hidden"; } }) : h("span", { class: "flag-sm" }),
          c.name, h("small", { text: CONTINENTS[c.continent]?.name || "" })))))));
  }
  let continent = "";
  const input = $("#dir-search"), count = $("#dir-count");
  const update = () => {
    const q = normalizeText(input.value.trim());
    let shown = 0;
    for (const li of groups.querySelectorAll("li")) { const hit = (!q || li.dataset.search.includes(q)) && (!continent || li.dataset.continent === continent); li.hidden = !hit; if (hit) shown++; }
    for (const group of groups.children) group.hidden = ![...group.querySelectorAll("li")].some((li) => !li.hidden);
    count.textContent = q || continent ? shown + " negara cocok" : shown + " negara";
  };
  const options = [["", "Semua"], ...Object.entries(CONTINENTS).map(([key, info]) => [key, info.name])];
  for (const [key, name] of options) chips.append(h("button", { type: "button", "aria-pressed": String(key === ""), text: name, onclick: (e) => {
    continent = key; for (const b of chips.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); update();
  } }));
  input.addEventListener("input", update); update();
}

// Daftar kredit foto di footer, dari metadata yang sudah tersimpan lokal
function buildCredits() {
  const ul = $("#credit-list");
  for (const [file, info] of Object.entries(content.images)) {
    ul.append(h("li", {}, file.replace(/\.[^.]+$/, "") + (info.artist ? ", " + info.artist : "") + (info.license ? ", " + info.license : "")));
  }
  $("#to-top").addEventListener("click", () => window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" }));
}

/* ---------- 7. Tampilan negara ---------- */
function section(id, number, label, title, alt) {
  const body = h("div", { class: "section-body" });
  const head = h("div", { class: "section-head" }, h("p", { class: "label" }, h("span", { text: number }), " / " + label), h("h2", { text: title }));
  return { id, label, body, el: h("section", { class: "country-section reveal" + (alt ? " alt" : ""), id }, h("div", { class: "split" }, head, body)) };
}
const loadingLines = () => h("div", { class: "loading-lines", "aria-label": "Memuat" }, ["w100", "w92", "w96", "w70"].map((w) => h("div", { class: "skeleton " + w })));
const notice = (text) => h("p", { class: "notice", text });
const sourceLink = (href, label) => h("a", { href, target: "_blank", rel: "noopener", text: label });

// Kerangka halaman dengan keadaan memuat; bagian diisi bertahap saat data tiba
function buildCountryShell(country, local) {
  const view = $("#view-country");
  const flagSlot = h("span");
  const intro = h("div", { class: "intro" }, h("div", { class: "loading-lines" }, h("div", { class: "skeleton w100" }), h("div", { class: "skeleton w80" })));
  const bg = h("div", { class: "bg" });
  const hero = h("div", { class: "c-hero" }, bg,
    h("button", { type: "button", class: "back", onclick: goBack }, icon("left"), "Kembali ke Globe"),
    h("div", { class: "inner" },
      h("div", { class: "region" }, flagSlot, h("p", { class: "label", text: continentName(country.continent) })),
      h("h1", { text: country.name }), intro));
  if (local.hero) setHeroImage(bg, local.hero.file, local.hero.alt, hero);

  const list = [["c-overview", "RINGKASAN", "Fakta singkat"], ["c-history", "SEJARAH", "Perjalanan panjang"]];
  if (local.timeline) list.push(["c-timeline", "LINIMASA", "Peristiwa penting"]);
  list.push(["c-landmarks", "LANDMARK", "Jejak yang masih berdiri"], ["c-culture", "BUDAYA", "Tradisi dan warisan"], ["c-gallery", "GALERI", "Dari arsip Commons"]);
  const sections = {};
  list.forEach(([id, label, title], i) => { sections[id] = section(id, String(i + 1).padStart(2, "0"), label, title, i % 2 === 1); });

  for (const id of ["c-overview", "c-landmarks", "c-culture", "c-gallery"]) sections[id].body.append(loadingLines());
  const historyMain = h("div", {}, loadingLines()), aside = h("aside", { class: "aside-fig", hidden: true });
  sections["c-history"].body.append(h("div", { class: "history-layout" }, historyMain, aside));
  if (local.timeline) renderTimeline(sections["c-timeline"].body, country.id, local);

  const nav = h("nav", { class: "c-nav", "aria-label": "Bagian halaman negara" },
    list.map(([id, label]) => h("a", { href: "#" + id, "data-section": id, text: label.charAt(0) + label.slice(1).toLowerCase(), onclick: (e) => { e.preventDefault(); document.getElementById(id).scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" }); } })));
  const parts = list.map(([id]) => sections[id].el);
  // Jeda sinematik: satu foto lebar di antara sejarah dan bagian berikutnya (hanya negara dengan galeri lokal)
  const band = local.gallery?.[0];
  if (band) parts.splice(2, 0, h("figure", { class: "band reveal" }, photo(band.file, band.alt, { width: 1920 }), h("figcaption", {}, h("strong", { text: band.alt }), credit(band.file))));
  view.replaceChildren(hero, nav, ...parts);
  observeReveals(view);
  return { bg, hero, flagSlot, intro, sections, historyMain, aside };
}

function setHeroImage(bg, file, alt, hero) {
  bg.replaceChildren(photo(file, alt, { width: 1280, eager: true }));
  hero.querySelector(":scope > .credit")?.remove();
  hero.append(credit(file));
}

async function loadCountry(id) {
  const country = state.byId[id], local = content.countries[id] || {};
  const token = ++requestToken, stale = () => token !== requestToken;
  const ui = buildCountryShell(country, local);
  const files = new Set([local.hero?.file, ...(local.landmarks || []).map((l) => l.file), ...(local.gallery || []).map((g) => g.file)].filter(Boolean));

  // 1) Wikidata: fakta terstruktur + judul artikel. Bila gagal, pakai data lokal (negara unggulan).
  let facts = null;
  try { facts = await fetchFacts(country); } catch (e) { /* pakai cadangan lokal */ }
  if (stale()) return;
  renderOverview(ui, country, local, facts);
  if (facts?.flagFile) ui.flagSlot.replaceWith(h("img", { class: "flag", src: commonsFile(facts.flagFile, 250), alt: "Bendera " + country.name, width: 42 }));

  // 2) Artikel Wikipedia dan 3) landmark berjalan bersamaan; masing-masing gagal sendiri-sendiri
  const articleJob = fetchArticle(local, facts).then(async (article) => { if (stale()) return; renderArticle(ui, country, local, article); await extendShortHistory(ui, article, stale); })
    .catch(() => { if (!stale()) renderArticleError(ui, local, () => loadCountry(id)); });
  const landmarkJob = fetchLandmarks(country, local).then((items) => {
    if (stale()) return;
    items.forEach((l) => files.add(l.file));
    renderLandmarks(ui, items);
    renderGallery(ui, items, local);
    renderAside(ui, items[0]);
    if (!local.hero && items[0]) setHeroImage(ui.bg, items[0].file, items[0].alt, ui.hero);
  }).catch(() => {
    if (stale()) return;
    for (const s of [ui.sections["c-landmarks"], ui.sections["c-gallery"]]) s.body.replaceChildren(notice("Data situs bersejarah tidak dapat dimuat saat ini."));
  });
  await Promise.allSettled([articleJob, landmarkJob]);
  if (stale()) return;
  observeReveals($("#view-country"));
  await loadAttribution([...files]);
}

/* -- Wikidata: fakta negara -- */
async function fetchFacts(country) {
  const qid = country.wd;
  if (!qid) return null;
  const data = await fetchJson(apiUrl("www.wikidata.org", { action: "wbgetentities", ids: qid, props: "claims|sitelinks", sitefilter: "idwiki|enwiki" }));
  const entity = data.entities[qid], claims = entity.claims || {};
  // Ambil klaim terkini: utamakan "preferred", lewati yang sudah berakhir (P582)
  const current = (prop) => {
    const all = (claims[prop] || []).filter((c) => c.mainsnak?.datavalue && c.rank !== "deprecated" && !c.qualifiers?.P582);
    const preferred = all.filter((c) => c.rank === "preferred");
    return preferred.length ? preferred : all;
  };
  const ids = (prop) => current(prop).map((c) => c.mainsnak.datavalue.value.id).filter(Boolean);
  const facts = { qid, wikiTitleId: entity.sitelinks?.idwiki?.title, wikiTitleEn: entity.sitelinks?.enwiki?.title };
  const capitalIds = ids("P36"), languageIds = ids("P37"), currencyIds = ids("P38");
  const area = current("P2046")[0]?.mainsnak.datavalue.value.amount;
  const timeOf = (c) => c.qualifiers?.P585?.[0]?.datavalue?.value.time || "";
  const populations = (claims.P1082 || []).filter((c) => c.mainsnak?.datavalue && c.rank !== "deprecated")
    .sort((a, b) => (b.rank === "preferred") - (a.rank === "preferred") || timeOf(b).localeCompare(timeOf(a)));
  facts.area = area ? Number(area) : null;
  facts.population = populations[0] ? Number(populations[0].mainsnak.datavalue.value.amount) : null;
  facts.populationYear = populations[0] ? timeOf(populations[0]).match(/\d{4}/)?.[0] || null : null;
  facts.flagFile = current("P41")[0]?.mainsnak.datavalue.value || null;
  const official = (claims.P1448 || []).map((c) => c.mainsnak?.datavalue?.value).filter(Boolean);
  facts.officialName = (official.find((v) => v.language === "id") || official.find((v) => v.language === "en") || official[0])?.text || null;

  // Satu permintaan tambahan: ID entitas menjadi label bahasa Indonesia
  const labelIds = [...new Set([...capitalIds, ...languageIds, ...currencyIds])].slice(0, 30);
  const labels = {};
  if (labelIds.length) {
    try {
      const labelData = await fetchJson(apiUrl("www.wikidata.org", { action: "wbgetentities", ids: labelIds.join("|"), props: "labels", languages: "id|en" }));
      for (const [key, value] of Object.entries(labelData.entities)) labels[key] = value.labels?.id?.value || value.labels?.en?.value;
    } catch (e) { /* label gagal: bagian terkait disembunyikan */ }
  }
  const named = (list) => list.map((x) => labels[x]).filter(Boolean);
  Object.assign(facts, { capitals: named(capitalIds), languages: named(languageIds), currencies: named(currencyIds) });
  return facts;
}

function renderOverview(ui, country, local, facts) {
  const body = ui.sections["c-overview"].body, rows = [];
  const add = (label, value) => { if (value) rows.push(h("div", {}, h("dt", { text: label }), h("dd", { text: value }))); };
  const fallback = local.facts;         // cadangan terverifikasi bila Wikidata tidak terjangkau
  add("Nama umum", country.name);
  if (facts?.officialName && facts.officialName !== country.name) add("Nama resmi", facts.officialName);
  add("Ibu kota", facts?.capitals?.join(", ") || fallback?.capital);
  add("Benua", continentName(country.continent));
  add("Bahasa resmi", facts?.languages?.join(", ") || fallback?.languages);
  add("Mata uang", facts?.currencies?.join(", ") || fallback?.currency);
  if (facts?.area) add("Luas", numberFormat.format(Math.round(facts.area)) + " km²");
  if (facts?.population) add("Populasi", numberFormat.format(facts.population) + (facts.populationYear ? " (" + facts.populationYear + ")" : ""));
  body.replaceChildren(h("dl", { class: "facts" }, rows), h("p", { class: "source mt" },
    facts ? ["Sumber: ", sourceLink("https://www.wikidata.org/wiki/" + facts.qid, "Wikidata " + facts.qid), ". Data yang tidak tercatat tidak ditampilkan."]
          : (fallback ? "Wikidata tidak dapat dijangkau. Ditampilkan data lokal terverifikasi (ibu kota, bahasa, mata uang)." : "Data terstruktur Wikidata tidak dapat dimuat saat ini.")));
}

/* -- Wikipedia: artikel negara -- */
async function fetchArticle(local, facts) {
  // Utamakan Wikipedia Indonesia; bila tidak ada, Wikipedia Inggris dengan label bahasa
  const candidates = [];
  const idTitle = facts?.wikiTitleId || local.wikiTitle;
  if (idTitle) candidates.push({ lang: "id", title: idTitle });
  if (facts?.wikiTitleEn) candidates.push({ lang: "en", title: facts.wikiTitleEn });
  for (const { lang, title } of candidates) {
    const data = await fetchJson(apiUrl(lang + ".wikipedia.org", { action: "query", prop: "extracts|info", explaintext: 1, exsectionformat: "wiki", redirects: 1, inprop: "url", titles: title }));
    const page = Object.values(data.query.pages)[0];
    if (page && !page.missing && page.extract) return { lang, url: page.fullurl, sections: parseSections(page.extract) };
  }
  return null;
}

// Memecah teks polos Wikipedia ("== Judul ==") menjadi bagian-bagian
function parseSections(text) {
  const parts = text.split(/^(={2,4})[ \t]*(.+?)[ \t]*\1[ \t]*$/m);
  const sections = [{ level: 1, title: "", paragraphs: toParagraphs(parts[0]) }];
  for (let i = 1; i < parts.length; i += 3) sections.push({ level: parts[i].length, title: parts[i + 1], paragraphs: toParagraphs(parts[i + 2]) });
  return sections;
}
const toParagraphs = (block) => (block || "").split(/\n+/).map((p) => p.trim()).filter(Boolean);

function pickSection(sections, pattern) {
  const start = sections.findIndex((s) => s.level === 2 && pattern.test(s.title));
  if (start < 0) return null;
  const blocks = [{ heading: null, paragraphs: sections[start].paragraphs }];
  for (let i = start + 1; i < sections.length && sections[i].level > 2; i++) blocks.push({ heading: sections[i].title, paragraphs: sections[i].paragraphs });
  return { title: sections[start].title, blocks: blocks.filter((b) => b.paragraphs.length) };
}

function renderProse(blocks, limitChars) {
  const prose = h("div", { class: "prose" });
  let used = 0;
  for (const block of blocks) {
    if (used > limitChars) break;
    if (block.heading) prose.append(h("h3", { text: block.heading }));
    for (const p of block.paragraphs) { if (used > limitChars) break; prose.append(h("p", { text: p })); used += p.length; }
  }
  return prose;
}
// Teks panjang dilipat; pengguna bisa membukanya
function expandable(blocks, sourceUrl, sourceText) {
  const total = blocks.reduce((n, b) => n + b.paragraphs.join("").length, 0);
  const prose = renderProse(blocks, 14000), actions = h("div", { class: "prose-actions" });
  if (total > 2600) {
    prose.classList.add("clamped");
    const toggle = h("button", { type: "button", class: "link-button", "aria-expanded": "false", text: "Baca selengkapnya" });
    toggle.addEventListener("click", () => {
      const open = prose.classList.toggle("clamped") === false;
      toggle.setAttribute("aria-expanded", open); toggle.textContent = open ? "Ringkas" : "Baca selengkapnya";
    });
    actions.append(toggle);
  }
  actions.append(h("a", { class: "link-button", href: sourceUrl, target: "_blank", rel: "noopener", text: sourceText }));
  return [prose, actions];
}

function renderArticle(ui, country, local, article) {
  const sections = ui.sections;
  if (!article) return renderArticleError(ui, local, null, true);
  const langNote = article.lang === "id" ? "" : "Teks asli berbahasa Inggris (artikel Wikipedia Indonesia tidak tersedia). ";
  const lead = article.sections[0].paragraphs;
  const introText = lead[0] && lead[0].length < 140 && lead[1] ? lead[0] + " " + lead[1] : lead[0];
  ui.intro.replaceChildren(shorten(cleanIntro(introText || ""), 520), h("p", { class: "source src-note" }, langNote, "Sumber: ", sourceLink(article.url, "Wikipedia " + (article.lang === "id" ? "Indonesia" : "(Inggris)"))));

  const history = pickSection(article.sections, article.lang === "id" ? /^sejarah/i : /^history/i);
  const parts = [];
  if (langNote) parts.push(h("p", { class: "source mb", text: langNote }));
  if (history && history.blocks.length) parts.push(...expandable(history.blocks, article.url + "#" + encodeURIComponent(history.title.replace(/ /g, "_")), "Sumber lengkap di Wikipedia"));
  else parts.push(notice("Bagian sejarah khusus tidak ditemukan pada artikel ini."), h("p", { class: "source mt" }, sourceLink(article.url, "Baca artikel lengkap di Wikipedia")));
  if (local.historyTitle) parts.push(h("p", { class: "source mt" }, "Artikel utama: ", sourceLink(WIKI + local.historyTitle, local.historyTitle.replace(/_/g, " "))));
  if (!local.timeline) parts.push(h("p", { class: "source mt", text: "Linimasa terverifikasi baru tersedia untuk enam negara unggulan. Untuk negara lain tidak ditampilkan agar tidak memuat tanggal yang belum diverifikasi." }));
  ui.historyMain.replaceChildren(...parts);

  if (local.culture) renderCultureLocal(sections["c-culture"].body, local.culture);
  else {
    const culture = pickSection(article.sections, /^(budaya|kebudayaan|seni|tradisi|culture|arts)/i);
    if (culture && culture.blocks.length) sections["c-culture"].body.replaceChildren(...expandable(culture.blocks, article.url, "Sumber lengkap di Wikipedia"));
    else sections["c-culture"].body.replaceChildren(notice("Informasi budaya yang dapat diverifikasi belum tersedia untuk negara ini."), h("p", { class: "source mt" }, sourceLink(article.url, "Lihat artikel Wikipedia")));
  }
}

// Bila bagian "Sejarah" pada artikel negara hanya ringkasan pendek, coba artikel "Sejarah <negara>" di Wikipedia Indonesia
async function extendShortHistory(ui, article, stale) {
  if (!article || article.lang !== "id") return;
  const own = pickSection(article.sections, /^sejarah/i);
  const length = own ? own.blocks.reduce((n, b) => n + b.paragraphs.join("").length, 0) : 0;
  if (length > 1200) return;
  const title = "Sejarah " + article.url.split("/wiki/")[1].replace(/_/g, " ");
  try {
    const data = await fetchJson(apiUrl("id.wikipedia.org", { action: "query", prop: "extracts|info", explaintext: 1, exsectionformat: "wiki", redirects: 1, inprop: "url", titles: decodeURIComponent(title) }));
    const page = Object.values(data.query.pages)[0];
    if (stale() || !page || page.missing || !page.extract || page.extract.length < 1500) return;
    const sections = parseSections(page.extract);
    const blocks = sections.filter((s) => s.level <= 3 && !/^(referensi|pranala|catatan|lihat pula|bacaan|daftar pustaka|sumber)/i.test(s.title))
      .map((s) => ({ heading: s.level === 1 ? null : s.title, paragraphs: s.paragraphs })).filter((b) => b.paragraphs.length);
    const [prose, actions] = expandable(blocks, page.fullurl, "Sumber: " + page.title);
    ui.historyMain.replaceChildren(h("p", { class: "source mb", text: "Ringkasan pada artikel negara sangat pendek, sehingga ditampilkan artikel khusus " + page.title + "." }), prose, actions);
  } catch (e) { /* tetap pakai teks yang sudah tampil */ }
}

function renderArticleError(ui, local, retry, empty = false) {
  const message = empty ? "Artikel Wikipedia untuk negara ini tidak ditemukan." : "Teks sejarah tidak dapat dimuat (koneksi atau layanan Wikipedia tidak tersedia).";
  ui.intro.replaceChildren(local.blurb ? [local.blurb, h("p", { class: "source src-note", text: "Ringkasan lokal. " + message })] : message);
  const parts = [notice(message)];
  if (local.timeline) parts.push(h("p", { class: "source mt", text: "Linimasa terverifikasi tetap tersedia pada bagian berikutnya." }));
  if (local.historyTitle) parts.push(h("p", { class: "source mt" }, "Baca di: ", sourceLink(WIKI + local.historyTitle, local.historyTitle.replace(/_/g, " "))));
  if (retry) parts.push(h("button", { type: "button", class: "link-button", text: "Coba lagi", onclick: retry }));
  ui.historyMain.replaceChildren(...parts);
  if (local.culture) renderCultureLocal(ui.sections["c-culture"].body, local.culture);
  else ui.sections["c-culture"].body.replaceChildren(notice("Informasi budaya tidak tersedia."));
}

function renderCultureLocal(body, items) {
  body.replaceChildren(h("ul", { class: "culture-list" }, items.map((item) =>
    h("li", {}, h("h3", { text: item.title }), h("div", {}, h("p", { text: item.text }), h("p", { class: "source" }, "Sumber: ", sourceLink(WIKI + item.wiki, "Wikipedia Indonesia")))))));
}

function renderTimeline(body, iso, local) {
  const photos = {};
  for (const ref of content.homeTimeline) if (ref.iso === iso && ref.file) photos[ref.i] = ref;
  body.replaceChildren(
    h("ol", { class: "timeline" }, local.timeline.map((e, i) => h("li", {},
      h("p", { class: "year", text: e.year }), h("p", { class: "what", text: e.text }),
      photos[i] ? h("figure", { class: "tl-fig" }, photo(photos[i].file, photos[i].alt, { width: 960 }), credit(photos[i].file)) : null))),
    h("p", { class: "source mt" }, "Rangkuman dari artikel ", sourceLink(WIKI + local.historyTitle, local.historyTitle.replace(/_/g, " ")), " di Wikipedia Indonesia."));
}

function renderAside(ui, item) {
  if (!item) return;
  ui.aside.replaceChildren(photo(item.file, item.alt, { width: 960 }), h("p", { class: "credit" }, h("span", { class: "fig", text: "Fig." }), item.name), credit(item.file));
  ui.aside.hidden = false;
}

/* -- Landmark: data lokal + situs Warisan Dunia UNESCO dari Wikidata -- */
async function fetchLandmarks(country, local) {
  const items = (local.landmarks || []).map((l) => ({ ...l, source: l.wikiUrl || WIKI + l.wiki, sourceLabel: l.wikiLabel || "Wikipedia Indonesia" }));
  if (!country.wd) return items;
  // Kueri kecil: hanya situs Warisan Dunia (Q9259) di negara ini yang punya foto
  const query = `SELECT ?s ?sLabel (SAMPLE(?img) AS ?image) (SAMPLE(?link) AS ?idlink) (SAMPLE(?inc) AS ?inception) WHERE {
    ?s wdt:P1435 wd:Q9259; wdt:P17 wd:${country.wd}; wdt:P18 ?img.
    OPTIONAL { ?s wdt:P571 ?inc. }
    OPTIONAL { ?idlink schema:about ?s; schema:isPartOf <https://id.wikipedia.org/>. }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "id,en". }
  } GROUP BY ?s ?sLabel LIMIT 8`;
  let rows;
  try { rows = (await fetchJson("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(query))).results.bindings; }
  catch (e) { return items; }           // SPARQL lambat atau gagal: tetap tampilkan data lokal

  const known = new Set(items.map((l) => normalizeText(l.name)));
  const extra = [];
  for (const row of rows) {
    const name = row.sLabel.value;
    if (/^Q\d+$/.test(name) || known.has(normalizeText(name))) continue;
    const file = decodeURIComponent(row.image.value.split("/Special:FilePath/")[1] || "");
    if (!file) continue;
    const year = row.inception?.value.match(/^(-?)0*(\d{1,4})/);
    extra.push({ name, file, alt: name, title: row.idlink ? decodeURIComponent(row.idlink.value.split("/wiki/")[1]) : null,
      period: year ? year[2] + (year[1] ? " SM" : "") : "", place: "", text: "",
      source: row.idlink?.value || row.s.value.replace("http:", "https:"), sourceLabel: row.idlink ? "Wikipedia Indonesia" : "Wikidata" });
  }
  const titles = extra.map((e) => e.title).filter(Boolean);
  if (titles.length) {
    try {   // satu permintaan untuk semua ringkasan artikel Indonesia
      const data = await fetchJson(apiUrl("id.wikipedia.org", { action: "query", prop: "extracts", exintro: 1, explaintext: 1, exsentences: 3, exlimit: "max", redirects: 1, titles: titles.join("|") }));
      const byTitle = {};
      for (const page of Object.values(data.query.pages)) if (page.extract) byTitle[page.title] = page.extract;
      const redirected = Object.fromEntries((data.query.redirects || []).map((r) => [r.from, r.to]));
      const normalized = Object.fromEntries((data.query.normalized || []).map((r) => [r.from, r.to]));
      for (const e of extra) { const t = e.title?.replace(/_/g, " "); if (t) e.text = byTitle[redirected[normalized[t] || t] || normalized[t] || t] || ""; }
    } catch (e) { /* ringkasan tidak tersedia */ }
  }
  for (const e of extra) if (!e.text) e.text = "Ringkasan berbahasa Indonesia belum tersedia. Lihat sumber untuk keterangan lengkap.";
  return items.concat(extra);
}

function renderLandmarks(ui, items) {
  const body = ui.sections["c-landmarks"].body;
  if (!items.length) { body.replaceChildren(notice("Belum ada situs bersejarah berfoto yang tercatat di Wikidata untuk negara ini."), h("p", { class: "source mt", text: "Pencarian dibatasi pada situs Warisan Dunia UNESCO; banyak negara punya situs lain yang belum tercatat." })); return; }
  body.replaceChildren(h("div", { class: "c-lm" }, items.map((item) => h("article", { class: "lm-row reveal" },
    h("div", { class: "lm-img" }, photo(item.file, item.alt, { width: 1280 }), credit(item.file)),
    h("div", {},
      h("p", { class: "meta", text: [item.place, item.period, item.coords ? formatCoords(item.coords) : ""].filter(Boolean).join("  ·  ") }),
      h("h3", { text: item.name }),
      h("p", { class: "desc", text: shorten(item.text, 340) }),
      h("div", { class: "actions" }, h("a", { class: "link-button", href: item.source, target: "_blank", rel: "noopener", text: "Sumber: " + item.sourceLabel })))))),
    h("p", { class: "source mt", text: "Situs tambahan berasal dari daftar Warisan Dunia UNESCO di Wikidata; teksnya dari ringkasan Wikipedia Indonesia." }));
  observeReveals(body);
}

function renderGallery(ui, items, local) {
  const body = ui.sections["c-gallery"].body;
  const seen = new Set(), images = [];
  const add = (file, alt) => { if (!seen.has(file)) { seen.add(file); images.push({ file, alt }); } };
  (local.gallery || []).forEach((g) => add(g.file, g.alt));
  items.forEach((l) => add(l.file, l.alt));
  if (!images.length) { body.replaceChildren(notice("Belum ada foto berlisensi terbuka yang tercatat untuk negara ini.")); return; }
  const grid = h("div", { class: "gallery" });
  images.forEach((image, index) => {
    const img = h("img", { alt: image.alt, loading: "lazy", decoding: "async" });
    img.addEventListener("load", () => img.classList.add("loaded"));
    img.addEventListener("error", () => { if (!img.dataset.remote) { img.dataset.remote = "1"; img.src = commonsFile(image.file, 960); } else img.closest("figure")?.remove(); });
    img.src = imageSource(image.file, 960);
    grid.append(h("figure", {}, h("button", { type: "button", "aria-label": "Perbesar foto: " + image.alt, onclick: () => openLightbox(images, index) }, img), credit(image.file)));
  });
  body.replaceChildren(grid);
}

// Tab bagian pada tampilan negara mengikuti posisi scroll
function spyCountrySections() {
  const links = [...document.querySelectorAll(".c-nav a")];
  if (!links.length || $("#view-country").hidden) return;
  let current = links[0].dataset.section;
  for (const link of links) { const el = document.getElementById(link.dataset.section); if (el && el.getBoundingClientRect().top < window.innerHeight * 0.4) current = link.dataset.section; }
  for (const link of links) link.classList.toggle("active", link.dataset.section === current);
}

/* ---------- 8. Dialog, rute, mulai ---------- */
function openLandmark(item, iso) {
  const dialog = $("#landmark-dialog");
  $("#landmark-dialog-body").replaceChildren(h("div", { class: "dialog-body" }, photo(item.file, item.alt, { width: 1280, eager: true }), h("div", { class: "text" },
    h("p", { class: "label", text: [countryName(iso), item.place, item.period].filter(Boolean).join("  ·  ") }),
    h("h2", { text: item.name }),
    h("p", { text: item.text }),
    item.coords ? h("p", { class: "source mb", text: "Koordinat: " + formatCoords(item.coords) }) : null,
    credit(item.file),
    h("div", { class: "prose-actions" },
      h("a", { class: "link-button", href: "#/negara/" + iso, onclick: () => dialog.close(), text: "Buka catatan " + countryName(iso) }),
      globe && item.coords ? h("button", { type: "button", class: "link-button", onclick: () => { dialog.close(); showOnGlobe(item); }, text: "Lihat di globe" }) : null,
      h("a", { class: "link-button", href: item.wikiUrl || WIKI + item.wiki, target: "_blank", rel: "noopener", text: "Sumber: " + (item.wikiLabel || "Wikipedia Indonesia") })))));
  dialog.showModal();
}
// Menandai lokasi landmark pada globe dengan cincin emas
function showOnGlobe(item) {
  const [lat, lng] = item.coords;
  state.selectedId = null; state.refreshGlobe(); globe.controls().autoRotate = false;
  globe.ringsData([{ lat, lng }]);
  $("#jelajahi").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  flyTo(lat, lng, 0.9, 1500);
  $("#readout").textContent = item.name + "   " + formatCoords(item.coords);
}

let lightbox = { images: [], index: 0 };
function openLightbox(images, index) {
  lightbox = { images, index };
  paintLightbox();
  if (!$("#lightbox").open) $("#lightbox").showModal();
}
function paintLightbox() {
  const { images, index } = lightbox, image = images[index];
  const img = h("img", { alt: image.alt });
  img.addEventListener("error", () => { if (!img.dataset.remote) { img.dataset.remote = "1"; img.src = commonsFile(image.file, 1920); } });
  img.src = imageSource(image.file, 1920);
  $("#lightbox-figure").replaceChildren(img, h("figcaption", {}, h("strong", { text: image.alt }), credit(image.file)));
  loadAttribution([image.file]);
  $("#lightbox-prev").disabled = index === 0; $("#lightbox-next").disabled = index === images.length - 1;
}
function stepLightbox(delta) {
  const next = lightbox.index + delta;
  if (next >= 0 && next < lightbox.images.length) { lightbox.index = next; paintLightbox(); }
}

function closeMenu() { $("#site-nav").classList.remove("open"); $("#menu-toggle").setAttribute("aria-expanded", "false"); }

function showHome() {
  const home = $("#view-home"), wasHidden = home.hidden;
  $("#view-country").hidden = true; home.hidden = false;
  requestToken++;                         // batalkan permintaan negara yang masih berjalan
  document.title = "TERRA | Explore the History of Our World";
  if (globe) { state.refreshGlobe(); state.fitGlobe(); state.spinGlobe(); }
  setHeroActive();
  if (wasHidden) window.scrollTo(0, state.homeScroll);
  updateHeader();
}
function showCountry(id) {
  const home = $("#view-home");
  if (!home.hidden) state.homeScroll = window.scrollY;
  home.hidden = true; $("#view-country").hidden = false;
  setHeroActive();
  state.selectedId = id;
  document.title = countryName(id) + " | TERRA";
  window.scrollTo(0, 0);
  loadCountry(id);
  $("#view-country").focus({ preventScroll: true });
  updateHeader();
}
function goBack() { if (state.cameFromHome) history.back(); else location.hash = "#jelajahi"; }

function route() {
  const match = location.hash.match(/^#\/negara\/([A-Za-z0-9]{3})$/);
  const id = match && match[1].toUpperCase();
  if (id && state.byId[id]) { showCountry(id); return; }
  showHome();
  if (state.pendingFocus) { const pending = state.pendingFocus; state.pendingFocus = null; setTimeout(() => focusCountry(pending), 60); return; }
  const target = location.hash.length > 1 && !location.hash.startsWith("#/") ? document.getElementById(location.hash.slice(1)) : null;
  if (target) setTimeout(() => target.scrollIntoView(), 0);
}

// Header dan tab aktif mengikuti scroll
const SPY_IDS = ["jelajahi", "peradaban", "landmark", "waktu", "direktori", "tentang"];
function updateHeader() {
  const inCountry = !$("#view-country").hidden;
  $("#site-header").classList.toggle("solid", window.scrollY > 24 || inCountry);
  let current = null;
  if (!inCountry) for (const id of SPY_IDS) { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top < window.innerHeight * 0.35) current = id; }
  for (const link of document.querySelectorAll("[data-spy]")) link.classList.toggle("active", link.dataset.spy === current);
  spyCountrySections();
}

// Menyiapkan daftar negara dari GeoJSON. Properti diseragamkan karena sebagian fitur tidak punya kode ISO standar.
function prepareCountries(geo) {
  const countries = geo.features.map((f) => {
    const p = f.properties;
    let name = p.name;
    try { const regional = /^[A-Z]{2}$/.test(p.iso2) ? regionNames.of(p.iso2) : null; if (regional && regional !== p.iso2) name = regional; } catch (e) { /* pakai nama Inggris */ }
    return { id: p.id, name, en: p.name, iso2: p.iso2, continent: p.continent, lat: p.lat, lng: p.lng, size: p.size, wd: p.wd,
      search: [normalizeText(name), normalizeText(p.name), p.id.toLowerCase()] };
  });
  countries.sort((a, b) => a.name.localeCompare(b.name, "id"));
  state.countries = countries;
  for (const c of countries) state.byId[c.id] = c;
}

function start() {
  // Navigasi dan menu mobile
  $("#menu-toggle").addEventListener("click", () => { const open = $("#site-nav").classList.toggle("open"); $("#menu-toggle").setAttribute("aria-expanded", open); });
  $("#search-toggle").addEventListener("click", focusSearch);
  $("#site-nav").addEventListener("click", (e) => { if (e.target.closest("a")) closeMenu(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeMenu(); if (!$("#dossier").hidden && !document.querySelector("dialog[open]")) { if (state.selectedId) closePreview(); else resetGlobe(); } } });
  window.addEventListener("scroll", updateHeader, { passive: true });
  window.addEventListener("hashchange", () => {
    if (location.hash.startsWith("#/negara/") && !state.prevHash.startsWith("#/negara/")) state.cameFromHome = true;
    state.prevHash = location.hash; route();
  });

  // Dialog: klik di luar kotak menutupnya; panah keyboard untuk lightbox
  for (const dialog of document.querySelectorAll("dialog")) dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  $("#lightbox-prev").addEventListener("click", () => stepLightbox(-1));
  $("#lightbox-next").addEventListener("click", () => stepLightbox(1));
  $("#lightbox").addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") stepLightbox(-1); if (e.key === "ArrowRight") stepLightbox(1); });

  // Data lokal sudah ada (skrip klasik): antarmuka dirender dulu, globe menyusul, API jarak jauh dimuat saat dibutuhkan
  const geo = window.COUNTRIES_GEOJSON;
  prepareCountries(geo);
  buildContinentIndex(); initSearch(); buildCivilizations(); buildLandmarks(); buildTimeline(); buildDirectory(); buildCredits();
  observeReveals();
  drawSky(); initParallax();
  setTimeout(buildSpaceDust, 0);   // derau prosedural dibuat setelah tampilan pertama muncul
  try { initGlobe(geo.features); }
  catch (error) { console.error(error); $("#globe-status").textContent = "Globe 3D gagal dimulai. Indeks benua dan pencarian tetap berfungsi."; }
  route();
  updateHeader();
  // Lisensi foto untuk gambar tanpa metadata lokal dimuat belakangan, tidak memblokir halaman
  setTimeout(() => loadAttribution([...document.querySelectorAll(".credit[data-file]")].map((el) => el.dataset.file)), 1500);
}
start();
