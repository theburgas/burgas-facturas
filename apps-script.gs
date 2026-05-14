const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const DEFAULT_GEMINI_FALLBACK_MODELS = ['gemini-2.0-flash', 'gemini-1.5-flash'];
const GEMINI_MAX_RETRIES_PER_MODEL = 2;
const DRIVE_FOLDER_NAME = 'Facturas Burgas';
const STOCK_HEADER_ROW = 3;
const STOCK_FIRST_DATA_ROW = 4;
const STOCK_PRODUCT_COL = 2;
const STOCK_CURRENT_QTY_COL = 5;
const STOCK_UNIT_PRICE_COL = 8;

function doGet() {
  return HtmlService
    .createHtmlOutputFromFile('index')
    .setTitle('Facturas Burgas')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function getConfig() {
  try {
    return { ok: true, stockSheets: getStockSheets_(), spreadsheet: getSpreadsheetInfo_() };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
}

function extractInvoiceWeb(payload) {
  try {
    const invoice = extractInvoice_(payload.imageBase64, payload.imageMediaType);
    log_('extract', 'ok', 'Factura extraida', invoice);
    return { ok: true, invoice };
  } catch (err) {
    log_('extract', 'error', err.message || String(err), {});
    return { ok: false, error: err.message || String(err) };
  }
}

function saveInvoiceWeb(payload) {
  try {
    const saved = saveInvoice_(payload.invoice || {}, payload.imageBase64, payload.imageMediaType, payload.stockSheetName);
    log_('save', 'ok', 'Factura guardada', saved);
    return { ok: true, saved };
  } catch (err) {
    log_('save', 'error', err.message || String(err), {});
    return { ok: false, error: err.message || String(err) };
  }
}

function doPost(e) {
  try {
    const payload = JSON.parse((e.postData && e.postData.contents) || '{}');

    if (payload.action === 'config') {
      return jsonResponse({ ok: true, stockSheets: getStockSheets_() });
    }

    if (payload.action === 'extract') {
      const invoice = extractInvoice_(payload.imageBase64, payload.imageMediaType);
      log_('extract', 'ok', 'Factura extraida', invoice);
      return jsonResponse({ ok: true, invoice });
    }

    if (payload.action === 'save') {
      const saved = saveInvoice_(payload.invoice || {}, payload.imageBase64, payload.imageMediaType, payload.stockSheetName);
      log_('save', 'ok', 'Factura guardada', saved);
      return jsonResponse({ ok: true, saved });
    }

    return jsonResponse({ ok: false, error: 'Accion no soportada' });
  } catch (err) {
    log_('error', 'error', err.message || String(err), {});
    return jsonResponse({ ok: false, error: err.message || String(err) });
  }
}

function extractInvoice_(imageBase64, imageMediaType) {
  const props = PropertiesService.getScriptProperties();
  const apiKey = props.getProperty('GEMINI_API_KEY');

  if (!apiKey) throw new Error('Falta configurar GEMINI_API_KEY en Script Properties');
  if (!imageBase64) throw new Error('Falta imageBase64');

  const response = fetchGeminiWithFallback_(apiKey, imageBase64, imageMediaType);
  const data = JSON.parse(response.body);
  const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
  const text = parts.map(part => part.text || '').join('').trim();
  if (!text) throw new Error('Gemini no devolvio texto');

  return normalizeInvoice_(JSON.parse(cleanJson_(text)));
}

function fetchGeminiWithFallback_(apiKey, imageBase64, imageMediaType) {
  const models = getGeminiModels_();
  const errors = [];

  for (let modelIndex = 0; modelIndex < models.length; modelIndex += 1) {
    const model = models[modelIndex];
    for (let attempt = 1; attempt <= GEMINI_MAX_RETRIES_PER_MODEL; attempt += 1) {
      const response = fetchGemini_(apiKey, model, imageBase64, imageMediaType);

      if (response.status >= 200 && response.status < 300) return response;

      errors.push('Modelo ' + model + ' intento ' + attempt + ' HTTP ' + response.status + ': ' + response.body);
      if (!isRetryableGeminiStatus_(response.status)) break;

      Utilities.sleep(700 * attempt * (modelIndex + 1));
    }
  }

  throw new Error('Gemini no pudo procesar la factura. Detalle: ' + errors.join(' | '));
}

function fetchGemini_(apiKey, model, imageBase64, imageMediaType) {
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey);
  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify({
      contents: [{
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType: imageMediaType || 'image/jpeg',
              data: imageBase64
            }
          },
          { text: invoicePrompt_() }
        ]
      }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json'
      }
    })
  });

  return { status: response.getResponseCode(), body: response.getContentText(), model };
}

