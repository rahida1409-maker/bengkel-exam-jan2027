# Roster Kit: panduan pemasangan

Roster Kit ialah papan pemuka kemajuan untuk jawatankuasa peperiksaan. Setiap kursus melalui tiga peringkat: **Draf** (AJK/Author), **Semakan** (Vetter) dan **Pengesahan RP** (Resource Person). Lead memantau semuanya di satu halaman.

Kit ini ada tiga bahagian:

| Bahagian | Fail | Fungsi |
|---|---|---|
| Papan pemuka | `index.html`, `app.js`, `style.css`, `config.js` | Halaman web statik (GitHub Pages). Membaca data dan memaparkan kemajuan. |
| Google Sheet | `templat/*.csv` | Tempat semua orang mengemas kini status. |
| Apps Script | `apps-script/Kod.gs`, `apps-script/Papan.html` | Senarai semak kualiti, jejak audit, emel automatik, dan Web App yang memaparkan papan pemuka. |

Tanpa sebarang tetapan, papan pemuka memaparkan **data demo** (`data/demo.json`). Semua nama, kursus dan angka dalam data demo adalah rekaan.

## Ciri utama

- **Kemajuan setiap jabatan** dan setiap kursus, dengan penapis jabatan.
- **Garis masa (Gantt)** daripada tab Tarikh, dengan garis "Hari ini".
- **Menunggu tindakan siapa?** Senarai kerja untuk Lead, AJK, Vetter dan RP.
- **Amaran automatik** berasaskan peraturan tetap: lewat tarikh akhir, tidak dikemas kini lebih 7 hari, pindaan tertangguh lebih 3 hari, Vetter atau RP belum dilantik. Bilangan hari boleh diubah dalam `config.js`.
- **Senarai semak kualiti (quality gate):** status tidak boleh ditukar kepada *Siap* selagi peringkat sebelumnya belum Siap dan semua item senarai semak peringkat itu belum ditanda. Apps Script mengembalikan nilai asal dan merekod percubaan itu dalam Log.
- **Jejak audit automatik:** setiap perubahan status dan setiap tanda senarai semak direkod dalam tab Log (masa, siapa, apa, dari, kepada). Klik kod kursus untuk melihat sejarah kursus itu dan muat turun CSV.
- **Mod demo tanpa nama:** nama diganti dengan Ahli-01, Ahli-02 dan seterusnya untuk dipamer di skrin awam. Boleh juga dibuka terus dengan `?anon=1` pada URL.
- **Privasi:** emel, ulasan Vetter dan pautan fail kekal dalam Sheet. Apps Script hanya menghantar lajur status, senarai semak dan log.

## Struktur Google Sheet

| Tab | Siapa edit | Dihantar ke papan pemuka? | Kandungan |
|---|---|---|---|
| Status | AJK, Vetter, RP (lajur masing-masing) | Ya | Satu baris bagi setiap kursus |
| Semakan | AJK, Vetter, RP (blok peringkat masing-masing) | Ya | Kotak semak bagi setiap kursus dan peringkat |
| SenaraiSemak | Lead | Ya | Item senarai semak bagi setiap peringkat |
| Tarikh | Lead | Ya | Tarikh mula dan tamat setiap peringkat |
| Hebahan | Lead | Ya | Notis ringkas di atas papan pemuka |
| Tetapan | Lead | Ya | Tajuk, nama fakulti, nota |
| Log | Skrip sahaja | Ya | Jejak audit automatik |
| Peranan | Lead | **Tidak** | Nama, emel, peranan |
| Ulasan | Vetter, AJK | **Tidak** | Ulasan Vetter dan pautan fail (kongsi terhad) |

Nilai status yang sah: `Belum mula`, `Dalam proses`, `Siap`, `Perlu pindaan`. Vetter menanda *Perlu pindaan* dalam lajur Status Semakan apabila kertas dikembalikan kepada AJK.

Nama dalam lajur AJK, Vetter dan RP di tab Status mesti sama dengan lajur Nama di tab Peranan supaya emel sampai kepada orang yang betul.

## Langkah pemasangan (lebih kurang 30 minit)

### 1. Cipta Google Sheet

