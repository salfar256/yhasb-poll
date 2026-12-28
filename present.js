/* =====================================================================
   present.js — Layar utama (proyektor), hanya membaca (read-only)
   ===================================================================== */
authReady.then(function () {
  const host = document.getElementById("host");
  const code = (qs("s") || "").toUpperCase();

  if (!code) {
    host.innerHTML =
      '<div class="scr-lobby">' +
      '<img class="scr-logo" src="logo.png" alt="">' +
      '<h1 class="scr-title">Layar Utama</h1>' +
      '<p class="scr-sub">Buka halaman ini dengan kode sesi, contoh:<br>' +
      '<code>present.html?s=AB3K9Q</code></p>' +
      "</div>";
    return;
  }

  // Pastikan sesi ada dulu; kalau tidak, beri pesan jelas
  db.ref("rooms/" + code + "/info").once("value").then(s => {
    if (!s.val()) {
      host.innerHTML = '<div class="scr-msg">Sesi <b>' + esc(code) + "</b> tidak ditemukan.</div>";
      return;
    }
    mountScreen(host, code);
  });
});
