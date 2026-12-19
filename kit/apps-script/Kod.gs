/**
 * Roster Kit: Apps Script untuk Google Sheet jawatankuasa peperiksaan.
 *
 * Fungsi:
 *  1. Senarai semak kualiti (quality gate): status tidak boleh ditukar kepada "Siap"
 *     selagi peringkat sebelumnya belum Siap atau senarai semak peringkat itu belum lengkap.
 *  2. Jejak audit automatik: setiap perubahan status dan tanda senarai semak direkod dalam tab Log.
 *  3. Cop masa "Kemas kini" pada baris kursus.
 *  4. Emel automatik kepada peranan seterusnya.
 *  5. Web App (doGet) yang menghantar JSON untuk papan pemuka. Hanya lajur awam dihantar:
 *     emel, ulasan Vetter dan pautan fail tidak pernah keluar dari Sheet.
 *
 * Pasang: lihat PANDUAN.md. Selepas tampal kod ini, buka Sheet semula dan pilih
 * menu Roster Kit > 1. Sediakan Sheet.
 */

var TAB = {
  status: "Status", semakan: "Semakan", senarai: "SenaraiSemak", tarikh: "Tarikh",
  hebahan: "Hebahan", log: "Log", peranan: "Peranan", tetapan: "Tetapan"
};
var STATUS_LIST = ["Belum mula", "Dalam proses", "Siap", "Perlu pindaan"];
var STAGES = [
  { key: "draf",    col: "Status Draf",    person: "AJK",    role: "AJK",    label: "Draf" },
  { key: "semakan", col: "Status Semakan", person: "Vetter", role: "Vetter", label: "Semakan" },
  { key: "rp",      col: "Status RP",      person: "RP",     role: "RP",     label: "RP" }
];

// ---------------------------------------------------------------- menu
function onOpen() {
  SpreadsheetApp.getUi().createMenu("Roster Kit")
    .addItem("1. Sediakan Sheet (dropdown, kotak semak, pencetus)", "sediakan")
    .addItem("2. Jana baris senarai semak untuk kursus baharu", "janaSemakan")
    .addItem("3. Lindungi lajur ikut peranan", "lindungiIkutPeranan")
    .addToUi();
}

function sediakan() {
  var ss = SpreadsheetApp.getActive();
  [TAB.log].forEach(function (n) {
    if (!ss.getSheetByName(n)) ss.insertSheet(n).appendRow(["Masa", "Oleh", "Kod", "Lajur", "Dari", "Kepada"]);
  });
  var st = sheet(TAB.status), h = headers(st);
  var rule = SpreadsheetApp.newDataValidation().requireValueInList(STATUS_LIST, true).setAllowInvalid(false).build();
  var rows = Math.max(st.getMaxRows() - 1, 1);
  STAGES.forEach(function (s) {
    var c = h.indexOf(s.col) + 1;
    if (c > 0) st.getRange(2, c, rows, 1).setDataValidation(rule);
  });
  // Warna: Siap biru, Perlu pindaan ungu, Dalam proses kuning.
  var cf = []; // diganti setiap kali dijalankan supaya tidak berganda
  var colors = { "Siap": ["#DCE6FF", "#1E3A8A"], "Dalam proses": ["#FFF1D6", "#7A4F00"], "Perlu pindaan": ["#EDE4FF", "#4C1D95"] };
  STAGES.forEach(function (s) {
    var c = h.indexOf(s.col) + 1; if (c < 1) return;
    var r = st.getRange(2, c, rows, 1);
    Object.keys(colors).forEach(function (v) {
      cf.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(v)
        .setBackground(colors[v][0]).setFontColor(colors[v][1]).setRanges([r]).build());
    });
  });
  st.setConditionalFormatRules(cf);
  janaSemakan();
  // Pencetus boleh pasang (installable) diperlukan untuk emel dan perlindungan tab Log.
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === "padaEdit"; });
  if (!has) ScriptApp.newTrigger("padaEdit").forSpreadsheet(ss).onEdit().create();
  ss.toast("Sheet sedia. Pencetus audit dan emel telah dipasang.", "Roster Kit", 8);
}

