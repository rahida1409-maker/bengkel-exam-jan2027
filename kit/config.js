// Tetapan Roster Kit. Ini satu-satunya fail yang fakulti perlu ubah.
window.ROSTER_KIT_CONFIG = {
  // URL Web App Apps Script (berakhir dengan /exec). Biarkan kosong untuk guna data demo.
  // Perlu akses "Anyone" dan tambah ?format=json di hujung URL. Lihat PANDUAN.md, langkah 4.
  sumberUrl: "https://script.google.com/macros/s/AKfycbzRk4JuWYB540RUjQzbdylpnWAc5nQ7bW_cjN-KZ3mRKSQ7HQicElfwWhcAM5rrbvu7/exec?format=json",

  // Fail sandaran jika sumberUrl kosong atau gagal dibaca.
  sandaranUrl: "data/demo.json",

  // Peraturan amaran (hari).
  hariTidakDikemasKini: 7,
  hariPindaanTertangguh: 3
};
