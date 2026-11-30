/**
 * Monitoring Meruya — HTTP API adapter for GitHub Pages.
 *
 * Pasang sebagai file baru di project Apps Script yang sama dengan backend lama.
 * Jangan menghapus atau mengganti fungsi backend yang sudah ada.
 *
 * Konfigurasi wajib di Project Settings > Script Properties:
 * MONITORING_API_SECRET = string acak panjang (minimal 32 karakter).
 *
 * Deployment Web App:
 * - Execute as: Me
 * - Who has access: Anyone
 * URL /exec dipasang sebagai GAS_WEB_APP_URL pada Cloudflare Worker.
 */

function doPost(e) {
  try {
    var body = JSON.parse(e && e.postData && e.postData.contents || '{}');
    var expected = PropertiesService.getScriptProperties().getProperty('MONITORING_API_SECRET');
    if (!expected || !body.secret || !constantTimeApiSecretEqual_(String(body.secret), String(expected))) {
      return monitoringApiJson_({ success: false, error: 'UNAUTHORIZED', message: 'Akses API tidak diizinkan.' });
    }

    var method = String(body.method || '');
    var args = Array.isArray(body.args) ? body.args : [];
    var result = dispatchMonitoringMeruyaApi_(method, args);
    return monitoringApiJson_({ success: true, data: result });
  } catch (err) {
    return monitoringApiJson_({
      success: false,
      error: 'SERVER_ERROR',
      message: err && err.message ? err.message : String(err)
    });
  }
}

function dispatchMonitoringMeruyaApi_(method, args) {
  switch (method) {
    case 'getDashboardData': return getDashboardData();
    case 'getSiteData': return getSiteData(args[0]);
    case 'getArtikelData': return getArtikelData(args[0]);
    case 'getArtikelSuggestions': return getArtikelSuggestions(args[0]);
    case 'addRecord': return addRecord(args[0]);
    case 'addCustomerOrder': return addCustomerOrder(args[0]);
    case 'addReturIn': return addReturIn(args[0]);
    case 'saveDatangBarang': return saveDatangBarang(args[0]);
    case 'findStoInboundCandidates': return findStoInboundCandidates(args[0]);
    case 'getPendingStoInboundAllSites': return getPendingStoInboundAllSites();
    case 'getPendingStoInboundBySite': return getPendingStoInboundBySite(args[0]);
    case 'updateStoInboundForSelected': return updateStoInboundForSelected(args[0]);
    case 'getPendingReturOutStoManifest': return getPendingReturOutStoManifest();
    case 'updateReturOutStoManifestForSelected': return updateReturOutStoManifestForSelected(args[0]);
    case 'getCustomerOrderTransactionsBySite': return getCustomerOrderTransactionsBySite(args[0]);
    case 'saveCustomerOrderTransactions': return saveCustomerOrderTransactions(args[0]);
    default: throw new Error('API method tidak diizinkan: ' + method);
  }
}

function monitoringApiJson_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

function constantTimeApiSecretEqual_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Tes aman: hanya memeriksa konfigurasi tanpa membaca/menulis data transaksi. */
function testMonitoringApiConfiguration() {
  var secret = PropertiesService.getScriptProperties().getProperty('MONITORING_API_SECRET');
  return {
    success: !!(secret && secret.length >= 32),
    message: secret && secret.length >= 32
      ? 'Secret API terpasang.'
      : 'Isi MONITORING_API_SECRET minimal 32 karakter di Script Properties.'
  };
}