/** Tambah baris Semakan (satu untuk setiap kursus x peringkat) yang belum ada, dengan kotak semak. */
function janaSemakan() {
  var ss = SpreadsheetApp.getActive();
  var sm = ss.getSheetByName(TAB.semakan) || ss.insertSheet(TAB.semakan);
  var items = checklistItems();
  var maxN = Math.max(items.draf.length, items.semakan.length, items.rp.length, 1);
  var head = ["Kod", "Peringkat"];
  for (var i = 1; i <= maxN; i++) head.push("Item " + i);
  sm.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight("bold");
  var have = {};
  values(sm).forEach(function (r) { have[r[0] + "|" + r[1]] = true; });
  var kods = values(sheet(TAB.status)).map(function (r) { return String(r[0]).trim(); }).filter(String);
  var add = [];
  // Disusun ikut peringkat supaya setiap peringkat ialah satu blok baris (mudah dilindungi).
  STAGES.forEach(function (s) {
    kods.forEach(function (k) {
      if (!have[k + "|" + s.key]) {
        var row = [k, s.key];
        for (var i = 0; i < maxN; i++) row.push(false);
        add.push(row);
      }
    });
  });
  if (add.length) sm.getRange(sm.getLastRow() + 1, 1, add.length, head.length).setValues(add);
  var n = sm.getLastRow() - 1;
  if (n > 0) {
    sm.getRange(2, 3, n, maxN).insertCheckboxes();
    sm.getRange(2, 1, n, head.length).sort([{ column: 2, ascending: true }, { column: 1, ascending: true }]);
  }
}

/** Lindungi lajur status supaya setiap peranan hanya boleh edit lajurnya. Lead (dan pemilik) boleh edit semua. */
function lindungiIkutPeranan() {
  var ss = SpreadsheetApp.getActive();
  var people = values(sheet(TAB.peranan));
  var emails = function (role) {
    return people.filter(function (r) { return norm(r[2]) === norm(role) && r[1]; }).map(function (r) { return String(r[1]).trim(); });
  };
  var leads = emails("Lead");
  // Buang perlindungan lama yang dibuat oleh skrip ini.
  ss.getProtections(SpreadsheetApp.ProtectionType.RANGE).concat(ss.getProtections(SpreadsheetApp.ProtectionType.SHEET))
    .forEach(function (p) { if (/^RosterKit:/.test(p.getDescription())) p.remove(); });
  var st = sheet(TAB.status), h = headers(st), rows = Math.max(st.getMaxRows() - 1, 1);
  STAGES.forEach(function (s) {
    var c = h.indexOf(s.col) + 1; if (c < 1) return;
    protect(st.getRange(2, c, rows, 1), "RosterKit: " + s.col, leads.concat(emails(s.role)));
  });
  // Lajur lain di tab Status: Lead sahaja.
  h.forEach(function (name, i) {
    if (STAGES.some(function (s) { return s.col === name; })) return;
    protect(st.getRange(1, i + 1, st.getMaxRows(), 1), "RosterKit: " + name, leads);
  });
  // Tab Semakan: setiap blok peringkat hanya untuk peranan itu.
  var sm = sheet(TAB.semakan), data = values(sm);
  STAGES.forEach(function (s) {
    var first = -1, last = -1;
    data.forEach(function (r, i) { if (r[1] === s.key) { if (first < 0) first = i; last = i; } });
    if (first >= 0) protect(sm.getRange(first + 2, 3, last - first + 1, sm.getLastColumn() - 2), "RosterKit: Semakan " + s.label, leads.concat(emails(s.role)));
  });
  // Tab yang hanya Lead edit. Log: tiada sesiapa kecuali pemilik (skrip menulis sebagai pemilik).
  [TAB.peranan, TAB.tarikh, TAB.hebahan, TAB.senarai, TAB.tetapan].forEach(function (n) {
    var sh = ss.getSheetByName(n); if (sh) protectSheet(sh, "RosterKit: " + n, leads);
  });
  var lg = ss.getSheetByName(TAB.log); if (lg) protectSheet(lg, "RosterKit: Log", []);
  ss.toast("Perlindungan dipasang mengikut tab Peranan.", "Roster Kit", 8);
}

