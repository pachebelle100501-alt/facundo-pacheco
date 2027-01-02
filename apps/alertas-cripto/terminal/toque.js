
// Abrir con plata real con un solo toque. Al tocar, el enlace a la terminal sale firmado con la llave que comparten las dos apps: sirve una vez y por 1 minuto.
// La firma (HMAC-SHA256) se calcula acá mismo y no con crypto.subtle, que es asíncrono: así el enlace se abre en el mismo toque y el navegador no lo bloquea.
window.Toque=(()=>{
  const K=[],H0=[];for(let n=2;K.length<64;n++){let p=true;for(let i=2;i*i<=n;i++)if(n%i===0){p=false;break}if(p){const f=x=>((x-Math.floor(x))*4294967296)|0;if(H0.length<8)H0.push(f(Math.sqrt(n)));K.push(f(Math.cbrt(n)))}}
  const utf=s=>new TextEncoder().encode(s),gira=(x,n)=>(x>>>n)|(x<<(32-n));
  function sha(b){
    const L=b.length,N=((L+72)>>6)<<6,m=new Uint8Array(N),v=new DataView(m.buffer),h=H0.slice(),w=new Int32Array(64);m.set(b);m[L]=128;v.setUint32(N-8,Math.floor(L/536870912));v.setUint32(N-4,L*8);
    for(let o=0;o<N;o+=64){
      for(let i=0;i<64;i++)w[i]=i<16?v.getInt32(o+i*4):(gira(w[i-2],17)^gira(w[i-2],19)^(w[i-2]>>>10))+w[i-7]+(gira(w[i-15],7)^gira(w[i-15],18)^(w[i-15]>>>3))+w[i-16]|0;
      let [A,B,C,D,E,F,G,I]=h;
      for(let i=0;i<64;i++){const x=I+(gira(E,6)^gira(E,11)^gira(E,25))+((E&F)^(~E&G))+K[i]+w[i]|0,y=(gira(A,2)^gira(A,13)^gira(A,22))+((A&B)^(A&C)^(B&C))|0;I=G;G=F;F=E;E=D+x|0;D=C;C=B;B=A;A=x+y|0}
      [A,B,C,D,E,F,G,I].forEach((x,i)=>{h[i]=h[i]+x|0});
    }
    const r=new Uint8Array(32),q=new DataView(r.buffer);h.forEach((x,i)=>q.setInt32(i*4,x));return r;
  }
  const junta=(a,b)=>{const r=new Uint8Array(a.length+b.length);r.set(a);r.set(b,a.length);return r},hex=b=>[...b].map(x=>x.toString(16).padStart(2,'0')).join('');
  function hmac(k,texto){const a=new Uint8Array(64).fill(54),b=new Uint8Array(64).fill(92);k.forEach((x,i)=>{a[i]^=x;b[i]^=x});return hex(sha(junta(b,sha(junta(a,utf(texto))))))}
  const llave=()=>{try{return JSON.parse(localStorage.getItem('alertasCripto.enlace.v1'))?.llave||null}catch(e){return null}};
  /** El enlace con la hora, un número que no se repite y la firma. */
  function firmar(url,k,ahora=Date.now(),n=hex(crypto.getRandomValues(new Uint8Array(16)))){const [b,q]=url.split('#'),t=`${q}&at=${ahora}&n=${n}`;return `${b}#${t}&f=${hmac(sha(utf('toque:'+k)),t)}`}
  const NOTA='No sale, y queda cargada en la terminal para que la veas, si la señal venció, si el precio ya pasó el TP1 o el stop, si ya tenés algo abierto en esa moneda, si tu MMR está arriba de 20 % o si todos tus stops juntos pasan 20 % de la cuenta.';
  /** El botón de siempre, o el de un solo toque si las dos apps están enlazadas. */
  function boton(html,p){
    if(!llave())return html+'<p class="n">Para abrirla con un solo toque, enlazá las dos apps una vez: en la terminal, abrí Cuenta y tocá «Enlazar con la app de alertas».</p>';
    if(p.mk==='SPOT')return html;
    const revisar=html.replace(/ style="[^"]*"/,' style="display:flex;justify-content:center;align-items:center;min-height:48px;text-decoration:underline"').replace('Operar en Bitget (plata real)','Revisarla antes en la terminal');
    return '<p>Con un toque sale la orden real a Bitget, con estos precios. Arriesga el 1 % de tu cuenta y usa el apalancamiento de la terminal: el tamaño de arriba es solo para calcular.</p>'
      +html.replace(' data-real ',' data-real data-toque ').replace('Operar en Bitget (plata real)','Abrir ahora con plata real').replace(/<p [\s\S]*$/,'')+revisar+`<p class="n">${NOTA}</p>`;
  }
  let ultimo=0;
  document.addEventListener('click',e=>{
    const a=e.target.closest?.('a[data-toque]'),k=a&&llave();if(!k)return;
    if(Date.now()-ultimo<5000){e.preventDefault();e.stopImmediatePropagation();return} // dos toques seguidos son uno solo
    ultimo=Date.now();const antes=a.href;a.href=firmar(antes,k);setTimeout(()=>{a.href=antes},0);
  },true);
  const de=window.TerminalReal.boton;window.TerminalReal.boton=p=>boton(de(p),p);
  return {firmar};
})();