1. Buka [sheets.new](https://sheets.new) dan namakan, contohnya "Roster Kit Peperiksaan Jan 2027".
2. Untuk setiap fail dalam folder `templat/`, pilih **Fail > Import > Muat naik** (File > Import > Upload), pilih fail CSV, kemudian **Sisipkan helaian baharu** (Insert new sheet). Namakan tab tepat seperti nama fail (Status, Semakan, SenaraiSemak, Tarikh, Hebahan, Tetapan, Log, Peranan, Ulasan).
3. Padam tab kosong "Sheet1".
4. Gantikan data contoh dengan kursus, nama, emel dan tarikh sebenar. Kosongkan tab Log dan tab Semakan (kekalkan baris tajuk).

### 2. Tampal Apps Script

1. Dalam Sheet, pilih **Sambungan > Apps Script** (Extensions > Apps Script).
2. Padam kod contoh, tampal seluruh kandungan `apps-script/Kod.gs`, kemudian simpan.
3. Dalam **Tetapan projek**, pastikan zon waktu ialah `(GMT+08:00) Kuala Lumpur`.
4. Kembali ke Sheet dan muat semula. Menu **Roster Kit** akan muncul.

### 3. Sediakan Sheet

1. Pilih **Roster Kit > 1. Sediakan Sheet**. Google akan meminta kebenaran (baca/tulis Sheet, hantar emel). Benarkan dengan akaun Lead.
2. Langkah ini memasang dropdown status, warna, kotak semak di tab Semakan, dan pencetus audit/emel.
3. Pilih **Roster Kit > 3. Lindungi lajur ikut peranan** selepas tab Peranan lengkap. Ulang langkah ini setiap kali senarai peranan berubah.
4. Kongsi Sheet sebagai **Editor** kepada semua ahli dalam tab Peranan. Perlindungan memastikan setiap orang hanya boleh edit bahagian sendiri.
5. Jika kursus baharu ditambah, pilih **Roster Kit > 2. Jana baris senarai semak**.

### 4. Terbitkan Web App

Dalam Apps Script, tambah fail HTML baharu: **+ > HTML**, namakan `Papan` (tanpa .html), padam isinya, dan tampal seluruh kandungan `apps-script/Papan.html`. Simpan.

Kemudian pilih **Deploy > New deployment > Web app**, *Execute as*: **Me**, dan pilih satu daripada dua cara:

**Cara A: staf organisasi sahaja (disyorkan untuk data sebenar).** *Who has access*: **Anyone within [organisasi anda]**. Buka URL `/exec` itu: papan pemuka penuh dipaparkan terus oleh Apps Script dengan data langsung daripada Sheet. Hanya staf yang log masuk dengan akaun organisasi boleh melihatnya. Kongsi URL ini dengan AJK, Vetter dan RP.

**Cara B: halaman awam di GitHub Pages.** *Who has access*: **Anyone**. Salin URL `/exec`, tambah `?format=json` di hujungnya, dan tampal pada `sumberUrl` dalam `config.js`. Sesetengah organisasi (contohnya akaun universiti) tidak membenarkan pilihan "Anyone"; jika begitu, gunakan Cara A.

Selepas mengubah kod Apps Script, pilih **Deploy > Manage deployments > Edit > Version: New version > Deploy** supaya URL yang sama memaparkan versi baharu.

Dalam kedua-dua cara, Web App hanya menghantar data dalam jadual "Dihantar ke papan pemuka? Ya" di atas. Tab Status dan Log mengandungi nama ahli. Untuk pameran awam, gunakan data demo atau mod tanpa nama.

### 5. Terbitkan halaman demo

Folder `kit/` boleh dihoskan di GitHub Pages bersama repo ini (alamat `.../kit/`) atau disalin ke repo sendiri. Tanpa `sumberUrl`, halaman ini memaparkan data demo rekaan, sesuai untuk pameran dan penilaian. Tiada pelayan atau pangkalan data diperlukan.

`apps-script/Papan.html` dijana daripada `index.html`, `style.css`, `config.js` dan `app.js`. Selepas mengubah mana-mana fail itu, jalankan `node tools/bina-papan.js` dalam folder `kit/`.

## Perkara yang perlu diketahui

- **Siapa yang membuat perubahan.** Apps Script hanya boleh membaca emel pengguna yang mengedit jika semua ahli berada dalam domain Google Workspace yang sama dengan pemilik Sheet (contohnya semua akaun universiti). Jika ada ahli guna Gmail peribadi, lajur "Oleh" dalam Log akan menunjukkan "(tidak diketahui)" bagi suntingan mereka.
- **Suntingan berbilang sel** (contohnya tampal beberapa sel sekaligus) direkod sebagai satu baris Log tanpa butiran, dan tidak melalui semakan senarai semak. Minta ahli mengemas kini satu sel pada satu masa.
- **Had emel** Apps Script: kira-kira 100 emel sehari untuk akaun Gmail biasa, lebih tinggi untuk Workspace.
- Papan pemuka menggunakan tarikh hari ini daripada komputer pembaca. Data demo membawa tarikh rujukan sendiri (`meta.hariIni`) supaya paparan demo tidak berubah.

## Uji papan pemuka secara tempatan

```
cd kit
python3 -m http.server 8000
```

Buka `http://localhost:8000/`. Tambah `?sumber=demo` untuk memaksa data demo walaupun `sumberUrl` telah diisi, atau `?anon=1` untuk mod tanpa nama.
