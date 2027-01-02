// Le avisa a la terminal cada compra en semáforo verde nueva, para que la abra sola si Facundo lo prendió ahí.
// La terminal lo pide con una operación especial, «auto:verde», desde que prende el modo. El Worker manda como aviso lo que sale de acá,
// una sola vez por señal. Acá no hay cuentas, tamaños ni claves: solo la señal, que ya es pública en la app.
const VerdeAuto=(()=>{
  const ID='auto:verde',H=36e5,FRESCA=H,ULTIMA='alertas-cripto:saltos:ultima';
  let memoria=null;try{memoria=require('@vercel/functions').getCache()}catch(e){}
  const pide=x=>!!x&&x.id===ID;
  const texto=v=>Number(v).toFixed(12).replace(/\.?0+$/,''); // sin notación científica: la terminal no la acepta
  const lindo=v=>Number(v).toLocaleString('es-AR',{maximumSignificantDigits:6});
  // j: última lectura del radar. Solo las que salieron después de prenderlo, hace menos de 1 hora, y que no tocaron stop ni objetivo.
  function avisos(j,desde,now){
    const VALE=3e5+12*H; // la entrada vale 12 h desde que cierra la vela del salto, igual que en Seguimiento
    return (j&&Array.isArray(j.verdes)?j.verdes:[]).filter(p=>p&&/^[A-Z0-9]{1,20}$/.test(p.s)&&p.g&&p.d!==-1&&p.t>=desde&&p.t<=now&&now-p.t<FRESCA&&!p.tf&&!p.tps&&p.est!=='vencida'
      &&p.stop>0&&p.ent>p.stop&&Array.isArray(p.tp)&&p.tp.length&&p.tp.every(x=>x>p.ent)).map(p=>({
      k:`verde-${p.s}-${p.t}`,t:p.t,title:`${p.s}: compra en verde`,body:`Entrada ${lindo(p.ent)}, stop ${lindo(p.stop)}, objetivos ${p.tp.map(lindo).join(' / ')}.`,
      url:`/#senal=verde&s=${p.s}USDT&d=long&e=${texto(p.ent)}&st=${texto(p.stop)}&tp=${p.tp.map(texto).join(',')}&v=${p.t+VALE}&t=${p.t}`,coin:p.s,priority:true}));
  }
  async function responder(x,now,lee=()=>memoria&&memoria.get(ULTIMA)){
    const desde=Number(x.seg||x.t);if(!(desde>0))return {id:ID,error:'falta desde cuándo'};
    let j=null;try{j=await Promise.race([lee(),new Promise(l=>setTimeout(l,3000,null))])}catch(e){}
    return j?{id:ID,est:'mirando',avisos:avisos(j,desde,now)}:{id:ID,error:'sin lectura del radar'};
  }
  return {ID,pide,avisos,responder};
})();
if(typeof module!=='undefined')module.exports=VerdeAuto;
