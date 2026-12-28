# YHASB Poll — Aplikasi Interaktif (mirip Mentimeter)

Aplikasi web untuk **polling, kuis, jejak pendapat (word cloud), skala penilaian, dan pertanyaan terbuka**, dengan hasil yang tampil **langsung (real-time)** di layar utama/proyektor. Peserta bergabung lewat **tautan undangan atau QR code** — hanya yang punya tautan/QR yang bisa masuk.

Dibuat untuk **Yayasan Haji Agus Salim Bogor (YHASB)**.

---

## Cara kerjanya (penting dibaca)

GitHub Pages hanya bisa menyajikan file statis (HTML/JS) — tidak bisa menjalankan server. Agar HP peserta dan layar proyektor tersinkron secara langsung, aplikasi ini memakai **Firebase Realtime Database** sebagai "otak" data real-time. Keduanya **gratis**:

```
   Tampilan  →  GitHub Pages   (index.html, admin.html, join.html, present.html)
   Data live →  Firebase Realtime Database
```

Anda hanya perlu melakukan setup **sekali**. Setelah itu tinggal pakai.

---

## Langkah 1 — Siapkan Firebase (± 5 menit, gratis)

1. Buka https://console.firebase.google.com lalu **Add project / Tambah proyek**. Beri nama, mis. `yhasb-poll`. Google Analytics boleh dimatikan.
2. Di menu kiri pilih **Build → Realtime Database → Create Database**.
   - Pilih lokasi (mis. Singapore / `asia-southeast1`).
   - Saat ditanya aturan, pilih **Start in test mode** dulu (nanti kita ganti di langkah 4).
3. Aktifkan mode web: di halaman **Project Overview**, klik ikon **`</>` (Web)**, daftarkan app (mis. `yhasb-web`). **Tidak perlu** centang Firebase Hosting.
4. Firebase menampilkan objek **`firebaseConfig`**. Biarkan tab ini terbuka — nilainya dipakai di Langkah 2.

## Langkah 2 — Isi `config.js`

Buka file **`config.js`**, ganti seluruh nilai dengan milik proyek Anda. Pastikan **`databaseURL` disalin persis** seperti yang tampil di Firebase (kadang berakhiran `...asia-southeast1.firebasedatabase.app`, bukan `firebaseio.com`).

```js
const firebaseConfig = {
  apiKey:            "AIza...",
  authDomain:        "yhasb-poll.firebaseapp.com",
  databaseURL:       "https://yhasb-poll-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId:         "yhasb-poll",
  storageBucket:     "yhasb-poll.appspot.com",
  messagingSenderId: "1234567890",
  appId:             "1:1234567890:web:abcdef123456"
};
```

## Langkah 3 — Unggah ke GitHub & aktifkan Pages

1. Buat repository baru di GitHub, mis. `yhasb-poll` (boleh Public).
2. Unggah **semua file** di folder ini (bisa lewat tombol **Add file → Upload files**, seret semuanya, lalu **Commit**).
3. Di repo, buka **Settings → Pages**.
4. Bagian **Build and deployment → Source** pilih **Deploy from a branch**, Branch **`main`**, folder **`/ (root)`**, **Save**.
5. Tunggu 1–2 menit. Alamat aplikasi Anda muncul, mis:
   `https://NAMA-AKUN.github.io/yhasb-poll/`

## Langkah 4 — Kunci aturan keamanan (disarankan)

Kembali ke **Realtime Database → Rules**, ganti isinya dengan isi file **`database.rules.json`**, lalu **Publish**. Aturan ini mewajibkan login anonim (otomatis, peserta tidak perlu apa-apa), mencegah orang melihat daftar kode sesi, dan mencegah satu sesi dihapus utuh.

> **Urutan penting:** aktifkan dulu **Authentication → Sign-in method → Anonymous**, pastikan versi aplikasi terbaru sudah tayang, baru publikasikan aturan ini.

Selesai. 🎉

---

## Cara memakai

