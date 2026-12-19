/* Roster Kit: papan pemuka kemajuan peperiksaan.
   Membaca JSON daripada Web App Apps Script (config.sumberUrl) atau fail demo. */
(function () {
  "use strict";

  var CFG = window.ROSTER_KIT_CONFIG || {};
  var STAGES = ["draf", "semakan", "rp"];
  var STAGE_NAME = { draf: "Draf", semakan: "Semakan", rp: "Pengesahan RP" };
  var STAGE_COL = { draf: "Status Draf", semakan: "Status Semakan", rp: "Status RP" };
  var ROLE_OF = { draf: "ajk", semakan: "vetter", rp: "rp" };
  var BULAN = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogo", "Sep", "Okt", "Nov", "Dis"];
  var DAY = 86400000;

  var params = new URLSearchParams(location.search);
  var state = {
    data: null,
    anon: params.get("anon") === "1",
    dept: null,
    role: "lead",
    today: null,
    sourceLabel: ""
  };

  // ---------- util ----------
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function parseDate(s) {
    if (!s) return null;
    if (s instanceof Date) return s;
    var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
    if (!m) { var d = new Date(s); return isNaN(d) ? null : d; }
    return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  }
  function dayStart(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function daysBetween(a, b) { return Math.round((dayStart(b) - dayStart(a)) / DAY); }
  function fmtDate(d) { return d ? d.getDate() + " " + BULAN[d.getMonth()] : ""; }
  function fmtDateTime(d) {
    if (!d) return "";
    var h = d.getHours(), m = String(d.getMinutes()).padStart(2, "0");
    var ap = h < 12 ? "pagi" : h < 19 ? "petang" : "malam";
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return fmtDate(d) + " " + d.getFullYear() + ", " + h12 + ":" + m + " " + ap;
  }
  function ago(d) {
    var n = daysBetween(d, state.today);
    if (n <= 0) return "Hari ini";
    if (n === 1) return "Semalam";
    return n + " hari lalu";
  }
  function norm(s) { return String(s || "").trim().toLowerCase(); }
  function statusKey(s) {
    var v = norm(s);
    if (v === "siap") return "siap";
    if (v === "dalam proses" || v === "proses") return "proses";
    if (v === "perlu pindaan" || v === "pindaan") return "pindaan";
    return "belum";
  }
  var CHIP_LABEL = { siap: "Siap", proses: "Proses", belum: "Belum", pindaan: "Pindaan", lewat: "Lewat" };
  function chip(key, label) { return '<span class="chip c-' + key + '">' + esc(label || CHIP_LABEL[key]) + "</span>"; }
  function download(name, text) {
    var blob = new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }
  function csv(rows) {
    return rows.map(function (r) {
      return r.map(function (c) {
        c = String(c == null ? "" : c);
        return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c;
      }).join(",");
    }).join("\n") + "\n";
  }

  // ---------- names / anonymous mode ----------
  var anonMap = {};
  function buildAnon(d) {
    anonMap = {};
    var n = 0;
    function add(p) { if (p && !(p in anonMap)) anonMap[p] = "Ahli-" + String(++n).padStart(2, "0"); }
    d.kursus.forEach(function (k) { add(k.ajk); add(k.vetter); add(k.rp); });
    d.log.forEach(function (l) { add(l.oleh); });
  }
  function nm(p) {
    if (!p) return "Belum dilantik";
    return state.anon ? (anonMap[p] || "Ahli") : p;
  }

  // ---------- model ----------
  function stageOf(k) {
    for (var i = 0; i < STAGES.length; i++) if (statusKey(k.status[STAGES[i]]) !== "siap") return STAGES[i];
    return null;
  }
  function deadline(stage) {
    var t = state.data.tarikh.filter(function (x) { return x.peringkat === stage; })[0];
    return t ? parseDate(t.tamat) : null;
  }
  function lateDays(k) {
    var s = stageOf(k); if (!s) return 0;
    var dl = deadline(s); if (!dl) return 0;
    var n = daysBetween(dl, state.today);
    return n > 0 ? n : 0;
  }
  function staleDays(k) { var d = parseDate(k.kemaskini); return d ? daysBetween(d, state.today) : 0; }
  function isStale(k) { return stageOf(k) && staleDays(k) > (CFG.hariTidakDikemasKini || 7); }
  function isAmend(k) { return statusKey(k.status.semakan) === "pindaan"; }
  function ownerRole(k) {
    var s = stageOf(k); if (!s) return null;
    if (s === "semakan" && isAmend(k)) return "ajk";
    return ROLE_OF[s];
  }
  function ownerName(k) {
    var r = ownerRole(k);
    return r === "ajk" ? k.ajk : r === "vetter" ? k.vetter : r === "rp" ? k.rp : "";
  }
  function checks(k, stage) {
    var c = (state.data.semakan[k.kod] || {})[stage] || [];
    var items = state.data.senaraiSemak[stage] || [];
    var done = 0;
    for (var i = 0; i < items.length; i++) if (c[i] === true || norm(c[i]) === "true") done++;
    return { done: done, total: items.length, ticks: items.map(function (_, i) { return c[i] === true || norm(c[i]) === "true"; }) };
  }
  function pctOf(list) {
    var t = list.length * 3, n = 0;
    list.forEach(function (k) { STAGES.forEach(function (s) { if (statusKey(k.status[s]) === "siap") n++; }); });
    return t ? Math.round(n / t * 100) : 0;
  }

  // ---------- render ----------
  function render() {
    var d = state.data;
    document.body.classList.toggle("is-anon", state.anon);
    $("btn-biasa").setAttribute("aria-pressed", state.anon ? "false" : "true");
    $("btn-anon").setAttribute("aria-pressed", state.anon ? "true" : "false");
    $("anon-nota").hidden = !state.anon;

    $("tajuk").textContent = d.meta.tajuk + (d.meta.organisasi ? " · " + d.meta.organisasi : "");
    $("nota").textContent = d.meta.nota || "";
    $("pill-sumber").innerHTML = "<b>Sumber:</b> " + esc(state.sourceLabel);
    $("pill-masa").textContent = "Dibaca " + fmtDateTime(parseDate(d.meta.dijana) || new Date());
    $("foot-sumber").textContent = d.meta.sumber === "demo" ? "Data rekaan untuk demonstrasi" : "Data langsung daripada Google Sheet";

    renderHebahan(d); renderKpi(d); renderGantt(d); renderDept(d); renderRole(d);
    renderWarn(d); renderGate(d); renderTable(d); renderLog(d);
  }

  function renderHebahan(d) {
    var h = (d.hebahan || []).filter(function (x) { return x.mesej; });
    $("hebahan").hidden = !h.length;
    $("hebahan").innerHTML = h.slice(0, 3).map(function (x) {
      return '<div class="h-item"><span class="h-tag">Hebahan lead · ' + esc(fmtDate(parseDate(x.tarikh))) +
        '</span><span>' + esc(x.mesej) + "</span></div>";
    }).join("");
  }

  function renderKpi(d) {
    var K = d.kursus;
    var rp = K.filter(function (k) { return statusKey(k.status.rp) === "siap"; }).length;
    var amend = K.filter(isAmend).length;
    var late = K.filter(function (k) { return lateDays(k) > 0; }).length;
    var stale = K.filter(isStale).length;
    var next = d.tarikh.map(function (t) { return { t: t, e: parseDate(t.tamat) }; })
      .filter(function (x) { return x.e && daysBetween(state.today, x.e) >= 0; })
      .sort(function (a, b) { return a.e - b.e; })[0];
    var pct = pctOf(K);
    var nextHtml = next
      ? '<div class="v">' + daysBetween(state.today, next.e) + ' <small>hari</small></div><div class="s">' + esc(next.t.label) + " · " + esc(fmtDate(next.e)) + "</div>"
      : '<div class="v">-</div><div class="s">Tiada tarikh akan datang</div>';
    $("kpi").innerHTML =
      '<div class="k"><div class="l">Kemajuan keseluruhan</div><div class="v">' + pct + '%</div><div class="bar"><span style="width:' + pct + '%"></span></div></div>' +
      '<div class="k"><div class="l">Disahkan RP</div><div class="v">' + rp + " <small>/ " + K.length + '</small></div><div class="s">sedia diserahkan</div></div>' +
      '<div class="k"><div class="l">Tarikh akhir seterusnya</div>' + nextHtml + "</div>" +
      '<div class="k amend"><div class="l">Perlu pindaan</div><div class="v">' + amend + '</div><div class="s">dikembalikan oleh Vetter</div></div>' +
      '<div class="k late"><div class="l">Lewat tarikh akhir</div><div class="v">' + late + '</div><div class="s">' + stale + " juga tidak dikemas kini &gt; " + (CFG.hariTidakDikemasKini || 7) + " hari</div></div>";
  }

  function renderGantt(d) {
    var T = d.tarikh.map(function (t) { return { t: t, s: parseDate(t.mula), e: parseDate(t.tamat) }; }).filter(function (x) { return x.s && x.e; });
    if (!T.length) { $("gantt").innerHTML = '<p class="muted">Tiada tarikh dalam tab Tarikh.</p>'; return; }
    var min = new Date(Math.min.apply(null, T.map(function (x) { return x.s; })));
    var max = new Date(Math.max.apply(null, T.map(function (x) { return x.e; })));
    min = new Date(min - 3 * DAY); max = new Date(+max + 7 * DAY);
    var span = (max - min) || DAY;
    var pos = function (dt) { return Math.max(0, Math.min(100, (dt - min) / span * 100)); };
    var ticks = "", t0 = dayStart(min);
    while (t0.getDay() !== 1) t0 = new Date(+t0 + DAY);
    var step = span / DAY > 100 ? 14 : 7;
    for (var t = t0; t <= max; t = new Date(+t + step * DAY)) {
      ticks += '<span style="left:' + pos(t).toFixed(2) + '%">' + fmtDate(t) + "</span>";
    }
    var K = d.kursus;
    var rows = T.map(function (x) {
      var l = pos(x.s), r = pos(new Date(+x.e + DAY)), w = Math.max(r - l, 0.8);
      var name = '<span class="g-name"><b>' + esc(x.t.label) + "</b><span>" + esc(x.t.pemilik ? x.t.pemilik + " · " : "") +
        esc(fmtDate(x.s) + (+x.s === +x.e ? "" : "–" + fmtDate(x.e))) + "</span></span>";
      if (+x.s === +x.e) {
        return '<div class="g-row">' + name + '<div class="g-track"><span class="g-ms" style="left:' + l.toFixed(2) + '%" aria-hidden="true"></span>' +
          '<span class="g-pct" style="left:calc(' + l.toFixed(2) + '% + 14px)">' + esc(fmtDate(x.s)) + "</span></div></div>";
      }
      var p = null;
      if (STAGES.indexOf(x.t.peringkat) >= 0) {
        p = K.length ? Math.round(K.filter(function (k) { return statusKey(k.status[x.t.peringkat]) === "siap"; }).length / K.length * 100) : 0;
      }
      return '<div class="g-row">' + name + '<div class="g-track"><div class="g-bar" style="left:' + l.toFixed(2) + "%;width:" + w.toFixed(2) + '%">' +
        (p == null ? "" : '<span style="width:' + p + '%"></span>') + "</div>" +
        (p == null ? "" : '<span class="g-pct" style="left:calc(' + (l + w).toFixed(2) + '% + 8px)">' + p + "%</span>") + "</div></div>";
    }).join("");
    var tp = pos(state.today);
    var todayHtml = state.today >= min && state.today <= max
      ? '<div class="g-today" style="left:calc(210px + (100% - 210px) * ' + (tp / 100).toFixed(4) + ')" aria-hidden="true"></div>' +
        '<span class="g-today-l" style="left:calc(210px + (100% - 210px) * ' + (tp / 100).toFixed(4) + ' + 6px)">Hari ini</span>'
      : "";
    $("gantt").innerHTML = '<div class="g-head"><span>Peringkat</span><div class="g-ticks">' + ticks + "</div></div>" +
      '<div class="gantt-pad" style="position:relative">' + rows + todayHtml + "</div>";
  }

  function depts(d) {
    var seen = [], out = [];
    d.kursus.forEach(function (k) { if (seen.indexOf(k.jabatan) < 0) { seen.push(k.jabatan); out.push(k.jabatan); } });
    return out;
  }

  function renderDept(d) {
    $("jabatan").innerHTML = depts(d).map(function (j, idx) {
      var list = d.kursus.filter(function (k) { return k.jabatan === j; });
      var lt = list.filter(function (k) { return lateDays(k) > 0; }).length;
      var cnt = function (s) { return list.filter(function (k) { return statusKey(k.status[s]) === "siap"; }).length + "/" + list.length; };
      var p = pctOf(list);
      return '<button type="button" class="dept" data-dept="' + idx + '" aria-pressed="' + (state.dept === j) + '">' +
        '<span class="t"><b>' + esc(j) + "</b><span>" + p + "% · " + list.length + " kursus</span></span>" +
        '<span class="bar lg"><span style="width:' + p + '%"></span></span>' +
        '<span class="m"><span>Draf ' + cnt("draf") + "</span><span>Semakan " + cnt("semakan") + "</span><span>RP " + cnt("rp") + "</span>" +
        '<span class="' + (lt ? "bad" : "ok") + '">' + (lt ? lt + " lewat" : "Ikut jadual") + "</span></span></button>";
    }).join("");
    var all = depts(d);
    Array.prototype.forEach.call($("jabatan").querySelectorAll(".dept"), function (b) {
      b.addEventListener("click", function () {
        var j = all[+b.dataset.dept];
        state.dept = state.dept === j ? null : j;
        renderDept(d); renderTable(d);
      });
    });
  }

  var ROLES = [
    { id: "lead", label: "Lead", note: "Lead melihat semua kursus yang lewat, tersekat atau belum lengkap pelantikan, untuk disusuli." },
    { id: "ajk", label: "AJK", note: "AJK (Author) edit lajur Status Draf sahaja. Senarai ini: draf belum siap dan kertas yang dikembalikan untuk pindaan." },
    { id: "vetter", label: "Vetter", note: "Vetter edit lajur Status Semakan sahaja. Senarai ini: draf yang sedia disemak." },
    { id: "rp", label: "RP", note: "RP edit lajur Status RP sahaja. Senarai ini: kertas yang sudah lulus semakan." }
  ];

  function renderRole(d) {
    $("peranan-btn").innerHTML = ROLES.map(function (r) {
      return '<button type="button" data-role="' + r.id + '" aria-pressed="' + (state.role === r.id) + '">' + r.label + "</button>";
    }).join("");
    Array.prototype.forEach.call($("peranan-btn").querySelectorAll("button"), function (b) {
      b.addEventListener("click", function () { state.role = b.dataset.role; renderRole(d); });
    });
    $("peranan-nota").textContent = ROLES.filter(function (r) { return r.id === state.role; })[0].note;
    var q = d.kursus.filter(function (k) {
      if (!stageOf(k)) return false;
      if (state.role === "lead") return lateDays(k) > 0 || isStale(k) || !k.rp || !k.vetter;
      return ownerRole(k) === state.role;
    });
    q.sort(function (a, b) { return lateDays(b) - lateDays(a); });
    $("peranan").innerHTML = q.length ? q.map(function (k) {
      var s = stageOf(k), lt = lateDays(k), dl = deadline(s);
      var what = isAmend(k) && s === "semakan" ? "Buat pindaan dan hantar semula"
        : state.role === "lead" ? "Tersekat di " + STAGE_NAME[s]
        : { draf: "Siapkan draf", semakan: "Semak draf", rp: "Sahkan kertas" }[s];
      var tag = lt ? chip("lewat", "Lewat " + lt + " hari") : chip("belum", dl ? fmtDate(dl) : "-");
      return '<div class="item"><div class="t"><b>' + esc(k.kod + " " + k.nama) + "</b>" + tag + '</div><div class="d">' +
        esc(what) + " · " + esc(nm(ownerName(k))) + "</div></div>";
    }).join("") : '<p class="muted">Tiada kerja menunggu untuk peranan ini.</p>';
  }

  function renderWarn(d) {
    var hs = CFG.hariTidakDikemasKini || 7, hp = CFG.hariPindaanTertangguh || 3;
    $("peraturan").innerHTML = "Peraturan tetap, bukan AI: <b>lewat</b> tarikh akhir peringkat · <b>tidak dikemas kini</b> lebih " + hs +
      " hari · <b>pindaan</b> belum dihantar semula lebih " + hp + " hari · <b>tiada Vetter atau RP</b> dilantik.";
    var W = [];
    d.kursus.forEach(function (k) {
      var s = stageOf(k);
      if (!s) return;
      if (!k.vetter) W.push({ k: k, kind: "Tiada Vetter", det: "Vetter belum dilantik dalam tab Status", who: "Lead", n: 999 });
      if (!k.rp) W.push({ k: k, kind: "Tiada RP", det: "RP belum dilantik dalam tab Status", who: "Lead", n: 998 });
      var lt = lateDays(k);
      if (lt && !(s === "semakan" && isAmend(k))) W.push({ k: k, kind: "Lewat " + lt + " hari", det: STAGE_NAME[s] + " melepasi " + fmtDate(deadline(s)), who: nm(ownerName(k)), n: lt });
      var sd = staleDays(k);
      if (isAmend(k) && sd > hp) W.push({ k: k, kind: "Pindaan " + sd + " hari", det: "Dikembalikan, belum dihantar semula", who: nm(k.ajk), n: sd });
      else if (isStale(k) && !lt) W.push({ k: k, kind: "Senyap " + sd + " hari", det: "Tiada kemas kini dalam Sheet", who: nm(ownerName(k)), n: sd });
    });
    W.sort(function (a, b) { return b.n - a.n; });
    $("amaran").innerHTML = W.length ? W.map(function (w) {
      return '<div class="item warn"><div class="t"><b>' + esc(w.k.kod + " " + w.k.nama) + '</b><span class="k2">' + esc(w.kind) +
        '</span></div><div class="d">' + esc(w.det) + " · " + esc(w.who) + "</div></div>";
    }).join("") : '<p class="muted">Tiada amaran. Semua kursus ikut jadual.</p>';
  }

  function renderGate(d) {
    var K = d.kursus;
    $("gate").innerHTML = STAGES.map(function (s) {
      var items = d.senaraiSemak[s] || [];
      var full = K.filter(function (k) { var c = checks(k, s); return c.total && c.done === c.total; }).length;
      var counts = items.map(function (_, i) { return K.filter(function (k) { return checks(k, s).ticks[i]; }).length; });
      var minC = Math.min.apply(null, counts.concat([K.length]));
      return '<div class="gate"><div class="t"><b>' + esc(STAGE_NAME[s]) + " · " + esc({ draf: "AJK", semakan: "Vetter", rp: "RP" }[s]) +
        "</b><span>" + full + "/" + K.length + " kursus lengkap</span></div><ul>" +
        items.map(function (it, i) {
          var p = K.length ? Math.round(counts[i] / K.length * 100) : 0;
          var low = counts[i] === minC && counts[i] < K.length;
          return '<li class="' + (low ? "low" : "") + '"><span>' + esc(it) + (low ? " (paling kerap tertinggal)" : "") +
            '</span><span class="bar"><span style="width:' + p + '%"></span></span><span class="n">' + counts[i] + "/" + K.length + "</span></li>";
        }).join("") + "</ul></div>";
    }).join("");
  }

  function cell(k, s) {
    var key = statusKey(k.status[s]);
    var label = CHIP_LABEL[key];
    if (stageOf(k) === s && lateDays(k) > 0 && key !== "pindaan") key = "lewat", label = "Lewat";
    var c = checks(k, s);
    return chip(key, label) + '<span class="gk' + (c.done === c.total ? " full" : "") + '" title="Senarai semak">' + c.done + "/" + c.total + "</span>";
  }

  function renderTable(d) {
    var list = state.dept ? d.kursus.filter(function (k) { return k.jabatan === state.dept; }) : d.kursus;
    $("tapis-label").textContent = state.dept || "Semua jabatan (" + d.kursus.length + " kursus)";
    $("jadual").innerHTML = list.map(function (k) {
      var s = stageOf(k), due = "Selesai", dueCls = "ok";
      if (s) {
        var dl = deadline(s), lt = lateDays(k);
        var g = dl ? daysBetween(state.today, dl) : null;
        due = (s === "semakan" && isAmend(k) ? "Pindaan" : STAGE_NAME[s]) + (dl ? " · " + fmtDate(dl) : "") +
          (g == null ? "" : lt ? " (lewat " + lt + " hari)" : " (" + g + " hari lagi)");
        dueCls = lt ? "bad" : "";
      }
      var kd = parseDate(k.kemaskini);
      return "<tr>" +
        '<td><button type="button" class="linkbtn" data-kod="' + esc(k.kod) + '">' + esc(k.kod) + '</button><br><span class="who">' + esc(k.nama) + " · " + esc(k.jabatan.replace(/^Jabatan\s+/i, "")) + "</span></td>" +
        "<td>" + cell(k, "draf") + '<br><span class="who">' + esc(nm(k.ajk)) + "</span></td>" +
        "<td>" + cell(k, "semakan") + '<br><span class="who">' + esc(nm(k.vetter)) + "</span></td>" +
        "<td>" + cell(k, "rp") + '<br><span class="who">' + esc(nm(k.rp)) + "</span></td>" +
        '<td class="nowrap"><span class="' + dueCls + '">' + esc(due) + "</span></td>" +
        '<td class="nowrap"><span class="' + (isStale(k) ? "bad" : "") + '">' + (kd ? esc(ago(kd)) : "-") + "</span></td></tr>";
    }).join("");
    Array.prototype.forEach.call($("jadual").querySelectorAll(".linkbtn"), function (b) {
      b.addEventListener("click", function () { openCourse(b.dataset.kod, b); });
    });
    $("legend").innerHTML = ["siap", "proses", "pindaan", "lewat", "belum"].map(function (k) {
      return "<span>" + chip(k) + " " + { siap: "selesai", proses: "sedang dibuat", pindaan: "dikembalikan oleh Vetter", lewat: "melepasi tarikh akhir", belum: "belum bermula" }[k] + "</span>";
    }).join("") + '<span><span class="gk">3/4</span> item senarai semak ditanda</span>';
  }

  function logText(l) {
    var col = String(l.lajur || "");
    var m = col.match(/^Semak (Draf|Semakan|RP) #(\d+)$/);
    if (m) {
      var st = { Draf: "draf", Semakan: "semakan", RP: "rp" }[m[1]];
      var item = (state.data.senaraiSemak[st] || [])[+m[2] - 1] || ("item " + m[2]);
      return (norm(l.kepada) === "true" ? "menanda" : "membuang tanda") + " <b>" + esc(item) + "</b> (" + esc(m[1]) + ")";
    }
    return "menukar " + esc(col) + " kepada " + chip(statusKey(l.kepada), l.kepada);
  }

  function renderLog(d) {
    var L = d.log.filter(function (l) { return !/^Semak /.test(l.lajur); }).slice(0, 8);
    $("log").innerHTML = L.length ? L.map(function (l) {
      var t = parseDate(l.masa);
      return '<div class="log-r"><span class="w">' + esc(t ? ago(t) : "") + "</span><span><b>" + esc(nm(l.oleh)) + "</b> " + logText(l) + " bagi <b>" + esc(l.kod) + "</b></span></div>";
    }).join("") : '<p class="muted">Belum ada rekod dalam tab Log.</p>';
  }

  function auditRows(list) {
    return [["Masa", "Oleh", "Kod", "Lajur", "Dari", "Kepada"]].concat(list.map(function (l) {
      return [String(l.masa).replace("T", " "), nm(l.oleh), l.kod, l.lajur, l.dari, l.kepada];
    }));
  }

  var lastFocus = null;
  function openCourse(kod, from) {
    var d = state.data, k = d.kursus.filter(function (x) { return x.kod === kod; })[0];
    if (!k) return;
    lastFocus = from;
    $("dlg-h").textContent = k.kod + " " + k.nama;
    var hist = d.log.filter(function (l) { return l.kod === kod; });
    var grid = STAGES.map(function (s) {
      var c = checks(k, s), items = d.senaraiSemak[s] || [];
      return '<div class="gate"><div class="t"><b>' + esc(STAGE_NAME[s]) + "</b>" + chip(statusKey(k.status[s]), k.status[s] || "Belum mula") + "</div>" +
        '<div class="sm muted">' + esc(nm({ draf: k.ajk, semakan: k.vetter, rp: k.rp }[s])) + " · " + c.done + "/" + c.total + " item</div><ul>" +
        items.map(function (it, i) {
          return '<li><span class="tick ' + (c.ticks[i] ? "y" : "n") + '" aria-label="' + (c.ticks[i] ? "Ditanda" : "Belum") + '">' + (c.ticks[i] ? "✓" : "✗") + "</span><span>" + esc(it) + "</span></li>";
        }).join("") + "</ul></div>";
    }).join("");
    $("dlg-body").innerHTML = '<div class="dlg-grid">' + grid + "</div>" +
      '<div class="card-h"><h3 style="margin:0;font-family:var(--f-head)">Jejak audit (' + hist.length + ' rekod)</h3>' +
      '<button type="button" class="btn-ghost sm-btn" id="dlg-csv">Muat turun jejak audit kursus (CSV)</button></div>' +
      (hist.length ? hist.map(function (l) {
        var t = parseDate(l.masa);
        return '<div class="log-r"><span class="w">' + esc(t ? fmtDate(t) + " " + String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0") : "") + "</span><span><b>" + esc(nm(l.oleh)) + "</b> " + logText(l) + "</span></div>";
      }).join("") : '<p class="muted">Tiada rekod untuk kursus ini.</p>');
    $("dlg-csv").addEventListener("click", function () { download("audit-" + kod + ".csv", csv(auditRows(hist))); });
    var dlg = $("dlg");
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }

  // ---------- load ----------
  function wire() {
    $("btn-biasa").addEventListener("click", function () { state.anon = false; render(); });
    $("btn-anon").addEventListener("click", function () { state.anon = true; render(); });
    $("btn-semua").addEventListener("click", function () { state.dept = null; renderDept(state.data); renderTable(state.data); });
    $("btn-log-csv").addEventListener("click", function () { download("log-audit-penuh.csv", csv(auditRows(state.data.log))); });
    $("dlg-tutup").addEventListener("click", function () { $("dlg").close(); });
    $("dlg").addEventListener("close", function () { if (lastFocus) lastFocus.focus(); });
  }

  function validate(d) {
    if (!d || !Array.isArray(d.kursus)) throw new Error("Format data tidak sah: tiada senarai kursus.");
    d.meta = d.meta || {}; d.tarikh = d.tarikh || []; d.hebahan = d.hebahan || [];
    d.senaraiSemak = d.senaraiSemak || {}; d.semakan = d.semakan || {}; d.log = d.log || [];
    d.kursus.forEach(function (k) { k.status = k.status || {}; });
    d.log.sort(function (a, b) { return String(b.masa).localeCompare(String(a.masa)); });
    return d;
  }

  function get(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  function start(d, label) {
    state.data = validate(d);
    state.sourceLabel = label;
    // Data demo membawa tarikh "hari ini" sendiri supaya demo kekal konsisten.
    state.today = dayStart(d.meta.sumber === "demo" && d.meta.hariIni ? parseDate(d.meta.hariIni) : new Date());
    buildAnon(state.data);
    render();
  }

  wire();
  // Dipaparkan terus oleh Apps Script (Papan.html): data sudah dibenamkan dalam halaman.
  if (window.ROSTER_KIT_DATA) {
    try { start(window.ROSTER_KIT_DATA, "Google Sheet fakulti"); }
    catch (err) { $("ralat").hidden = false; $("ralat").textContent = "Data tidak dapat dibaca: " + err.message; }
    return;
  }
  var live = params.get("sumber") === "demo" ? "" : (CFG.sumberUrl || "");
  var fallback = CFG.sandaranUrl || "data/demo.json";
  (live ? get(live).then(function (d) { start(d, "Google Sheet fakulti"); }) : Promise.reject(null))
    .catch(function (err) {
      if (err) {
        $("ralat").hidden = false;
        $("ralat").textContent = "Gagal membaca Google Sheet (" + err.message + "). Memaparkan data sandaran.";
      }
      return get(fallback).then(function (d) { start(d, d.meta && d.meta.sumber === "demo" ? "Data demo (rekaan)" : "Fail sandaran"); });
    })
    .catch(function (err) {
      $("ralat").hidden = false;
      $("ralat").textContent = "Data tidak dapat dibaca: " + err.message;
      $("tajuk").textContent = "Roster Kit";
    });
})();