function getGeminiModels_() {
  const props = PropertiesService.getScriptProperties();
  const primary = props.getProperty('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL;
  const fallbackProp = props.getProperty('GEMINI_FALLBACK_MODELS');
  const fallbacks = fallbackProp
    ? fallbackProp.split(',').map(model => model.trim()).filter(Boolean)
    : DEFAULT_GEMINI_FALLBACK_MODELS;

  return [primary].concat(fallbacks).filter((model, index, models) => models.indexOf(model) === index);
}

function isRetryableGeminiStatus_(status) {
  return [429, 500, 502, 503, 504].indexOf(status) !== -1;
}

function saveInvoice_(invoice, imageBase64, imageMediaType, stockSheetName) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const ss = getSpreadsheet_();
    const now = new Date();
    const invoiceId = Utilities.getUuid();
    const imageUrl = imageBase64 ? saveImage_(invoiceId, imageBase64, imageMediaType) : '';
    const user = getUserEmail_();

    const facturas = getOrCreateSheet_(ss, 'Facturas', [
      'id_factura', 'fecha_carga', 'usuario', 'proveedor', 'cuit', 'nro_factura', 'fecha_factura', 'condicion_venta', 'total', 'observaciones', 'imagen_url', 'estado'
    ]);
    const items = getOrCreateSheet_(ss, 'ItemsFactura', [
      'id_factura', 'producto', 'unidad', 'cantidad', 'precio_unitario', 'subtotal'
    ]);
    getOrCreateSheet_(ss, 'Proveedores', [
      'cuit', 'proveedor', 'ultima_compra', 'cantidad_facturas', 'total_compras', 'actualizado'
    ]);

    const cleanInvoice = normalizeInvoice_(invoice);
    validateInvoiceForSave_(cleanInvoice);
    const stockPlan = analyzeStockUpdate_(ss, cleanInvoice.items, stockSheetName);
    if (stockPlan.enabled && stockPlan.updated === 0) {
      if (stockPlan.empty) throw new Error('La pestana ' + stockPlan.sheet + ' no tiene productos cargados. Duplica una pestana/template de stock antes de usarla.');
      throw new Error('No se encontro ningun producto de la factura en ' + stockPlan.sheet + '. Productos no encontrados: ' + stockPlan.not_found.join(', '));
    }

    facturas.appendRow([
      invoiceId,
      now,
      user,
      cleanInvoice.proveedor,
      cleanInvoice.cuit,
      cleanInvoice.nro_factura,
      cleanInvoice.fecha,
      cleanInvoice.condicion_venta,
      cleanInvoice.total,
      cleanInvoice.observaciones,
      imageUrl,
      'confirmada'
    ]);

    cleanInvoice.items.forEach(item => {
      items.appendRow([
        invoiceId,
        item.producto || '',
        item.unidad || '',
        item.cantidad || '',
        item.precio_unitario || '',
        item.subtotal || ''
      ]);
    });

    rebuildProviders_(ss);
    const stockUpdate = updateStock_(ss, stockPlan);
    hideInternalSheets_(ss);
    return { id_factura: invoiceId, imagen_url: imageUrl, stock: stockUpdate, spreadsheet: getSpreadsheetInfo_(ss) };
  } finally {
    lock.releaseLock();
  }
}

function analyzeStockUpdate_(ss, invoiceItems, requestedStockSheetName) {
  const stockSheetName = requestedStockSheetName || PropertiesService.getScriptProperties().getProperty('STOCK_SHEET_NAME');
  if (!stockSheetName) return { enabled: false, updated: 0, not_found: [] };

  const sheet = ss.getSheetByName(stockSheetName);
  if (!sheet) throw new Error('No existe la hoja de stock configurada: ' + stockSheetName);

  const lastRow = sheet.getLastRow();
  if (lastRow < STOCK_FIRST_DATA_ROW) return { enabled: true, sheet: stockSheetName, updated: 0, matched: [], not_found: [], skipped: [], empty: true };

  const rowCount = lastRow - STOCK_FIRST_DATA_ROW + 1;
  const productValues = sheet.getRange(STOCK_FIRST_DATA_ROW, STOCK_PRODUCT_COL, rowCount, 1).getValues();
  const products = [];
  productValues.forEach((row, index) => {
    const name = value_(row[0]);
    const key = normalizeKey_(name);
    if (key) products.push({ name, key, row: STOCK_FIRST_DATA_ROW + index });
  });

  const notFound = [];
  const skipped = [];
  const matched = [];
  let updated = 0;

  invoiceItems.forEach(item => {
    const key = normalizeKey_(item.producto);
    const quantity = parseQuantity_(item.cantidad);
    if (!key) return;
    if (!quantity) {
      skipped.push({ producto: item.producto, cantidad: item.cantidad });
      return;
    }

    const product = findStockProduct_(products, key);
    if (!product) {
      notFound.push(item.producto);
      return;
    }

    matched.push({ factura: item.producto, stock: product.name, cantidad: quantity, precio_unitario: item.precio_unitario, fila: product.row });
    updated += 1;
  });

  return { enabled: true, sheet: stockSheetName, updated, matched, not_found: notFound, skipped, empty: products.length === 0 };
}

