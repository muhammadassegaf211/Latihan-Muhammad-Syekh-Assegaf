/* ==========================================================
   TERRA Admin: prototipe antarmuka (skrip klasik, jalan di file:///)
   Data tabel dibaca dari berkas lokal proyek (countries.js, content.js).
   Semua perubahan hanya di memori halaman ini dan hilang saat dimuat ulang.
   ========================================================== */
const content = window.TERRA_CONTENT;
const $ = (selector, root = document) => root.querySelector(selector);
const regionNames = new Intl.DisplayNames(["id"], { type: "region" });
const CONTINENT = { "Asia": "Asia", "Europe": "Eropa", "Africa": "Afrika", "North America": "Amerika Utara", "South America": "Amerika Selatan", "Oceania": "Oseania", "Antarctica": "Antarktika" };
const STATUSES = ["Terbit", "Otomatis", "Draf"];

// Membuat elemen DOM; teks selalu lewat textContent
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "text") el.textContent = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat()) { if (child == null || child === false) continue; el.append(child.nodeType ? child : document.createTextNode(child)); }
  return el;
}
const icon = (name, size = 20) => { const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), use = document.createElementNS(ns, "use"); svg.setAttribute("width", size); svg.setAttribute("height", size); svg.setAttribute("aria-hidden", "true"); use.setAttribute("href", "#a-" + name); svg.append(use); return svg; };
const normalize = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const photoOf = (file) => content.images[file]?.local || "";
const creditOf = (file) => { const i = content.images[file]; return i ? [i.artist, i.license].filter(Boolean).join(", ") : "Wikimedia Commons"; };

/* ---------- Data dari berkas lokal ---------- */
const featured = content.featuredOrder;
const countryName = (iso) => { const p = window.COUNTRIES_GEOJSON.features.find((f) => f.properties.id === iso)?.properties; if (!p) return iso; try { return /^[A-Z]{2}$/.test(p.iso2) ? regionNames.of(p.iso2) : p.name; } catch (e) { return p.name; } };
const CIVS = { IDN: "Peradaban Nusantara", EGY: "Mesir Kuno", JPN: "Peradaban Jepang", GRC: "Yunani Kuno", ITA: "Romawi", CHN: "Peradaban Tiongkok" };

const data = {
  countries: window.COUNTRIES_GEOJSON.features.map((f) => f.properties).map((p) => ({
    id: p.id, iso2: p.iso2, name: countryName(p.id), continent: CONTINENT[p.continent] || p.continent,
    capital: content.countries[p.id]?.facts?.capital || "Dari Wikidata", status: content.countries[p.id]?.hero ? "Terbit" : "Otomatis", cover: content.countries[p.id]?.hero?.file || ""
  })).sort((a, b) => a.name.localeCompare(b.name, "id")),
  civs: featured.map((iso) => ({ id: iso, title: CIVS[iso], country: countryName(iso), period: content.countries[iso].era, description: content.countries[iso].blurb, status: "Terbit", cover: content.countries[iso].hero.file })),
  history: featured.map((iso) => ({ id: iso, title: "Sejarah " + countryName(iso), country: countryName(iso), category: content.countries[iso].era, status: "Terbit", updated: "Dibaca langsung dari Wikipedia" })),
  landmarks: [], timeline: [], gallery: [],
  users: [
    { name: "Sari Wulandari", email: "sari@example.com", role: "Admin", status: "Aktif" },
    { name: "Bima Pratama", email: "bima@example.com", role: "Editor", status: "Aktif" },
    { name: "Laras Santoso", email: "laras@example.com", role: "Editor", status: "Aktif" },
    { name: "Raka Mahendra", email: "raka@example.com", role: "Kontributor", status: "Ditangguhkan" },
    { name: "Dewi Anggraini", email: "dewi@example.com", role: "Pembaca", status: "Aktif" },
    { name: "Hadi Kurniawan", email: "hadi@example.com", role: "Kontributor", status: "Aktif" }
  ]
};
const onHome = new Set(content.homeLandmarks.map((r) => r.iso + ":" + r.index));
for (const [iso, c] of Object.entries(content.countries)) {
  (c.landmarks || []).forEach((l, i) => data.landmarks.push({ iso, name: l.name, country: countryName(iso), place: l.place || "", period: l.period || "", status: onHome.has(iso + ":" + i) ? "Terbit" : "Draf", cover: l.file, note: onHome.has(iso + ":" + i) ? "Tampil di beranda" : "Hanya di halaman negara" }));
  (c.timeline || []).forEach((t) => data.timeline.push({ iso, year: t.year, event: t.text, country: countryName(iso), source: "Wikipedia: " + c.historyTitle.replace(/_/g, " "), sourceUrl: "https://id.wikipedia.org/wiki/" + c.historyTitle }));
  (c.gallery || []).forEach((g) => data.gallery.push({ iso, title: g.alt, country: countryName(iso), category: "Galeri negara", file: g.file, source: "Wikimedia Commons", license: creditOf(g.file) }));
}
// Entri yang hanya ada di sesi ini ditandai "Draf" lewat status

