function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('MONITORING MERAYU - Eiger Meruya')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function formatTanggalIndonesian(value) {
  var date = value instanceof Date ? value : new Date(value);
  if (isNaN(date.getTime())) return String(value || '-');
  var hari = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  var bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var two = function(n) { return String(n).padStart(2, '0'); };
  return hari[date.getDay()] + ', ' + date.getDate() + ' ' + bulan[date.getMonth()] + ' ' + date.getFullYear() + ', ' + two(date.getHours()) + '.' + two(date.getMinutes()) + '.' + two(date.getSeconds());
}

function numberValue(value) {
  if (typeof value === 'number') return isNaN(value) ? 0 : value;
  var s = String(value == null ? '' : value).trim().replace(/\s/g, '');
  if (!s) return 0;

  // Format harga Indonesia, contoh: 579.000 -> 579000
  if (/^\d{1,3}(?:\.\d{3})+$/.test(s) && s.indexOf(',') === -1) {
    s = s.replace(/\./g, '');
    return Number(s) || 0;
  }

  // Format campuran, contoh: 1.234.567,00
  if (s.indexOf('.') >= 0 && s.indexOf(',') >= 0) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.indexOf(',') >= 0) {
    s = s.replace(',', '.');
  }

  s = s.replace(/[^0-9.\-]/g, '');
  return Number(s) || 0;
}

// ==========================================
// PENCARIAN SKU / MASTER ART (SAMA DENGAN KODE SITE)
// ==========================================
function normalizeSkuKey_(value) {
  return String(value == null ? '' : value).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Lookup SKU secara ketat:
 * - Hanya kolom A (Article) pada MASTER ART SEPTEMBER 2026.
 * - Exact match, tidak ada pencarian sebagian.
 * - Nama artikel dari kolom E, harga dari kolom M.
 * - SKU duplikat ditolak agar tidak mengambil baris yang salah.
 */
function getArtikelData(inputKey) {
  var target = normalizeSkuKey_(inputKey);
  if (!target) return { success: false, message: 'Input SKU kosong.' };

  // Cache per SKU: pencarian SKU yang sama berikutnya langsung dikembalikan.
  var cache = CacheService.getScriptCache();
  var exactKey = 'SKU_EXACT_V3_' + target.slice(0, 100);
  try {
    var exactCached = cache.get(exactKey);
    if (exactCached) return JSON.parse(exactCached);
  } catch (e) {}

  // Cache per 9 digit kode produk: seluruh varian SKU disimpan bersama.
  // Jadi ketika user mencari size/warna lain dengan 9 digit awal sama,
  // server tidak perlu membaca Master ART lagi.
  var prefix = target.length >= 9 ? target.slice(0, 9) : target;
  var prefixKey = 'SKU_GROUP_V3_' + prefix;
  var group = null;
  try {
    var groupCached = cache.get(prefixKey);
    if (groupCached) group = JSON.parse(groupCached);
  } catch (e) {}

  if (!group || !Array.isArray(group.items)) {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('MASTER ART SEPTEMBER 2026');
    if (!sheet) {
      var sheets = ss.getSheets();
      for (var i = 0; i < sheets.length; i++) {
        if (String(sheets[i].getName()).toUpperCase().indexOf('MASTER ART') !== -1) {
          sheet = sheets[i];
          break;
        }
      }
    }
    if (!sheet) return { success: false, message: 'Sheet MASTER ART tidak ditemukan.' };

    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { success: false, message: 'Master ART belum memiliki data.' };

    // Cari semua baris dengan awalan kode produk di kolom A saja.
    var found = sheet.getRange(2, 1, lastRow - 1, 1)
      .createTextFinder(prefix)
      .matchCase(false)
      .matchEntireCell(false)
      .findAll() || [];

    var rowNums = [];
    var rowSeen = {};
    found.forEach(function(cell) {
      var rn = cell.getRow();
      if (!rowSeen[rn]) {
        rowSeen[rn] = true;
        rowNums.push(rn);
      }
    });

    var items = [];
    if (rowNums.length) {
      // Baca blok baris hasil sekaligus, bukan memanggil getRange per baris.
      rowNums.sort(function(a, b) { return a - b; });
      var minRow = rowNums[0];
      var maxRow = rowNums[rowNums.length - 1];
      var block = sheet.getRange(minRow, 1, maxRow - minRow + 1, 13).getDisplayValues();

      rowNums.forEach(function(rn) {
        var row = block[rn - minRow] || [];
        var sku = normalizeSkuKey_(row[0]);
        if (!sku || sku.slice(0, 9) !== prefix) return;
        items.push({
          sku: sku,
          skuName: String(row[4] || '').trim(),
          harga: numberValue(row[12])
        });
      });
    }

    group = { items: items };
    try {
      // 30 menit cukup untuk mempercepat pencarian varian tanpa menyimpan data terlalu lama.
      cache.put(prefixKey, JSON.stringify(group), 1800);
    } catch (e) {}
  }

  var matches = group.items.filter(function(item) {
    return String(item.sku || '') === target;
  });

  if (matches.length === 0) {
    return { success: false, message: 'SKU tidak ditemukan di kolom Article (A).' };
  }
  if (matches.length > 1) {
    return { success: false, message: 'SKU duplikat ditemukan di Master ART. Periksa data kolom A.' };
  }

  var result = {
    success: true,
    sku: target,
    skuName: matches[0].skuName || 'Tanpa Nama',
    harga: Number(matches[0].harga) || 0
  };
  try { cache.put(exactKey, JSON.stringify(result), 21600); } catch (e) {}
  return result;
}

// Validasi ulang di server saat penyimpanan. Harga dan nama dari browser tidak dipercaya.
function getVerifiedArtikelForSave_(inputSku) {
  var result = getArtikelData(inputSku);
  if (!result || !result.success) {
    throw new Error('SKU ' + String(inputSku || '').trim() + ' tidak valid: ' +
      (result && result.message ? result.message : 'tidak ditemukan di Master ART.'));
  }
  return result;
}
// ==========================================
// LOOKUP SUGGESTION SKU BERTAHAP / PREFIX
// 9 digit  : cari semua varian dari product code
// 10-11    : filter berdasarkan prefix yang sedang diketik
// 12 digit : cari varian/SKU lengkap
// ==========================================
function getArtikelSuggestions(inputKey) {
  if (!inputKey) return { success: false, mode: 'idle', items: [] };

  var searchKey = normalizeSkuKey_(inputKey);
  if (searchKey.length < 9) return { success: false, mode: 'idle', items: [] };

  var productCode = searchKey.slice(0, 9);
  var cache = CacheService.getScriptCache();
  var cacheKey = 'SKU_GROUP_V3_' + productCode;
  var group = null;
  try {
    var raw = cache.get(cacheKey);
    if (raw) group = JSON.parse(raw);
  } catch (e) {}

  // Gunakan struktur Master ART yang sama dengan lookup dan validasi saat simpan:
  // A = Article/SKU, E = Article Description, M = Loc Amount.
  if (!group || !Array.isArray(group.items)) {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('MASTER ART SEPTEMBER 2026');
    if (!sheet) {
      var sheets = ss.getSheets();
      for (var i = 0; i < sheets.length; i++) {
        if (String(sheets[i].getName()).toUpperCase().indexOf('MASTER ART') !== -1) {
          sheet = sheets[i];
          break;
        }
      }
    }
    if (!sheet) {
      return { success: false, mode: 'product', productCode: productCode, items: [], message: 'Sheet MASTER ART tidak ditemukan.' };
    }

    var lastRow = sheet.getLastRow();
    var found = lastRow >= 2
      ? (sheet.getRange(2, 1, lastRow - 1, 1)
          .createTextFinder(productCode)
          .matchCase(false)
          .matchEntireCell(false)
          .findAll() || [])
      : [];

    var rowNumbers = [];
    var rowSeen = {};
    found.forEach(function(cell) {
      var rowNum = cell.getRow();
      if (!rowSeen[rowNum]) {
        rowSeen[rowNum] = true;
        rowNumbers.push(rowNum);
      }
    });

    var items = [];
    if (rowNumbers.length) {
      rowNumbers.sort(function(a, b) { return a - b; });
      var minRow = rowNumbers[0];
      var maxRow = rowNumbers[rowNumbers.length - 1];
      var rows = sheet.getRange(minRow, 1, maxRow - minRow + 1, 13).getDisplayValues();

      rowNumbers.forEach(function(rowNum) {
        var row = rows[rowNum - minRow] || [];
        var fullSku = normalizeSkuKey_(row[0]);
        if (!fullSku || fullSku.slice(0, 9) !== productCode) return;
        var fullName = String(row[4] || '').trim();
        items.push({
          fullSku: fullSku,
          productCode: productCode,
          skuName: fullName || 'Tanpa Nama',
          productName: getBaseProductName_(fullName) || fullName || 'Tanpa Nama',
          harga: numberValue(row[12]),
          warna: getVariantPart_(fullName, 2),
          size: getVariantPart_(fullName, 1)
        });
      });
    }

    items.sort(function(a, b) {
      return b.fullSku.localeCompare(a.fullSku, undefined, { numeric: true, sensitivity: 'base' });
    });
    group = { items: items };
    try { cache.put(cacheKey, JSON.stringify(group), 1800); } catch (e) {}
  }

  var filtered = group.items.filter(function(item) {
    return String(item.fullSku || '').indexOf(searchKey) === 0;
  });
  return {
    success: filtered.length > 0,
    mode: searchKey.length >= 12 ? 'variant' : 'product',
    productCode: productCode,
    productName: (filtered[0] && filtered[0].productName) || (group.items[0] && group.items[0].productName) || '',
    items: filtered
  };
}

function getBaseProductName_(fullName) {
  var text = String(fullName || '').trim();
  if (!text) return '';

  // Format master yang umum: NAMA PRODUK, WARNA, SIZE
  var parts = text.split(',').map(function(x) { return String(x || '').trim(); }).filter(Boolean);
  if (parts.length >= 3) {
    return parts.slice(0, parts.length - 2).join(', ').trim();
  }
  return text;
}

function getVariantPart_(fullName, fromEnd) {
  var text = String(fullName || '').trim();
  if (!text) return '';
  var parts = text.split(',').map(function(x) { return String(x || '').trim(); }).filter(Boolean);
  if (parts.length < 3) return '';
  return parts[parts.length - fromEnd] || '';
}

function getSiteData(kodeSite) {
  var target = String(kodeSite == null ? '' : kodeSite).trim().toUpperCase();
  if (!target) return { success: false, message: 'Input kosong' };

  var cache = CacheService.getScriptCache();
  var cacheKey = 'SITE_EXACT_V2_' + target.replace(/[^A-Z0-9_-]/g, '').slice(0, 80);
  try {
    var cached = cache.get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (e) {}

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('MASTER SITE SAP') || ss.getSheetByName('MASTER SITE');
  if (!sheet) return { success: false, message: 'Sheet Master Site tidak ditemukan.' };

  var cell = null;
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    cell = sheet.getRange(2, 1, lastRow - 1, 1)
      .createTextFinder(target)
      .matchCase(false)
      .matchEntireCell(true)
      .findNext();
  }

  // Jika tidak ditemukan di sheet utama, coba sheet MASTER SITE cadangan.
  if (!cell) {
    var backup = ss.getSheetByName('MASTER SITE');
    if (backup && backup.getName() !== sheet.getName()) {
      var backupLastRow = backup.getLastRow();
      if (backupLastRow >= 2) {
        cell = backup.getRange(2, 1, backupLastRow - 1, 1)
          .createTextFinder(target)
          .matchCase(false)
          .matchEntireCell(true)
          .findNext();
        if (cell) sheet = backup;
      }
    }
  }

  if (!cell) return { success: false, message: 'Site tidak ditemukan.' };

  var row = sheet.getRange(cell.getRow(), 1, 1, 4).getDisplayValues()[0];
  var result = {
    success: true,
    namaSite: String(row[1] || '').trim(),
    branch: String(row[2] || '').trim(),
    regional: String(row[3] || '').trim()
  };
  try { cache.put(cacheKey, JSON.stringify(result), 21600); } catch (e) {}
  return result;
}
function ensureSheet_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#d9e1f2');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// RETUR_OUT versi baru: memastikan REQ BY NAME berada di kolom N
// dan EKSPEDISI berada di kolom O. Data lama yang masih memiliki
// EKSPEDISI di kolom N akan dipindahkan otomatis ke kolom O.
function ensureReturOutSheet_() {
  var headers = ['TANGGAL', 'KODE SITE', 'SITE NAME', 'BRANCH', 'REGIONAL', 'NO. STO', 'NO SKU', 'ARTICLE DESCRIPTION', 'QTY', 'TOTAL HARGA', 'NO. MANIFEST', 'KEBUTUHAN', 'KETERANGAN', 'REQ BY NAME', 'EKSPEDISI'];
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('RETUR_OUT');

  if (!sheet) {
    sheet = SpreadsheetApp.getActiveSpreadsheet().insertSheet('RETUR_OUT');
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#d9e1f2');
    sheet.setFrozenRows(1);
    return sheet;
  }

  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headerRow = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(function(v) {
    return String(v || '').trim().toUpperCase();
  });

  var reqIndex = headerRow.indexOf('REQ BY NAME');
  var ekspIndex = headerRow.indexOf('EKSPEDISI');

  // Format lama: EKSPEDISI di N (index 13). Sisipkan kolom N baru.
  if (reqIndex === -1 && ekspIndex === 13) {
    sheet.insertColumnBefore(14);
    sheet.getRange(1, 14).setValue('REQ BY NAME');
    sheet.getRange(1, 15).setValue('EKSPEDISI');
  } else {
    // Pastikan header utama sampai kolom O benar tanpa menghapus data.
    if (sheet.getMaxColumns() < 15) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), 15 - sheet.getMaxColumns());
    }
    sheet.getRange(1, 1, 1, 15).setValues([headers]);
  }

  sheet.getRange(1, 1, 1, 15).setFontWeight('bold').setBackground('#d9e1f2');
  sheet.setFrozenRows(1);
  return sheet;
}