function protect(range, desc, editors) {
  var p = range.protect().setDescription(desc);
  setEditors(p, editors);
}
function protectSheet(sh, desc, editors) {
  var p = sh.protect().setDescription(desc);
  setEditors(p, editors);
}
function setEditors(p, editors) {
  var me = Session.getEffectiveUser();
  p.addEditor(me);
  p.removeEditors(p.getEditors().filter(function (u) { return u.getEmail() !== me.getEmail(); }));
  if (p.canDomainEdit()) p.setDomainEdit(false);
  var uniq = editors.filter(function (e, i) { return e && editors.indexOf(e) === i; });
  if (uniq.length) p.addEditors(uniq);
}

// ---------------------------------------------------------------- edit trigger
function padaEdit(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet(), name = sh.getName();
  if (e.range.getRow() < 2) return;
  if (e.range.getNumRows() > 1 || e.range.getNumColumns() > 1) {
    if (name === TAB.status || name === TAB.semakan) {
      writeLog(e, "", "(suntingan berbilang sel " + e.range.getA1Notation() + ")", "", "");
    }
    return;
  }
  if (name === TAB.status) onStatusEdit(e, sh);
  else if (name === TAB.semakan) onSemakanEdit(e, sh);
}

function onStatusEdit(e, st) {
  var h = headers(st), col = h[e.range.getColumn() - 1];
  var stage = STAGES.filter(function (s) { return s.col === col; })[0];
  if (!stage) return;
  var row = e.range.getRow();
  var rec = rowObject(st, row, h);
  var kod = String(rec["Kod"] || "").trim();
  var from = e.oldValue || "Belum mula";
  var to = String(e.value == null ? e.range.getValue() : e.value);

  if (to === "Siap") {
    var why = gateProblem(kod, stage, rec);
    if (why) {
      e.range.setValue(from);
      writeLog(e, kod, col, from, "Siap (DITOLAK: " + why + ")");
      SpreadsheetApp.getActive().toast(why, "Belum boleh tanda Siap", 10);
      return;
    }
  }
  stamp(st, row, h);
  writeLog(e, kod, col, from, to);
  notify(stage, to, rec);
}

function gateProblem(kod, stage, rec) {
  var idx = STAGES.indexOf(stage);
  for (var i = 0; i < idx; i++) {
    if (rec[STAGES[i].col] !== "Siap") return STAGES[i].label + " belum Siap untuk " + kod + ".";
  }
  var items = checklistItems()[stage.key];
  if (!items.length) return "";
  var ticks = checklistRow(kod, stage.key);
  if (!ticks) return "Tiada baris senarai semak " + stage.label + " untuk " + kod + ". Jalankan menu Roster Kit > 2.";
  var missing = items.filter(function (_, i) { return ticks[i] !== true; });
  if (missing.length) return "Senarai semak " + stage.label + " belum lengkap (" + (items.length - missing.length) + "/" + items.length + "). Tertinggal: " + missing.join("; ");
  return "";
}

function onSemakanEdit(e, sm) {
  var c = e.range.getColumn();
  if (c < 3) return;
  var r = sm.getRange(e.range.getRow(), 1, 1, 2).getValues()[0];
  var kod = String(r[0]).trim(), key = String(r[1]).trim();
  var stage = STAGES.filter(function (s) { return s.key === key; })[0];
  if (!stage) return;
  var to = String(e.value == null ? e.range.getValue() : e.value).toUpperCase();
  var from = String(e.oldValue == null ? !(to === "TRUE") : e.oldValue).toUpperCase();
  writeLog(e, kod, "Semak " + stage.label + " #" + (c - 2), from, to);
  var st = sheet(TAB.status), h = headers(st);
  var row = findRow(st, kod);
  if (row) {
    stamp(st, row, h);
    // Jika item dibuang tanda selepas Siap, kembalikan status kepada Dalam proses.
    var sc = h.indexOf(stage.col) + 1;
    if (to === "FALSE" && sc > 0 && st.getRange(row, sc).getValue() === "Siap") {
      st.getRange(row, sc).setValue("Dalam proses");
      writeLog(e, kod, stage.col, "Siap", "Dalam proses (item senarai semak dibuang tanda)");
    }
  }
}

