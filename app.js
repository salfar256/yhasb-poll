/* =====================================================================
   app.js — Fungsi bersama untuk seluruh halaman YHASB Poll
   ===================================================================== */

/* Inisialisasi Firebase (config diambil dari config.js) */
firebase.initializeApp(firebaseConfig);
const db = firebase.database();

/* ---------------------- Utilitas dasar ---------------------- */
function qs(name) { return new URLSearchParams(location.search).get(name); }

function genCode(len = 6) {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // tanpa I, O, 0, 1 agar tak keliru
  let s = "";
  for (let i = 0; i < len; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

function joinUrl(code) {
  return new URL("join.html?s=" + encodeURIComponent(code), location.href).href;
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function uid() {
  return "p-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function lsGet(key, def) {
  try { const v = localStorage.getItem(key); return v == null ? def : JSON.parse(v); }
  catch (e) { return def; }
}
function lsSet(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
}

/* Tipe pertanyaan yang didukung */
const QTYPES = {
  poll:      { label: "Polling / Pilihan Ganda",     icon: "📊" },
  quiz:      { label: "Kuis (berpoin)",              icon: "🏆" },
  wordcloud: { label: "Jejak Pendapat (Word Cloud)", icon: "☁️" },
  scale:     { label: "Skala Penilaian",             icon: "📈" },
  open:      { label: "Pertanyaan Terbuka",          icon: "💬" }
};

/* Palet warna untuk grafik & word cloud (nuansa hijau–emas) */
const PALETTE = ["#17823f", "#2e9e4f", "#d9a441", "#0f5c2e", "#4bb36b", "#c78a2a", "#66c184", "#e6b84f"];

/* ---------------------- Normalisasi data ---------------------- */
/* Ubah object questions Firebase menjadi array terurut berdasarkan 'order' */
function normalizeQuestions(obj) {
  if (!obj) return [];
  return Object.keys(obj)
    .map(id => Object.assign({ id }, obj[id]))
    .sort((a, b) => (a.order || 0) - (b.order || 0));
}

/* ---------------------- Agregasi hasil ---------------------- */
function tallyOptions(responses, numOptions) {
  const counts = new Array(numOptions).fill(0);
  let total = 0;
  Object.values(responses || {}).forEach(r => {
    const v = r.v;
    if (typeof v === "number" && v >= 0 && v < numOptions) { counts[v]++; total++; }
  });
  return { counts, total };
}

function tallyWords(responses) {
  const map = {};
  Object.values(responses || {}).forEach(r => {
    const w = String(r.v || "").trim();
    if (!w) return;
    const key = w.toLowerCase();
    if (!map[key]) map[key] = { text: w, count: 0 };
    map[key].count++;
  });
  return Object.values(map).sort((a, b) => b.count - a.count);
}

function tallyScale(responses, max) {
  const dist = new Array(max + 1).fill(0); // index 1..max
  let sum = 0, total = 0;
  Object.values(responses || {}).forEach(r => {
    const v = Number(r.v);
    if (v >= 1 && v <= max) { dist[v]++; sum += v; total++; }
  });
  return { dist, total, avg: total ? sum / total : 0 };
}

function openAnswers(responses) {
  return Object.values(responses || {})
    .filter(r => String(r.v || "").trim() !== "")
    .sort((a, b) => (b.ts || 0) - (a.ts || 0))
    .map(r => ({ text: String(r.v), name: r.name || "" }));
}

/* Hitung papan skor untuk semua pertanyaan kuis */
function computeLeaderboard(questions, allResponses, participants) {
  const scores = {}; // pid -> {name, points, correct}
  const nameOf = pid => (participants && participants[pid] && participants[pid].name) || "Peserta";
  questions.filter(q => q.type === "quiz").forEach(q => {
    const resp = (allResponses && allResponses[q.id]) || {};
    Object.keys(resp).forEach(pid => {
      if (!scores[pid]) scores[pid] = { name: nameOf(pid), points: 0, correct: 0 };
      if (typeof q.correct === "number" && resp[pid].v === q.correct) {
        scores[pid].points += 1000;
        scores[pid].correct += 1;
      }
    });
  });
  return Object.values(scores).sort((a, b) => b.points - a.points);
}

/* ---------------------- Susun data untuk ekspor Excel ----------------------
   Mengembalikan array [{name, rows}] siap dijadikan sheet (aoa_to_sheet).
   Dibuat terpisah agar mudah diuji tanpa pustaka XLSX. */
function buildWorkbookData(room, code) {
  room = room || {};
  const qsArr = normalizeQuestions(room.questions);
  const responses = room.responses || {};
  const participants = room.participants || {};
  const info = room.info || {};
  const sheets = [];

  // Ringkasan
  const sum = [
    ["Sesi", info.title || ""],
    ["Kode", code],
    ["Tanggal ekspor", new Date().toLocaleString("id-ID")],
    ["Jumlah peserta", Object.keys(participants).length],
    [],
    ["No", "Tipe", "Pertanyaan", "Jumlah jawaban"]
  ];
  qsArr.forEach((q, i) => {
    const n = Object.keys(responses[q.id] || {}).length;
    sum.push([i + 1, QTYPES[q.type] ? QTYPES[q.type].label : q.type, q.title || "", n]);
  });
  sheets.push({ name: "Ringkasan", rows: sum });

  // Satu sheet per pertanyaan
  qsArr.forEach((q, i) => {
    const resp = responses[q.id] || {};
    const rows = [["Pertanyaan", q.title || ""],
                  ["Tipe", QTYPES[q.type] ? QTYPES[q.type].label : q.type], []];
    if (q.type === "poll" || q.type === "quiz") {
      const t = tallyOptions(resp, (q.options || []).length);
      rows.push(["Pilihan", "Jumlah", "Persen", q.type === "quiz" ? "Kunci" : ""]);
      (q.options || []).forEach((o, idx) => {
        const c = t.counts[idx], pct = t.total ? Math.round((c / t.total) * 100) : 0;
        rows.push([o, c, pct + "%", q.type === "quiz" && q.correct === idx ? "BENAR" : ""]);
      });
    } else if (q.type === "scale") {
      const t = tallyScale(resp, q.max || 5);
      rows.push(["Rata-rata", Number(t.avg.toFixed(2))], ["Total jawaban", t.total], []);
      rows.push(["Nilai", "Jumlah"]);
      for (let v = 1; v <= (q.max || 5); v++) rows.push([v, t.dist[v]]);
    } else if (q.type === "wordcloud") {
      rows.push(["Kata/Frasa", "Frekuensi"]);
      tallyWords(resp).forEach(w => rows.push([w.text, w.count]));
    } else if (q.type === "open") {
      rows.push(["Jawaban", "Nama"]);
      openAnswers(resp).forEach(a => rows.push([a.text, a.name]));
    }
    sheets.push({ name: "Q" + (i + 1), rows: rows });
  });

  // Peserta
  const pr = [["Nama", "Waktu gabung"]];
  Object.values(participants).forEach(p =>
    pr.push([p.name || "", p.ts ? new Date(p.ts).toLocaleString("id-ID") : ""]));
  sheets.push({ name: "Peserta", rows: pr });

  // Papan skor (bila ada kuis)
  if (qsArr.some(q => q.type === "quiz")) {
    const board = computeLeaderboard(qsArr, responses, participants);
    const br = [["Peringkat", "Nama", "Poin", "Jawaban benar"]];
    board.forEach((r, i) => br.push([i + 1, r.name, r.points, r.correct]));
    sheets.push({ name: "PapanSkor", rows: br });
  }

  return sheets;
}

/* ---------------------- QR Code ---------------------- */
function renderQR(el, text, size) {
  el.innerHTML = "";
  if (typeof QRCode === "undefined") { el.textContent = "(QR gagal dimuat)"; return; }
  new QRCode(el, {
    text: text,
    width: size || 220,
    height: size || 220,
    colorDark: "#0f5c2e",
    colorLight: "#ffffff",
    correctLevel: QRCode.CorrectLevel.M
  });
}

/* =====================================================================
   RENDERER LAYAR BERSAMA
   Dipakai oleh present.html (layar proyektor) dan pratinjau di admin.html
   mountScreen memasang listener Firebase, lalu menggambar ulang tiap
   ada perubahan. Mengembalikan fungsi detach() untuk melepas listener.
   ===================================================================== */
function mountScreen(container, code, opts) {
  opts = opts || {};
  const state = { info: null, questions: [], responses: {}, participants: {} };
  const refs = [];

  function on(path, cb) {
    const r = db.ref("rooms/" + code + "/" + path);
    r.on("value", cb);
    refs.push(r);
  }

  on("info", s => { state.info = s.val(); draw(); });
  on("questions", s => { state.questions = normalizeQuestions(s.val()); draw(); });
  on("responses", s => { state.responses = s.val() || {}; draw(); });
  on("participants", s => { state.participants = s.val() || {}; draw(); });

  function draw() { renderScreenInto(container, code, state, opts); }

  // Detak per detik agar hitung mundur timer bergerak halus
  const ticker = setInterval(function () {
    if (state.info && state.info.timerEnds && state.info.timerEnds - Date.now() > -1500) draw();
  }, 500);

  return function detach() { refs.forEach(r => r.off()); clearInterval(ticker); };
}

function renderScreenInto(container, code, state, opts) {
  const info = state.info;
  if (!info) { container.innerHTML = '<div class="scr-msg">Memuat…</div>'; return; }

  const nPart = Object.keys(state.participants || {}).length;
  const link = joinUrl(code);
  const view = info.view || "lobby";

  // Kartu "cara bergabung" (ditampilkan di lobi & pojok saat pertanyaan)
  function joinBox(big) {
    return (
      '<div class="joinbox ' + (big ? "joinbox-big" : "") + '">' +
        '<div class="joinbox-txt">' +
          '<div class="joinbox-label">Pindai untuk bergabung</div>' +
          '<div class="joinbox-code">Kode: <b>' + esc(code) + '</b></div>' +
          '<div class="joinbox-count">👥 ' + nPart + ' peserta</div>' +
        "</div>" +
        '<div class="joinbox-qr" id="scrQR"></div>' +
      "</div>"
    );
  }

  let html = "";

  if (view === "lobby") {
    html =
      '<div class="scr-lobby">' +
        '<img class="scr-logo" src="logo.png" alt="Logo">' +
        '<h1 class="scr-title">' + esc(info.title || "Sesi YHASB") + "</h1>" +
        '<p class="scr-sub">Menunggu presenter memulai…</p>' +
        joinBox(true) +
      "</div>";
    container.innerHTML = html;
    const qrEl = container.querySelector("#scrQR");
    if (qrEl) renderQR(qrEl, link, 300);
    return;
  }

  if (view === "ended") {
    html =
      '<div class="scr-lobby">' +
        '<img class="scr-logo" src="logo.png" alt="Logo">' +
        '<h1 class="scr-title">Terima kasih! 🙏</h1>' +
        '<p class="scr-sub">Sesi telah selesai.</p>' +
      "</div>";
    container.innerHTML = html;
    return;
  }

  if (view === "leaderboard") {
    const board = computeLeaderboard(state.questions, state.responses, state.participants);
    html =
      '<div class="scr-board">' +
        '<h1 class="scr-h1">🏆 Papan Skor</h1>' +
        '<div class="board-list">' +
          (board.length ? board.slice(0, 10).map((row, i) =>
            '<div class="board-row rank-' + (i + 1) + '">' +
              '<span class="board-rank">' + (i + 1) + "</span>" +
              '<span class="board-name">' + esc(row.name) + "</span>" +
              '<span class="board-pts">' + row.points + " poin</span>" +
            "</div>"
          ).join("") : '<div class="scr-msg">Belum ada skor.</div>') +
        "</div>" +
      "</div>";
    container.innerHTML = html;
    return;
  }

  /* view === "question" */
  const q = state.questions.find(x => x.id === info.activeQ);
  if (!q) { container.innerHTML = '<div class="scr-msg">Menyiapkan pertanyaan…</div>'; return; }

  const resp = state.responses[q.id] || {};
  const nResp = Object.keys(resp).length;
  const tRem = info.timerEnds ? (info.timerEnds - Date.now()) : null;
  const timerActive = tRem !== null && tRem > 0;
  // Jika timer aktif: sembunyikan hasil sampai waktu habis, lalu buka otomatis.
  const show = info.timerEnds ? (tRem <= 0) : (info.showResults !== false);

  let body = "";

  if (!show) {
    // Sembunyikan rincian; tampilkan hitung mundur / penghitung jawaban
    body =
      '<div class="collecting">' +
        (timerActive ? '<div class="timer-big">⏱ ' + Math.ceil(tRem / 1000) + "</div>" : "") +
        '<div class="collecting-num">' + nResp + "</div>" +
        '<div class="collecting-lbl">jawaban masuk</div>' +
        '<div class="collecting-hint">' + (timerActive ? "Waktu berjalan…" : "Presenter akan menampilkan hasil…") + "</div>" +
      "</div>";
  } else if (q.type === "poll" || q.type === "quiz") {
    const opts = q.options || [];
    const t = tallyOptions(resp, opts.length);
    const maxC = Math.max(1, ...t.counts);
    body =
      '<div class="bars">' +
        opts.map((o, i) => {
          const c = t.counts[i];
          const pct = t.total ? Math.round((c / t.total) * 100) : 0;
          const w = Math.round((c / maxC) * 100);
          const isCorrect = q.type === "quiz" && q.correct === i;
          const cls = q.type === "quiz" ? (isCorrect ? "bar-correct" : "bar-wrong") : "";
          return (
            '<div class="bar-row ' + cls + '">' +
              '<div class="bar-label">' + esc(o) + (isCorrect ? ' <span class="check">✔</span>' : "") + "</div>" +
              '<div class="bar-track"><div class="bar-fill" style="width:' + w + '%;background:' +
                (q.type === "quiz" ? (isCorrect ? "#17823f" : "#c9c9c9") : PALETTE[i % PALETTE.length]) +
              '"></div></div>' +
              '<div class="bar-val">' + c + " <small>(" + pct + "%)</small></div>" +
            "</div>"
          );
        }).join("") +
      "</div>";
  } else if (q.type === "wordcloud") {
    const words = tallyWords(resp);
    const maxC = Math.max(1, ...words.map(w => w.count));
    body = '<div class="cloud">' +
      (words.length ? words.slice(0, 40).map((w, i) => {
        const size = 20 + Math.round((w.count / maxC) * 64);
        const col = PALETTE[i % PALETTE.length];
        return '<span class="cloud-w" style="font-size:' + size + 'px;color:' + col + '">' +
          esc(w.text) + (w.count > 1 ? '<sup>' + w.count + '</sup>' : '') + "</span>";
      }).join("") : '<div class="scr-msg">Menunggu jawaban…</div>') +
    "</div>";
  } else if (q.type === "scale") {
    const max = q.max || 5;
    const t = tallyScale(resp, max);
    const maxC = Math.max(1, ...t.dist.slice(1));
    body =
      '<div class="scale-wrap">' +
        '<div class="scale-avg"><span>' + t.avg.toFixed(2) + "</span><small>rata-rata</small></div>" +
        '<div class="scale-bars">' +
          Array.from({ length: max }, (_, k) => {
            const v = k + 1, c = t.dist[v];
            const h = Math.round((c / maxC) * 100);
            return '<div class="scale-col">' +
              '<div class="scale-c">' + c + "</div>" +
              '<div class="scale-track"><div class="scale-fill" style="height:' + h + '%"></div></div>' +
              '<div class="scale-n">' + v + "</div>" +
            "</div>";
          }).join("") +
        "</div>" +
      "</div>";
  } else if (q.type === "open") {
    const ans = openAnswers(resp);
    body = '<div class="cards">' +
      (ans.length ? ans.slice(0, 30).map(a =>
        '<div class="card"><div class="card-t">' + esc(a.text) + "</div>" +
        (a.name ? '<div class="card-n">— ' + esc(a.name) + "</div>" : "") + "</div>"
      ).join("") : '<div class="scr-msg">Menunggu jawaban…</div>') +
    "</div>";
  }

  html =
    '<div class="scr-q">' +
      '<div class="scr-qhead">' +
        '<span class="scr-qtype">' + (QTYPES[q.type] ? QTYPES[q.type].icon + " " + QTYPES[q.type].label : "") + "</span>" +
        '<span class="scr-qcount">' + nResp + " jawaban</span>" +
      "</div>" +
      '<h1 class="scr-qtitle">' + esc(q.title || "") + "</h1>" +
      '<div class="scr-qbody">' + body + "</div>" +
      joinBox(false) +
    "</div>";

  container.innerHTML = html;
  const qrEl = container.querySelector("#scrQR");
  if (qrEl) renderQR(qrEl, link, 120);
}