// =========================================================
// CUSTOMER ORDER + RETUR IN — SATU SHEET DATABASE
// Semua transaksi Customer Order + Retur In hanya memakai:
// CUSTOMER_RETUR_IN
//
// Mapping:
// REQ CUST  -> CUSTOMER ORDER
// STOCK     -> RETUR IN
// BORONGAN  -> RETUR IN
//
// KESESUAIAN TIDAK DIPAKAI pada CUSTOMER_RETUR_IN.
// KESESUAIAN tetap dipakai khusus DATANG_BARANG.
// =========================================================
function ensureCustomerReturInSheet_() {
  var headers = [
    'TANGGAL', 'JENIS TRANSAKSI', 'NAMA CUSTOMER', 'NO CUSTOMER',
    'KODE SITE', 'NAMA SITE', 'NO STO', 'INBOUND', 'NO SKU', 'ARTIKEL',
    'QTY', 'PIC', 'KEBUTUHAN', 'STATUS', 'HARGA SATUAN', 'TOTAL HARGA',
    'EKSPEDISI', 'NO. TRANSAKSI'
  ];

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('CUSTOMER_RETUR_IN');
  if (!sheet) sheet = ss.insertSheet('CUSTOMER_RETUR_IN');

  // Migrasi struktur lama A:R yang masih memiliki kolom KESESUAIAN di Q.
  // Hapus hanya kolom KESESUAIAN dan pertahankan EKSPEDISI.
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  if (lastCol >= 18) {
    var hdr = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(function(v) {
      return String(v || '').trim().toUpperCase();
    });
    if (hdr[16] === 'KESESUAIAN' && hdr[17] === 'EKSPEDISI') {
      sheet.deleteColumn(17);
    }
  }

  if (sheet.getMaxColumns() < headers.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
  }

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length)
    .setFontWeight('bold')
    .setBackground('#d9e1f2');
  sheet.setFrozenRows(1);

  var dataRows = Math.max(sheet.getMaxRows() - 1, 1);
  sheet.getRange(2, 4, dataRows, 1).setNumberFormat('@');
  sheet.getRange(2, 15, dataRows, 2).setNumberFormat('Rp #,##0');
  // Kolom R hanya untuk nomor transaksi Customer Order; teks dipertahankan apa adanya.
  sheet.getRange(2, 18, dataRows, 1).setNumberFormat('@');
  // Tampilan tanggal seperti format lama: Jumat, 11 September 2026, 16.19.02
  sheet.getRange(2, 1, dataRows, 1).setNumberFormat('dddd, d mmmm yyyy, HH.mm.ss');
  return sheet;
}


// Versi ringan: hanya membuat sheet jika belum ada, tanpa menulis ulang header/format.
function getCustomerReturInSheetFast_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('CUSTOMER_RETUR_IN');
  if (!sheet) sheet = ensureCustomerReturInSheet_();
  return sheet;
}

function appendCustomerReturInRows_(rows) {
  if (!rows || !rows.length) throw new Error('Tidak ada data untuk disimpan.');

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
   var sheet = getCustomerReturInSheetFast_();
    var start = sheet.getLastRow() + 1;
    sheet.getRange(start, 1, rows.length, 17).setValues(rows);
    sheet.getRange(start, 15, rows.length, 2).setNumberFormat('Rp #,##0');
    SpreadsheetApp.flush();
    return { sheet: 'CUSTOMER_RETUR_IN', startRow: start, rowsSaved: rows.length };
  } finally {
    lock.releaseLock();
  }
}

function normalizePhone_(value) {
  var phone = String(value || '').trim();
  if (phone && phone.charAt(0) !== '0' && phone.charAt(0) !== '+') phone = '0' + phone;
  return phone;
}

function normalizeCustomerReturNeed_(value) {
  var need = String(value || '').trim().toUpperCase();
  if (need !== 'REQ CUST' && need !== 'STOCK' && need !== 'BORONGAN'&& need !== 'TUKER MODEL/SIZE') return '';
  return need;
}

function jenisCustomerRetur_(kebutuhan) {
  return String(kebutuhan || '').trim().toUpperCase() === 'REQ CUST'
    ? 'CUSTOMER ORDER'
    : 'RETUR IN';
}

function normalizeCustomerReturExpedition_(value) {
  var e = String(value || '').trim().toUpperCase();
  if (e === 'GOSEND') return 'GOSEND';
  if (e === 'SELFSHIFT') return 'SELFSHIFT';
  if (e === 'JNE') return 'JNE';
  return '';
}

// Fungsi kompatibilitas: tetap bisa dipanggil HTML lama,
// tetapi penyimpanannya HANYA ke CUSTOMER_RETUR_IN.
function addCustomerOrder(data) {
  data = data || {};
  data.kebutuhan = 'REQ CUST';
  return addCustomerReturIn(data);
}