function stamp(st, row, h) {
  var c = h.indexOf("Kemas kini") + 1;
  if (c > 0) st.getRange(row, c).setValue(new Date());
}

function writeLog(e, kod, lajur, dari, kepada) {
  var lg = SpreadsheetApp.getActive().getSheetByName(TAB.log);
  if (!lg) lg = SpreadsheetApp.getActive().insertSheet(TAB.log);
  if (lg.getLastRow() === 0) lg.appendRow(["Masa", "Oleh", "Kod", "Lajur", "Dari", "Kepada"]);
  lg.appendRow([new Date(), whoName(e), kod, lajur, dari, kepada]);
}

function whoName(e) {
  var email = "";
  try { email = (e && e.user && e.user.getEmail && e.user.getEmail()) || Session.getActiveUser().getEmail(); } catch (err) {}
  if (!email) return "(tidak diketahui)";
  var p = values(sheet(TAB.peranan)).filter(function (r) { return norm(r[1]) === norm(email); })[0];
  return p ? String(p[0]) : email.split("@")[0];
}

/** Emel kepada orang seterusnya dalam aliran. */
function notify(stage, to, rec) {
  var kod = rec["Kod"], nama = rec["Kursus"];
  var target = null, msg = "";
  if (stage.key === "draf" && to === "Siap") { target = rec["Vetter"]; msg = "Draf sedia untuk disemak."; }
  else if (stage.key === "semakan" && to === "Perlu pindaan") { target = rec["AJK"]; msg = "Vetter mengembalikan kertas untuk pindaan. Sila rujuk tab Ulasan."; }
  else if (stage.key === "semakan" && to === "Siap") { target = rec["RP"]; msg = "Kertas lulus semakan Vetter dan sedia untuk pengesahan RP."; }
  else if (stage.key === "rp" && to === "Siap") { target = "__lead__"; msg = "RP telah mengesahkan kertas. Sedia untuk diserahkan."; }
  if (!target) return;
  var people = values(sheet(TAB.peranan));
  var to_ = target === "__lead__"
    ? people.filter(function (r) { return norm(r[2]) === "lead"; }).map(function (r) { return r[1]; })
    : people.filter(function (r) { return norm(r[0]) === norm(target); }).map(function (r) { return r[1]; });
  to_ = to_.filter(String);
  if (!to_.length) return;
  var url = SpreadsheetApp.getActive().getUrl();
  try {
    MailApp.sendEmail({
      to: to_.join(","),
      subject: "[Roster Kit] " + kod + " " + nama + ": " + stage.col + " = " + to,
      body: msg + "\n\nKursus: " + kod + " " + nama + "\nSheet: " + url + "\n\nEmel ini dihantar secara automatik oleh Roster Kit."
    });
  } catch (err) {
    console.warn("Emel gagal: " + err);
  }
}

// ---------------------------------------------------------------- web app
/**
 * Web App.
 *  - Tanpa parameter: papan pemuka penuh (Papan.html) dengan data Sheet dibenamkan.
 *    Sesuai apabila akses dihadkan kepada staf organisasi (contohnya "Anyone within UiTM").
 *  - ?format=json: JSON sahaja, untuk papan pemuka di GitHub Pages (perlu akses "Anyone").
 */
