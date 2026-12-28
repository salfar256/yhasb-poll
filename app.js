/* =====================================================================
   app.js — Fungsi bersama untuk seluruh halaman YHASB Poll
   ===================================================================== */

/* Inisialisasi Firebase (config diambil dari config.js) */
firebase.initializeApp(firebaseConfig);
const db = firebase.database();

/* Login anonim: aturan database hanya mengizinkan pengguna yang sudah masuk.
   Bila login gagal, halaman tetap jalan; database yang akan menolak bila perlu. */
const authReady = (typeof firebase.auth === "function")
  ? firebase.auth().signInAnonymously().catch(function (e) { console.warn("Login anonim gagal:", e.message); })
  : Promise.resolve();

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

/* Waktu server Firebase agar urutan jawaban adil lintas perangkat.
   (Fallback ke jam lokal bila ServerValue tak tersedia, mis. saat pengujian.) */
function stamp() {
  try { return firebase.database.ServerValue.TIMESTAMP; }
  catch (e) { return Date.now(); }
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

/* Tingkat kesulitan kuis dan poin dasarnya. Soal tanpa tingkat = 100 poin. */
const LEVELS = {
  mudah:  { label: "Mudah",  points: 100 },
  sedang: { label: "Sedang", points: 150 },
  sulit:  { label: "Sulit",  points: 200 }
};
function basePoints(q) { return LEVELS[q.level] ? LEVELS[q.level].points : 100; }
function levelBadge(q) {
  const L = q.type === "quiz" && LEVELS[q.level];
  return L ? ' <span class="lvl lvl-' + q.level + '">' + L.label + " · " + L.points + " poin</span>" : "";
}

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
  const tsNum = r => (r && typeof r.ts === "number") ? r.ts : Infinity; // ts belum tuntas → paling belakang

  questions.filter(q => q.type === "quiz").forEach(q => {
    const resp = (allResponses && allResponses[q.id]) || {};

    // Catat semua yang menjawab (agar tetap muncul di papan), kumpulkan yang BENAR + waktunya
    const correct = [];
    Object.keys(resp).forEach(pid => {
      if (!scores[pid]) scores[pid] = { name: nameOf(pid), points: 0, correct: 0 };
      if (typeof q.correct === "number" && resp[pid].v === q.correct) {
        correct.push({ pid, ts: tsNum(resp[pid]) });
      }
    });

    // Urutkan dari tercepat; benar = poin dasar sesuai tingkat + bonus kecepatan (50,40,30,20,10, lalu 0)
    correct.sort((a, b) => a.ts - b.ts);
    correct.forEach((c, i) => {
      const bonus = Math.max(0, 50 - i * 10);
      scores[c.pid].points += basePoints(q) + bonus;
      scores[c.pid].correct += 1;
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

function bump(el){
  if(!el) return;
  el.classList.remove("bump");
  void el.offsetWidth;            // paksa reflow agar animasi dapat diputar ulang
  el.classList.add("bump");
}

function hashStr(s){
  let h = 0;
  for(let i=0;i<s.length;i++){ h = (h*31 + s.charCodeAt(i)) | 0; }
  return Math.abs(h);
}

function renderScreenInto(container, code, state, opts){
  const info = state.info;
  if(!info){ container.innerHTML='<div class="scr-msg">Memuat…</div>'; container.__sig=null; return; }
  const view = info.view || "lobby";
  const link = joinUrl(code);
  const nPart = Object.keys(state.participants||{}).length;

  if(view === "question"){ renderQuestionScreen(container, code, state, link); return; }

  container.__sig = null; // reset agar shell pertanyaan dibangun ulang saat kembali

  if(view === "lobby"){
    container.innerHTML =
      '<div class="scr-lobby">' +
        '<img class="scr-logo" src="logo.png" alt="Logo">' +
        '<h1 class="scr-title">' + esc(info.title || "Sesi YHASB") + '</h1>' +
        '<p class="scr-sub">Menunggu presenter memulai…</p>' +
        '<div class="joinbox joinbox-big">' +
          '<div class="joinbox-txt">' +
            '<div class="joinbox-label">Pindai untuk bergabung</div>' +
            '<div class="joinbox-code">Kode: <b>' + esc(code) + '</b></div>' +
            '<div class="joinbox-count">👥 ' + nPart + ' peserta</div>' +
          '</div>' +
          '<div class="joinbox-qr" id="scrQR"></div>' +
        '</div>' +
      '</div>';
    const qrEl = container.querySelector("#scrQR");
    if(qrEl) renderQR(qrEl, link, 300);
    return;
  }

  if(view === "ended"){
    container.innerHTML =
      '<div class="scr-lobby">' +
        '<img class="scr-logo" src="logo.png" alt="Logo">' +
        '<h1 class="scr-title">Terima kasih! 🙏</h1>' +
        '<p class="scr-sub">Sesi telah selesai.</p>' +
      '</div>';
    return;
  }

  if(view === "leaderboard"){
    const board = computeLeaderboard(state.questions, state.responses, state.participants);
    container.innerHTML =
      '<div class="scr-board">' +
        '<h1 class="scr-h1">🏆 Papan Skor</h1>' +
        '<div class="board-list">' +
          (board.length ? board.slice(0,10).map((row,i)=>
            '<div class="board-row rank-' + (i+1) + '">' +
              '<span class="board-rank">' + (i+1) + '</span>' +
              '<span class="board-name">' + esc(row.name) + '</span>' +
              '<span class="board-pts">' + row.points + ' poin <small>(' + row.correct + ' benar)</small></span>' +
            '</div>'
          ).join("") : '<div class="scr-msg">Belum ada skor.</div>') +
        '</div>' +
      '</div>';
    return;
  }
}

/* Layar pertanyaan: kerangka dibangun sekali (saat berganti), isi diperbarui di tempat */
function renderQuestionScreen(container, code, state, link){
  const info = state.info;
  const q = (state.questions||[]).find(x=>x.id===info.activeQ);
  if(!q){ container.innerHTML='<div class="scr-msg">Menyiapkan pertanyaan…</div>'; container.__sig=null; return; }

  const resp = (state.responses||{})[q.id] || {};
  const tRem = info.timerEnds ? (info.timerEnds - Date.now()) : null;
  const timerActive = tRem!==null && tRem>0;
  const show = info.timerEnds ? (tRem<=0) : (info.showResults!==false);

  const sig = [q.id, show?"1":"0", q.type, q.title||"", q.image?"img":"", (q.options||[]).join("¤"), q.max||"", q.level||""].join("|");

  if(container.__sig !== sig){
    buildQuestionShell(container, code, q, show, link);
    container.__sig = sig;
    container.__wordEls = {};
    container.__openIds = {};
  }
  updateQuestionBody(container, q, resp, show, timerActive, tRem);
}

function buildQuestionShell(container, code, q, show, link){
  const meta = QTYPES[q.type] || { icon:"", label:q.type };
  let body = "";

  if(!show){
    body =
      '<div class="collecting">' +
        '<div class="timer-big" id="__timer" style="display:none"></div>' +
        '<div class="collecting-num" id="__collnum">0</div>' +
        '<div class="collecting-lbl">jawaban masuk</div>' +
        '<div class="collecting-hint" id="__collhint">Presenter akan menampilkan hasil…</div>' +
      '</div>';
  } else if(q.type==="poll" || q.type==="quiz"){
    const opts = q.options || [];
    body = '<div class="bars">' + opts.map(function(o,i){
      const isC = q.type==="quiz" && q.correct===i;
      const color = q.type==="quiz" ? (isC?"#17823f":"#c9c9c9") : PALETTE[i%PALETTE.length];
      const cls = q.type==="quiz" ? (isC?"bar-correct":"bar-wrong") : "";
      return '<div class="bar-row ' + cls + '">' +
        '<div class="bar-label">' + esc(o) + (isC?' <span class="check">✔</span>':"") + '</div>' +
        '<div class="bar-track"><div class="bar-fill" data-i="' + i + '" style="width:0%;background:' + color + '"></div></div>' +
        '<div class="bar-val" data-i="' + i + '">0 <small>(0%)</small></div>' +
      '</div>';
    }).join("") + '</div>';
  } else if(q.type==="wordcloud"){
    body = '<div class="cloud" id="__cloud"></div>';
  } else if(q.type==="scale"){
    const max = q.max || 5;
    body = '<div class="scale-wrap">' +
      '<div class="scale-avg"><span id="__avg">0.00</span><small>rata-rata</small></div>' +
      '<div class="scale-bars">' + Array.from({length:max},function(_,k){
        const v=k+1;
        return '<div class="scale-col">' +
          '<div class="scale-c" data-v="' + v + '">0</div>' +
          '<div class="scale-track"><div class="scale-fill" data-v="' + v + '" style="height:0%"></div></div>' +
          '<div class="scale-n">' + v + '</div>' +
        '</div>';
      }).join("") + '</div>' +
    '</div>';
  } else if(q.type==="open"){
    body = '<div class="cards" id="__cards"></div>';
  }

  const imgHTML = q.image ? '<img class="q-img" src="' + q.image + '" alt="">' : "";

  container.innerHTML =
    '<div class="scr-q">' +
      '<div class="scr-qhead">' +
        '<span class="scr-qtype">' + (meta.icon + " " + meta.label) + levelBadge(q) + '</span>' +
        '<span class="scr-qcount" id="__count">0 jawaban</span>' +
      '</div>' +
      '<h1 class="scr-qtitle">' + esc(q.title||"") + '</h1>' +
      imgHTML +
      '<div class="scr-qbody">' + body + '</div>' +
      '<div class="joinbox">' +
        '<div class="joinbox-txt">' +
          '<div class="joinbox-label">Pindai untuk bergabung</div>' +
          '<div class="joinbox-code">Kode: <b>' + esc(code) + '</b></div>' +
        '</div>' +
        '<div class="joinbox-qr" id="__qr"></div>' +
      '</div>' +
    '</div>';

  const qrEl = container.querySelector("#__qr");
  if(qrEl) renderQR(qrEl, link, 120);
}

function updateQuestionBody(container, q, resp, show, timerActive, tRem){
  const nResp = Object.keys(resp).length;
  const countEl = container.querySelector("#__count");
  if(countEl){ const txt = nResp + " jawaban"; if(countEl.textContent!==txt){ countEl.textContent=txt; bump(countEl); } }

  if(!show){
    const cn = container.querySelector("#__collnum");
    if(cn){ const t=String(nResp); if(cn.textContent!==t){ cn.textContent=t; bump(cn); } }
    const tm = container.querySelector("#__timer");
    const hint = container.querySelector("#__collhint");
    if(timerActive && tm){ tm.style.display=""; tm.textContent="⏱ "+Math.ceil(tRem/1000); if(hint) hint.textContent="Waktu berjalan…"; }
    else if(tm){ tm.style.display="none"; if(hint) hint.textContent="Presenter akan menampilkan hasil…"; }
    return;
  }

  if(q.type==="poll" || q.type==="quiz"){
    const t = tallyOptions(resp, (q.options||[]).length);
    const maxC = Math.max(1, ...t.counts);
    (q.options||[]).forEach(function(o,i){
      const c=t.counts[i]; const pct=t.total?Math.round(c/t.total*100):0; const w=Math.round(c/maxC*100);
      const fill = container.querySelector('.bar-fill[data-i="'+i+'"]');
      const val = container.querySelector('.bar-val[data-i="'+i+'"]');
      if(fill) fill.style.width = w + "%";
      if(val){ const changed = val.dataset.c !== String(c); val.innerHTML = c + ' <small>('+pct+'%)</small>'; val.dataset.c=String(c); if(changed) bump(val); }
    });
  } else if(q.type==="wordcloud"){
    updateCloud(container, resp);
  } else if(q.type==="scale"){
    const max=q.max||5; const t=tallyScale(resp,max); const maxC=Math.max(1,...t.dist.slice(1));
    const avg=container.querySelector("#__avg");
    if(avg){ const a=t.avg.toFixed(2); if(avg.textContent!==a){ avg.textContent=a; bump(avg); } }
    for(let v=1;v<=max;v++){
      const c=t.dist[v]; const h=Math.round(c/maxC*100);
      const fill=container.querySelector('.scale-fill[data-v="'+v+'"]'); if(fill) fill.style.height=h+"%";
      const cc=container.querySelector('.scale-c[data-v="'+v+'"]'); if(cc && cc.textContent!==String(c)){ cc.textContent=c; bump(cc); }
    }
  } else if(q.type==="open"){
    updateOpen(container, resp);
  }
}

function updateCloud(container, resp){
  const cloud = container.querySelector("#__cloud"); if(!cloud) return;
  const words = tallyWords(resp);
  const maxC = Math.max(1, ...words.map(function(w){return w.count;}));
  const cache = container.__wordEls || (container.__wordEls={});
  const seen = {};
  words.forEach(function(w){
    const key = w.text.toLowerCase(); seen[key]=true;
    // Ukuran lebih kecil; teks panjang otomatis mengecil agar tetap rapi & terbaca
    const base = 16 + Math.round(w.count / maxC * 42);                 // 16..58 mengikuti frekuensi
    const lenPenalty = Math.min(30, Math.max(0, w.text.length - 16));  // makin panjang, makin kecil
    const size = Math.max(13, base - lenPenalty);
    let el = cache[key];
    if(!el){
      el = container.ownerDocument.createElement("span");
      el.className = "cloud-w cloud-chip pop";
      el.style.background = PALETTE[hashStr(key)%PALETTE.length];
      cloud.appendChild(el);
      cache[key]=el;
    }
    el.style.fontSize = size + "px";
    if(el.dataset.cnt !== String(w.count)){
      el.innerHTML = esc(w.text) + (w.count>1 ? '<sup>'+w.count+'</sup>' : "");
      el.dataset.cnt = String(w.count);
      bump(el);
    }
  });
  Object.keys(cache).forEach(function(k){ if(!seen[k]){ cache[k].remove(); delete cache[k]; } });
}

function updateOpen(container, resp){
  const wrap = container.querySelector("#__cards"); if(!wrap) return;
  const cache = container.__openIds || (container.__openIds={});
  const entries = Object.keys(resp)
    .map(function(k){ return { k:k, v:resp[k].v, name:resp[k].name, ts:resp[k].ts }; })
    .filter(function(e){ return String(e.v||"").trim()!==""; })
    .sort(function(a,b){ return (a.ts||0)-(b.ts||0); });
  entries.forEach(function(e){
    if(cache[e.k]) return;
    const card = container.ownerDocument.createElement("div");
    card.className = "card pop";
    card.innerHTML = '<div class="card-t">' + esc(e.v) + '</div>' + (e.name ? '<div class="card-n">— ' + esc(e.name) + '</div>' : "");
    wrap.insertBefore(card, wrap.firstChild);
    cache[e.k] = card;
  });
}