function addCustomerReturIn(data) {
  try {
    data = data || {};

    var kebutuhan = normalizeCustomerReturNeed_(data.kebutuhan || data.keperluan);
    var jenis = jenisCustomerRetur_(kebutuhan);
    var namaCustomer = String(data.namaCustomer || data.custName || '').trim();
    var phone = normalizePhone_(data.noCustomer || data.noTelepon || data.noTelp);
    var kodeSite = String(data.kodeSite || '').trim() || '-';
    var namaSite = String(data.namaSite || '').trim() || '-';
    var noSto = String(data.noSto || '-').trim() || '-';
    var inbound = String(data.inbound || data.noInbound || '-').trim() || '-';
    var pic = String(data.pic || '-').trim() || '-';
    var ekspedisi = normalizeCustomerReturExpedition_(data.ekspedisi);

    var items = Array.isArray(data.items) ? data.items.filter(function(item) {
      return String(item && (item.noSku || item.sku) || '').trim();
    }) : [];

    if (!kebutuhan) {
     return { success: false, message: 'Kebutuhan wajib dipilih: REQ CUST, STOCK, BORONGAN, atau TUKER MODEL/SIZE.' };
    }
    if (!ekspedisi) return { success: false, message: 'Ekspedisi wajib dipilih: JNE, SELFSHIFT, atau GOSEND.' };

    // Customer hanya wajib untuk REQ CUST.
    if (kebutuhan === 'REQ CUST') {
      if (!namaCustomer) return { success: false, message: 'Nama Customer wajib diisi saat REQ CUST.' };
      if (!phone) return { success: false, message: 'No Telepon wajib diisi saat REQ CUST.' };
    } else {
      namaCustomer = '-';
      phone = '-';
    }

    if (!items.length) return { success: false, message: 'Minimal masukkan 1 artikel / SKU.' };

    var now = new Date();
    var rows = items.map(function(item) {
      var skuInput = String(item.noSku || item.sku || '').trim();
      var verifiedArtikel = getVerifiedArtikelForSave_(skuInput);
      var qty = Number(item.qty) || 0;
      var harga = verifiedArtikel.harga;
      var total = harga * qty;

      if (qty <= 0) throw new Error('Qty harus lebih dari 0.');

      return [
        now,
        jenis,
        namaCustomer,
        phone,
        kodeSite,
        namaSite || '-',
        noSto,
        inbound,
        verifiedArtikel.sku,
        verifiedArtikel.skuName,
        qty,
        pic,
        kebutuhan,
        jenis === 'CUSTOMER ORDER' ? 'PENDING' : 'RECEIVED',
        harga,
        total,
        ekspedisi
      ];
    });

    var saved = appendCustomerReturInRows_(rows);
    sortCustomerReturIn();

    return {
      success: true,
      message: (jenis === 'CUSTOMER ORDER' ? 'Customer Order' : 'Retur In') +
        ' berhasil disimpan otomatis ke CUSTOMER_RETUR_IN.',
      rowsSaved: saved.rowsSaved,
      sheet: saved.sheet
    };
  } catch (error) {
    return { success: false, message: error.message || String(error) };
  }
}

// Kompatibilitas untuk HTML lama.
// addReturIn sekarang juga membaca REQ CUST dan mengarahkannya menjadi CUSTOMER ORDER.
function addReturIn(data) {
  return addCustomerReturIn(data);
}

function addRecord(data) {
  try {
    data = data || {};
    var sheet = ensureReturOutSheet_();
    var items = data.items && data.items.length ? data.items : [data];
    var reqByName = String(data.reqByName || '').trim();

    var rows = items.map(function(item) {
      var skuInput = String(item.noSku || item.sku || '').trim();
      var verifiedArtikel = getVerifiedArtikelForSave_(skuInput);
      var qty = Number(item.qty) || 0;
      var harga = verifiedArtikel.harga;
      var total = harga * qty;
      if (qty <= 0) throw new Error('Qty harus lebih dari 0.');

      return [
        new Date(),
        data.kodeSite || '',
        data.namaSite || '',
        data.branch || '-',
        data.regional || '-',
        data.noSto || '-',
        verifiedArtikel.sku,
        verifiedArtikel.skuName,
        qty,
        total,
        data.noManifest || data.returNoManifest || '-',
        data.kebutuhan || '-',
        data.keterangan || 'RETUR',
        reqByName || '-',
        data.ekspedisi || '-'
      ];
    });

    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 15).setValues(rows);
    sheet.getRange(2, 10, Math.max(sheet.getLastRow() - 1, 1), 1).setNumberFormat('Rp #,##0');
    SpreadsheetApp.flush();

    return { success: true, message: 'Data Retur Out berhasil disimpan.' };
  } catch (error) {
    return { success: false, message: error.message || String(error) };
  }
}

// =========================================================
// MIGRASI DATA LAMA -> CUSTOMER_RETUR_IN
// Tidak menghapus CUSTOMER_ORDER / RETUR_IN lama.
// Menyalin data lama sekali ke database gabungan.
// =========================================================
function migrateLegacyCustomerReturIn() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var unified = ensureCustomerReturInSheet_();
    var existing = unified.getLastRow() > 1
      ? unified.getRange(2, 1, unified.getLastRow() - 1, 17).getValues()
      : [];

    var keyMap = {};
    existing.forEach(function(row) {
      keyMap[customerReturLegacyKey_(row)] = true;
    });

    var rowsToAdd = [];
    var cust = ss.getSheetByName('CUSTOMER_ORDER');
    if (cust && cust.getLastRow() > 1) {
      var c = cust.getRange(2, 1, cust.getLastRow() - 1, Math.min(cust.getLastColumn(), 13)).getValues();
      c.forEach(function(row) {
        var sku = String(row[5] || '').trim();
        if (!sku && !row[1]) return;
        var qty = Number(row[7]) || 0;
        var harga = numberValue(row[11]);
        var total = numberValue(row[12]) || harga * qty;
        var phone = normalizePhone_(String(row[2] || '').replace(/^'/, ''));
        if (!phone) phone = '-';

        var newRow = [
          row[0] || new Date(),
          'CUSTOMER ORDER',
          row[1] || '-',
          phone,
          row[3] || '-',
          row[4] || '-',
          '-',
          '-',
          sku,
          row[6] || '-',
          qty,
          row[8] || '-',
          'REQ CUST',
          row[10] || 'PENDING',
          harga,
          total,
          '-'
        ];

        var key = customerReturLegacyKey_(newRow);
        if (!keyMap[key]) {
          keyMap[key] = true;
          rowsToAdd.push(newRow);
        }
      });
    }

    var returIn = ss.getSheetByName('RETUR_IN');
    if (returIn && returIn.getLastRow() > 1) {
      var ri = returIn.getRange(2, 1, returIn.getLastRow() - 1, Math.min(returIn.getLastColumn(), 13)).getValues();
      ri.forEach(function(row) {
        var sku = String(row[5] || '').trim();
        if (!sku && !row[1]) return;
        var qty = Number(row[7]) || 0;
        var total = numberValue(row[8]);
        var exp = normalizeCustomerReturExpedition_(row[11]) || 'JNE';

        var newRow = [
          row[0] || new Date(),
          'RETUR IN',
          '-',
          '-',
          row[1] || '-',
          row[2] || '-',
          row[3] || '-',
          row[4] || '-',
          sku,
          row[6] || '-',
          qty,
          row[12] || '-',
          String(row[9] || 'STOCK').trim().toUpperCase(),
          'RECEIVED',
          qty > 0 ? total / qty : 0,
          total,
          exp
        ];

        if (newRow[12] !== 'STOCK' && newRow[12] !== 'BORONGAN') newRow[12] = 'STOCK';

        var key = customerReturLegacyKey_(newRow);
        if (!keyMap[key]) {
          keyMap[key] = true;
          rowsToAdd.push(newRow);
        }
      });
    }

    if (rowsToAdd.length) appendCustomerReturInRows_(rowsToAdd);
    sortCustomerReturIn();

    return {
      success: true,
      rowsAdded: rowsToAdd.length,
      message: rowsToAdd.length + ' data lama berhasil dipindahkan ke CUSTOMER_RETUR_IN dan diurutkan.'
    };
  } catch (error) {
    return { success: false, message: error.message || String(error) };
  }
}