function doGet(e) {
  var data = bacaData();
  if (e && e.parameter && e.parameter.format === "json") {
    return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
  }
  var t = HtmlService.createTemplateFromFile("Papan");
  t.dataJson = JSON.stringify(data).replace(/</g, "\\u003c");
  return t.evaluate()
    .setTitle("Roster Kit · Papan pemuka")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

function bacaData() {
  var ss = SpreadsheetApp.getActive();
  var tet = {};
  values(ss.getSheetByName(TAB.tetapan)).forEach(function (r) { tet[norm(r[0])] = r[1]; });
  var st = sheet(TAB.status), h = headers(st);
  var kursus = st.getLastRow() < 2 ? [] : st.getRange(2, 1, st.getLastRow() - 1, h.length).getValues()
    .filter(function (r) { return String(r[0]).trim(); })
    .map(function (r) {
      var o = {}; h.forEach(function (k, i) { o[k] = r[i]; });
      return {
        kod: str(o["Kod"]), nama: str(o["Kursus"]), jabatan: str(o["Jabatan"]),
        ajk: str(o["AJK"]), vetter: str(o["Vetter"]), rp: str(o["RP"]),
        status: { draf: str(o["Status Draf"]) || "Belum mula", semakan: str(o["Status Semakan"]) || "Belum mula", rp: str(o["Status RP"]) || "Belum mula" },
        kemaskini: iso(o["Kemas kini"])
      };
    });
  var semakan = {};
  values(ss.getSheetByName(TAB.semakan)).forEach(function (r) {
    var k = str(r[0]); if (!k) return;
    semakan[k] = semakan[k] || {};
    semakan[k][str(r[1])] = r.slice(2).map(function (v) { return v === true; });
  });
  var out = {
    meta: {
      tajuk: str(tet["tajuk"]) || ss.getName(), organisasi: str(tet["organisasi"]), nota: str(tet["nota"]),
      sumber: "sheet", dijana: iso(new Date())
    },
    hebahan: values(ss.getSheetByName(TAB.hebahan)).filter(function (r) { return r[1]; })
      .map(function (r) { return { tarikh: iso(r[0]).slice(0, 10), mesej: str(r[1]) }; }).reverse(),
    tarikh: values(ss.getSheetByName(TAB.tarikh)).filter(function (r) { return r[3]; })
      .map(function (r) { return { peringkat: norm(r[0]), label: str(r[1]), pemilik: str(r[2]), mula: iso(r[3]).slice(0, 10), tamat: iso(r[4] || r[3]).slice(0, 10) }; }),
    kursus: kursus,
    senaraiSemak: checklistItems(),
    semakan: semakan,
    log: values(ss.getSheetByName(TAB.log)).slice(-500).reverse()
      .map(function (r) { return { masa: iso(r[0]), oleh: str(r[1]), kod: str(r[2]), lajur: str(r[3]), dari: str(r[4]), kepada: str(r[5]) }; })
  };
  return out;
}

// ---------------------------------------------------------------- helpers
function sheet(n) {
  var sh = SpreadsheetApp.getActive().getSheetByName(n);
  if (!sh) throw new Error("Tab '" + n + "' tidak dijumpai. Import templat dahulu.");
  return sh;
}
function headers(sh) { return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); }); }
function values(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues();
}
function rowObject(sh, row, h) {
  var r = sh.getRange(row, 1, 1, h.length).getValues()[0], o = {};
  h.forEach(function (k, i) { o[k] = r[i]; });
  return o;
}
function findRow(sh, kod) {
  var col = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
  for (var i = 0; i < col.length; i++) if (String(col[i][0]).trim() === kod) return i + 2;
  return 0;
}
function checklistItems() {
  var out = { draf: [], semakan: [], rp: [] };
  values(SpreadsheetApp.getActive().getSheetByName(TAB.senarai)).forEach(function (r) {
    var k = norm(r[0]); if (out[k] && r[1]) out[k].push(str(r[1]));
  });
  return out;
}
function checklistRow(kod, key) {
  var r = values(SpreadsheetApp.getActive().getSheetByName(TAB.semakan))
    .filter(function (x) { return str(x[0]) === kod && str(x[1]) === key; })[0];
  return r ? r.slice(2) : null;
}
function norm(s) { return String(s == null ? "" : s).trim().toLowerCase(); }
function str(s) { return s == null ? "" : String(s).trim(); }
function iso(v) {
  // Zon waktu Sheet (Fail > Tetapan), bukan zon waktu projek skrip, supaya masa sama seperti yang dipaparkan dalam Sheet.
  if (Object.prototype.toString.call(v) === "[object Date]" && !isNaN(v)) {
    return Utilities.formatDate(v, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), "yyyy-MM-dd'T'HH:mm:ss");
  }
  return str(v);
}
