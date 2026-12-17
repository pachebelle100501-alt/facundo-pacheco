// Interpretación conservadora: nunca convierte un enlace en posición ni toma
// ROI, último precio, precio de salida o apalancamiento como precio de entrada.
function decimal(s){
  const raw=s?.trim();
  if(!raw || !/^\d+(?:[.,]\d+)*$/.test(raw))return null;
  let n=raw;
  if(raw.includes(',')&&raw.includes('.')){
    const d=raw.lastIndexOf(',')>raw.lastIndexOf('.')?',':'.';
    const matches=raw.match(d===','?/^\d{1,3}(?:\.\d{3})+,\d+$/ : /^\d{1,3}(?:,\d{3})+\.\d+$/);
    if(!matches)return null;
    n=d===','?raw.replaceAll('.','').replace(',','.') : raw.replaceAll(',','');
  }else if(/^[1-9]\d{0,2}[.,]\d{3}$/.test(raw))return null;
  else n=raw.replace(',','.');
  return Number(n)>0 && Number.isFinite(Number(n)) ? Number(n) : null;
}
function values(text, re) {
  return [...text.matchAll(re)].map(x=>decimal(x[1]));
}
export function parsePosition(source){
  const t=String(source??'').normalize('NFKC').replaceAll('\u00a0',' ').slice(0,60000);
  const pairs=[...new Set([...t.matchAll(/\b([A-Z0-9]{1,20})\s*(?:[/-]\s*)?USDT\b/g)].map(x=>x[1]+'USDT'))];
  const sides=[...new Set([...t.matchAll(/\b(LONG|SHORT|LARGO|CORTO)\b/gi)].map(x=>/long|largo/i.test(x[1])?'LONG':'SHORT'))];
  const closed=/\b(?:exit price|close price|precio de (?:salida|cierre)|realized pnl|pnl realizado)\b/i.test(t);
  const fields={
    entry:values(t,/(?:average (?:entry|position) price|entry price|precio (?:medio |promedio )?de entrada|precio promedio de la posición)[\s:]*\$?\s*(\d[\d.,]*)(?![\d.,%])/gi),
    stop:values(t,/(?:stop[ -]loss(?: price)?|precio de stop)[\s:]*\$?\s*(\d[\d.,]*)(?![\d.,%])/gi),
    liquidation:values(t,/(?:liquidation price|precio de liquidación)[\s:]*\$?\s*(\d[\d.,]*)(?![\d.,%])/gi)
  };
  const one=a=>a.length && a.every(n=>n!==null && n===a[0]) ? a[0] : null;
  const result={symbol:pairs.length===1?pairs[0]:null,side:sides.length===1?sides[0]:null,
    entry:one(fields.entry),stop:one(fields.stop),liquidation:one(fields.liquidation),closed};
  return {...result, ready:!closed && Boolean(result.symbol && result.side && result.entry)};
}