/* ---------- Umpan balik: toast, modal, konfirmasi ---------- */
function toast(text) {
  const el = h("p", { class: "toast", text });
  $("#toasts").append(el);
  setTimeout(() => el.remove(), 4200);
}
const DEMO_SAVED = "Disimpan sementara (demo). Tidak ada basis data; data sumber tidak berubah.";

function openModal({ title, fields, values, onSave }) {
  const dialog = $("#modal"), body = $("#modal-fields");
  $("#modal-title").textContent = title;
  body.replaceChildren(...fields.map((f) => {
    const id = "mf-" + f.name, value = values[f.name] ?? "";
    let control;
    if (f.type === "select") control = h("select", { class: "input", id, name: f.name }, f.options.map((o) => h("option", { value: o, text: o, selected: o === value })));
    else if (f.type === "textarea") { control = h("textarea", { class: "input", id, name: f.name }); control.value = value; }
    else { control = h("input", { class: "input", id, name: f.name, type: f.type || "text", required: f.required === false ? null : true }); control.value = value; }
    return h("label", { class: "f", for: id }, f.label, control);
  }));
  $("#modal-form").onsubmit = (event) => {
    event.preventDefault();
    const result = {};
    for (const f of fields) result[f.name] = $("#mf-" + f.name).value.trim();
    onSave(result); dialog.close();
  };
  dialog.showModal();
  body.querySelector("input, select, textarea")?.focus();
}
$("#modal-cancel").addEventListener("click", () => $("#modal").close());

function confirmDelete(text) {
  const dialog = $("#confirm");
  $("#confirm-text").textContent = text;
  dialog.returnValue = "cancel";
  return new Promise((resolve) => { dialog.addEventListener("close", () => resolve(dialog.returnValue === "yes"), { once: true }); dialog.showModal(); });
}
for (const dialog of document.querySelectorAll("dialog")) dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });

// Menu aksi (titik tiga): satu menu terbuka pada satu waktu
function closeMenus() { for (const m of document.querySelectorAll(".menu ul")) { m.hidden = true; m.previousElementSibling.setAttribute("aria-expanded", "false"); } }
document.addEventListener("click", (e) => { if (!e.target.closest(".menu")) closeMenus(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeMenus(); closeSidebar(); } });
function actionMenu(label, items) {
  const list = h("ul", { role: "menu", hidden: true }, items.map((it) => h("li", { role: "none", class: it.danger ? "danger" : "" },
    it.href ? h("a", { role: "menuitem", href: it.href, target: "_blank", rel: "noopener", text: it.label }) : h("button", { type: "button", role: "menuitem", text: it.label, onclick: () => { closeMenus(); it.run(); } }))));
  const button = h("button", { type: "button", "aria-haspopup": "menu", "aria-expanded": "false", "aria-label": "Aksi untuk " + label, onclick: (e) => {
    e.stopPropagation(); const open = list.hidden; closeMenus(); list.hidden = !open; button.setAttribute("aria-expanded", String(open)); if (open) list.querySelector("a, button")?.focus();
  } }, icon("dots"));
  return h("div", { class: "menu" }, button, list);
}
const statusCell = (text) => h("span", { class: "status " + (["Terbit", "Aktif"].includes(text) ? "ok" : text === "Draf" || text === "Ditangguhkan" ? "warn" : "") , text });

