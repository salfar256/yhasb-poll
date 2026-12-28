/* =====================================================================
   join.js — Halaman peserta
   ===================================================================== */
authReady.then(function () {
  const stage = document.getElementById("stage");
  const titleEl = document.getElementById("roomTitle");
  const code = (qs("s") || "").toUpperCase();

  let me = null;          // { pid, name }
  let roomInfo = null;
  let questions = [];
  const answered = {};    // qid -> true (jawaban terkunci)
  const wcCounts = {};    // qid -> jumlah pendapat yang sudah dikirim (khusus word cloud)
  let tickTimer = null;
  let expiredHandledFor = null;

  if (!code) { askCode(); return; }

  // 1) Cek sesi ada atau tidak
  db.ref("rooms/" + code + "/info").once("value").then(snap => {
    const info = snap.val();
    if (!info) { showError("Sesi <b>" + esc(code) + "</b> tidak ditemukan. Periksa kembali kode atau tautan undangan Anda."); return; }
    roomInfo = info;
    titleEl.textContent = info.title || "YHASB Poll";

    const saved = lsGet("yhasb_join_" + code, null);
    const already = saved && saved.pid;

    if (info.locked && !already) {
      showError("🔒 Sesi ini telah dikunci oleh presenter dan tidak menerima peserta baru.");
      return;
    }
    if (already) { me = saved; enter(); }
    else askName();
  }).catch(err => {
    showError("Gagal terhubung ke server. Periksa koneksi internet dan konfigurasi Firebase.<br><small>" + esc(err.message) + "</small>");
  });

  /* ---------- Minta kode (bila tautan tanpa ?s=) ---------- */
  function askCode() {
    stage.innerHTML =
      '<div class="join-card card-box">' +
        '<label>Masukkan kode sesi</label>' +
        '<input id="cin" placeholder="mis. AB3K9Q" maxlength="8" style="text-transform:uppercase;letter-spacing:3px;text-align:center;font-size:1.3rem">' +
        '<button class="btn" style="width:100%;margin-top:12px" id="cgo">Lanjut</button>' +
      "</div>";
    document.getElementById("cgo").onclick = () => {
      const c = document.getElementById("cin").value.trim().toUpperCase();
      if (c) location.href = "join.html?s=" + encodeURIComponent(c);
    };
  }

  /* ---------- Minta nama ---------- */
  function askName() {
    stage.innerHTML =
      '<div class="join-card card-box">' +
        '<p style="color:var(--muted);margin-top:0">Anda akan bergabung ke sesi <b>' + esc(code) + "</b>.</p>" +
        '<label>Nama Anda</label>' +
        '<input id="nm" placeholder="Nama lengkap / panggilan" maxlength="40">' +
        '<button class="btn" style="width:100%;margin-top:12px" id="ngo">Gabung</button>' +
        '<div class="j-note">Nama membantu presenter mengenali peserta.</div>' +
      "</div>";
    const inp = document.getElementById("nm");
    inp.focus();
    document.getElementById("ngo").onclick = doJoin;
    inp.addEventListener("keydown", e => { if (e.key === "Enter") doJoin(); });

    function doJoin() {
      const name = inp.value.trim();
      if (!name) { inp.focus(); return; }
      const pid = uid();
      me = { pid, name };
      lsSet("yhasb_join_" + code, me);
      db.ref("rooms/" + code + "/participants/" + pid).set({ name, ts: Date.now() });
      enter();
    }
  }

  /* ---------- Masuk & dengarkan sesi ---------- */
  function enter() {
    // pastikan peserta tercatat (mis. data lokal ada tapi belum di server)
    db.ref("rooms/" + code + "/participants/" + me.pid).update({ name: me.name, ts: Date.now() });

    // tampilkan identitas + tombol keluar
    const hdr = document.getElementById("joinHeader");
    if (hdr) {
      hdr.innerHTML =
        '<div class="join-user"><span>👤 ' + esc(me.name) + "</span>" +
        '<button class="btn ghost sm" id="btnExit">Keluar</button></div>';
      const bx = document.getElementById("btnExit");
      if (bx) bx.onclick = doExit;
    }

    // muat jawaban yang sudah terkunci dari penyimpanan lokal
    const savedAns = lsGet("yhasb_answered_" + code, {});
    Object.keys(savedAns).forEach(qid => answered[qid] = true);

    db.ref("rooms/" + code + "/questions").on("value", s => { questions = normalizeQuestions(s.val()); });
    db.ref("rooms/" + code + "/info").on("value", s => { roomInfo = s.val() || {}; render(); });

    if (!tickTimer) tickTimer = setInterval(tickTimerFn, 500);
  }

  /* Perbarui teks hitung mundur tiap detik tanpa menggambar ulang seluruh kartu
     (agar ketikan / pilihan peserta tidak hilang). */
  function tickTimerFn() {
    if (!roomInfo || roomInfo.view !== "question" || !roomInfo.timerEnds) return;
    const q = questions.find(x => x.id === roomInfo.activeQ);
    if (!q || answered[q.id]) return;
    const rem = roomInfo.timerEnds - Date.now();
    if (rem > 0) {
      const tEl = document.getElementById("jTimer");
      if (tEl) tEl.textContent = "⏱ " + Math.ceil(rem / 1000) + " dtk";
    } else if (expiredHandledFor !== q.id) {
      expiredHandledFor = q.id; // waktu habis → kunci input sekali
      render();
    }
  }

  /* ---------- Gambar tampilan sesuai keadaan sesi ---------- */
  function render() {
    if (!roomInfo) return;
    const view = roomInfo.view || "lobby";

    if (view === "lobby") {
      status("⏳", "Anda sudah bergabung!", "Menunggu presenter memulai. Perhatikan layar utama.");
      return;
    }
    if (view === "ended") {
      status("🙏", "Sesi selesai", "Terima kasih atas partisipasi Anda.");
      return;
    }
    if (view === "leaderboard") {
      status("🏆", "Papan Skor", "Lihat peringkat di layar utama.");
      return;
    }
    // view === "question"
    const q = questions.find(x => x.id === roomInfo.activeQ);
    if (!q) { status("⏳", "Menunggu…", "Presenter sedang menyiapkan pertanyaan."); return; }

    if (answered[q.id]) {
      status("✅", "Jawaban terkirim!", "Perhatikan hasilnya di layar utama.");
      return;
    }
    if (roomInfo.timerEnds && roomInfo.timerEnds - Date.now() <= 0) {
      status("⌛", "Waktu habis", "Anda belum sempat menjawab. Perhatikan layar utama.");
      return;
    }
    renderQuestion(q);
  }

  function renderQuestion(q) {
    const t = QTYPES[q.type] ? QTYPES[q.type].label : "";
    let inner = "";

    if (q.type === "poll" || q.type === "quiz") {
      inner = (q.options || []).map((o, i) =>
        '<button class="choice" data-i="' + i + '">' + esc(o) + "</button>"
      ).join("");
    } else if (q.type === "scale") {
      const max = q.max || 5;
      inner = '<div class="scale-pick">' +
        Array.from({ length: max }, (_, k) =>
          '<button data-v="' + (k + 1) + '">' + (k + 1) + "</button>"
        ).join("") + "</div>" +
        '<button class="btn gold" style="width:100%;margin-top:10px" id="sendScale" disabled>Kirim</button>';
    } else if (q.type === "wordcloud") {
      const note = wcCounts[q.id]
        ? "✓ " + wcCounts[q.id] + " pendapat terkirim. Silakan tambah lagi jika ada."
        : "Boleh mengirim beberapa kali. Teks boleh panjang.";
      inner =
        '<textarea id="wc" rows="3" placeholder="Tulis pendapat Anda (boleh panjang)…"></textarea>' +
        '<button class="btn" style="width:100%;margin-top:10px" id="sendWc">Kirim</button>' +
        '<div id="wcNote" class="j-note">' + esc(note) + "</div>";
    } else if (q.type === "open") {
      inner =
        '<textarea id="op" rows="4" placeholder="Tulis jawaban / pendapat Anda…" maxlength="240"></textarea>' +
        '<button class="btn" style="width:100%;margin-top:10px" id="sendOp">Kirim</button>';
    }

    const timerHtml = roomInfo.timerEnds
      ? '<div id="jTimer" class="j-timer">⏱ ' + Math.max(0, Math.ceil((roomInfo.timerEnds - Date.now()) / 1000)) + " dtk</div>"
      : "";

    const imgHtml = q.image ? '<img class="j-qimg" src="' + q.image + '" alt="">' : "";

    stage.innerHTML =
      '<div class="join-card card-box">' +
        '<div class="j-qtype">' + esc(t) + levelBadge(q) + "</div>" +
        '<div class="j-qtitle">' + esc(q.title || "") + "</div>" +
        imgHtml +
        timerHtml +
        inner +
      "</div>";

    bind(q);
  }

  function bind(q) {
    if (q.type === "poll" || q.type === "quiz") {
      stage.querySelectorAll(".choice").forEach(btn => {
        btn.onclick = () => submit(q, parseInt(btn.dataset.i, 10));
      });
    } else if (q.type === "scale") {
      let val = null;
      const sendBtn = document.getElementById("sendScale");
      stage.querySelectorAll(".scale-pick button").forEach(b => {
        b.onclick = () => {
          stage.querySelectorAll(".scale-pick button").forEach(x => x.classList.remove("picked"));
          b.classList.add("picked");
          val = parseInt(b.dataset.v, 10);
          sendBtn.disabled = false;
        };
      });
      sendBtn.onclick = () => { if (val != null) submit(q, val); };
    } else if (q.type === "wordcloud") {
      const inp = document.getElementById("wc");
      const go = () => { const v = inp.value.trim(); if (v) submit(q, v); };
      document.getElementById("sendWc").onclick = go;
      // Enter mengirim; Shift+Enter untuk baris baru (teks panjang)
      inp.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); go(); } });
    } else if (q.type === "open") {
      document.getElementById("sendOp").onclick = () => {
        const v = document.getElementById("op").value.trim();
        if (v) submit(q, v);
      };
    }
  }

  function submit(q, value) {
    if (q.type === "wordcloud") {
      // Jejak pendapat bersifat anonim: tidak menyertakan nama peserta. Boleh kirim berapa pun.
      db.ref("rooms/" + code + "/responses/" + q.id).push({ v: value, ts: stamp() });
      wcCounts[q.id] = (wcCounts[q.id] || 0) + 1;
      const inp = document.getElementById("wc");
      if (inp) { inp.value = ""; inp.focus(); }
      const note = document.getElementById("wcNote");
      if (note) note.textContent = "✓ " + wcCounts[q.id] + " pendapat terkirim. Silakan tambah lagi jika ada.";
      return;
    }
    db.ref("rooms/" + code + "/responses/" + q.id + "/" + me.pid).set({
      v: value, name: me.name, ts: stamp()
    });
    answered[q.id] = true;
    const saved = lsGet("yhasb_answered_" + code, {});
    saved[q.id] = true;
    lsSet("yhasb_answered_" + code, saved);
    render();
  }

  /* ---------- Keluar dari sesi ---------- */
  function doExit() {
    if (!confirm("Keluar dari sesi? Anda bisa bergabung lagi kapan saja dengan nama yang sama atau berbeda.")) return;
    try { db.ref("rooms/" + code + "/participants/" + me.pid).remove(); } catch (e) {}
    try {
      localStorage.removeItem("yhasb_join_" + code);
      localStorage.removeItem("yhasb_answered_" + code);
    } catch (e) {}
    location.reload();
  }

  /* ---------- Util tampilan ---------- */
  function status(icon, h, p) {
    stage.innerHTML =
      '<div class="join-card card-box j-status">' +
        '<div class="big">' + icon + "</div>" +
        "<h2>" + esc(h) + "</h2>" +
        "<p>" + esc(p) + "</p>" +
      "</div>";
  }
  function showError(htmlMsg) {
    stage.innerHTML = '<div class="join-card card-box"><div class="msg-err">' + htmlMsg + "</div>" +
      '<a class="btn ghost" style="width:100%;margin-top:12px" href="index.html">Kembali</a></div>';
  }
});