function customerReturLegacyKey_(row) {
  var d = row[0] instanceof Date
    ? Utilities.formatDate(row[0], Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss')
    : String(row[0] || '');
  return [
    d,
    String(row[1] || '').toUpperCase(),
    String(row[2] || '').toUpperCase(),
    String(row[3] || ''),
    String(row[4] || '').toUpperCase(),
    String(row[8] || '').toUpperCase(),
    String(row[10] || ''),
    String(row[12] || '').toUpperCase()
  ].join('|');
}

function parseCustomerReturInDate_(value) {
  // Tanggal baru biasanya sudah berupa Date.
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return isNaN(value.getTime()) ? null : value;
  }

  // Google Sheets kadang mengembalikan serial number.
  if (typeof value === 'number' && isFinite(value)) {
    // Serial date Sheets: 1899-12-30 + jumlah hari.
    var serialDate = new Date(Math.round((value - 25569) * 86400 * 1000));
    return isNaN(serialDate.getTime()) ? null : serialDate;
  }

  var s = String(value == null ? '' : value).trim();
  if (!s) return null;

  // Format lama: "Jumat, 11 September 2026, 16.19.02"
  var mLong = s.match(/(?:^|,\s*)[A-Za-z]+,?\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:,\s*(\d{1,2})[.:](\d{2})[.:](\d{2}))?/i);
  if (mLong) {
    var months = {
      januari:0, februari:1, maret:2, april:3, mei:4, juni:5,
      juli:6, agustus:7, september:8, oktober:9, november:10, desember:11
    };
    var monthName = String(mLong[2]).toLowerCase();
    if (Object.prototype.hasOwnProperty.call(months, monthName)) {
      var d1 = new Date(
        Number(mLong[3]),
        months[monthName],
        Number(mLong[1]),
        Number(mLong[4] || 0),
        Number(mLong[5] || 0),
        Number(mLong[6] || 0)
      );
      return isNaN(d1.getTime()) ? null : d1;
    }
  }

  // Format umum: dd/MM/yyyy atau d/M/yyyy, dengan waktu opsional.
  var mSlash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?)?$/);
  if (mSlash) {
    var d2 = new Date(
      Number(mSlash[3]),
      Number(mSlash[2]) - 1,
      Number(mSlash[1]),
      Number(mSlash[4] || 0),
      Number(mSlash[5] || 0),
      Number(mSlash[6] || 0)
    );
    return isNaN(d2.getTime()) ? null : d2;
  }

  var parsed = new Date(s);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function sortCustomerReturIn() {
  var sheet = getCustomerReturInSheetFast_();
  var lastRow = sheet.getLastRow();
  if (lastRow < 3) return { success: true, rows: Math.max(lastRow - 1, 0) };

  var rowCount = lastRow - 1;
  var range = sheet.getRange(2, 1, rowCount, 18);
  var values = range.getValues();

  // Penting: data lama ada yang tersimpan sebagai teks tanggal, sedangkan data baru
  // tersimpan sebagai Date. Sort bawaan Sheets dapat membuat teks "05/10/2026"
  // berada di atas "Jumat, 11 September 2026" walaupun ascending.
  // Karena itu semua tanggal dinormalisasi lalu diurutkan benar-benar secara kronologis.
  var indexed = values.map(function(row, index) {
    return { row: row, index: index, date: parseCustomerReturInDate_(row[0]) };
  });

  indexed.sort(function(a, b) {
    if (a.date && b.date) {
      var diff = a.date.getTime() - b.date.getTime();
      return diff !== 0 ? diff : a.index - b.index;
    }
    if (a.date && !b.date) return -1;
    if (!a.date && b.date) return 1;
    return a.index - b.index;
  });

  var normalized = indexed.map(function(item) {
    var row = item.row.slice();
    if (item.date) row[0] = item.date;
    return row;
  });

  range.setValues(normalized);
  // Tanggal tampil konsisten, tetapi tetap berupa Date agar urutan berikutnya benar.
  sheet.getRange(2, 1, rowCount, 1).setNumberFormat('dddd, d mmmm yyyy, HH.mm.ss');
  sheet.getRange(2, 4, rowCount, 1).setNumberFormat('@');
  sheet.getRange(2, 15, rowCount, 2).setNumberFormat('Rp #,##0');
  SpreadsheetApp.flush();
  return { success: true, rows: rowCount };
}

// Jalankan satu kali dari Apps Script untuk merapikan data lama sekarang juga.
function repairCustomerReturInOrder() {
  return sortCustomerReturIn();
}

// =========================================================
// DASHBOARD SOURCE — HANYA CUSTOMER_RETUR_IN untuk
// Customer Order + Retur In.
// =========================================================
function getDashboardData() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var read = function(name) {
    var sh = ss.getSheetByName(name);
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getDataRange().getValues();
  };

  var normalizeDate = function(value) {
    var d = parseCustomerReturInDate_(value);
    return d && !isNaN(d.getTime()) ? d : null;
  };

  var dateMs = function(value) {
    var d = normalizeDate(value);
    return d ? d.getTime() : 0;
  };

  // =========================================================
  // SUMBER DATA DASHBOARD — SESUAI SPREADSHEET REAL
  // 1) RETUR / EA       -> RETUR_OUT
  // 2) RETUR IN         -> CUSTOMER_RETUR_IN (JENIS TRANSAKSI)
  // 3) CUSTOMER ORDER   -> CUSTOMER_RETUR_IN (JENIS TRANSAKSI)
  // =========================================================

  // =========================================================
  // A. RETUR / EA -> SUMBER: RETUR_OUT
  // QTY = kolom I (index 8)
  // NOMINAL = kolom J / TOTAL HARGA (index 9)
  // =========================================================
  var returRecords = [];
  var returSummary = {
    returQty: 0,
    returValue: 0,
    eaQty: 0,
    eaValue: 0,
    totalQty: 0,
    totalValue: 0
  };
  var ekspedisiStats = {};
  var ketStats = {};

  read('RETUR_OUT').slice(1).forEach(function(row) {
    if (!row[1] && !row[6]) return;

    var qty = Number(row[8]) || 0;
    var total = numberValue(row[9]);
    var kebutuhan = String(row[11] || '-').trim();
    var ket = String(row[12] || '-').trim();
    var reqByName = String(row[13] || '-').trim();
    var ekspedisi = String(row[14] || '-').trim();

    returRecords.push({
      tanggal: formatTanggalIndonesian(row[0]),
      _dateMs: dateMs(row[0]),
      kodeSite: row[1] || '-',
      namaSite: row[2] || '-',
      branch: row[3] || '-',
      regional: row[4] || '-',
      noSto: row[5] || '-',
      noSku: row[6] || '-',
      skuName: row[7] || '-',
      qty: qty,
      totalPrice: total,
      noManifest: row[10] || '-',
      kebutuhan: kebutuhan,
      keterangan: ket,
      reqByName: reqByName,
      ekspedisi: ekspedisi
    });

    var type = kebutuhan.toUpperCase();
    var ketUpper = ket.toUpperCase();
    if (type === 'RETUR' || ketUpper === 'RETUR') {
      returSummary.returQty += qty;
      returSummary.returValue += total;
    } else if (type.indexOf('EA') === 0 || ketUpper.indexOf('EA') === 0) {
      returSummary.eaQty += qty;
      returSummary.eaValue += total;
    }

    returSummary.totalQty += qty;
    returSummary.totalValue += total;
    ekspedisiStats[ekspedisi] = (ekspedisiStats[ekspedisi] || 0) + 1;
    ketStats[ket] = (ketStats[ket] || 0) + 1;
  });

  returRecords.sort(function(a, b) { return b._dateMs - a._dateMs; });
  returRecords.forEach(function(r) { delete r._dateMs; });

  // =========================================================
  // B. CUSTOMER_RETUR_IN — SATU-SATUNYA SUMBER RETUR IN + CUSTOMER ORDER
  // Jangan membaca CUSTOMER_ORDER / RETUR_IN lama untuk dashboard.
  // Jangan migrasi otomatis saat dashboard dibuka.
  // =========================================================
  var custRecords = [];
  var returInRecords = [];

  var unifiedRows = read('CUSTOMER_RETUR_IN');
  if (unifiedRows.length > 1) {
    unifiedRows.slice(1).forEach(function(row) {
      var jenis = String(row[1] || '').trim().toUpperCase();
      var tanggal = formatTanggalIndonesian(row[0]);
      var rowDateMs = dateMs(row[0]);
      var qty = Number(row[10]) || 0;
      var hargaSatuan = numberValue(row[14]);
      var totalHarga = numberValue(row[15]);
      if (!totalHarga && hargaSatuan && qty) totalHarga = hargaSatuan * qty;

      if (jenis === 'CUSTOMER ORDER') {
        custRecords.push({
          tanggal: tanggal,
          _dateMs: rowDateMs,
          namaCust: row[2] || '-',
          noCust: normalizePhone_(row[3]) || '-',
          kodeSite: row[4] || '-',
          namaSite: row[5] || '-',
          noSku: row[8] || '-',
          skuName: row[9] || '-',
          qty: qty,
          harga: hargaSatuan,
          totalHarga: totalHarga,
          pic: String(row[11] || '-').trim().toUpperCase(),
          kebutuhan: String(row[12] || 'REQ CUST').trim().toUpperCase(),
          status: String(row[13] || 'PENDING').trim().toUpperCase(),
          ekspedisi: String(row[16] || '-').trim().toUpperCase(),
          noTransaksi: String(row[17] || '').trim() || '-'
        });
      } else if (jenis === 'RETUR IN') {
        returInRecords.push({
          tanggal: tanggal,
          _dateMs: rowDateMs,
          kodeSite: row[4] || '-',
          namaSite: row[5] || '-',
          noSto: row[6] || '-',
          inbound: row[7] || '-',
          noSku: row[8] || '-',
          skuName: row[9] || '-',
          qty: qty,
          value: totalHarga,
          harga: hargaSatuan,
          keperluan: String(row[12] || '-').trim().toUpperCase(),
          status: String(row[13] || 'RECEIVED').trim().toUpperCase(),
          ekspedisi: String(row[16] || '-').trim().toUpperCase(),
          pic: String(row[11] || '-').trim().toUpperCase(),
          custName: row[2] || '-',
          noTelp: normalizePhone_(row[3]) || '-'
        });
      }
    });
  }

  custRecords.sort(function(a, b) { return b._dateMs - a._dateMs; });
  returInRecords.sort(function(a, b) { return b._dateMs - a._dateMs; });

  // Ringkasan CUSTOMER ORDER — QTY + TOTAL HARGA hanya dari CUSTOMER_RETUR_IN.
  var custSummary = {
    totalTrans: custRecords.length,
    totalQty: 0,
    totalValue: 0,
    topPic: '-'
  };
  var picStats = {};
  custRecords.forEach(function(r) {
    custSummary.totalQty += Number(r.qty) || 0;
    custSummary.totalValue += numberValue(r.totalHarga);
    var p = String(r.pic || '-').trim().toUpperCase();
    picStats[p] = (picStats[p] || 0) + (Number(r.qty) || 0);
  });
  Object.keys(picStats).forEach(function(pic) {
    if (picStats[pic] > (picStats[custSummary.topPic] || 0)) custSummary.topPic = pic;
  });

  // Ringkasan RETUR IN — QTY + TOTAL HARGA hanya dari CUSTOMER_RETUR_IN.
  var returInSummary = {
    totalQty: 0,
    totalValue: 0
  };
  returInRecords.forEach(function(r) {
    returInSummary.totalQty += Number(r.qty) || 0;
    returInSummary.totalValue += numberValue(r.value);
  });

  custRecords.forEach(function(r) { delete r._dateMs; });
  returInRecords.forEach(function(r) { delete r._dateMs; });

  // =========================================================
  // C. DATANG BARANG — TETAP TERPISAH + KESESUAIAN
  // =========================================================
  var datangRecords = [];
  read('DATANG_BARANG').slice(1).forEach(function(row) {
    if (!row[1] && !row[3]) return;
    datangRecords.push({
      tanggal: formatTanggalIndonesian(row[0]),
      _dateMs: dateMs(row[0]),
      site: row[1] || '-',
      namaSite: row[2] || '-',
      noSto: row[3] || '-',
      noDn: row[4] || '-',
      kondisiKoli: row[5] || '-',
      noInbound: row[6] || '-',
      totalQty: Number(row[7]) || 0,
      kesesuaian: row[8] || '-',
      putaway: row[9] || '-',
      ekspedisi: row[10] || '-',
      yangBertugas: row[11] || '-',
      namaKurir: row[12] || '-',
      noPlatKendaraan: row[13] || '-',
      doneFoto: row[14] || '-',
      keterangan: row[15] || '-',
      fotoUrl: row[16] || '',
      videoUrl: row[17] || ''
    });
  });
  datangRecords.sort(function(a, b) { return b._dateMs - a._dateMs; });
  datangRecords.forEach(function(r) { delete r._dateMs; });

  return {
    datangBarang: { records: datangRecords },
    retur: {
      records: returRecords,
      summary: returSummary,
      ekspedisiStats: ekspedisiStats,
      ketStats: ketStats
    },
    customer: {
      records: custRecords,
      summary: custSummary,
      picStats: picStats
    },
    returIn: {
      records: returInRecords,
      summary: returInSummary
    }
  };
}