/* ---------- Manajer tabel generik: pencarian, tab, tambah, ubah, hapus ---------- */
// cfg: {rows, columns:[{label, cell(row)}], searchOf(row), tabs?:[{label, match}], fields, blank, label(row), preview?(row), addLabel, noun, pageSize}
function manager(cfg) {
  const ui = { q: "", tab: 0, page: 1 };
  const pageSize = cfg.pageSize || 10;
  const search = h("input", { class: "input", type: "search", placeholder: "Cari " + cfg.noun, "aria-label": "Cari " + cfg.noun, autocomplete: "off", oninput: () => { ui.q = normalize(search.value.trim()); ui.page = 1; paint(); } });
  const tabsEl = cfg.tabs ? h("div", { class: "tabs", role: "tablist", "aria-label": "Saring status" }, cfg.tabs.map((t, i) => h("button", { type: "button", role: "tab", "aria-selected": String(i === 0), onclick: () => { ui.tab = i; ui.page = 1; paint(); } }))) : null;
  const wrap = h("div", { class: "table-wrap" }), pager = h("div", { class: "pager" }), count = h("p", { role: "status" });

  const edit = (row) => openModal({ title: "Ubah " + cfg.noun, fields: cfg.fields, values: row, onSave: (v) => { Object.assign(row, v); paint(); toast(DEMO_SAVED); } });
  const add = () => openModal({ title: cfg.addLabel, fields: cfg.fields, values: cfg.blank(), onSave: (v) => { cfg.rows.unshift({ ...cfg.blank(), ...v, status: v.status || "Draf", isNew: true }); ui.tab = 0; ui.q = ""; search.value = ""; ui.page = 1; paint(); toast("Ditambahkan sebagai draf sementara (demo)."); } });
  const remove = async (row) => { if (await confirmDelete("“" + cfg.label(row) + "” akan dihapus dari tabel ini.")) { cfg.rows.splice(cfg.rows.indexOf(row), 1); paint(); toast("Dihapus dari tabel (demo)."); } };

  function paint() {
    const q = ui.q, tab = cfg.tabs?.[ui.tab];
    const rows = cfg.rows.filter((r) => (!q || normalize(cfg.searchOf(r)).includes(q)) && (!tab || tab.match(r)));
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    ui.page = Math.min(ui.page, pages);
    const shown = rows.slice((ui.page - 1) * pageSize, ui.page * pageSize);
    if (tabsEl) [...tabsEl.children].forEach((b, i) => { b.textContent = cfg.tabs[i].label + " (" + cfg.rows.filter((r) => cfg.tabs[i].match(r)).length + ")"; b.setAttribute("aria-selected", String(i === ui.tab)); });
    wrap.replaceChildren(rows.length ? h("table", {},
      h("thead", {}, h("tr", {}, cfg.columns.map((c) => h("th", { scope: "col", text: c.label })), h("th", { scope: "col", class: "act" }, h("span", { class: "visually-hidden" }, "Aksi")))),
      h("tbody", {}, shown.map((row) => h("tr", {}, cfg.columns.map((c) => h("td", { class: c.num ? "num" : "" }, c.cell(row))),
        h("td", { class: "act" }, actionMenu(cfg.label(row), [{ label: "Ubah", run: () => edit(row) }, cfg.preview?.(row) ? { label: "Pratinjau di situs", href: cfg.preview(row) } : null, { label: "Hapus", danger: true, run: () => remove(row) }].filter(Boolean)))))))
      : h("p", { class: "empty", text: "Tidak ada " + cfg.noun + " yang cocok dengan pencarian ini." }));
    count.textContent = rows.length + " " + cfg.noun + (rows.length ? ", halaman " + ui.page + " dari " + pages : "");
    pager.replaceChildren(count, h("div", {}, h("button", { class: "btn sm", type: "button", disabled: ui.page <= 1, onclick: () => { ui.page--; paint(); } }, "Sebelumnya"), h("button", { class: "btn sm", type: "button", disabled: ui.page >= pages, onclick: () => { ui.page++; paint(); } }, "Berikutnya")));
  }
  paint();
  return h("div", {}, h("div", { class: "toolbar" }, h("div", { class: "search" }, icon("search", 18), search), h("button", { class: "btn primary spacer", type: "button", onclick: add }, "+ " + cfg.addLabel)), tabsEl, wrap, pager);
}
const header = (title, text) => h("div", { class: "view-head" }, h("div", {}, h("h2", { text: title }), h("p", { text })));
const previewOf = (iso) => "index.html#/negara/" + iso;
const countrySelect = (name = "country") => ({ name, label: "Negara terkait", type: "select", options: featured.map(countryName) });

