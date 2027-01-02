// Compras en spot a largo plazo, buscando x10. Velas semanales de Binance. Medido en medicion/medir-spot.mjs.
// Compra: cayó 80 % o más desde su máximo y la semana cierra arriba de su promedio de 20 semanas, con bitcoin todavía debajo de su promedio de 50.
// Venta: un tercio en x3, otro en x5 y otro en x10. Lo que quede se vende a los 2 años.
const SpotRegla=(()=>{
  const CAE=.8,EDAD=52,PISO=2e6,ESPERA=52,PLAZO=104,VENTAS=[3,5,10];
  const NO=/^(USDC|BUSD|TUSD|USDP|PAX|USDS|USDSB|FDUSD|DAI|SUSD|UST|USTC|EUR|GBP|AUD|TRY|BRL|RUB|UAH|NGN|AEUR|EURI|XUSD|USD1|USDE|BFUSD|RLUSD|PAXG|XAUT|WBTC|WBETH|BNSOL|BKRW|IDRT|VAI|U)$/,LEV=/(UP|DOWN|BULL|BEAR)$/;
  const sirve=s=>!NO.test(s)&&(!LEV.test(s)||['JUP','SYRUP'].includes(s));
  const media=(c,i,n)=>i+1<n?null:c.slice(i-n+1,i+1).reduce((a,x)=>a+x.c,0)/n;
  /** filas: velas semanales de Binance, la última puede estar abierta. */
  function preparar(filas){
    const c=filas.map(x=>({at:+x[0],h:+x[2],l:+x[3],c:+x[4],q:+x[7]}));let hi=0;
    c.forEach((x,i)=>{hi=Math.max(hi,x.h);x.max=hi;x.dd=1-x.c/hi;x.m20=media(c,i,20);x.m50=media(c,i,50);x.q4=i<3?0:(x.q+c[i-1].q+c[i-2].q+c[i-3].q)/4});return c;
  }
  const btcDebajo=btc=>{const M=new Map(btc.map(x=>[x.at,x]));return at=>{const b=M.get(at);return b?.m50?b.c<b.m50:null}};
  const cruza=(c,i)=>!!c[i].m20&&!!c[i-1]?.m20&&c[i].c>c[i].m20&&c[i-1].c<=c[i-1].m20;
  /** Semanas cerradas en las que había que comprar. Como mucho una por año y por moneda. */
  function senales(c,debajo){
    const L=[];let sigue=EDAD;
    for(let i=EDAD;i<c.length-1;i++)if(i>=sigue&&c[i].q4>=PISO&&c[i].dd>=CAE&&cruza(c,i)&&debajo(c[i].at)===true){L.push(i);sigue=i+ESPERA}
    return L;
  }
  return {CAE,EDAD,PISO,PLAZO,VENTAS,sirve,preparar,btcDebajo,cruza,senales};
})();
if(typeof module!=='undefined')module.exports=SpotRegla;