**Presenter**
1. Buka `.../yhasb-poll/admin.html` (atau klik **Presenter** di halaman depan).
2. **Buat Sesi Baru** → beri judul.
3. Tambahkan pertanyaan (Polling / Kuis / Jejak Pendapat / Skala / Terbuka).
4. Tampilkan link & **QR** ke peserta (ada di kotak "Undang Peserta").
5. Klik **Buka Layar Proyektor** untuk tampilan besar, atau **Mode Proyektor** untuk layar penuh di laptop yang sama.
6. Klik sebuah pertanyaan untuk menampilkannya; pakai **Mulai / Berikutnya** untuk berpindah, **Sembunyikan/Tampilkan Hasil**, dan **Papan Skor** untuk kuis.
7. **Timer** (opsional): saat sebuah pertanyaan tampil, tekan **15s / 30s / 60s** untuk memberi hitung mundur. Hasil otomatis terbuka begitu waktu habis, dan peserta yang belum menjawab akan terkunci. Tekan **Stop** untuk membatalkan timer.
8. **Ekspor Excel**: kapan saja, tekan **⬇️ Ekspor Excel** di kotak "Undang Peserta" untuk mengunduh seluruh hasil sesi (ringkasan, rincian tiap pertanyaan, daftar peserta, dan papan skor) sebagai berkas `.xlsx` — cocok untuk dokumentasi rapat.
9. **Gambar pada pertanyaan**: saat membuat pertanyaan Polling/Kuis, ada bagian **Gambar (opsional)** untuk mengunggah gambar (otomatis dikecilkan). Gambar tampil di layar utama dan di HP peserta.
10. **Kuis**: untuk pertanyaan kuis, hasil (dan jawaban benar) **disembunyikan otomatis** saat ditampilkan; tekan **👁️ Tampilkan Hasil** atau pakai **Timer** untuk membukanya.
11. **Skor kuis (cepat & tepat)**: jawaban **benar** mendapat poin dasar menurut tingkat soal: **Mudah 100, Sedang 150, Sulit 200** (tanpa tingkat = 100); **salah = 0** (walau cepat). Ada **bonus kecepatan** bagi yang benar, diurutkan dari tercepat: **+50, +40, +30, +20, +10** poin (peserta ke-6 dan seterusnya +0). Waktu jawaban memakai **jam server** agar adil untuk semua perangkat. Lihat peringkat di **🏆 Papan Skor**.
12. **Paket kuis siap pakai**: di halaman Presenter, tekan tombol emas **Kuis Guru & Ustadz MDIIA** untuk membuat ruang baru yang langsung berisi 10 soal. Soalnya bisa disunting di `paket-kuis.js`.

**Peserta**
- Pindai QR atau buka tautan undangan → **ketik nama sendiri** → jawab pertanyaan yang aktif dari HP masing-masing. Tersedia tombol **Keluar** untuk meninggalkan sesi (mis. agar perangkat dipakai peserta lain).
- **Jejak pendapat** bersifat **anonim** (tanpa nama) dan peserta boleh mengirim **beberapa** pendapat.

---

## Keamanan akses

- Kode sesi dibuat **acak dan tidak berurutan** (mis. `AB3K9Q`), sehingga tidak bisa ditebak — hanya penerima tautan/QR yang bisa bergabung.
- Presenter dapat mencentang **"Kunci sesi"** untuk menolak peserta baru setelah acara dimulai.
- Untuk keamanan lebih ketat (mis. wajib login), Firebase bisa ditambah **Authentication**; hubungi pengembang bila diperlukan.

---

## Struktur file

| File | Fungsi |
|------|--------|
| `index.html` | Halaman depan (pilih Presenter / Peserta) |
| `admin.html` + `admin.js` | Panel presenter: buat sesi, susun pertanyaan, kontrol |
| `present.html` + `present.js` | Layar utama/proyektor (read-only) |
| `join.html` + `join.js` | Halaman peserta (gabung & menjawab) |
| `app.js` | Fungsi bersama: Firebase, agregasi hasil, renderer layar |
| `paket-kuis.js` | Paket soal siap pakai (Kuis MDIIA, 10 soal) |
| `config.js` | Konfigurasi Firebase (**wajib diisi**) |
| `style.css` | Tema hijau–emas YHASB |
| `database.rules.json` | Aturan keamanan untuk Firebase |
| `logo.png` | Logo YHASB |

---
© Yayasan Haji Agus Salim Bogor