function getDatangBarangFolder() {
  var id = PropertiesService.getScriptProperties().getProperty('DATANG_BARANG_FOLDER_ID');
  if (!id) throw new Error('Folder dokumentasi Datang Barang belum dikonfigurasi. Isi DATANG_BARANG_FOLDER_ID pada Script Properties.');
  return DriveApp.getFolderById(id);
}

function saveDatangBarang(data) {
  try {
    var headers = ['TANGGAL', 'SITE', 'NAMA SITE', 'NO. STO', 'NO. DN', 'KONDISI KOLI', 'NO. INBOUND', 'TOTAL QTY', 'KESESUAIAN', 'PUTAWAY', 'EKSPEDISI', 'PIC YANG BERTUGAS', 'NAMA PENGIRIM', 'NO. PLAT KENDARAAN', 'DONE FOTO', 'KETERANGAN', 'FOTO DOKUMENTASI', 'VIDEO DOKUMENTASI'];
    var sheet = ensureSheet_('DATANG_BARANG', headers);
    var folder = getDatangBarangFolder();
    var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss');
    var fotoUrl = '', videoUrl = '';
    if (data.foto && data.foto.base64) fotoUrl = folder.createFile(Utilities.newBlob(Utilities.base64Decode(data.foto.base64), data.foto.mimeType || 'image/jpeg', stamp + '_FOTO.jpg')).getUrl();
    if (data.video && data.video.base64) videoUrl = folder.createFile(Utilities.newBlob(Utilities.base64Decode(data.video.base64), data.video.mimeType || 'video/mp4', stamp + '_VIDEO_' + String(data.video.name || 'video.mp4').replace(/[^A-Za-z0-9._-]/g, '_'))).getUrl();
    sheet.appendRow([data.tanggal ? new Date(data.tanggal + 'T00:00:00') : new Date(), data.site || '', data.namaSite || '', data.noSto || '', data.noDn || '', data.kondisiKoli || 'NORMAL', data.noInbound || '', Number(data.totalQty) || 0, data.kesesuaian || 'SESUAI', data.putaway || 'PENDING', data.ekspedisi || '-', data.yangBertugas || '', data.namaKurir || '', data.noPlatKendaraan || '', fotoUrl ? 'DONE' : 'PENDING', data.keterangan || '', fotoUrl, videoUrl]);
    sheet.getRange(sheet.getLastRow(), 1).setNumberFormat('dd mmmm yyyy');
    return { success: true, message: 'Data Datang Barang berhasil disimpan.' };
  } catch (error) { return { success: false, message: error.message || String(error) }; }
}


function setupDatangBarangFolder() {
  var folderName = 'DOKUMENTASI_DATANG_BARANG';
  var folders = DriveApp.getFoldersByName(folderName);
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);
  PropertiesService.getScriptProperties().setProperty('DATANG_BARANG_FOLDER_ID', folder.getId());
  return { success: true, folderName: folder.getName(), folderId: folder.getId(), url: folder.getUrl() };
}


// =========================================================
// PENCOCOKAN NO. STO + INBOUND KE TRANSAKSI YANG SUDAH DISIMPAN
// Sumber: CUSTOMER_RETUR_IN saja.
// Tidak membuat baris transaksi baru; hanya memperbarui kolom G:H.
// =========================================================
function isMissingStoInboundValue_(value) {
  var text = String(value == null ? '' : value).trim().toUpperCase();
  return !text || text === '-' || text === 'N/A' || text === 'BELUM DIISI' || text === 'BELUM ADA';
}

function stoInboundMatchKey_(row) {
  var timezone = Session.getScriptTimeZone();
  var values = (row || []).slice(0, 17).map(function(value) {
    if (Object.prototype.toString.call(value) === '[object Date]') {
      return isNaN(value.getTime()) ? '' : Utilities.formatDate(value, timezone, "yyyy-MM-dd'T'HH:mm:ss.SSS");
    }
    if (typeof value === 'number') return String(value);
    return String(value == null ? '' : value).trim();
  });
  return JSON.stringify(values);
}

/**
 * Memuat otomatis transaksi yang belum lengkap berdasarkan Kode Site.
 * Nama Site diambil dari Master Site; daftar diambil dari CUSTOMER_RETUR_IN.
 */
function getPendingStoInboundBySite(kodeSiteInput) {
  try {
    var kodeSite = String(kodeSiteInput || '').trim();
    if (!kodeSite) return { success: false, message: 'Kode Site wajib diisi.', items: [] };

    var siteInfo = getSiteData(kodeSite);
    if (!siteInfo || !siteInfo.success) {
      return { success: false, message: (siteInfo && siteInfo.message) || 'Kode Site tidak ditemukan di Master Site.', items: [] };
    }

    var sheet = getCustomerReturInSheetFast_();
    var lastRow = sheet.getLastRow();
    var timezone = sheet.getParent().getSpreadsheetTimeZone() || Session.getScriptTimeZone();
    var now = new Date();
    var currentMonthKey = Utilities.formatDate(now, timezone, 'yyyy-MM');
    var monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    var currentMonthNumber = Number(Utilities.formatDate(now, timezone, 'M'));
    var currentYear = Utilities.formatDate(now, timezone, 'yyyy');
    var currentPeriodLabel = monthNames[currentMonthNumber - 1] + ' ' + currentYear;

    if (lastRow < 2) {
      return { success: true, kodeSite: kodeSite, namaSite: siteInfo.namaSite || '', items: [], count: 0, period: currentPeriodLabel, message: 'Belum ada transaksi di CUSTOMER_RETUR_IN untuk ' + currentPeriodLabel + '.' };
    }

    var values = sheet.getRange(2, 1, lastRow - 1, 17).getValues();
    var display = sheet.getRange(2, 1, lastRow - 1, 17).getDisplayValues();
    var results = [];
    var normalizedCode = kodeSite.toUpperCase().replace(/^0+/, '') || '0';

    // Hanya transaksi pada bulan dan tahun berjalan. Tanggal dapat berupa Date
    // asli atau teks tanggal lama yang didukung parseCustomerReturInDate_().
    // Setelah itu filter Kode Site dan status STO/Inbound yang belum lengkap.
    for (var i = values.length - 1; i >= 0; i--) {
      var row = values[i];
      var shown = display[i];
      var rowDate = parseCustomerReturInDate_(row[0]);
      if (!rowDate) continue;
      var rowMonthKey = Utilities.formatDate(rowDate, timezone, 'yyyy-MM');
      if (rowMonthKey !== currentMonthKey) continue;

      var jenis = String(row[1] || '').trim().toUpperCase();
      if (jenis !== 'RETUR IN' && jenis !== 'CUSTOMER ORDER') continue;

      var rowSiteCode = String(shown[4] || row[4] || '').trim().toUpperCase();
      var normalizedRowCode = rowSiteCode.replace(/^0+/, '') || '0';
      if (normalizedRowCode !== normalizedCode) continue;

      var currentSto = row[6];
      var currentInbound = row[7];
      // Tampilkan transaksi bila minimal salah satu kolom STO/Inbound belum lengkap.
      if (!isMissingStoInboundValue_(currentSto) && !isMissingStoInboundValue_(currentInbound)) continue;

      results.push({
        rowNumber: i + 2,
        matchKey: stoInboundMatchKey_(row),
        tanggal: formatTanggalIndonesian(row[0]),
        jenis: jenis,
        kodeSite: shown[4] || row[4] || '-',
        namaSite: shown[5] || row[5] || siteInfo.namaSite || '-',
        noSku: shown[8] || row[8] || '-',
        artikel: shown[9] || row[9] || '-',
        qty: Number(row[10]) || 0,
        noSto: shown[6] || row[6] || '-',
        inbound: shown[7] || row[7] || '-',
        pic: shown[11] || row[11] || '-',
        kebutuhan: shown[12] || row[12] || '-',
        status: shown[13] || row[13] || '-'
      });
      if (results.length >= 500) break;
    }

    return {
      success: true,
      kodeSite: kodeSite,
      namaSite: siteInfo.namaSite || (results[0] && results[0].namaSite) || '',
      count: results.length,
      period: currentPeriodLabel,
      items: results,
      message: results.length
        ? results.length + ' transaksi bulan ' + currentPeriodLabel + ' yang belum lengkap ditemukan.'
        : 'Tidak ada transaksi bulan ' + currentPeriodLabel + ' di site ini yang masih membutuhkan STO / Inbound.'
    };
  } catch (error) {
    return { success: false, message: error.message || String(error), items: [] };
  }
}