function updateStock_(ss, stockPlan) {
  if (!stockPlan.enabled) return stockPlan;

  const sheet = ss.getSheetByName(stockPlan.sheet);
  stockPlan.matched.forEach(item => {
    const currentCell = sheet.getRange(item.fila, STOCK_CURRENT_QTY_COL);
    const currentQuantity = parseQuantity_(currentCell.getValue());
    currentCell.setValue(currentQuantity + item.cantidad);

    if (item.precio_unitario) {
      sheet.getRange(item.fila, STOCK_UNIT_PRICE_COL).setValue(parseMoney_(item.precio_unitario) || item.precio_unitario);
    }
  });

  return stockPlan;
}

function hideInternalSheets_(ss) {
  ['Facturas', 'ItemsFactura', 'Proveedores', 'Logs'].forEach(name => {
    const sheet = ss.getSheetByName(name);
    if (!sheet || sheet.isSheetHidden()) return;
    if (ss.getSheets().filter(candidate => !candidate.isSheetHidden()).length <= 1) return;
    sheet.hideSheet();
  });
}

function findStockProduct_(products, invoiceProductKey) {
  const exact = products.find(product => product.key === invoiceProductKey);
  if (exact) return exact;

  return products.find(product =>
    product.key.includes(invoiceProductKey) || invoiceProductKey.includes(product.key)
  );
}

function getStockSheets_() {
  return getSpreadsheet_()
    .getSheets()
    .map(sheet => sheet.getName())
    .filter(name => /^STOCK\b/i.test(name))
    .sort();
}

function rebuildProviders_(ss) {
  const facturas = getOrCreateSheet_(ss, 'Facturas', [
    'id_factura', 'fecha_carga', 'usuario', 'proveedor', 'cuit', 'nro_factura', 'fecha_factura', 'condicion_venta', 'total', 'observaciones', 'imagen_url', 'estado'
  ]);
  const proveedores = getOrCreateSheet_(ss, 'Proveedores', [
    'cuit', 'proveedor', 'ultima_compra', 'cantidad_facturas', 'total_compras', 'actualizado'
  ]);
  const values = facturas.getDataRange().getValues();
  const grouped = {};

  values.slice(1).forEach(row => {
    const proveedor = row[3] || '';
    const cuit = row[4] || '';
    if (!proveedor && !cuit) return;

    const key = normalizeKey_(cuit || proveedor);
    if (!grouped[key]) {
      grouped[key] = { cuit, proveedor, ultimaCompra: row[6] || row[1], cantidad: 0, total: 0 };
    }

    grouped[key].cuit = grouped[key].cuit || cuit;
    grouped[key].proveedor = grouped[key].proveedor || proveedor;
    grouped[key].ultimaCompra = row[6] || row[1] || grouped[key].ultimaCompra;
    grouped[key].cantidad += 1;
    grouped[key].total += parseMoney_(row[8]);
  });

  proveedores.clearContents();
  proveedores.appendRow(['cuit', 'proveedor', 'ultima_compra', 'cantidad_facturas', 'total_compras', 'actualizado']);
  Object.keys(grouped).sort().forEach(key => {
    const provider = grouped[key];
    proveedores.appendRow([
      provider.cuit,
      provider.proveedor,
      provider.ultimaCompra,
      provider.cantidad,
      provider.total,
      new Date()
    ]);
  });
}

function saveImage_(invoiceId, imageBase64, imageMediaType) {
  const folder = getInvoiceFolder_();
  const extension = extensionFromMime_(imageMediaType || 'image/jpeg');
  const blob = Utilities.newBlob(
    Utilities.base64Decode(imageBase64),
    imageMediaType || 'image/jpeg',
    'factura-' + invoiceId + extension
  );
  return folder.createFile(blob).getUrl();
}

