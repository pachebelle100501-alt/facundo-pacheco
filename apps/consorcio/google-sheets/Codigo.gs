/**
 * Consorcio al Día · Google Sheets
 * Agrega el menú "Consorcio" con "Actualizar desde la app": trae saldos, pagos y deudas,
 * servicios e ingresos actualizados desde la base de datos.
 *
 * Instalar (una sola vez): en la planilla, Extensiones > Apps Script, pegar este código,
 * guardar y recargar la planilla. La primera vez Google pide permiso para conectarse a internet.
 * Para mandar cambios a la app: Archivo > Descargar > Microsoft Excel (.xlsx) y subirlo en
 * la app, pestaña Excel > "Subir planilla editada" (te muestra los cambios antes de aplicarlos).
 */
const URL_DB = 'https://lcjefdfbawwtxvareisf.supabase.co/rest/v1/';
const CLAVE = 'sb_publishable_LtucWBOD0-IZHBssDnEVjQ_BjqkFkcQ'; // clave pública (solo lectura de datos públicos)
const RUBROS = { expensas: 'Expensas', cochera: 'Cochera', extraord: 'Gastos extraordinarios', recargo: 'Recargo / intereses' };

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Consorcio').addItem('Actualizar desde la app', 'actualizar').addToUi();
}

function leer_(tabla, consulta) {
  const r = UrlFetchApp.fetch(URL_DB + tabla + '?' + consulta, { headers: { apikey: CLAVE }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('No se pudo leer ' + tabla + ': ' + r.getContentText());
  return JSON.parse(r.getContentText());
}

function escribir_(nombre, encabezados, filas, formatoMoneda) {
  const ss = SpreadsheetApp.getActive();
  const h = ss.getSheetByName(nombre) || ss.insertSheet(nombre);
  h.clearContents();
  const datos = [encabezados].concat(filas);
  h.getRange(1, 1, datos.length, encabezados.length).setValues(datos);
  h.getRange(1, 1, 1, encabezados.length).setFontWeight('bold');
  h.setFrozenRows(1);
  (formatoMoneda || []).forEach(c => { if (filas.length) h.getRange(2, c, filas.length, 1).setNumberFormat('"$" #,##0.00') });
}

const f_ = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '';

function actualizar() {
  const saldos = leer_('saldos', 'select=*&order=orden');
  escribir_('Saldos', ['Unidad', 'Expensas', 'Cochera', 'Gto. extraord.', 'Recargo / int.', 'Total adeudado'],
    saldos.map(s => [s.unidad, +s.expensas, +s.cochera, +s.extraord, +s.recargo, +s.total]), [2, 3, 4, 5, 6]);
  const movs = leer_('movimientos', 'select=*&order=fecha,id');
  escribir_('Movimientos', ['ID', 'Unidad', 'Fecha', 'Mes', 'Tipo', 'Concepto', 'Monto', 'Nota', 'Borrar'],
    movs.map(m => [m.id, m.unidad, "'" + f_(m.fecha), "'" + m.mes, m.tipo === 'pago' ? 'Pago' : 'Deuda', RUBROS[m.rubro], +m.monto, m.nota || '', '']), [7]);
  const uni = leer_('unidades', 'select=*&order=orden');
  escribir_('Unidades', ['Unidad', 'Orden', 'Cuota expensas', 'Cuota cochera', 'Activa', 'Propietario', 'Teléfono', 'Correo'],
    uni.map(u => [u.id, u.orden, +u.cuota_expensas, +u.cuota_cochera, u.activa ? 'SI' : 'NO', u.propietario || '', '', '']), [3, 4]);
  const sv = leer_('servicios', 'select=*&order=mes,orden');
  escribir_('Servicios', ['Mes', 'ID', 'Concepto', 'Monto', 'Alias', 'Pagado', 'Fecha de pago', 'Comprobantes', 'Borrar'],
    sv.map(s => ["'" + s.mes, s.id, s.concepto, +s.monto, s.alias || '', s.pagado ? 'SI' : 'NO', "'" + f_(s.fecha), '', '']), [4]);
  const ing = leer_('ingresos', 'select=*&order=mes');
  const filas = []; ing.forEach(i => (i.items || []).forEach(x => filas.push(["'" + i.mes, x.concepto, +x.monto])));
  escribir_('Ingresos', ['Mes', 'Concepto', 'Monto'], filas, [3]);
  SpreadsheetApp.getActive().toast('Datos actualizados desde la app (' + new Date().toLocaleString('es-AR') + ')', 'Consorcio', 6);
}