/**
 * Memuat semua transaksi RETUR IN dan CUSTOMER ORDER bulan berjalan dari semua site
 * yang No. STO atau Inbound-nya masih kosong/strip. Tidak memfilter berdasarkan Kode Site.
 */
function getPendingStoInboundAllSites() {
  try {
    var sheet = getCustomerReturInSheetFast_();
    var lastRow = sheet.getLastRow();
    var timezone = sheet.getParent().getSpreadsheetTimeZone() || Session.getScriptTimeZone();
    var currentMonthKey = Utilities.formatDate(new Date(), timezone, 'yyyy-MM');
    var monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    var currentMonthNumber = Number(Utilities.formatDate(new Date(), timezone, 'M'));
    var currentYear = Utilities.formatDate(new Date(), timezone, 'yyyy');
    var currentPeriodLabel = monthNames[currentMonthNumber - 1] + ' ' + currentYear;
    if (lastRow < 2) {
      return { success: true, count: 0, period: currentPeriodLabel, items: [], message: 'Belum ada transaksi di CUSTOMER_RETUR_IN untuk ' + currentPeriodLabel + '.' };
    }

    // Ambil seluruh A:R untuk dapat menampilkan semua detail yang tersedia di database.
    var values = sheet.getRange(2, 1, lastRow - 1, 18).getValues();
    var display = sheet.getRange(2, 1, lastRow - 1, 18).getDisplayValues();
    var results = [];
    for (var i = values.length - 1; i >= 0; i--) {
      var row = values[i];
      var shown = display[i];
      var rowDate = parseCustomerReturInDate_(row[0]);
      if (!rowDate || Utilities.formatDate(rowDate, timezone, 'yyyy-MM') !== currentMonthKey) continue;
      var jenis = String(row[1] || '').trim().toUpperCase();
      if (jenis !== 'RETUR IN' && jenis !== 'CUSTOMER ORDER') continue;
      if (!isMissingStoInboundValue_(row[6]) && !isMissingStoInboundValue_(row[7])) continue;

      var qty = Number(row[10]) || 0;
      var harga = numberValue(row[14] != null && row[14] !== '' ? row[14] : shown[14]);
      var totalHarga = numberValue(row[15] != null && row[15] !== '' ? row[15] : shown[15]);
      if (!totalHarga && qty && harga) totalHarga = qty * harga;
      results.push({
        rowNumber: i + 2,
        matchKey: stoInboundMatchKey_(row),
        tanggal: formatTanggalIndonesian(row[0]),
        jenis: jenis,
        kodeSite: String(shown[4] || row[4] || '-'),
        namaSite: String(shown[5] || row[5] || '-'),
        namaCust: String(row[2] || '-'),
        noCust: normalizePhone_(row[3]) || '-',
        noSto: String(shown[6] || row[6] || '-'),
        inbound: String(shown[7] || row[7] || '-'),
        noSku: String(shown[8] || row[8] || '-'),
        artikel: String(shown[9] || row[9] || '-'),
        qty: qty,
        harga: harga,
        totalHarga: totalHarga,
        kebutuhan: String(shown[12] || row[12] || '-'),
        status: String(shown[13] || row[13] || 'PENDING'),
        pic: String(shown[11] || row[11] || '-'),
        ekspedisi: String(shown[16] || row[16] || '-'),
        noTransaksi: String(shown[17] || row[17] || '-')
      });
    }

    return {
      success: true,
      count: results.length,
      period: currentPeriodLabel,
      items: results,
      message: results.length
        ? results.length + ' transaksi bulan ' + currentPeriodLabel + ' dari semua site membutuhkan STO / Inbound.'
        : 'Tidak ada transaksi bulan ' + currentPeriodLabel + ' dari semua site yang masih membutuhkan STO / Inbound.'
    };
  } catch (error) {
    return { success: false, message: error.message || String(error), items: [], count: 0 };
  }
}

// Nama fungsi lama dipertahankan sebagai kompatibilitas, tetapi sekarang cukup menerima Kode Site.
function findStoInboundCandidates(filters) {
  filters = filters || {};
  return getPendingStoInboundBySite(filters.kodeSite || '');
}

/**
 * Memperbarui No. STO dan Inbound pada baris CUSTOMER_RETUR_IN terpilih.
 * Semua baris divalidasi dahulu sebelum ada perubahan agar tidak ada update parsial.
 */