/* ---------- Tampilan ---------- */
const views = {
  dashboard() {
    const counts = [
      [data.countries.length, "Negara pada globe"], [featured.length, "Negara berkonten lokal"], [data.history.length, "Artikel sejarah"], [data.landmarks.length, "Landmark"],
      [data.civs.length, "Entri peradaban"], [data.timeline.length, "Peristiwa linimasa"], [data.gallery.length, "Foto galeri"]
    ];
    const byContinent = {};
    for (const c of data.countries) byContinent[c.continent] = (byContinent[c.continent] || 0) + 1;
    const max = Math.max(...Object.values(byContinent));
    const demoActivity = [["Linimasa Mesir ditinjau", "Bima Pratama"], ["Foto galeri Jepang ditambahkan", "Laras Santoso"], ["Draf landmark Italia disimpan", "Sari Wulandari"], ["Artikel sejarah Yunani dipublikasikan", "Bima Pratama"]];
    return h("div", {},
      h("div", { class: "view-head" }, h("div", {}, h("h2", { text: "Selamat datang, Admin Demo" }), h("p", { text: "Ringkasan isi TERRA. Angka di bawah dihitung dari berkas data lokal proyek, bukan analitik pengunjung." }))),
      h("dl", { class: "ledger" }, counts.map(([n, label]) => h("div", {}, h("dd", { text: String(n) }), h("dt", { text: label })))),
      h("div", { class: "dash-grid" },
        h("section", {}, h("h3", { text: "Sebaran negara menurut benua" }), h("p", { class: "sub", text: "Jumlah negara pada dataset globe." }),
          h("ul", { class: "bars" }, Object.entries(byContinent).sort((a, b) => b[1] - a[1]).map(([name, n]) => h("li", {}, h("span", { text: name }), h("span", { class: "track" }, h("i", { style: "width:" + (n / max * 100) + "%" })), h("b", { text: String(n) }))))),
        h("section", {}, h("h3", { text: "Konten per negara unggulan" }), h("p", { class: "sub", text: "Dihitung dari content.js." }),
          h("ul", { class: "rows" }, featured.map((iso) => { const c = content.countries[iso]; return h("li", {}, h("span", { text: countryName(iso) }), h("a", { href: previewOf(iso), target: "_blank", rel: "noopener", text: "Pratinjau" }), h("small", { text: c.timeline.length + " peristiwa · " + c.landmarks.length + " landmark · " + c.gallery.length + " foto" })); }))),
        h("section", {}, h("h3", {}, "Aktivitas terbaru", h("span", { class: "tag-demo", text: "DATA DEMO" })), h("p", { class: "sub", text: "Contoh fiktif untuk menunjukkan tata letak. Aktivitas nyata tidak dilacak." }),
          h("ul", { class: "rows" }, demoActivity.map(([what, who]) => h("li", {}, h("span", { text: what }), h("small", { text: who }))))),
        h("section", {}, h("h3", { text: "Pintasan" }), h("p", { class: "sub", text: "Langsung ke tugas yang sering dipakai." }),
          h("div", { class: "shortcuts" },
            h("button", { class: "btn", type: "button", onclick: () => go("negara") }, "Kelola negara"), h("button", { class: "btn", type: "button", onclick: () => go("landmark") }, "Kelola landmark"),
            h("button", { class: "btn", type: "button", onclick: () => go("linimasa") }, "Kelola linimasa"), h("a", { class: "btn", href: "index.html", target: "_blank", rel: "noopener" }, "Lihat website")))));
  },

  negara() {
    return h("div", {}, header("Kelola Negara", "Seluruh negara pada globe. Enam negara unggulan punya konten lokal terverifikasi; sisanya dibaca otomatis dari Wikipedia dan Wikidata."),
      manager({ noun: "negara", addLabel: "Tambah negara", rows: data.countries, pageSize: 12,
        columns: [
          { label: "Negara", cell: (r) => h("span", { class: "cell-main" }, r.cover ? h("img", { class: "thumb", src: photoOf(r.cover), alt: "", loading: "lazy" }) : /^[A-Za-z]{2}$/.test(r.iso2 || "") ? h("img", { class: "flag", src: "https://flagcdn.com/w40/" + r.iso2.toLowerCase() + ".png", alt: "", loading: "lazy", onerror: (e) => { e.target.style.visibility = "hidden"; } }) : h("span", { class: "flag" }), h("strong", { text: r.name })) },
          { label: "Benua", cell: (r) => r.continent }, { label: "Ibu kota", cell: (r) => r.capital }, { label: "Status konten", cell: (r) => statusCell(r.status) }],
        searchOf: (r) => r.name + " " + r.id + " " + r.continent + " " + r.capital, label: (r) => r.name, preview: (r) => r.isNew ? null : previewOf(r.id),
        tabs: [{ label: "Semua", match: () => true }, ...STATUSES.map((s) => ({ label: s, match: (r) => r.status === s }))],
        fields: [{ name: "name", label: "Nama negara" }, { name: "continent", label: "Benua", type: "select", options: Object.values(CONTINENT) }, { name: "capital", label: "Ibu kota" }, { name: "status", label: "Status konten", type: "select", options: STATUSES }],
        blank: () => ({ name: "", continent: "Asia", capital: "", status: "Draf", id: "", iso2: "", cover: "" }) }));
  },

  peradaban() {
    return h("div", {}, header("Kelola Peradaban", "Enam adegan pada pameran “Jejak Peradaban” di beranda. Judul, periode, dan deskripsi diambil dari konten terverifikasi."),
      manager({ noun: "entri peradaban", addLabel: "Tambah peradaban", rows: data.civs,
        columns: [
          { label: "Sampul", cell: (r) => r.cover ? h("img", { class: "thumb", src: photoOf(r.cover), alt: "", loading: "lazy" }) : "—" },
          { label: "Judul", cell: (r) => h("strong", { text: r.title }) }, { label: "Negara terkait", cell: (r) => r.country }, { label: "Periode", cell: (r) => r.period },
          { label: "Deskripsi", cell: (r) => h("span", { class: "clip", text: r.description }) }, { label: "Status", cell: (r) => statusCell(r.status) }],
        searchOf: (r) => r.title + " " + r.country + " " + r.period, label: (r) => r.title, preview: (r) => r.id ? previewOf(r.id) : null,
        fields: [{ name: "title", label: "Judul" }, countrySelect(), { name: "period", label: "Periode sejarah" }, { name: "description", label: "Deskripsi", type: "textarea" }, { name: "status", label: "Status", type: "select", options: STATUSES }],
        blank: () => ({ title: "", country: countryName(featured[0]), period: "", description: "", status: "Draf", cover: "", id: "" }) }));
  },

  sejarah() {
    return h("div", {}, header("Kelola Sejarah", "Artikel sejarah yang tampil di halaman negara. Teksnya dibaca langsung dari Wikipedia Indonesia, jadi tanggal pembaruan tidak dilacak di sini."),
      manager({ noun: "artikel", addLabel: "Tambah artikel", rows: data.history,
        columns: [{ label: "Judul artikel", cell: (r) => h("strong", { text: r.title }) }, { label: "Negara terkait", cell: (r) => r.country }, { label: "Kategori", cell: (r) => r.category },
          { label: "Status", cell: (r) => statusCell(r.status) }, { label: "Pembaruan", cell: (r) => r.updated }],
        searchOf: (r) => r.title + " " + r.country + " " + r.category, label: (r) => r.title, preview: (r) => r.id ? previewOf(r.id) : null,
        fields: [{ name: "title", label: "Judul artikel" }, countrySelect(), { name: "category", label: "Kategori sejarah" }, { name: "status", label: "Status", type: "select", options: STATUSES }],
        blank: () => ({ title: "", country: countryName(featured[0]), category: "", status: "Draf", updated: "Belum diterbitkan", id: "" }) }));
  },

  landmark() {
    return h("div", {}, header("Kelola Landmark", "Landmark pada pameran beranda dan halaman negara, lengkap dengan foto dari Wikimedia Commons."),
      manager({ noun: "landmark", addLabel: "Tambah landmark", rows: data.landmarks,
        columns: [{ label: "Foto", cell: (r) => r.cover ? h("img", { class: "thumb", src: photoOf(r.cover), alt: "", loading: "lazy" }) : "—" },
          { label: "Landmark", cell: (r) => h("span", {}, h("strong", { text: r.name }), h("span", { class: "sub", text: r.note || "" })) }, { label: "Negara", cell: (r) => r.country }, { label: "Lokasi", cell: (r) => r.place },
          { label: "Periode", cell: (r) => r.period }, { label: "Publikasi", cell: (r) => statusCell(r.status) }],
        searchOf: (r) => r.name + " " + r.country + " " + r.place, label: (r) => r.name, preview: (r) => r.iso ? previewOf(r.iso) : null,
        tabs: [{ label: "Semua", match: () => true }, { label: "Terbit", match: (r) => r.status === "Terbit" }, { label: "Draf", match: (r) => r.status === "Draf" }],
        fields: [{ name: "name", label: "Nama landmark" }, { name: "country", label: "Negara" }, { name: "place", label: "Lokasi", required: false }, { name: "period", label: "Periode sejarah", required: false }, { name: "status", label: "Publikasi", type: "select", options: STATUSES }],
        blank: () => ({ name: "", country: "", place: "", period: "", status: "Draf", cover: "", iso: "", note: "Entri baru" }) }));
  },

  linimasa() {
    return h("div", {}, header("Kelola Linimasa", "Peristiwa pada halaman negara dan linimasa beranda. Setiap baris menyebut sumbernya."),
      manager({ noun: "peristiwa", addLabel: "Tambah peristiwa", rows: data.timeline, pageSize: 12,
        columns: [{ label: "Tahun", cell: (r) => h("strong", { text: r.year }), num: true }, { label: "Peristiwa", cell: (r) => h("span", { class: "clip", text: r.event }) }, { label: "Negara", cell: (r) => r.country },
          { label: "Sumber", cell: (r) => r.sourceUrl ? h("a", { href: r.sourceUrl, target: "_blank", rel: "noopener", text: r.source }) : r.source }],
        searchOf: (r) => r.year + " " + r.event + " " + r.country, label: (r) => r.year + ": " + r.country, preview: (r) => r.iso ? previewOf(r.iso) : null,
        fields: [{ name: "year", label: "Tahun" }, { name: "event", label: "Nama peristiwa", type: "textarea" }, countrySelect(), { name: "source", label: "Rujukan sumber" }],
        blank: () => ({ year: "", event: "", country: countryName(featured[0]), source: "", iso: "", sourceUrl: "" }) }));
  },

  galeri() {
    const grid = h("div", { class: "photo-grid" }), box = h("div", {}), count = h("p", { class: "sub", role: "status", style: "margin-bottom:1rem;color:var(--text-2)" });
    let q = "";
    const paint = () => {
      const list = data.gallery.filter((g) => !q || normalize(g.title + " " + g.country + " " + g.category).includes(q));
      grid.replaceChildren(...list.map((g) => h("figure", {}, h("img", { src: photoOf(g.file), alt: g.title, loading: "lazy" }),
        h("figcaption", {}, h("strong", { text: g.title }), h("small", { text: g.country + " · " + g.category }), h("small", { text: g.source + " · " + g.license }),
          h("div", { class: "bar" }, h("span", { class: "status ok", text: "Terbit" }), actionMenu(g.title, [{ label: "Ubah", run: () => openModal({ title: "Ubah foto", fields: galleryFields, values: g, onSave: (v) => { Object.assign(g, v); paint(); toast(DEMO_SAVED); } }) }, { label: "Hapus", danger: true, run: async () => { if (await confirmDelete("Foto “" + g.title + "” akan dihapus dari galeri ini.")) { data.gallery.splice(data.gallery.indexOf(g), 1); paint(); toast("Dihapus dari galeri (demo)."); } } }]))))));
      count.textContent = list.length + " foto";
    };
    const galleryFields = [{ name: "title", label: "Judul foto" }, countrySelect(), { name: "category", label: "Kategori" }, { name: "source", label: "Sumber" }, { name: "license", label: "Lisensi atau atribusi" }];
    const search = h("input", { class: "input", type: "search", placeholder: "Cari foto", "aria-label": "Cari foto", oninput: () => { q = normalize(search.value.trim()); paint(); } });
    paint();
    box.append(h("div", { class: "toolbar" }, h("div", { class: "search" }, icon("search", 18), search),
      h("button", { class: "btn primary spacer", type: "button", onclick: () => openModal({ title: "Tambah foto", fields: galleryFields, values: { title: "", country: countryName(featured[0]), category: "Galeri negara", source: "Wikimedia Commons", license: "" }, onSave: (v) => { data.gallery.unshift({ ...v, file: "", iso: "" }); paint(); toast("Ditambahkan sementara tanpa berkas gambar (demo)."); } }) }, "+ Tambah foto")), count, grid);
    return h("div", {}, header("Kelola Galeri", "Foto di galeri negara beserta sumber dan lisensinya. Atribusi diambil dari metadata Wikimedia Commons."), box);
  },

  pengguna() {
    return h("div", {}, header("Kelola Pengguna", "Daftar pengguna fiktif untuk demonstrasi. Semua alamat memakai example.com dan tidak merujuk orang nyata."),
      manager({ noun: "pengguna", addLabel: "Tambah pengguna", rows: data.users,
        columns: [{ label: "Nama", cell: (r) => h("span", { class: "cell-main" }, h("span", { class: "avatar", style: "width:30px;height:30px;font-size:.66rem", "aria-hidden": "true", text: r.name.split(" ").map((w) => w[0]).slice(0, 2).join("") }), h("strong", { text: r.name })) },
          { label: "Email", cell: (r) => r.email }, { label: "Peran", cell: (r) => r.role }, { label: "Status", cell: (r) => statusCell(r.status) }],
        searchOf: (r) => r.name + " " + r.email + " " + r.role, label: (r) => r.name,
        tabs: [{ label: "Semua", match: () => true }, ...["Admin", "Editor", "Kontributor", "Pembaca"].map((role) => ({ label: role, match: (r) => r.role === role }))],
        fields: [{ name: "name", label: "Nama (fiktif)" }, { name: "email", label: "Email (example.com)", type: "email" }, { name: "role", label: "Peran", type: "select", options: ["Admin", "Editor", "Kontributor", "Pembaca"] }, { name: "status", label: "Status", type: "select", options: ["Aktif", "Ditangguhkan"] }],
        blank: () => ({ name: "", email: "", role: "Pembaca", status: "Aktif" }) }));
  },

  pengaturan() {
    const panels = {
      Umum: () => h("div", { class: "settings" },
        h("label", { class: "f" }, "Nama website", h("input", { class: "input", value: "TERRA" })),
        h("label", { class: "f" }, "Tagline", h("input", { class: "input", value: "Explore the History of Our World." })),
        h("label", { class: "f" }, "Deskripsi website", h("textarea", { class: "input" }, "Atlas sejarah dunia interaktif. Putar globe 3D, pilih negara, dan baca peradaban, budaya, serta tempat bersejarahnya."))),
      Tampilan: () => h("div", { class: "settings" },
        h("fieldset", { style: "border:0;padding:0;margin:0" }, h("legend", { class: "f", style: "margin-bottom:.6rem;font-size:.66rem;font-weight:600;letter-spacing:.15em;text-transform:uppercase;color:var(--text-2)" }, "Tema dasbor (langsung terlihat)"),
          h("div", { class: "theme-choice" }, [["arang", "Arang (bawaan)", "#0B0D0C"], ["zaitun", "Zaitun tua", "#0D120E"], ["gading", "Gading terang", "#ECE7DB"]].map(([key, label, color]) => h("label", {},
            h("input", { type: "radio", name: "theme", value: key, checked: document.body.dataset.theme === key, onchange: () => { document.body.dataset.theme = key; toast("Tema dasbor diganti (demo, tidak disimpan)."); } }), h("i", { style: "background:" + color }), label)))),
        ...["Putar globe otomatis di beranda", "Tampilkan koordinat pada globe", "Kurangi animasi (menghormati preferensi sistem)"].map((t, i) => h("label", { class: "check" }, h("input", { type: "checkbox", checked: i < 2 }), t))),
      Bahasa: () => h("div", { class: "settings" },
        h("label", { class: "f" }, "Bahasa bawaan", h("select", { class: "input" }, h("option", {}, "Bahasa Indonesia"), h("option", {}, "English"))),
        h("div", { class: "row2" }, h("label", { class: "f" }, "Format tanggal", h("select", { class: "input" }, h("option", {}, "9 Desember 2026"), h("option", {}, "2026-12-09"))), h("label", { class: "f" }, "Satuan koordinat", h("select", { class: "input" }, h("option", {}, "Derajat desimal"), h("option", {}, "Derajat, menit, detik"))))) };
    const body = h("div"), tabs = h("div", { class: "tabs", role: "tablist", "aria-label": "Kelompok pengaturan" });
    const show = (key) => { [...tabs.children].forEach((b) => b.setAttribute("aria-selected", String(b.dataset.key === key))); body.replaceChildren(panels[key](), h("div", { style: "margin-top:1.4rem" }, h("button", { class: "btn primary", type: "button", onclick: () => toast(DEMO_SAVED) }, "Simpan (demo)"))); };
    for (const key of Object.keys(panels)) tabs.append(h("button", { type: "button", role: "tab", "data-key": key, text: key === "Bahasa" ? "Bahasa dan format" : key, onclick: () => show(key) }));
    show("Umum");
    return h("div", {}, header("Pengaturan", "Pengaturan dasar website. Pada prototipe ini tidak ada yang benar-benar tersimpan."), tabs, body);
  }
};