function getInvoiceFolder_() {
  const folderId = PropertiesService.getScriptProperties().getProperty('DRIVE_FOLDER_ID');
  if (folderId) return DriveApp.getFolderById(folderId);

  const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

function getSpreadsheet_() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (spreadsheetId) return SpreadsheetApp.openById(spreadsheetId);

  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) throw new Error('Falta SPREADSHEET_ID o un Apps Script vinculado a una planilla');
  return active;
}

function getSpreadsheetInfo_(spreadsheet) {
  const ss = spreadsheet || getSpreadsheet_();
  return {
    id: ss.getId(),
    name: ss.getName(),
    url: ss.getUrl()
  };
}

function getOrCreateSheet_(spreadsheet, name, headers) {
  const sheet = spreadsheet.getSheetByName(name) || spreadsheet.insertSheet(name);
  if (sheet.getLastRow() === 0) sheet.appendRow(headers);
  return sheet;
}

function normalizeInvoice_(invoice) {
  const safe = invoice || {};
  return {
    proveedor: value_(safe.proveedor),
    cuit: value_(safe.cuit),
    nro_factura: value_(safe.nro_factura),
    fecha: value_(safe.fecha),
    condicion_venta: value_(safe.condicion_venta),
    total: value_(safe.total),
    observaciones: value_(safe.observaciones),
    items: Array.isArray(safe.items) ? safe.items.map(item => ({
      producto: value_(item.producto),
      unidad: value_(item.unidad),
      cantidad: value_(item.cantidad),
      precio_unitario: value_(item.precio_unitario),
      subtotal: value_(item.subtotal)
    })).filter(item => item.producto || item.cantidad || item.precio_unitario || item.subtotal) : []
  };
}

function validateInvoiceForSave_(invoice) {
  const itemsWithoutQuantity = invoice.items
    .filter(item => item.producto && !item.cantidad)
    .map(item => item.producto);

  if (itemsWithoutQuantity.length) {
    throw new Error('Completa la cantidad de: ' + itemsWithoutQuantity.join(', '));
  }
}

function invoicePrompt_() {
  return `Sos un extractor de facturas de proveedores argentinas. Lee la imagen y devolve solamente JSON valido, sin markdown ni explicaciones.

Schema exacto:
{
  "proveedor": "nombre legal o comercial del proveedor",
  "cuit": "CUIT del proveedor si aparece",
  "nro_factura": "numero completo de factura o comprobante",
  "fecha": "fecha de la factura en DD/MM/YYYY",
  "condicion_venta": "contado, cuenta corriente, transferencia u otra condicion si aparece",
  "total": "importe total final con formato visible en la factura",
  "observaciones": "aclaraciones utiles o dudas de lectura",
  "items": [
    {
      "producto": "descripcion del producto o servicio",
      "unidad": "unidad, kg, un, caja, litro u otra si aparece",
      "cantidad": "cantidad como texto",
      "precio_unitario": "precio unitario como texto",
      "subtotal": "subtotal de la linea como texto"
    }
  ]
}

Reglas:
- Si un campo no se puede leer, usa string vacio.
- No inventes productos ni importes.
- Si hay varias columnas de impuestos, prioriza productos, cantidades, precio unitario, subtotal y total final.
- Si no podes distinguir items, devuelve items: [].`;
}

function cleanJson_(text) {
  return text.replace(/```json|```/g, '').trim();
}

function value_(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function normalizeKey_(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseMoney_(value) {
  if (typeof value === 'number') return value;
  const text = String(value || '').replace(/[^0-9,.-]/g, '');
  if (!text) return 0;
  const normalized = text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
  const number = Number(normalized);
  return Number.isFinite(number) ? number : 0;
}

function parseQuantity_(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const match = String(value || '').replace(',', '.').match(/-?\d+(\.\d+)?/);
  if (!match) return 0;
  const number = Number(match[0]);
  return Number.isFinite(number) ? number : 0;
}

function extensionFromMime_(mimeType) {
  if (mimeType === 'image/png') return '.png';
  if (mimeType === 'image/webp') return '.webp';
  return '.jpg';
}

function getUserEmail_() {
  try {
    return Session.getActiveUser().getEmail() || '';
  } catch (err) {
    return '';
  }
}

function log_(action, status, message, payload) {
  try {
    const ss = getSpreadsheet_();
    const logs = getOrCreateSheet_(ss, 'Logs', ['timestamp', 'action', 'status', 'message', 'payload']);
    logs.appendRow([new Date(), action, status, message, JSON.stringify(payload || {})]);
  } catch (err) {
    console.error(err);
  }
}

function jsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