function updateStoInboundForSelected(payload) {
  var lock = LockService.getScriptLock();
  try {
    payload = payload || {};
    // Kompatibilitas untuk payload lama: satu No. STO/Inbound global.
    var defaultNoSto = String(payload.noSto || '').trim();
    var defaultInbound = String(payload.inbound || '').trim();
    var selectedRows = Array.isArray(payload.selectedRows) ? payload.selectedRows : [];

    if (!selectedRows.length) return { success: false, message: 'Pilih minimal satu transaksi.' };

    lock.waitLock(15000);
    var sheet = getCustomerReturInSheetFast_();
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { success: false, message: 'Sheet CUSTOMER_RETUR_IN belum memiliki transaksi.' };
    var timezone = sheet.getParent().getSpreadsheetTimeZone() || Session.getScriptTimeZone();
    var currentMonthKey = Utilities.formatDate(new Date(), timezone, 'yyyy-MM');

    var values = sheet.getRange(2, 1, lastRow - 1, 17).getValues();
    var seenRows = {};
    var updates = [];

    // Validasi seluruh baris lebih dahulu; bila satu gagal, tidak ada perubahan parsial.
    selectedRows.forEach(function(selection) {
      var rowNumber = Number(selection && selection.rowNumber);
      var expectedKey = String(selection && selection.matchKey || '');
      if (!Number.isInteger(rowNumber) || rowNumber < 2 || rowNumber > lastRow) {
        throw new Error('Posisi salah satu transaksi sudah berubah. Silakan lakukan pencarian ulang.');
      }
      if (seenRows[rowNumber]) throw new Error('Ada transaksi yang dipilih lebih dari satu kali.');
      seenRows[rowNumber] = true;

      var row = values[rowNumber - 2];
      if (!row || stoInboundMatchKey_(row) !== expectedKey) {
        throw new Error('Data transaksi berubah sejak pencarian. Tidak ada data yang diperbarui. Silakan cari ulang.');
      }
      var rowDate = parseCustomerReturInDate_(row[0]);
      if (!rowDate || Utilities.formatDate(rowDate, timezone, 'yyyy-MM') !== currentMonthKey) {
        throw new Error('Hanya transaksi bulan berjalan yang dapat diperbarui. Silakan muat ulang daftar.');
      }
      var jenis = String(row[1] || '').trim().toUpperCase();
      if (jenis !== 'RETUR IN' && jenis !== 'CUSTOMER ORDER') {
        throw new Error('Jenis transaksi pada salah satu baris tidak valid.');
      }

      var currentSto = String(row[6] == null ? '' : row[6]).trim();
      var currentInbound = String(row[7] == null ? '' : row[7]).trim();
      if (!isMissingStoInboundValue_(currentSto) && !isMissingStoInboundValue_(currentInbound)) {
        throw new Error('Salah satu transaksi sudah memiliki No. STO dan Inbound. Muat ulang daftar sebelum memperbarui.');
      }

      // Prioritas input per baris dalam tabel. Payload lama tetap didukung.
      var submittedSto = String(selection && selection.noSto || defaultNoSto).trim();
      var submittedInbound = String(selection && selection.inbound || defaultInbound).trim();
      var finalSto = isMissingStoInboundValue_(currentSto) ? submittedSto : currentSto;
      var finalInbound = isMissingStoInboundValue_(currentInbound) ? submittedInbound : currentInbound;

      if (isMissingStoInboundValue_(finalSto) || isMissingStoInboundValue_(finalInbound)) {
        var sku = String(row[8] || '-');
        var artikel = String(row[9] || '-');
        throw new Error('No. STO dan Inbound wajib lengkap pada setiap baris terpilih. Periksa SKU ' + sku + ' — ' + artikel + '.');
      }
      updates.push({ rowNumber: rowNumber, values: [finalSto, finalInbound] });
    });

    // Tulis hanya kolom G (NO STO) dan H (INBOUND) untuk baris terpilih.
    updates.forEach(function(item) {
      sheet.getRange(item.rowNumber, 7, 1, 2).setValues([item.values]);
    });
    SpreadsheetApp.flush();

    return {
      success: true,
      rowsUpdated: updates.length,
      message: updates.length + ' baris transaksi berhasil diperbarui. No. STO dan Inbound disimpan dari input per baris; transaksi baru tidak dibuat.'
    };
  } catch (error) {
    return { success: false, message: error.message || String(error), rowsUpdated: 0 };
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}


// =========================================================
// CUSTOMER ORDER — SELESAIKAN TRANSAKSI / TRACKING NO. TRANSAKSI
// Tambahan baru; tidak mengganti fungsi input atau dashboard yang sudah ada.
// Database tetap CUSTOMER_RETUR_IN, dengan kolom R untuk NO. TRANSAKSI.
// =========================================================
function customerOrderDoneKey_(row) {
  var timezone = Session.getScriptTimeZone();
  var normalized = (row || []).slice(0, 18).map(function(value) {
    if (Object.prototype.toString.call(value) === '[object Date]') {
      return isNaN(value.getTime()) ? '' : Utilities.formatDate(value, timezone, "yyyy-MM-dd'T'HH:mm:ss.SSS");
    }
    return String(value == null ? '' : value).trim();
  });
  return JSON.stringify(normalized);
}

function getCustomerOrderTransactionsBySite(payload) {
  try {
    payload = payload || {};
    var kodeSite = String(payload.kodeSite || '').trim();
    var allSites = payload.allSites === true;
    var period = String(payload.period || '').trim();
    // Keamanan sisi server: menu ini hanya menampilkan bulan berjalan dan pesanan belum DONE TRX.
    var statusFilter = 'PENDING';
    if (!kodeSite && !allSites) return { success: false, message: 'Kode Site wajib diisi atau gunakan mode semua site.', items: [] };

    var sheet = ensureCustomerReturInSheet_();
    var ss = sheet.getParent();
    var timezone = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone();
    period = Utilities.formatDate(new Date(), timezone, 'yyyy-MM');

    var siteInfo = null;
    if (kodeSite) {
      siteInfo = getSiteData(kodeSite);
      if (!siteInfo || !siteInfo.success) {
        return { success: false, message: (siteInfo && siteInfo.message) || 'Kode Site tidak ditemukan di Master Site.', items: [] };
      }
    }

    var lastRow = sheet.getLastRow();
    var values = lastRow >= 2 ? sheet.getRange(2, 1, lastRow - 1, 18).getValues() : [];
    var display = lastRow >= 2 ? sheet.getRange(2, 1, lastRow - 1, 18).getDisplayValues() : [];
    var normalizedCode = kodeSite.toUpperCase().replace(/^0+/, '') || '0';
    var allOrders = [];
    var summary = { totalCount: 0, totalQty: 0, pendingCount: 0, pendingValue: 0, doneCount: 0, doneValue: 0 };

    for (var i = values.length - 1; i >= 0; i--) {
      var row = values[i];
      var shown = display[i];
      var jenis = String(row[1] || '').trim().toUpperCase();
      if (jenis !== 'CUSTOMER ORDER') continue;
      var rowCode = String(shown[4] || row[4] || '').trim().toUpperCase();
      if (kodeSite && (rowCode.replace(/^0+/, '') || '0') !== normalizedCode) continue;
      var rowDate = parseCustomerReturInDate_(row[0]);
      if (!rowDate || Utilities.formatDate(rowDate, timezone, 'yyyy-MM') !== period) continue;

      var qty = Number(row[10]) || 0;
      var harga = numberValue(row[14]);
      var total = numberValue(row[15]);
      if (!total && qty && harga) total = qty * harga;
      var status = String(row[13] || 'PENDING').trim().toUpperCase();
      var noTransaksi = String(row[17] || '').trim();
      var isDone = status === 'DONE TRX';

      summary.totalCount++;
      summary.totalQty += qty;
      if (isDone) {
        summary.doneCount++;
        summary.doneValue += total;
      } else {
        summary.pendingCount++;
        summary.pendingValue += total;
      }

      if (statusFilter === 'PENDING' && isDone) continue;
      if (statusFilter === 'DONE' && !isDone) continue;

      allOrders.push({
        rowNumber: i + 2,
        matchKey: customerOrderDoneKey_(row),
        tanggal: formatTanggalIndonesian(row[0]),
        namaCust: String(row[2] || '-'),
        noCust: normalizePhone_(row[3]) || '-',
        kodeSite: String(row[4] || '-'),
        namaSite: String(row[5] || (siteInfo && siteInfo.namaSite) || '-'),
        noSto: String(shown[6] || row[6] || '-'),
        inbound: String(shown[7] || row[7] || '-'),
        noSku: String(shown[8] || row[8] || '-'),
        skuName: String(shown[9] || row[9] || '-'),
        qty: qty,
        harga: harga,
        totalHarga: total,
        pic: String(row[11] || '-'),
        kebutuhan: String(row[12] || 'REQ CUST'),
        status: status,
        ekspedisi: String(row[16] || '-'),
        noTransaksi: noTransaksi
      });
    }

    var monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    var parts = period.split('-');
    var periodLabel = monthNames[Number(parts[1]) - 1] + ' ' + parts[0];
    return {
      success: true,
      kodeSite: kodeSite,
      allSites: allSites,
      namaSite: (siteInfo && siteInfo.namaSite) || (allSites ? 'Semua Site' : '') || (allOrders[0] && allOrders[0].namaSite) || '',
      period: period,
      periodLabel: periodLabel,
      statusFilter: statusFilter,
      summary: summary,
      count: allOrders.length,
      items: allOrders,
      message: allOrders.length + ' Customer Order ditemukan' + (kodeSite && siteInfo ? ' untuk ' + siteInfo.namaSite : ' dari semua site') + '.'
    };
  } catch (error) {
    return { success: false, message: error.message || String(error), items: [] };
  }
}

function saveCustomerOrderTransactions(payload) {
  var lock = LockService.getScriptLock();
  try {
    payload = payload || {};
    var kodeSite = String(payload.kodeSite || '').trim();
    var allSites = payload.allSites === true;
    var period = String(payload.period || '').trim();
    var selectedRows = Array.isArray(payload.selectedRows) ? payload.selectedRows : [];
    if (!kodeSite && !allSites) return { success: false, message: 'Kode Site wajib diisi atau gunakan mode semua site.' };
    if (!/^\d{4}-\d{2}$/.test(period)) return { success: false, message: 'Periode bulan tidak valid.' };
    if (!selectedRows.length) return { success: false, message: 'Pilih minimal satu Customer Order.' };

    lock.waitLock(15000);
    var sheet = ensureCustomerReturInSheet_();
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { success: false, message: 'Belum ada data di CUSTOMER_RETUR_IN.' };
    var timezone = sheet.getParent().getSpreadsheetTimeZone() || Session.getScriptTimeZone();
    var currentPeriod = Utilities.formatDate(new Date(), timezone, 'yyyy-MM');
    if (period !== currentPeriod) throw new Error('Customer Order hanya dapat diselesaikan untuk data bulan berjalan (' + currentPeriod + '). Muat ulang daftar.');
    var values = sheet.getRange(2, 1, lastRow - 1, 18).getValues();
    var normalizedCode = kodeSite.toUpperCase().replace(/^0+/, '') || '0';
    var seen = {};
    var updates = [];

    // Validasi seluruh pilihan dahulu supaya satu kegagalan tidak meninggalkan update parsial.
    selectedRows.forEach(function(selection) {
      var rowNumber = Number(selection && selection.rowNumber);
      var expectedKey = String(selection && selection.matchKey || '');
      var noTransaksi = String(selection && selection.noTransaksi || '').trim();
      if (!Number.isInteger(rowNumber) || rowNumber < 2 || rowNumber > lastRow) {
        throw new Error('Posisi salah satu pesanan sudah berubah. Muat ulang daftar dan pilih lagi.');
      }
      if (seen[rowNumber]) throw new Error('Ada pesanan yang dipilih lebih dari satu kali.');
      seen[rowNumber] = true;
      if (!noTransaksi || noTransaksi === '-') throw new Error('No. Transaksi wajib diisi pada semua baris yang dipilih.');

      var row = values[rowNumber - 2];
      if (!row || customerOrderDoneKey_(row) !== expectedKey) {
        throw new Error('Data pesanan berubah sejak dimuat. Tidak ada perubahan yang disimpan; silakan muat ulang.');
      }
      if (String(row[1] || '').trim().toUpperCase() !== 'CUSTOMER ORDER') {
        throw new Error('Salah satu baris bukan CUSTOMER ORDER.');
      }
      var rowCode = String(row[4] || '').trim().toUpperCase();
      if (!allSites && (rowCode.replace(/^0+/, '') || '0') !== normalizedCode) {
        throw new Error('Salah satu pesanan tidak cocok dengan Kode Site terpilih.');
      }
      var rowDate = parseCustomerReturInDate_(row[0]);
      if (!rowDate || Utilities.formatDate(rowDate, timezone, 'yyyy-MM') !== period) {
        throw new Error('Salah satu pesanan tidak cocok dengan bulan yang dipilih. Muat ulang daftar.');
      }
      var status = String(row[13] || 'PENDING').trim().toUpperCase();
      if (status === 'DONE TRX') throw new Error('Salah satu pesanan sudah DONE TRX. Muat ulang daftar sebelum menyimpan.');
      var existingTransaction = String(row[17] || '').trim();
      if (existingTransaction && existingTransaction !== noTransaksi) {
        throw new Error('Pesanan SKU ' + String(row[8] || '-') + ' sudah memiliki No. Transaksi berbeda: ' + existingTransaction + '.');
      }
      updates.push({ rowNumber: rowNumber, noTransaksi: noTransaksi });
    });

    updates.forEach(function(item) {
      sheet.getRange(item.rowNumber, 14).setValue('DONE TRX'); // N STATUS
      sheet.getRange(item.rowNumber, 18).setNumberFormat('@').setValue(item.noTransaksi); // R NO. TRANSAKSI
    });
    SpreadsheetApp.flush();
    return {
      success: true,
      rowsUpdated: updates.length,
      message: updates.length + ' baris Customer Order berhasil diselesaikan' + (allSites ? ' dari semua site' : ' untuk site ' + kodeSite) + '. No. Transaksi tersimpan dan status menjadi DONE TRX.'
    };
  } catch (error) {
    return { success: false, message: error.message || String(error), rowsUpdated: 0 };
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}


// =========================================================
// INPUT NO. STO & NO. MANIFEST — KHUSUS RETUR_OUT
// Memuat transaksi bulan berjalan yang STO atau Manifest masih kosong/strip.
// Menyimpan hanya pada kolom F (NO. STO) dan K (NO. MANIFEST).
// =========================================================
function returOutStoManifestKey_(row) {
  var timezone = Session.getScriptTimeZone();
  return JSON.stringify((row || []).slice(0, 15).map(function(value) {
    if (Object.prototype.toString.call(value) === '[object Date]') {
      return isNaN(value.getTime()) ? '' : Utilities.formatDate(value, timezone, "yyyy-MM-dd'T'HH:mm:ss.SSS");
    }
    return String(value == null ? '' : value).trim();
  }));
}

function getPendingReturOutStoManifest() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('RETUR_OUT');
    var timezone = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone();
    var now = new Date();
    var currentMonthKey = Utilities.formatDate(now, timezone, 'yyyy-MM');
    var monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    var monthLabel = monthNames[Number(Utilities.formatDate(now, timezone, 'M')) - 1] + ' ' + Utilities.formatDate(now, timezone, 'yyyy');
    if (!sheet || sheet.getLastRow() < 2) {
      return { success: true, period: monthLabel, periodKey: currentMonthKey, items: [], summary: { count: 0, missingStoCount: 0, missingManifestCount: 0, period: monthLabel }, message: 'Belum ada data RETUR_OUT pada ' + monthLabel + '.' };
    }

    var lastRow = sheet.getLastRow();
    var values = sheet.getRange(2, 1, lastRow - 1, 15).getValues();
    var display = sheet.getRange(2, 1, lastRow - 1, 15).getDisplayValues();
    var items = [];
    var missingStoCount = 0;
    var missingManifestCount = 0;

    for (var i = values.length - 1; i >= 0; i--) {
      var row = values[i];
      var shown = display[i];
      if (!row[1] && !row[6]) continue;
      var date = parseCustomerReturInDate_(row[0]);
      if (!date || Utilities.formatDate(date, timezone, 'yyyy-MM') !== currentMonthKey) continue;

      var missingSto = isMissingStoInboundValue_(row[5]);
      var missingManifest = isMissingStoInboundValue_(row[10]);
      if (!missingSto && !missingManifest) continue;
      if (missingSto) missingStoCount++;
      if (missingManifest) missingManifestCount++;

      items.push({
        rowNumber: i + 2,
        matchKey: returOutStoManifestKey_(row),
        tanggal: formatTanggalIndonesian(row[0]),
        kodeSite: String(shown[1] || row[1] || '-'),
        namaSite: String(shown[2] || row[2] || '-'),
        branch: String(shown[3] || row[3] || '-'),
        regional: String(shown[4] || row[4] || '-'),
        noSto: String(shown[5] || row[5] || '').trim(),
        noSku: String(shown[6] || row[6] || '-'),
        skuName: String(shown[7] || row[7] || '-'),
        qty: Number(row[8]) || 0,
        totalPrice: numberValue(row[9]),
        noManifest: String(shown[10] || row[10] || '').trim(),
        kebutuhan: String(shown[11] || row[11] || '-'),
        keterangan: String(shown[12] || row[12] || '-'),
        reqByName: String(shown[13] || row[13] || '-'),
        ekspedisi: String(shown[14] || row[14] || '-'),
        missingSto: missingSto,
        missingManifest: missingManifest
      });
      if (items.length >= 1000) break;
    }

    var summary = { count: items.length, missingStoCount: missingStoCount, missingManifestCount: missingManifestCount, period: monthLabel };
    return {
      success: true,
      period: currentMonthKey,
      periodLabel: monthLabel,
      items: items,
      summary: summary,
      message: items.length
        ? items.length + ' transaksi RETUR_OUT pada ' + monthLabel + ' memerlukan No. STO atau No. Manifest.'
        : 'Tidak ada transaksi RETUR_OUT pada ' + monthLabel + ' yang masih memerlukan No. STO atau No. Manifest.'
    };
  } catch (error) {
    return { success: false, items: [], message: error.message || String(error) };
  }
}