/* ---------- Navigasi antar tampilan ---------- */
const MENU = [["dashboard", "Dashboard", "dash"], ["negara", "Kelola Negara", "globe"], ["peradaban", "Kelola Peradaban", "civ"], ["sejarah", "Kelola Sejarah", "book"], ["landmark", "Kelola Landmark", "pin"],
  ["linimasa", "Kelola Linimasa", "time"], ["galeri", "Kelola Galeri", "image"], ["pengguna", "Kelola Pengguna", "users"], ["pengaturan", "Pengaturan", "gear"]];
const nav = $("#side-nav");
for (const [key, label, ic] of MENU) nav.append(h("button", { type: "button", "data-view": key, onclick: () => go(key) }, icon(ic), label));

function go(key) { if (location.hash !== "#" + key) location.hash = key; else render(); }
function render() {
  const key = views[location.hash.slice(1)] ? location.hash.slice(1) : "dashboard";
  const label = MENU.find((m) => m[0] === key)[1];
  for (const b of nav.children) { if (b.dataset.view === key) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); }
  $("#page-title").textContent = label; document.title = label + " (Prototipe) | TERRA Admin";
  $("#view").replaceChildren(views[key]());
  closeSidebar(); closeMenus();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", render);

// Sidebar responsif
const sidebar = $("#sidebar"), scrim = $("#scrim"), menuBtn = $("#menu-btn");
function closeSidebar() { sidebar.classList.remove("open"); scrim.classList.remove("open"); menuBtn.setAttribute("aria-expanded", "false"); }
menuBtn.addEventListener("click", () => { const open = sidebar.classList.toggle("open"); scrim.classList.toggle("open", open); menuBtn.setAttribute("aria-expanded", String(open)); });
scrim.addEventListener("click", closeSidebar);

render();
