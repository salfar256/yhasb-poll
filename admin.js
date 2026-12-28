/* =====================================================================
   admin.js — Panel presenter
   ===================================================================== */
authReady.then(function () {
  const el = id => document.getElementById(id);
  let code = null;
  let info = null;
  let questions = [];
  let nPart = 0;
  let editingId = null;
  let detachPrev = null;

  // state form tambah/edit pertanyaan
  let form = { type: "poll", title: "", options: ["", ""], correct: 0, max: 5 };

  const startCode = (qs("s") || "").toUpperCase();
  if (startCode) openSession(startCode);
  else showChooser();

  /* ================= Pemilih sesi ================= */
  function showChooser() {
    el("chooser").style.display = "";
    el("workspace").style.display = "none";
    el("topCode").style.display = "none";
    el("btnSwitch").style.display = "none";

    el("btnCreate").onclick = createSession;
    el("newTitle").addEventListener("keydown", e => { if (e.key === "Enter") createSession(); });

    el("packWrap").innerHTML =
      '<div class="section-t">Atau pakai paket kuis siap pakai</div>' +
      PAKET_KUIS.map((p, i) =>
        '<button class="btn gold pack-btn" style="width:100%;margin-top:6px" data-i="' + i + '">🏆 ' +
          esc(p.title) + " (" + p.questions.length + " soal)</button>"
      ).join("");
    el("packWrap").querySelectorAll(".pack-btn").forEach(b => {
      b.onclick = () => createFromPack(PAKET_KUIS[+b.dataset.i]);
    });

    const sessions = lsGet("yhasb_sessions", []);
    const wrap = el("resumeWrap");
    if (sessions.length) {
      wrap.innerHTML =
        '<div class="section-t">Lanjutkan sesi</div>' +
        sessions.slice().reverse().map(s =>
          '<div class="qitem" data-code="' + esc(s.code) + '">' +
            '<span class="qi-ic">📁</span>' +
            '<div class="qi-main"><div class="qi-title">' + esc(s.title || "(tanpa judul)") + "</div>" +
            '<div class="qi-type">Kode: ' + esc(s.code) + "</div></div>" +
            '<button class="iconbtn del" title="Hapus dari daftar">🗑️</button>' +
          "</div>"
        ).join("");
      wrap.querySelectorAll(".qitem").forEach(item => {
        item.onclick = e => {
          if (e.target.classList.contains("del")) {
            const c = item.dataset.code;
            lsSet("yhasb_sessions", lsGet("yhasb_sessions", []).filter(x => x.code !== c));
            showChooser();
            return;
          }
          location.href = "admin.html?s=" + item.dataset.code;
        };
      });
    } else {
      wrap.innerHTML = "";
    }
  }

  function createSession() {
    createRoom(el("newTitle").value.trim() || "Sesi YHASB", null);
  }

  /* Buat ruang yang langsung berisi soal dari paket-kuis.js */
  function createFromPack(pack) {
    const qs = {};
    pack.questions.forEach((q, i) => {
      qs["soal" + String(i + 1).padStart(2, "0")] = Object.assign({ order: i + 1 }, q);
    });
    createRoom(el("newTitle").value.trim() || pack.title, qs);
  }

  function rememberSession(c, title) {
    const sessions = lsGet("yhasb_sessions", []);
    if (sessions.some(s => s.code === c)) return;
    sessions.push({ code: c, title: title, createdAt: Date.now() });
    lsSet("yhasb_sessions", sessions);
  }

  function createRoom(title, qs) {
    const c = genCode(6);
    const room = { info: {
      title: title, view: "lobby", activeQ: null,
      showResults: true, locked: false, createdAt: Date.now()
    } };
    if (qs) room.questions = qs;
    db.ref("rooms/" + c).set(room).then(() => {
      rememberSession(c, title);
      location.href = "admin.html?s=" + c;
    }).catch(err => alert("Gagal membuat sesi: " + err.message));
  }

  /* ================= Buka sesi ================= */
  function openSession(c) {
    code = c;
    el("chooser").style.display = "none";
    el("workspace").style.display = "";
    el("topCode").style.display = "";
    el("topCode").textContent = c;
    el("btnSwitch").style.display = "";
    el("btnSwitch").onclick = () => { location.href = "admin.html"; };

    el("fsExit").onclick = exitFs;

    // listener
    db.ref("rooms/" + code + "/info").on("value", s => {
      info = s.val();
      if (!info) { alert("Sesi tidak ditemukan."); location.href = "admin.html"; return; }
      rememberSession(code, info.title); // sesi yang dibuka lewat tautan ikut tersimpan di daftar
      renderShare();
      renderControl();
    });
    db.ref("rooms/" + code + "/questions").on("value", s => {
      questions = normalizeQuestions(s.val());
      renderQuestions();
      renderControl();
    });
    db.ref("rooms/" + code + "/participants").on("value", s => {
      nPart = Object.keys(s.val() || {}).length;
      renderShare();
    });

    // pratinjau layar utama (langsung)
    if (detachPrev) detachPrev();
    detachPrev = mountScreen(el("preview"), code);

    resetForm();
    renderForm();
  }

  /* ================= Kotak bagikan ================= */
  function renderShare() {
    if (!info) return;
    const link = joinUrl(code);
    el("shareBox").innerHTML =
      '<h2>🔗 Undang Peserta</h2>' +
      '<div class="share">' +
        '<div class="qrbox" id="adminQR"></div>' +
        '<div style="flex:1;min-width:180px">' +
          '<div class="pill">👥 ' + nPart + ' peserta bergabung</div>' +
          '<div class="linkfield">' +
            '<input id="linkInput" readonly value="' + esc(link) + '">' +
            '<button class="btn sm" id="copyLink">Salin</button>' +
          "</div>" +
          '<div class="j-note" style="text-align:left;margin-top:8px">Hanya yang memiliki tautan / QR ini yang dapat bergabung.</div>' +
          '<label style="display:flex;align-items:center;gap:8px;margin-top:10px;cursor:pointer">' +
            '<input type="checkbox" id="lockChk" style="width:auto"' + (info.locked ? " checked" : "") + ">" +
            '<span>Kunci sesi (tolak peserta baru)</span>' +
          "</label>" +
        "</div>" +
      "</div>" +
      '<div class="control">' +
        '<button class="btn" id="openScreen">🖥️ Buka Layar Proyektor</button>' +
        '<button class="btn ghost" id="fsBtn">⛶ Mode Proyektor</button>' +
        '<button class="btn ghost" id="exportBtn">⬇️ Ekspor Excel</button>' +
      "</div>";

    renderQR(el("adminQR"), link, 130);
    el("exportBtn").onclick = exportExcel;
    el("copyLink").onclick = () => {
      const inp = el("linkInput"); inp.select();
      navigator.clipboard ? navigator.clipboard.writeText(inp.value) : document.execCommand("copy");
      el("copyLink").textContent = "Tersalin!";
      setTimeout(() => el("copyLink").textContent = "Salin", 1500);
    };
    el("lockChk").onchange = e => db.ref("rooms/" + code + "/info").update({ locked: e.target.checked });
    el("openScreen").onclick = () => window.open("present.html?s=" + code, "_blank");
    el("fsBtn").onclick = enterFs;
  }

  function enterFs() {
    document.body.classList.add("fs");
    if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  }
  function exitFs() {
    document.body.classList.remove("fs");
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }

  /* Ekspor seluruh hasil sesi ke berkas .xlsx */
  function exportExcel() {
    if (typeof XLSX === "undefined") { alert("Pustaka Excel belum termuat. Coba muat ulang halaman."); return; }
    db.ref("rooms/" + code).once("value").then(function (s) {
      const room = s.val() || {};
      const sheets = buildWorkbookData(room, code);
      const wb = XLSX.utils.book_new();
      sheets.forEach(sh => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sh.rows), sh.name));
      const fname = "YHASB-" + code + "-" + new Date().toISOString().slice(0, 10) + ".xlsx";
      XLSX.writeFile(wb, fname);
    }).catch(err => alert("Gagal mengekspor: " + err.message));
  }

  /* ================= Daftar pertanyaan ================= */
  function renderQuestions() {
    const list = el("qlist");
    if (!questions.length) {
      list.innerHTML = '<div class="j-note" style="text-align:left">Belum ada pertanyaan. Tambahkan di bawah.</div>';
      return;
    }
    list.innerHTML = questions.map((q, idx) => {
      const meta = QTYPES[q.type] || { icon: "❓", label: q.type };
      const active = info && info.view === "question" && info.activeQ === q.id;
      return (
        '<div class="qitem ' + (active ? "active" : "") + '" data-id="' + q.id + '">' +
          '<span class="qi-ic">' + meta.icon + "</span>" +
          '<div class="qi-main">' +
            '<div class="qi-title">' + (idx + 1) + ". " + esc(q.title || "(tanpa teks)") + "</div>" +
            '<div class="qi-type">' + esc(meta.label) + levelBadge(q) + (active ? " • sedang tampil" : "") + "</div>" +
          "</div>" +
          '<div class="qi-acts">' +
            '<button class="iconbtn act-up" title="Naik">▲</button>' +
            '<button class="iconbtn act-down" title="Turun">▼</button>' +
            '<button class="iconbtn act-edit" title="Ubah">✏️</button>' +
            '<button class="iconbtn act-del" title="Hapus">🗑️</button>' +
          "</div>" +
        "</div>"
      );
    }).join("");

    list.querySelectorAll(".qitem").forEach(item => {
      const id = item.dataset.id;
      item.onclick = e => {
        if (e.target.closest(".qi-acts")) return;
        activate(id); // klik badan pertanyaan = tampilkan di layar
      };
      item.querySelector(".act-edit").onclick = e => { e.stopPropagation(); startEdit(id); };
      item.querySelector(".act-del").onclick = e => { e.stopPropagation(); delQuestion(id); };
      item.querySelector(".act-up").onclick = e => { e.stopPropagation(); move(id, -1); };
      item.querySelector(".act-down").onclick = e => { e.stopPropagation(); move(id, +1); };
    });
  }

  function move(id, dir) {
    const idx = questions.findIndex(q => q.id === id);
    const j = idx + dir;
    if (j < 0 || j >= questions.length) return;
    const a = questions[idx], b = questions[j];
    const oa = a.order || 0, ob = b.order || 0;
    db.ref("rooms/" + code + "/questions/" + a.id).update({ order: ob });
    db.ref("rooms/" + code + "/questions/" + b.id).update({ order: oa });
  }

  function delQuestion(id) {
    if (!confirm("Hapus pertanyaan ini beserta jawabannya?")) return;
    db.ref("rooms/" + code + "/questions/" + id).remove();
    db.ref("rooms/" + code + "/responses/" + id).remove();
    if (info && info.activeQ === id) db.ref("rooms/" + code + "/info").update({ view: "lobby", activeQ: null });
    if (editingId === id) resetForm(), renderForm();
  }

  /* ================= Form tambah/ubah ================= */
  function resetForm(keepType) {
    editingId = null;
    form = { type: keepType || "poll", title: "", options: ["", ""], correct: 0, max: 5, image: null, level: "" };
  }

  /* Kecilkan & kompres gambar di sisi klien agar hemat penyimpanan */
  function resizeImage(file, maxDim, quality) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = function () {
        const img = new Image();
        img.onerror = reject;
        img.onload = function () {
          let w = img.width, h = img.height;
          if (w >= h && w > maxDim) { h = Math.round(h * maxDim / w); w = maxDim; }
          else if (h > maxDim) { w = Math.round(w * maxDim / h); h = maxDim; }
          const cv = document.createElement("canvas");
          cv.width = w; cv.height = h;
          cv.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(cv.toDataURL("image/jpeg", quality || 0.7));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function startEdit(id) {
    const q = questions.find(x => x.id === id);
    if (!q) return;
    editingId = id;
    form = {
      type: q.type,
      title: q.title || "",
      options: (q.options && q.options.slice()) || ["", ""],
      correct: typeof q.correct === "number" ? q.correct : 0,
      max: q.max || 5,
      image: q.image || null,
      level: q.level || ""
    };
    if (form.options.length < 2) form.options = ["", ""];
    renderForm();
    el("qform").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function renderForm() {
    const typeSel = Object.keys(QTYPES).map(k =>
      '<option value="' + k + '"' + (form.type === k ? " selected" : "") + ">" + QTYPES[k].icon + " " + QTYPES[k].label + "</option>"
    ).join("");

    let extra = "";
    if (form.type === "poll" || form.type === "quiz") {
      extra =
        '<label>Pilihan jawaban' + (form.type === "quiz" ? " (tandai yang benar)" : "") + "</label>" +
        '<div id="optList">' + form.options.map((o, i) =>
          '<div class="opt-row">' +
            (form.type === "quiz"
              ? '<input type="radio" name="correct" class="correct" ' + (form.correct === i ? "checked" : "") + ' data-i="' + i + '" title="Jawaban benar">'
              : "") +
            '<input class="opt-in" data-i="' + i + '" value="' + esc(o) + '" placeholder="Pilihan ' + (i + 1) + '">' +
            '<button class="iconbtn opt-del" data-i="' + i + '" title="Hapus">✕</button>' +
          "</div>"
        ).join("") + "</div>" +
        '<button class="btn ghost sm" id="addOpt" type="button">+ Tambah pilihan</button>' +
        (form.type === "quiz"
          ? '<label style="margin-top:12px">Tingkat kesulitan</label><select id="lvlSel">' +
              '<option value="">Tanpa tingkat (100 poin)</option>' +
              Object.keys(LEVELS).map(k => '<option value="' + k + '"' + (form.level === k ? " selected" : "") + ">" +
                LEVELS[k].label + " (" + LEVELS[k].points + " poin)</option>").join("") + "</select>"
          : "") +
        '<label style="margin-top:12px">Gambar (opsional)</label>' +
        '<input type="file" id="imgIn" accept="image/*">' +
        (form.image ? '<div class="img-prev"><img src="' + form.image + '"><button class="btn ghost sm" type="button" id="imgDel">🗑️ Hapus gambar</button></div>' : "");
    } else if (form.type === "scale") {
      extra =
        '<label>Nilai maksimum skala</label>' +
        '<select id="maxSel">' +
          [3, 4, 5, 6, 7, 8, 9, 10].map(n => '<option value="' + n + '"' + (form.max === n ? " selected" : "") + ">1 sampai " + n + "</option>").join("") +
        "</select>";
    } else if (form.type === "wordcloud") {
      extra = '<div class="j-note" style="text-align:left">Peserta mengetik kata/frasa singkat; hasilnya jadi word cloud.</div>';
    } else if (form.type === "open") {
      extra = '<div class="j-note" style="text-align:left">Peserta menulis jawaban bebas; ditampilkan sebagai kartu.</div>';
    }

    el("qform").innerHTML =
      '<div class="section-t">' + (editingId ? "Ubah pertanyaan" : "Tambah pertanyaan") + "</div>" +
      '<label>Tipe</label>' +
      '<select id="typeSel">' + typeSel + "</select>" +
      '<label>Pertanyaan</label>' +
      '<textarea id="titleIn" rows="2" placeholder="Tulis pertanyaan…">' + esc(form.title) + "</textarea>" +
      extra +
      '<div class="control">' +
        '<button class="btn" id="saveQ">' + (editingId ? "Simpan Perubahan" : "Tambah") + "</button>" +
        (editingId ? '<button class="btn ghost" id="cancelQ">Batal</button>' : "") +
      "</div>";

    // bind
    el("typeSel").onchange = e => { form.type = e.target.value; renderForm(); };
    el("titleIn").oninput = e => { form.title = e.target.value; };

    if (form.type === "poll" || form.type === "quiz") {
      el("optList").querySelectorAll(".opt-in").forEach(inp => {
        inp.oninput = e => { form.options[+e.target.dataset.i] = e.target.value; };
      });
      el("optList").querySelectorAll(".opt-del").forEach(b => {
        b.onclick = () => {
          const i = +b.dataset.i;
          if (form.options.length <= 2) { alert("Minimal 2 pilihan."); return; }
          form.options.splice(i, 1);
          if (form.correct >= form.options.length) form.correct = 0;
          renderForm();
        };
      });
      el("optList").querySelectorAll(".correct").forEach(r => {
        r.onchange = e => { form.correct = +e.target.dataset.i; };
      });
      el("addOpt").onclick = () => { if (form.options.length < 8) { form.options.push(""); renderForm(); } };
      if (el("lvlSel")) el("lvlSel").onchange = e => { form.level = e.target.value; };
      const imgIn = el("imgIn");
      if (imgIn) imgIn.onchange = e => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        resizeImage(f, 900, 0.7).then(d => {
          if (d.length > 900000) { alert("Gambar terlalu besar. Coba gambar yang lebih kecil atau sederhana."); return; }
          form.image = d; renderForm();
        }).catch(() => alert("Gagal membaca gambar."));
      };
      const imgDel = el("imgDel");
      if (imgDel) imgDel.onclick = () => { form.image = null; renderForm(); };
    } else if (form.type === "scale") {
      el("maxSel").onchange = e => { form.max = +e.target.value; };
    }

    el("saveQ").onclick = saveQuestion;
    const cancel = el("cancelQ");
    if (cancel) cancel.onclick = () => { resetForm(); renderForm(); };
  }

  function saveQuestion() {
    const title = (form.title || "").trim();
    if (!title) { alert("Pertanyaan tidak boleh kosong."); return; }

    const data = { type: form.type, title: title };
    if (form.type === "poll" || form.type === "quiz") {
      const opts = form.options.map(o => (o || "").trim()).filter(o => o !== "");
      if (opts.length < 2) { alert("Isi minimal 2 pilihan."); return; }
      data.options = opts;
      if (form.type === "quiz") data.correct = Math.min(form.correct, opts.length - 1);
      data.image = form.image || null;
      data.level = form.type === "quiz" ? (form.level || null) : null;
    } else if (form.type === "scale") {
      data.max = form.max || 5;
    }

    if (editingId) {
      db.ref("rooms/" + code + "/questions/" + editingId).update(data);
    } else {
      data.order = Date.now();
      db.ref("rooms/" + code + "/questions").push(data);
    }
    resetForm(data.type); // pertahankan tipe agar mudah menambah pertanyaan sejenis berturut-turut
    renderForm();
  }

  /* ================= Panel kontrol ================= */
  function activate(qid) {
    const q = questions.find(x => x.id === qid);
    const hide = q && q.type === "quiz"; // kuis: hasil disembunyikan dulu sampai presenter membukanya
    db.ref("rooms/" + code + "/info").update({ view: "question", activeQ: qid, timerEnds: null, showResults: !hide });
  }

  function renderControl() {
    if (!info) return;
    const view = info.view || "lobby";
    const idx = questions.findIndex(q => q.id === info.activeQ);
    const activeTitle = idx >= 0 ? (idx + 1) + ". " + (questions[idx].title || "") : "—";

    const timerRow = view === "question"
      ? '<div class="control">' +
          '<span class="j-note" style="align-self:center;margin:0 2px 0 0">⏱ Timer:</span>' +
          '<button class="btn ghost sm t-set" data-t="15">15s</button>' +
          '<button class="btn ghost sm t-set" data-t="30">30s</button>' +
          '<button class="btn ghost sm t-set" data-t="60">60s</button>' +
          '<button class="btn ghost sm" id="tStop">■ Stop</button>' +
        "</div>"
      : "";

    el("control").innerHTML =
      '<h2>🎬 Kontrol Presentasi</h2>' +
      '<div class="j-note" style="text-align:left;margin-bottom:6px">Status: <b>' +
        (view === "lobby" ? "Lobi (menampilkan QR)"
          : view === "question" ? "Menampilkan — " + esc(activeTitle)
          : view === "leaderboard" ? "Papan Skor"
          : "Sesi berakhir") + "</b></div>" +
      '<div class="control">' +
        '<button class="btn ghost" id="cLobby">🏠 Lobi / QR</button>' +
        '<button class="btn ghost" id="cPrev">‹ Sebelumnya</button>' +
        '<button class="btn" id="cStart">' + (view === "question" ? "Berikutnya ›" : "▶ Mulai / Tampilkan") + "</button>" +
      "</div>" +
      '<div class="control">' +
        '<button class="btn gold" id="cToggle">' + (info.showResults === false ? "👁️ Tampilkan Hasil" : "🙈 Sembunyikan Hasil") + "</button>" +
        '<button class="btn ghost" id="cBoard">🏆 Papan Skor</button>' +
        '<button class="btn danger" id="cEnd">⏹️ Akhiri</button>' +
      "</div>" +
      timerRow;

    el("cLobby").onclick = () => db.ref("rooms/" + code + "/info").update({ view: "lobby" });
    el("cBoard").onclick = () => db.ref("rooms/" + code + "/info").update({ view: "leaderboard" });
    // Toggle manual juga mematikan timer agar tidak saling bertabrakan
    el("cToggle").onclick = () => db.ref("rooms/" + code + "/info").update({ showResults: info.showResults === false, timerEnds: null });
    el("cEnd").onclick = () => { if (confirm("Akhiri sesi? Peserta akan melihat layar terima kasih.")) db.ref("rooms/" + code + "/info").update({ view: "ended" }); };

    if (view === "question") {
      el("control").querySelectorAll(".t-set").forEach(b => {
        b.onclick = () => db.ref("rooms/" + code + "/info").update({
          timerEnds: Date.now() + parseInt(b.dataset.t, 10) * 1000,
          showResults: false
        });
      });
      el("tStop").onclick = () => db.ref("rooms/" + code + "/info").update({ timerEnds: null });
    }

    el("cStart").onclick = () => {
      if (!questions.length) { alert("Tambahkan pertanyaan terlebih dahulu."); return; }
      if (view !== "question") { activate(questions[0].id); return; }
      const j = idx + 1;
      if (j < questions.length) activate(questions[j].id);
      else db.ref("rooms/" + code + "/info").update({ view: "leaderboard" }); // habis → papan skor
    };
    el("cPrev").onclick = () => {
      if (view !== "question" || idx <= 0) return;
      activate(questions[idx - 1].id);
    };
  }
});