function updateReturOutStoManifestForSelected(payload) {
  var lock = LockService.getScriptLock();
  try {
    payload = payload || {};
    var selectedRows = Array.isArray(payload.selectedRows) ? payload.selectedRows : [];
    if (!selectedRows.length) return { success: false, message: 'Pilih minimal satu transaksi RETUR_OUT.', rowsUpdated: 0 };

    lock.waitLock(15000);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('RETUR_OUT');
    if (!sheet || sheet.getLastRow() < 2) throw new Error('Sheet RETUR_OUT belum memiliki data.');
    var timezone = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone();
    var currentMonthKey = Utilities.formatDate(new Date(), timezone, 'yyyy-MM');
    var lastRow = sheet.getLastRow();
    var values = sheet.getRange(2, 1, lastRow - 1, 15).getValues();
    var seen = {};
    var updates = [];

    selectedRows.forEach(function(selection) {
      var rowNumber = Number(selection && selection.rowNumber);
      var expectedKey = String(selection && selection.matchKey || '');
      if (!Number.isInteger(rowNumber) || rowNumber < 2 || rowNumber > lastRow) {
        throw new Error('Posisi salah satu transaksi berubah. Muat ulang daftar terlebih dahulu.');
      }
      if (seen[rowNumber]) throw new Error('Ada transaksi yang dipilih lebih dari satu kali.');
      seen[rowNumber] = true;

      var row = values[rowNumber - 2];
      if (!row || returOutStoManifestKey_(row) !== expectedKey) {
        throw new Error('Data transaksi berubah sejak daftar dimuat. Tidak ada perubahan disimpan; muat ulang daftar.');
      }
      var date = parseCustomerReturInDate_(row[0]);
      if (!date || Utilities.formatDate(date, timezone, 'yyyy-MM') !== currentMonthKey) {
        throw new Error('Hanya data RETUR_OUT bulan berjalan yang dapat diperbarui. Muat ulang daftar.');
      }

      var currentSto = String(row[5] == null ? '' : row[5]).trim();
      var currentManifest = String(row[10] == null ? '' : row[10]).trim();
      var missingSto = isMissingStoInboundValue_(currentSto);
      var missingManifest = isMissingStoInboundValue_(currentManifest);
      if (!missingSto && !missingManifest) throw new Error('Salah satu transaksi sudah lengkap. Muat ulang daftar.');

      var submittedSto = String(selection.noSto == null ? '' : selection.noSto).trim();
      var submittedManifest = String(selection.noManifest == null ? '' : selection.noManifest).trim();
      var finalSto = missingSto ? submittedSto : currentSto;
      var finalManifest = missingManifest ? submittedManifest : currentManifest;
      if (missingSto && isMissingStoInboundValue_(finalSto)) {
        throw new Error('No. STO wajib diisi untuk SKU ' + String(row[6] || '-') + ' — ' + String(row[7] || '-') + '.');
      }
      if (missingManifest && isMissingStoInboundValue_(finalManifest)) {
        throw new Error('No. Manifest wajib diisi untuk SKU ' + String(row[6] || '-') + ' — ' + String(row[7] || '-') + '.');
      }
      updates.push({ rowNumber: rowNumber, noSto: finalSto, noManifest: finalManifest, updateSto: missingSto, updateManifest: missingManifest });
    });

    // Validate all selected rows before updating any cell. Never overwrite a filled field.
    updates.forEach(function(item) {
      if (item.updateSto) sheet.getRange(item.rowNumber, 6).setValue(item.noSto);       // F: NO. STO
      if (item.updateManifest) sheet.getRange(item.rowNumber, 11).setValue(item.noManifest); // K: NO. MANIFEST
    });
    SpreadsheetApp.flush();
    return { success: true, rowsUpdated: updates.length, message: updates.length + ' baris RETUR_OUT berhasil diperbarui. Tidak ada transaksi baru dibuat.' };
  } catch (error) {
    return { success: false, rowsUpdated: 0, message: error.message || String(error) };
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}