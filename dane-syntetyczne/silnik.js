/* Dane syntetyczne – silnik: wczytywanie, rozpoznawanie kolumn, maskowanie, synteza, metryki.
   Wszystko liczone lokalnie w przeglądarce. */
(function(){
"use strict";

/* ---------- losowosc ---------- */
function mulberry32(a){ return function(){ a|=0; a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
function nowySeed(){ try{ const a=new Uint32Array(1); crypto.getRandomValues(a); return a[0]; }catch(e){ return (Math.random()*4294967296)>>>0; } }
let R=mulberry32(nowySeed());
const rnd=()=>R();
const ri=(a,b)=>a+Math.floor(rnd()*(b-a+1));
const pick=a=>a[Math.floor(rnd()*a.length)];
function gauss(){ let u=0,v=0; while(u===0)u=rnd(); while(v===0)v=rnd(); return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v); }
function pickW(items,w){ let s=0; for(const x of w) s+=x; let r=rnd()*s; for(let i=0;i<items.length;i++){ r-=w[i]; if(r<=0) return items[i]; } return items[items.length-1]; }
function shuffle(a){ for(let i=a.length-1;i>0;i--){ const j=Math.floor(rnd()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }

/* ---------- rozklad normalny ---------- */
function probit(p){
  if(p<=0) return -8; if(p>=1) return 8;
  const a=[-39.69683028665376,220.9460984245205,-275.9285104469687,138.357751867269,-30.66479806614716,2.506628277459239];
  const b=[-54.47609879822406,161.5858368580409,-155.6989798598866,66.80131188771972,-13.28068155288572];
  const c=[-0.007784894002430293,-0.3223964580411365,-2.400758277161838,-2.549732539343734,4.374664141464968,2.938163982698783];
  const d=[0.007784695709041462,0.3224671290700398,2.445134137142996,3.754408661907416];
  const pl=0.02425; let q,r;
  if(p<pl){ q=Math.sqrt(-2*Math.log(p)); return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  if(p>1-pl){ q=Math.sqrt(-2*Math.log(1-p)); return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  q=p-0.5; r=q*q; return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q/(((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);
}
function Phi(x){ const t=1/(1+0.2316419*Math.abs(x)); const d=0.3989423*Math.exp(-x*x/2); const p=d*t*(0.3193815+t*(-0.3565638+t*(1.781478+t*(-1.821256+t*1.330274)))); return x>0?1-p:p; }

/* ---------- tekst pomocniczy ---------- */
const bezOgonkow=s=>s.normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/ł/g,"l").replace(/Ł/g,"L");
const lc=s=>bezOgonkow(String(s).toLowerCase());

/* ---------- CSV ---------- */
function wykryjSeparator(tekst){
  const linie=tekst.split(/\r?\n/).slice(0,20).filter(l=>l.trim());
  let best=";",bs=-1;
  for(const sep of ["\t",";",",","|"]){
    const n=linie.map(l=>l.split(sep).length); const m=n[0];
    if(m<2) continue;
    const zgodne=n.filter(x=>x===m).length/n.length;
    const s=zgodne*10+Math.min(m,60)/60;
    if(s>bs){ bs=s; best=sep; }
  }
  return best;
}
function parsujCSV(tekst,sep){
  sep=sep||wykryjSeparator(tekst);
  const wiersze=[]; let w=[],pole="",cyt=false;
  for(let i=0;i<tekst.length;i++){
    const ch=tekst[i];
    if(cyt){
      if(ch==='"'){ if(tekst[i+1]==='"'){ pole+='"'; i++; } else cyt=false; }
      else pole+=ch;
    } else {
      if(ch==='"' && pole==="") cyt=true;
      else if(ch===sep){ w.push(pole); pole=""; }
      else if(ch==="\n"||ch==="\r"){ if(ch==="\r"&&tekst[i+1]==="\n") i++; w.push(pole); pole=""; if(w.length>1||w[0]!=="") wiersze.push(w); w=[]; }
      else pole+=ch;
    }
  }
  w.push(pole); if(w.length>1||w[0]!=="") wiersze.push(w);
  return {sep,wiersze};
}
/* ---------- liczby ---------- */
function parsujLiczbe(s){
  if(s==null) return NaN; s=String(s).trim();
  if(!s) return NaN;
  s=s.replace(/−/g,"-").replace(/\s*(zł|pln|zl|%)$/i,"").replace(/[\s ]/g,"");
  if(/^\(.*\)$/.test(s)) s="-"+s.slice(1,-1);
  if(!/^[-+]?[\d.,]+$/.test(s)) return NaN;
  const pk=s.lastIndexOf(","), pd=s.lastIndexOf(".");
  if(pk>=0&&pd>=0){ if(pk>pd) s=s.replace(/\./g,"").replace(",","."); else s=s.replace(/,/g,""); }
  else if(pk>=0){ if((s.match(/,/g)||[]).length>1) s=s.replace(/,/g,""); else s=s.replace(",","."); }
  else if((s.match(/\./g)||[]).length>1) s=s.replace(/\./g,"");
  const v=Number(s); return isFinite(v)?v:NaN;
}
function stylLiczby(s){
  s=String(s).trim();
  const suf=(s.match(/\s*(zł|PLN|zl)$/i)||[""])[0];
  const core=s.slice(0,s.length-suf.length).trim();
  const pk=core.lastIndexOf(","), pd=core.lastIndexOf(".");
  let dec="", decs=0, thou="";
  const di=Math.max(pk,pd);
  if(di>=0){ const po=core.slice(di+1); if(po.length<=2||(pk>=0&&pd>=0)||(pk>=0&&!/\./.test(core))){ dec=core[di]; decs=po.length; } }
  if(/\d[\s ]\d{3}/.test(core)) thou=" "; else if(dec===","&&/\d\.\d{3}/.test(core)) thou="."; else if(dec==="."&&/\d,\d{3}/.test(core)) thou=",";
  return {dec,decs,thou,suf};
}
function formatujLiczbe(v,st){
  if(!isFinite(v)) return "";
  const decs=st.decs||0; let s=Math.abs(v).toFixed(decs);
  let [ip,fp]=s.split(".");
  if(st.thou) ip=ip.replace(/\B(?=(\d{3})+(?!\d))/g,st.thou);
  let out=(v<0?"-":"")+ip+(decs?(st.dec||",")+fp:"");
  return out+(st.suf||"");
}

/* ---------- daty ---------- */
const WZORY_DAT=[
  {k:"RRRR-MM-DD",re:/^(\d{4})-(\d{1,2})-(\d{1,2})$/,o:[1,2,3]},
  {k:"DD.MM.RRRR",re:/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/,o:[3,2,1]},
  {k:"DD/MM/RRRR",re:/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/,o:[3,2,1]},
  {k:"DD-MM-RRRR",re:/^(\d{1,2})-(\d{1,2})-(\d{4})$/,o:[3,2,1]},
  {k:"RRRR.MM.DD",re:/^(\d{4})\.(\d{1,2})\.(\d{1,2})$/,o:[1,2,3]},
  {k:"RRRR/MM/DD",re:/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/,o:[1,2,3]},
];
function parsujDate(s){
  if(s==null) return null; s=String(s).trim().replace(/[ T]\d{1,2}:\d{2}(:\d{2})?$/,"");
  for(const w of WZORY_DAT){
    const m=s.match(w.re); if(!m) continue;
    const y=+m[w.o[0]], mo=+m[w.o[1]], d=+m[w.o[2]];
    if(mo<1||mo>12||d<1||d>31||y<1900||y>2100) return null;
    const t=Date.UTC(y,mo-1,d); const dt=new Date(t);
    if(dt.getUTCDate()!==d) return null;
    const pad=/(^|\D)0\d/.test(s);
    return {dzien:Math.round(t/864e5),fmt:w.k,pad};
  }
  return null;
}
function formatujDate(dzien,fmt,pad){
  const dt=new Date(dzien*864e5); const y=dt.getUTCFullYear(), m=dt.getUTCMonth()+1, d=dt.getUTCDate();
  const p=v=>pad?String(v).padStart(2,"0"):String(v);
  switch(fmt){
    case "RRRR-MM-DD": return `${y}-${p(m)}-${p(d)}`;
    case "DD.MM.RRRR": return `${p(d)}.${p(m)}.${y}`;
    case "DD/MM/RRRR": return `${p(d)}/${p(m)}/${y}`;
    case "DD-MM-RRRR": return `${p(d)}-${p(m)}-${y}`;
    case "RRRR.MM.DD": return `${y}.${p(m)}.${p(d)}`;
    case "RRRR/MM/DD": return `${y}/${p(m)}/${p(d)}`;
  }
  return `${y}-${p(m)}-${p(d)}`;
}

/* ---------- NIP, e-mail, telefon ---------- */
const WAGI_NIP=[6,5,7,2,3,4,5,6,7];
function nipCyfry(s){ const t=String(s).trim().replace(/^PL\s*/i,""); if(!/^[\d\s-]+$/.test(t)) return null; const d=t.replace(/\D/g,""); return d.length===10?d:null; }
function nipPoprawny(d){ if(!d||d.length!==10) return false; const s=WAGI_NIP.reduce((a,w,i)=>a+w*+d[i],0)%11; return s===+d[9]; }
function nipStyl(s){
  s=String(s).trim(); const pl=/^PL/i.test(s); const t=s.replace(/^PL\s*/i,"");
  if(/^\d{3}-\d{3}-\d{2}-\d{2}$/.test(t)) return (pl?"PL ":"")+"3-3-2-2";
  if(/^\d{3}-\d{2}-\d{2}-\d{3}$/.test(t)) return (pl?"PL ":"")+"3-2-2-3";
  if(/^\d{3} \d{3} \d{2} \d{2}$/.test(t)) return (pl?"PL ":"")+"spacje";
  return (pl?"PL ":"")+"ciągły";
}
function nipFormat(d,styl){
  const pl=styl.startsWith("PL "); const k=styl.replace("PL ","");
  let s=d;
  if(k==="3-3-2-2") s=`${d.slice(0,3)}-${d.slice(3,6)}-${d.slice(6,8)}-${d.slice(8)}`;
  else if(k==="3-2-2-3") s=`${d.slice(0,3)}-${d.slice(3,5)}-${d.slice(5,7)}-${d.slice(7)}`;
  else if(k==="spacje") s=`${d.slice(0,3)} ${d.slice(3,6)} ${d.slice(6,8)} ${d.slice(8)}`;
  return (pl?"PL":"")+s;
}
function nowyNip(poprawny){
  for(;;){ const c=[ri(1,9)]; for(let i=1;i<9;i++) c.push(ri(0,9)); const s=WAGI_NIP.reduce((a,w,i)=>a+w*c[i],0)%11; if(s===10) continue;
    if(poprawny) return c.join("")+s; return c.join("")+((s+ri(1,9))%10); }
}
const jestEmail=s=>/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(String(s).trim());
const jestTel=s=>{ const t=String(s).trim(); if(!/^\+?[\d\s()-]{9,17}$/.test(t)) return false; const d=t.replace(/\D/g,""); return d.length===9||(d.length===11&&d.startsWith("48")); };

/* ---------- fikcyjne nazwy ---------- */
const SYL1=["Bud","Mar","Pol","Tech","Trans","Euro","Dom","Agro","Meb","Stal","Ener","Auto","Prim","Kom","Nova","Vist","Delt","Omeg","Rex","Spec","Pro","Tor","Mak","Sil","Gran","Las","Rol","Elek","Wik","Kar","Lum","Fer","Ner","Sol","Vit"];
const SYL2=["ma","ex","pol","tom","bud","kor","lit","san","met","ar","ix","on","tex","plast","drew","gaz","med","log","net","soft"];
const IM_K=["Anna","Katarzyna","Joanna","Magdalena","Ewa","Agnieszka","Barbara","Monika","Natalia","Zofia"], IM_M=["Piotr","Marek","Tomasz","Krzysztof","Paweł","Michał","Jakub","Adam","Łukasz","Grzegorz"];
const NAZW=[["Kowalczyk"],["Wójcik"],["Kamiński","Kamińska"],["Zieliński","Zielińska"],["Szymański","Szymańska"],["Woźniak"],["Dąbrowski","Dąbrowska"],["Kozłowski","Kozłowska"],["Jankowski","Jankowska"],["Mazurek"],["Krawczyk"],["Piotrowski","Piotrowska"],["Grabowski","Grabowska"],["Pawlak"],["Michalski","Michalska"],["Król"],["Wieczorek"],["Jabłoński","Jabłońska"],["Wróbel"],["Nowakowski","Nowakowska"]];
const ULICE=["Polna","Leśna","Słoneczna","Krótka","Szkolna","Ogrodowa","Lipowa","Łąkowa","Kwiatowa","Brzozowa","Przemysłowa","Fabryczna"];
const FRAZY=["Dostawa po wcześniejszym kontakcie","Faktura do korekty","Odbiór własny","Termin uzgodniony telefonicznie","Zamówienie częściowe","Dostawa na plac budowy","Proszę o potwierdzenie","Towar z magazynu B","Rabat zgodnie z umową","Pilne"];
function nowaFirma(uzyte){ for(let i=0;i<200;i++){ const r=pick(SYL1)+pick(SYL2); if(!uzyte.has(r.toLowerCase())){ uzyte.add(r.toLowerCase()); return r; } } const r=pick(SYL1)+pick(SYL2)+ri(2,99); uzyte.add(r.toLowerCase()); return r; }
/* rdzenie prawdziwych nazw, zeby fikcyjna nazwa przypadkiem nie byla prawdziwa */
function rdzenie(wartosci,uzyte){ for(const v of wartosci){ if(!v) continue; const s=String(v).replace(RE_FORMA,"").replace(RE_PREFIKS,"").trim().toLowerCase(); if(s) uzyte.add(s); } }
function losOsoba(){ const k=rnd()<0.5; const nz=pick(NAZW); return pick(k?IM_K:IM_M)+" "+(k&&nz[1]?nz[1]:nz[0]); }
function nowaOsoba(uzyte){ for(let i=0;i<300;i++){ const n=losOsoba(); if(!uzyte.has(n)){ uzyte.add(n); return n; } } return losOsoba()+" "+ri(2,9); }

const RE_FORMA=/\s*(sp\.?\s*z\s*o\.?\s*o\.?(\s*sp\.?\s*k\.?)?|spzoo|sp\.?\s*z\s*oo|s\.?\s*a\.?|sp\.?\s*j\.?|s\.?\s*c\.?|sp\.?\s*k\.?|sp\.?\s*p\.?)\s*$/i;
const RE_PREFIKS=/^\s*(p\.?\s*h\.?\s*u\.?|f\.?\s*h\.?\s*u\.?|p\.?\s*p\.?\s*h\.?\s*u\.?|hurtownia|firma|przedsiębiorstwo|zakład)\s+/i;
function kluczNazwy(s){ s=String(s); s=s.replace(RE_FORMA,"").replace(RE_PREFIKS,""); return lc(s).replace(/[^a-z0-9]/g,""); }
function lev(a,b,max){
  if(Math.abs(a.length-b.length)>max) return max+1;
  let prev=new Array(b.length+1); for(let j=0;j<=b.length;j++) prev[j]=j;
  for(let i=1;i<=a.length;i++){ const cur=[i]; let mn=i;
    for(let j=1;j<=b.length;j++){ cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1)); if(cur[j]<mn) mn=cur[j]; }
    if(mn>max) return max+1; prev=cur; }
  return prev[b.length];
}
/* grupowanie wariantow nazw (literowki): klucz -> klucz kanoniczny */
function grupujKlucze(licznik){
  const klucze=[...licznik.keys()].sort((a,b)=>licznik.get(b)-licznik.get(a));
  const kan=new Map(), kosze=new Map();
  for(const k of klucze){
    const b=k.slice(0,1); const kosz=kosze.get(b)||[]; let hit=null;
    if(k.length>=6) for(const c of kosz){ if(lev(k,c,k.length>=10?2:1)<= (k.length>=10?2:1)){ hit=c; break; } }
    if(hit) kan.set(k,hit); else { kan.set(k,k); kosz.push(k); kosze.set(b,kosz); }
  }
  return kan;
}
function literowka(s){ const i=ri(1,Math.max(1,s.length-2)); return s.slice(0,i)+s[i+1]+s[i]+s.slice(i+2); }
function stylNazwy(orig,baza){
  orig=String(orig);
  const forma=(orig.match(RE_FORMA)||[""])[0];
  const pref=(orig.match(RE_PREFIKS)||[""])[0];
  let s=pref+baza+forma;
  const litery=orig.replace(/[^A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż]/g,"");
  if(litery&&litery===litery.toUpperCase()) s=s.toUpperCase();
  else if(litery&&litery===litery.toLowerCase()) s=s.toLowerCase();
  return s;
}

/* ---------- rozpoznawanie kolumn ---------- */
const PODP={
  firma:/kontrahent|klient|odbiorc|dostawc|nabywc|firma|nazwa|kupujac|sprzedawc/,
  osoba:/handlowiec|opiekun|osoba|pracownik|imie|nazwisk|kierowc|przedstawiciel|wystawil|kontakt|zatwierdzil/,
  kwota:/kwot|cena|wartosc|netto|brutto|vat|marz|koszt|przych|obrot|saldo|zaleg|naleznosc|suma|oplat|rabat|prowizj|pensj|wynagr/,
  tekst:/uwag|opis|komentarz|notat|tresc|wiadomosc/,
  id:/^nr|numer|^id|_id$| id$|faktur|dokument|symbol|^lp$|indeks/,
  adres:/adres|ulica|ul\.|kod poczt/,
};
const TYPY={
  nip:"NIP", email:"E-mail", tel:"Telefon", data:"Data", liczba:"Liczba", kwota:"Kwota", id:"Identyfikator",
  firma:"Nazwa firmy", osoba:"Osoba", adres:"Adres", tekst:"Tekst opisowy", kat:"Kategoria",
};
const WRAZLIWE=new Set(["nip","email","tel","firma","osoba","adres","tekst","kwota"]);
function rozpoznajKolumny(kol,wiersze){
  const n=wiersze.length;
  return kol.map((nazwa,ci)=>{
    const h=lc(nazwa);
    const wart=[]; let puste=0;
    for(let i=0;i<n;i++){ const v=wiersze[i][ci]; if(v==null||String(v).trim()===""){ puste++; continue; } if(wart.length<800) wart.push(String(v)); }
    const m=wart.length||1;
    const udzial=f=>wart.filter(f).length/m;
    const rozne=new Set(); for(let i=0;i<n&&rozne.size<=n;i++){ const v=wiersze[i][ci]; if(v!=null&&String(v).trim()!=="") rozne.add(String(v).trim()); }
    const nPel=n-puste, distinct=rozne.size, ratio=nPel?distinct/nPel:0;
    const avgLen=wart.reduce((a,v)=>a+v.length,0)/m;
    let typ="kat";
    if(!wart.length) typ="tekst";
    else if(udzial(v=>nipCyfry(v)!==null)>0.8) typ="nip";
    else if(udzial(jestEmail)>0.8) typ="email";
    else if(udzial(v=>parsujDate(v)!==null)>0.8) typ="data";
    else if(udzial(jestTel)>0.8 && !PODP.kwota.test(h)) typ="tel";
    else if(udzial(v=>!isNaN(parsujLiczbe(v)))>0.85){
      if(PODP.id.test(h) && ratio>0.9) typ="id";
      else typ=PODP.kwota.test(h)?"kwota":"liczba";
      if(typ==="liczba"){ const vals=wart.map(parsujLiczbe).filter(isFinite); const dec=vals.some(v=>Math.abs(v-Math.round(v))>1e-9); if(dec && Math.max(...vals.map(Math.abs))>50) typ="kwota"; }
    }
    else if(PODP.tekst.test(h)||(avgLen>28&&ratio>0.5)) typ="tekst";
    else if(PODP.id.test(h)||(ratio>0.92&&/\d/.test(wart.join("")))) typ="id";
    else if(PODP.osoba.test(h)) typ="osoba";
    else if(PODP.adres.test(h)) typ="adres";
    else if(PODP.firma.test(h)||(ratio>0.05&&distinct>40)) typ="firma";
    return {nazwa,ci,typ,puste,nPel,distinct,wrazliwa:WRAZLIWE.has(typ),metoda:domyslnaMetoda(typ),param:domyslnyParam(typ)};
  });
}
function domyslnaMetoda(typ){
  return {nip:"fikcyjne",email:"fikcyjne",tel:"fikcyjne",firma:"fikcyjne",osoba:"fikcyjne",adres:"fikcyjne",
          tekst:"wyczysc",data:"przesun",kwota:"szum",liczba:"szum",id:"przenumeruj",kat:"zostaw"}[typ]||"zostaw";
}
function domyslnyParam(typ){ return typ==="data"?10: typ==="kwota"?15: typ==="liczba"?10: 0; }
function metodyDlaTypu(typ){
  const M={zostaw:"Zostaw bez zmian",fikcyjne:"Zamień na fikcyjne",szum:"Szum w każdym wierszu",przesun:"Przesuń daty (osobno w każdym wierszu)",
           przenumeruj:"Nadaj nowe numery",wyczysc:"Wyczyść treść",fraza:"Zamień na neutralne zdania",usun:"Usuń kolumnę"};
  const dla={nip:["fikcyjne","zostaw","usun"],email:["fikcyjne","zostaw","usun"],tel:["fikcyjne","zostaw","usun"],firma:["fikcyjne","zostaw","usun"],
    osoba:["fikcyjne","zostaw","usun"],adres:["fikcyjne","zostaw","usun"],tekst:["wyczysc","fraza","zostaw","usun"],data:["przesun","zostaw","usun"],
    kwota:["szum","zostaw","usun"],liczba:["szum","zostaw","usun"],id:["przenumeruj","zostaw","usun"],kat:["zostaw","fikcyjne","usun"]}[typ]||["zostaw","usun"];
  return dla.map(k=>({k,n:M[k]}));
}

/* ---------- profil danych (parsowanie wartosci) ---------- */
function profil(kol,wiersze,spec){
  const n=wiersze.length;
  const P=spec.map(c=>{
    const ci=c.ci; const o={...c};
    if(c.typ==="kwota"||c.typ==="liczba"){
      o.v=new Float64Array(n).fill(NaN); o.styl=[]; const st=new Map();
      o.nieczyt=0;
      for(let i=0;i<n;i++){ const s=wiersze[i][ci]; const v=parsujLiczbe(s); o.v[i]=v; if(!isFinite(v)&&s!=null&&String(s).trim()!=="") o.nieczyt++; if(isFinite(v)){ const y=stylLiczby(s); const k=JSON.stringify(y); st.set(k,(st.get(k)||0)+1); o.styl[i]=y; } }
      o.style=[...st.entries()].map(([k,c])=>[JSON.parse(k),c]);
      const vals=[...o.v].filter(isFinite); o.calk=vals.every(v=>Math.abs(v-Math.round(v))<1e-9);
      let mn=Infinity; for(const v of vals) if(v<mn) mn=v; o.min=vals.length?mn:0;
    } else if(c.typ==="data"){
      o.v=new Float64Array(n).fill(NaN); o.fmt=[]; const st=new Map();
      o.nieczyt=0;
      for(let i=0;i<n;i++){ const p=parsujDate(wiersze[i][ci]); if(!p&&wiersze[i][ci]!=null&&String(wiersze[i][ci]).trim()!=="") o.nieczyt++; if(p){ o.v[i]=p.dzien; o.fmt[i]=p; const k=p.fmt+"|"+(p.pad?1:0); st.set(k,(st.get(k)||0)+1); } }
      o.formaty=[...st.entries()].map(([k,c])=>{ const [f,p]=k.split("|"); return [{fmt:f,pad:p==="1"},c]; });
    } else if(c.typ==="nip"){
      const st=new Map(); let zle=0,pel=0;
      for(let i=0;i<n;i++){ const s=wiersze[i][ci]; if(!s||!String(s).trim()) continue; pel++; const d=nipCyfry(s); if(!nipPoprawny(d)) zle++; const y=nipStyl(s); st.set(y,(st.get(y)||0)+1); }
      o.style=[...st.entries()]; o.zleUdzial=pel?zle/pel:0;
    }
    return o;
  });
  return P;
}

/* ---------- zaleznosci miedzy kolumnami ---------- */
function wykryjZaleznosci(P,n){
  const num=P.filter(c=>c.v&&(c.typ==="kwota"||c.typ==="liczba"));
  const probka=[]; const krok=Math.max(1,Math.floor(n/1500)); for(let i=0;i<n&&probka.length<1500;i+=krok) probka.push(i);
  const zgodne=(f)=>{ let ok=0,tot=0; for(const i of probka){ const r=f(i); if(r===null) continue; tot++; if(r) ok++; } return tot>20?ok/tot:0; };
  const bliskie=(a,b)=>Math.abs(a-b)<=Math.max(0.011,Math.abs(b)*0.003);
  const zal=[]; const zrodla=new Map();
  const zalezy=(x,y)=>x===y||(zrodla.get(x)||[]).some(q=>zalezy(q,y));
  const mozna=(c,src)=>!src.some(s=>zalezy(s,c));
  const fit=(a,b,c,op)=>zgodne(i=>{ const x=a.v[i],y=b.v[i],z=c.v[i]; if(!isFinite(x)||!isFinite(y)||!isFinite(z)) return null; return bliskie(op(x,y),z); });
  for(const c of num){
    let z=null;
    for(const [typ,op] of [["iloczyn",(x,y)=>x*y],["suma",(x,y)=>x+y]]){
      for(let ia=0;ia<num.length&&!z;ia++) for(let ib=ia+1;ib<num.length&&!z;ib++){ const a=num[ia],b=num[ib];
        if(a===c||b===c||!mozna(c.ci,[a.ci,b.ci])) continue;
        if(fit(a,b,c,op)>0.9) z={typ,cel:c.ci,a:a.ci,b:b.ci}; }
      if(z) break;
    }
    if(!z) for(const a of num){ if(a===c||!mozna(c.ci,[a.ci])) continue;
      const r=[]; for(const i of probka){ const x=a.v[i],v=c.v[i]; if(isFinite(x)&&isFinite(v)&&Math.abs(x)>1e-9) r.push(v/x); }
      if(r.length<20) continue; r.sort((p,q)=>p-q); const med=r[r.length>>1];
      const ok=r.filter(v=>Math.abs(v-med)<=Math.abs(med)*0.002+1e-9).length/r.length;
      if(ok>0.9&&Math.abs(med-1)>1e-6&&Math.abs(med)>1e-9){ z={typ:"iloraz",cel:c.ci,a:a.ci,k:med}; break; } }
    if(z){ zal.push(z); zrodla.set(c.ci,z.b!==undefined?[z.a,z.b]:[z.a]); }
  }
  /* kolejnosc liczenia: najpierw zrodla, potem kolumny z nich wyliczane */
  const czyste=[], byl=new Set();
  const odwiedz=z=>{ if(byl.has(z.cel)) return; byl.add(z.cel); for(const s of zrodla.get(z.cel)){ const q=zal.find(x=>x.cel===s); if(q) odwiedz(q); } czyste.push(z); };
  zal.forEach(odwiedz);
  const pochodneCzyste=new Set(czyste.map(z=>z.cel));
  /* daty pochodne: d2 = d1 + kilka stalych odstepow */
  const daty=P.filter(c=>c.typ==="data");
  const zalD=[];
  for(const d2 of daty){ for(const d1 of daty){ if(d1===d2||zalD.some(z=>z.cel===d2.ci||z.cel===d1.ci)) continue;
    const roz=new Map(); let tot=0;
    for(const i of probka){ const x=d1.v[i],y=d2.v[i]; if(!isFinite(x)||!isFinite(y)) continue; tot++; const r=y-x; roz.set(r,(roz.get(r)||0)+1); }
    if(tot<20) continue; const top=[...roz.entries()].sort((p,q)=>q[1]-p[1]).slice(0,6); const pokr=top.reduce((s,e)=>s+e[1],0)/tot;
    if(pokr>0.9 && top.every(e=>e[0]>=0)) zalD.push({typ:"data",cel:d2.ci,a:d1.ci,rozklad:top}); } }
  return {num:czyste,daty:zalD,pochodne:new Set([...pochodneCzyste,...zalD.map(z=>z.cel)])};
}

/* ---------- funkcje pomocnicze statystyki ---------- */
function kwantyl(sorted,p){ if(!sorted.length) return NaN; const x=(sorted.length-1)*p; const i=Math.floor(x), f=x-i; return i+1<sorted.length?sorted[i]+(sorted[i+1]-sorted[i])*f:sorted[i]; }
function srednia(a){ let s=0,n=0; for(const v of a) if(isFinite(v)){ s+=v; n++; } return n?s/n:NaN; }
function odch(a){ const m=srednia(a); let s=0,n=0; for(const v of a) if(isFinite(v)){ s+=(v-m)**2; n++; } return n>1?Math.sqrt(s/(n-1)):0; }
function posortowane(a){ return [...a].filter(isFinite).sort((p,q)=>p-q); }
function ks(a,b){ const A=posortowane(a),B=posortowane(b); if(!A.length||!B.length) return 1; let i=0,j=0,d=0;
  while(i<A.length&&j<B.length){ const x=Math.min(A[i],B[j]); while(i<A.length&&A[i]<=x) i++; while(j<B.length&&B[j]<=x) j++; d=Math.max(d,Math.abs(i/A.length-j/B.length)); } return d; }
function czestosci(arr){ const m=new Map(); let n=0; for(const v of arr){ if(v==null||v==="") continue; m.set(v,(m.get(v)||0)+1); n++; } return {m,n}; }
function tvd(a,b){ const A=czestosci(a),B=czestosci(b); if(!A.n||!B.n) return 1; const k=new Set([...A.m.keys(),...B.m.keys()]); let s=0; for(const x of k) s+=Math.abs((A.m.get(x)||0)/A.n-(B.m.get(x)||0)/B.n); return s/2; }
function wynikiNormalne(v){
  const n=v.length; const idx=[]; for(let i=0;i<n;i++) if(isFinite(v[i])) idx.push(i);
  idx.sort((p,q)=>v[p]-v[q]); const z=new Float64Array(n).fill(0); const m=idx.length;
  let i=0; while(i<m){ let j=i; while(j+1<m&&v[idx[j+1]]===v[idx[i]]) j++; const r=(i+j)/2; const zz=probit((r+0.5)/m); for(let k=i;k<=j;k++) z[idx[k]]=zz; i=j+1; }
  return z;
}
function korelacja(x,y){ const n=x.length; let mx=0,my=0; for(let i=0;i<n;i++){ mx+=x[i]; my+=y[i]; } mx/=n; my/=n;
  let sxy=0,sx=0,sy=0; for(let i=0;i<n;i++){ const a=x[i]-mx,b=y[i]-my; sxy+=a*b; sx+=a*a; sy+=b*b; } return sx&&sy?sxy/Math.sqrt(sx*sy):0; }
function cholesky(A){
  const n=A.length;
  for(let lam=0;lam<=1;lam+=0.1){
    const M=A.map((r,i)=>r.map((v,j)=>i===j?1:v*(1-lam)));
    const L=M.map(()=>new Array(n).fill(0)); let ok=true;
    for(let i=0;i<n&&ok;i++) for(let j=0;j<=i;j++){ let s=M[i][j]; for(let k=0;k<j;k++) s-=L[i][k]*L[j][k];
      if(i===j){ if(s<=1e-9){ ok=false; break; } L[i][j]=Math.sqrt(s); } else L[i][j]=s/L[j][j]; }
    if(ok) return L;
  }
  return A.map((r,i)=>r.map((_,j)=>i===j?1:0));
}
function kwantylEmp(sorted,u){ const n=sorted.length; if(!n) return NaN; const x=Math.min(n-1,Math.max(0,u*n-0.5)); const i=Math.floor(x), f=x-i; return i+1<n?sorted[i]+(sorted[i+1]-sorted[i])*f:sorted[i]; }

/* ---------- glowne przetwarzanie ---------- */
function przetworz(kol,wiersze,spec,opc){
  R=mulberry32(nowySeed());
  const n=wiersze.length;
  const P=profil(kol,wiersze,spec);
  const ostrz=[];
  for(const c of P){ if(c.nieczyt&&c.metoda!=="usun"&&c.metoda!=="zostaw"){ const jak=c.typ==="data"?"jako daty":"jako liczby";
    ostrz.push(`Kolumna „${c.nazwa}”: ${c.nieczyt} ${c.nieczyt===1?"wartość nie daje":"wartości nie dają"} się odczytać ${jak}. ${opc.tryb==="maskowanie"?"Te pola wyczyszczono, żeby nie zostały bez zmian.":"Nie wpływają na wynik."} Sprawdź, czy typ kolumny jest dobry.`); } }
  const Z=wykryjZaleznosci(P,n);
  const aktywne=P.filter(c=>c.metoda!=="usun");
  const wynik=opc.tryb==="synteza"?synteza(kol,wiersze,P,Z,opc):maskowanie(kol,wiersze,P,Z,opc);
  const kolOut=aktywne.map(c=>c.nazwa);
  const wierszeOut=wynik.map(r=>aktywne.map(c=>r[c.ci]));
  return {kol:kolOut,wiersze:wierszeOut,P,Z,aktywne,ciMap:aktywne.map(c=>c.ci),ostrzezenia:ostrz};
}

/* wspolne slowniki zamian (spojne w calym pliku) */
function slowniki(wiersze,P){
  const S={};
  const uzyteF=new Set(), uzyteO=new Set();
  for(const c of P){
    if(c.metoda!=="fikcyjne") continue;
    if(c.typ==="firma"){
      const licz=new Map(); for(const r of wiersze){ const v=r[c.ci]; if(!v||!String(v).trim()) continue; const k=kluczNazwy(v); licz.set(k,(licz.get(k)||0)+1); }
      rdzenie(wiersze.map(r=>r[c.ci]),uzyteF);
      const kan=grupujKlucze(licz); const baza=new Map();
      for(const k of new Set(kan.values())) baza.set(k,nowaFirma(uzyteF));
      S[c.ci]=v=>{ if(!v||!String(v).trim()) return v; const k=kluczNazwy(v); const kk=kan.get(k)||k; let b=baza.get(kk); if(!b){ b=nowaFirma(uzyteF); baza.set(kk,b); }
        if(kk!==k) b=literowka(b); return stylNazwy(v,b); };
    } else if(c.typ==="osoba"){
      const mapa=new Map(); S[c.ci]=v=>{ if(!v||!String(v).trim()) return v; const k=lc(v).replace(/[^a-z]/g,""); if(!mapa.has(k)) mapa.set(k,nowaOsoba(uzyteO)); return stylNazwy(v,mapa.get(k)); };
    } else if(c.typ==="nip"){
      const mapa=new Map(); S[c.ci]=v=>{ if(!v||!String(v).trim()) return v; const d=nipCyfry(v); const k=d||String(v);
        if(!mapa.has(k)) mapa.set(k,nowyNip(nipPoprawny(d))); return nipFormat(mapa.get(k),nipStyl(v)); };
    } else if(c.typ==="email"){
      const mapa=new Map(); S[c.ci]=v=>{ if(!v||!String(v).trim()) return v; const k=lc(v); if(!mapa.has(k)){ const loc=pick(["biuro","kontakt","zamowienia","faktury","handel"]); mapa.set(k,`${loc}${mapa.size+1}@firma${ri(10,999)}.example`); } return mapa.get(k); };
    } else if(c.typ==="tel"){
      const mapa=new Map(); S[c.ci]=v=>{ if(!v||!String(v).trim()) return v; const dg=String(v).replace(/\D/g,""); const k=dg.length>=7?dg:"t:"+lc(v); if(!mapa.has(k)&&dg.length<7) mapa.set(k,`${pick(["5","6","7","8"])}${ri(10,99)} ${ri(100,999)} ${ri(100,999)}`); if(!mapa.has(k)){ let first=true; mapa.set(k,String(v).replace(/\d/g,ch=>{ if(first&&ch!=="0"){ first=false; return ch; } return String(ri(0,9)); })); } return mapa.get(k); };
    } else if(c.typ==="adres"){
      const mapa=new Map(); S[c.ci]=v=>{ if(!v||!String(v).trim()) return v; const k=lc(v); if(!mapa.has(k)) mapa.set(k,`ul. ${pick(ULICE)} ${ri(1,120)}`); return mapa.get(k); };
    } else if(c.typ==="kat"){
      const mapa=new Map(); S[c.ci]=v=>{ if(!v||!String(v).trim()) return v; if(!mapa.has(v)) mapa.set(v,`Kategoria ${String.fromCharCode(65+mapa.size%26)}${mapa.size>=26?Math.floor(mapa.size/26):""}`); return mapa.get(v); };
    }
  }
  return S;
}
function nowyId(wzor,nr,dzien){ let i=0; const czesci=String(wzor).match(/\d+/g)||[];
  if(!czesci.length) return "ID-"+String(nr).padStart(4,"0");
  const dt=dzien!=null&&isFinite(dzien)?new Date(dzien*864e5):null;
  return String(wzor).replace(/\d+/g,m=>{ const k=i++; if(k===0||czesci.length===1) return String(nr).padStart(m.length,"0");
    if(dt&&/^20\d\d$/.test(m)) return String(dt.getUTCFullYear());
    if(dt&&m.length===2&&+m>=1&&+m<=12) return String(dt.getUTCMonth()+1).padStart(2,"0");
    return m; }); }

function stosujZaleznosci(out,P,Z,stylWiersza){
  const byCi=new Map(P.map(c=>[c.ci,c]));
  for(const z of Z.num){
    const c=byCi.get(z.cel); if(!c||c.metoda==="zostaw"||c.metoda==="usun") continue;
    for(const r of out){
      const a=parsujLiczbe(r[z.a]), b=z.b!==undefined?parsujLiczbe(r[z.b]):NaN;
      const v=z.typ==="iloczyn"?a*b:z.typ==="suma"?a+b:a*z.k;
      if(!isFinite(v)) continue;
      const st={...((stylWiersza&&stylWiersza(r))||stylLiczby(r[z.cel]||"0,00"))};
      if(!st.decs&&!c.calk) st.decs=2; if(!st.dec) st.dec=",";
      r[z.cel]=formatujLiczbe(c.calk?Math.round(v):Math.round(v*100)/100,st);
    }
  }
}
function sampler(items,w){ const cum=[]; let s=0; for(const x of w){ s+=Math.max(0,x); cum.push(s); }
  return ()=>{ const r=rnd()*s; let lo=0,hi=cum.length-1; while(lo<hi){ const m=(lo+hi)>>1; if(cum[m]<r) lo=m+1; else hi=m; } return items[lo]; }; }

function maskowanie(kol,wiersze,P,Z,opc){
  const S=slowniki(wiersze,P);
  let out=wiersze.map(r=>r.slice());
  /* rzadkie kategorie */
  if(opc.rzadkie) for(const c of P) if(c.typ==="kat"&&c.metoda==="zostaw"){ const {m}=czestosci(out.map(r=>r[c.ci])); for(const r of out){ const v=r[c.ci]; if(v&&m.get(v)<opc.progRzadkie) r[c.ci]="Inne"; } }
  /* przycinanie skrajnych */
  const progi={};
  if(opc.skrajne) for(const c of P) if((c.typ==="kwota"||c.typ==="liczba")&&!Z.pochodne.has(c.ci)){ const s=posortowane(c.v); progi[c.ci]=kwantyl(s,0.99); }
  let licznikId=0;
  const przes=new Map();
  for(const r of out){
    for(const c of P){
      const v=r[c.ci]; if(v==null||String(v).trim()==="") continue;
      if(c.metoda==="fikcyjne"&&S[c.ci]) r[c.ci]=S[c.ci](v);
      else if(c.metoda==="szum"){ let x=parsujLiczbe(v); if(!isFinite(x)){ r[c.ci]=""; continue; }
        if(progi[c.ci]!==undefined&&x>progi[c.ci]) x=progi[c.ci]*(1+rnd()*0.05);
        const p=c.param/100; let f=1+Math.max(-p,Math.min(p,gauss()*p/2)); const x0=x; x*=f; if(c.calk){ x=Math.round(x); if(x===x0&&rnd()<0.5) x+=rnd()<0.5?-1:1; if(c.min>=1&&x<1) x=1; if(c.min>=0&&x<0) x=0; }
        const st=stylLiczby(v); r[c.ci]=formatujLiczbe(c.calk?x:Math.round(x*Math.pow(10,st.decs||2))/Math.pow(10,st.decs||2),st); }
      else if(c.metoda==="przesun"&&!Z.pochodne.has(c.ci)){ const p=parsujDate(v); if(!p){ r[c.ci]=""; continue; } const d=ri(-c.param,c.param); przes.set(r,(przes.get(r)||{})); przes.get(r)[c.ci]=d; r[c.ci]=formatujDate(p.dzien+d,p.fmt,p.pad); }
      else if(c.metoda==="przenumeruj") r[c.ci]=nowyId(v,++licznikId);
      else if(c.metoda==="wyczysc") r[c.ci]="";
      else if(c.metoda==="fraza") r[c.ci]=pick(FRAZY);
    }
  }
  /* daty pochodne: przesun tak samo jak date zrodlowa */
  for(const z of Z.daty){ const c=P.find(q=>q.ci===z.cel); if(!c||c.metoda!=="przesun") continue;
    for(const r of out){ const v=r[z.cel]; if(v==null||String(v).trim()==="") continue; const p=parsujDate(v); if(!p){ r[z.cel]=""; continue; }
      let d=(przes.get(r)||{})[z.a]; if(d===undefined) d=ri(-c.param,c.param); r[z.cel]=formatujDate(p.dzien+d,p.fmt,p.pad); } }
  /* kolumny wyliczane: liczone od nowa ze zmienionych zrodel (tam, gdzie zrodla sa wypelnione) */
  stosujZaleznosci(out,P,Z);
  if(opc.ileWierszy){ const usun=Math.round(out.length*0.03); const wy=new Set(); while(wy.size<usun) wy.add(ri(0,out.length-1)); out=out.filter((_,i)=>!wy.has(i)); }
  if(opc.tasuj) shuffle(out);
  return out;
}

function synteza(kol,wiersze,P,Z,opc){
  const n=wiersze.length, N=opc.liczba||n;
  const S=slowniki(wiersze,P);
  const byCi=new Map(P.map(c=>[c.ci,c]));
  const aktyw=P.filter(c=>c.metoda!=="usun");
  const encja=aktyw.find(c=>c.typ==="firma");
  const pusty=v=>v==null||String(v).trim()==="";
  const pustych=new Map(P.map(c=>[c.ci,c.puste/n]));
  const norm=c=>c.typ==="nip"?(v=>nipCyfry(v)||String(v).trim()):c.typ==="tel"?(v=>String(v).replace(/\D/g,"")):c.typ==="email"?(v=>lc(v).trim()):(v=>v);
  const spojnosc=(ka,kb,nf)=>{ const m=new Map(); let ok=0,tot=0;
    for(let i=0;i<n;i++){ const x=ka(i); let y=wiersze[i][kb]; if(!x||pusty(y)) continue; if(nf) y=nf(y); let mm=m.get(x); if(!mm){ mm=new Map(); m.set(x,mm); } mm.set(y,(mm.get(y)||0)+1); }
    for(const mm of m.values()){ let s=0,mx=0; for(const v of mm.values()){ s+=v; if(v>mx) mx=v; } ok+=mx; tot+=s; }
    return {m,tot,ok:tot?ok/tot:0}; };
  /* kolumny stale dla firmy (NIP, telefon, miasto...) */
  const zalEnc=new Set();
  if(encja){
    const klucze=wiersze.map(r=>pusty(r[encja.ci])?"":kluczNazwy(r[encja.ci]));
    for(const c of aktyw){ if(c===encja||!["nip","email","tel","adres","kat","osoba"].includes(c.typ)) continue;
      const s=spojnosc(i=>klucze[i],c.ci,norm(c)); if(s.tot>20&&s.m.size>=5&&s.m.size<s.tot*0.8&&s.ok>0.95) zalEnc.add(c.ci); }
  }
  /* kategorie wynikajace z innych kategorii (np. grupa towarowa z produktu) */
  const katy=aktyw.filter(c=>c.typ==="kat"&&!zalEnc.has(c.ci)).sort((x,y)=>y.distinct-x.distinct);
  const katZal=[], katPoch=new Set();
  for(const b of katy){ for(const a of katy){ if(a===b||a.distinct<=b.distinct) continue;
    const s=spojnosc(i=>pusty(wiersze[i][a.ci])?"":wiersze[i][a.ci],b.ci);
    if(s.tot>20&&s.ok>=0.97){ const cond=new Map(); for(const [x,mm] of s.m) cond.set(x,sampler([...mm.keys()],[...mm.values()]));
      const mg=czestosci(wiersze.map(r=>r[b.ci])); katZal.push({a:a.ci,b:b.ci,cond,marg:sampler([...mg.m.keys()],[...mg.m.values()])}); katPoch.add(b.ci); break; } } }
  /* zmienne kopuly */
  const zm=[];
  for(const c of aktyw){
    if(c===encja||zalEnc.has(c.ci)||Z.pochodne.has(c.ci)||katPoch.has(c.ci)) continue;
    if(c.typ==="kwota"||c.typ==="liczba"||c.typ==="data"){ const s=posortowane(c.v); if(s.length) zm.push({c,rodz:"num",s,z:wynikiNormalne(c.v)}); }
    else if(c.typ==="kat"||c.typ==="osoba"){
      let vals=wiersze.map(r=>r[c.ci]); const {m}=czestosci(vals);
      if(opc.rzadkie) vals=vals.map(v=>!pusty(v)&&m.get(v)<opc.progRzadkie?"Inne":v);
      const cz=czestosci(vals); const kat=[...cz.m.entries()].sort((a,b)=>b[1]-a[1]);
      const gran=[]; let acc=0; for(const [k,cnt] of kat){ gran.push([k,acc/cz.n,(acc+cnt)/cz.n]); acc+=cnt; }
      if(!gran.length) continue;
      const gm=new Map(gran.map(g=>[g[0],g])); const z=new Float64Array(n);
      for(let i=0;i<n;i++){ const g=gm.get(vals[i]); z[i]=g?probit(g[1]+(g[2]-g[1])*(0.1+0.8*rnd())):0; }
      zm.push({c,rodz:"kat",gran,z});
    }
  }
  /* liczby zalezne od kategorii (np. cena od produktu): losowane w obrebie kategorii */
  const katKlucze=[...zm.filter(a=>a.rodz==="kat"&&a.c.typ==="kat").map(a=>a.c.ci),...katZal.map(q=>q.b)];
  for(const a of zm){ if(a.rodz!=="num"||a.c.typ==="data") continue;
    let best=null,bestEta=0.3; const z=a.z, v=a.c.v;
    for(const k of katKlucze){ const g=new Map(); let sum=0,cnt=0,kw=0;
      for(let i=0;i<n;i++){ if(!isFinite(v[i])) continue; const key=wiersze[i][k]; if(pusty(key)) continue; let e=g.get(key); if(!e){ e={s:0,n:0}; g.set(key,e); } e.s+=z[i]; e.n++; sum+=z[i]; kw+=z[i]*z[i]; cnt++; }
      if(cnt<30||g.size<2) continue; const m=sum/cnt; let ssb=0; for(const e of g.values()) ssb+=e.n*(e.s/e.n-m)**2; const sst=kw-cnt*m*m; const eta=sst>0?ssb/sst:0;
      if(eta>bestEta){ bestEta=eta; best=k; } }
    if(best!==null){ const gr=new Map(); for(let i=0;i<n;i++){ if(!isFinite(v[i])) continue; const key=wiersze[i][best]; if(pusty(key)) continue; if(!gr.has(key)) gr.set(key,[]); gr.get(key).push(v[i]); }
      for(const arr of gr.values()) arr.sort((p,q)=>p-q); a.war={ci:best,gr}; } }
  const k=zm.length;
  const C=zm.map((a,i)=>zm.map((b,j)=>i===j?1:korelacja(a.z,b.z)));
  const L=cholesky(C);
  /* firmy syntetyczne */
  let losujEnc=null, udzWar=0;
  if(encja&&encja.nPel>0){
    const licz=new Map(); for(const r of wiersze){ const v=r[encja.ci]; if(pusty(v)) continue; const kk=kluczNazwy(v)||lc(v); licz.set(kk,(licz.get(kk)||0)+1); }
    const kan=grupujKlucze(licz); const grupy=new Map(); for(const [kk,cnt] of licz){ const g=kan.get(kk); grupy.set(g,(grupy.get(g)||0)+cnt); }
    let wariant=0,wsz=0; const najcz=new Map();
    for(const r of wiersze){ const v=r[encja.ci]; if(pusty(v)) continue; const g=kan.get(kluczNazwy(v)); let mm=najcz.get(g); if(!mm){ mm=new Map(); najcz.set(g,mm); } mm.set(v,(mm.get(v)||0)+1); }
    for(const mm of najcz.values()){ let s=0,mx=0; for(const x of mm.values()){ s+=x; if(x>mx) mx=x; } wariant+=s-mx; wsz+=s; }
    udzWar=wsz?wariant/wsz:0;
    const wzory=[...najcz.values()].map(mm=>{ let best=null,bc=-1; for(const [kk,c] of mm) if(c>bc){ bc=c; best=kk; } return best; });
    const uzyte=new Set(); rdzenie(wiersze.map(r=>r[encja.ci]),uzyte); const rozm=[...grupy.values()].sort((a,b)=>b-a);
    const cap=opc.skrajne?kwantyl([...rozm].sort((a,b)=>a-b),0.99):Infinity;
    /* jedna wartosc na firme (najczestsza), zeby duza firma nie narzucala swojej wartosci innym */
    const rozkZal={};
    for(const ci of zalEnc){ const per=new Map(); wiersze.forEach(r=>{ const v=r[ci], f=r[encja.ci]; if(pusty(v)||pusty(f)) return; const g=kan.get(kluczNazwy(f)); let mm=per.get(g); if(!mm){ mm=new Map(); per.set(g,mm); } mm.set(v,(mm.get(v)||0)+1); });
      /* wartosci ulozone wg wielkosci firmy: firma syntetyczna bierze wartosc od jednej z firm o podobnej wielkosci */
      const vals=[...grupy.entries()].sort((a,b)=>b[1]-a[1]).map(([g])=>{ const mm=per.get(g); if(!mm) return null; let b=null,bc=-1; for(const [v,c] of mm) if(c>bc){ bc=c; b=v; } return b; });
      rozkZal[ci]={c:byCi.get(ci),vals}; }
    const okno=Math.max(3,Math.round(rozm.length*0.04));
    const zOkna=(vals,i)=>{ for(let p=0;p<20;p++){ const j=Math.min(vals.length-1,Math.max(0,i+ri(-okno,okno))); if(vals[j]!=null) return vals[j]; } return vals.find(v=>v!=null); };
    const encje=rozm.map((_,ie)=>{ const wzor=pick(wzory); const baza=nowaFirma(uzyte); const e={nazwa:stylNazwy(wzor,baza),wzor,baza,dep:{}};
      for(const ci in rozkZal){ const {c,vals}=rozkZal[ci]; let v=zOkna(vals,ie);
        if(c.metoda==="zostaw"){ /* wartosc z oryginalu, losowo przypisana */ }
        else if(c.typ==="nip"){ e.nip=e.nip||{}; e.nip[ci]=true; v=nowyNip(rnd()>(c.zleUdzial||0)); }
        else if(c.typ==="email") v=`${pick(["biuro","kontakt","zamowienia","faktury"])}@${lc(baza).replace(/[^a-z0-9]/g,"")}.example`;
        else if(c.typ==="tel"){ let first=true; v=String(v).replace(/\d/g,ch=>{ if(first&&ch!=="0"){ first=false; return ch; } return String(ri(0,9)); }); }
        else if(c.typ==="adres") v=`ul. ${pick(ULICE)} ${ri(1,120)}`;
        else if(S[ci]) v=S[ci](v);
        e.dep[ci]=v; }
      return e; });
    losujEnc=sampler(encje,rozm.map(c=>Math.min(c,cap)*(0.7+0.6*rnd())));
  }
  /* pozostale kolumny */
  const obsl=new Set([...zm.map(a=>a.c.ci),...zalEnc,...Z.pochodne,...katPoch]); if(encja) obsl.add(encja.ci);
  const idCol=aktyw.filter(c=>c.typ==="id"&&!obsl.has(c.ci)); idCol.forEach(c=>obsl.add(c.ci));
  const txtCol=aktyw.filter(c=>c.typ==="tekst"&&!obsl.has(c.ci)); txtCol.forEach(c=>{ obsl.add(c.ci); c.pelne=wiersze.map(r=>r[c.ci]).filter(v=>!pusty(v)); });
  const reszta=aktyw.filter(c=>!obsl.has(c.ci)).map(c=>({c,vals:wiersze.map(r=>r[c.ci])}));
  const stylLos=c=>c.style&&c.style.length?pickW(c.style.map(s=>s[0]),c.style.map(s=>s[1])):{dec:",",decs:2,thou:"",suf:""};
  const fmtLos=c=>c.formaty&&c.formaty.length?pickW(c.formaty.map(s=>s[0]),c.formaty.map(s=>s[1])):{fmt:"RRRR-MM-DD",pad:true};
  const wzorId={}; for(const c of idCol) wzorId[c.ci]=(wiersze.find(r=>!pusty(r[c.ci]))||[])[c.ci]||"1";
  const progi={}; if(opc.skrajne) for(const a of zm) if(a.rodz==="num"&&a.c.typ!=="data") progi[a.c.ci]=kwantyl(a.s,0.99);
  const glKwota=aktyw.find(c=>c.typ==="kwota"&&!c.calk&&c.style&&c.style.length);
  const stylW=new Map();
  const wGran=(gran,u)=>{ let lo=0,hi=gran.length-1; while(lo<hi){ const m=(lo+hi)>>1; if(gran[m][2]<=u) lo=m+1; else hi=m; } return gran[lo][0]; };
  let out=[];
  for(let r=0;r<N;r++){
    const row=new Array(kol.length).fill(""); const raw={};
    const st=glKwota?stylLos(glKwota):null; if(st) stylW.set(row,st);
    const e=new Array(k); for(let i=0;i<k;i++) e[i]=gauss();
    const u=new Array(k); for(let i=0;i<k;i++){ let s=0; for(let j=0;j<=i;j++) s+=L[i][j]*e[j]; u[i]=Phi(s); }
    zm.forEach((a,i)=>{ if(a.rodz!=="kat") return; raw[a.c.ci]=rnd()<(pustych.get(a.c.ci)||0)?"":wGran(a.gran,u[i]); });
    for(const kz of katZal){ if(rnd()<(pustych.get(kz.b)||0)){ raw[kz.b]=""; continue; } const f=kz.cond.get(raw[kz.a]); raw[kz.b]=f?f():kz.marg(); }
    for(const ci in raw){ const c=byCi.get(+ci); let v=raw[ci]; if(!pusty(v)&&c.metoda==="fikcyjne"&&S[ci]) v=S[ci](v); row[ci]=v; }
    zm.forEach((a,i)=>{ if(a.rodz!=="num") return; const c=a.c; if(rnd()<(pustych.get(c.ci)||0)) return;
      let s=a.s; if(a.war){ const g=a.war.gr.get(raw[a.war.ci]); if(g&&g.length>=8) s=g; }
      let v=kwantylEmp(s,u[i]);
      if(c.typ==="data"){ const f=fmtLos(c); row[c.ci]=formatujDate(Math.round(v),f.fmt,f.pad); return; }
      if(progi[c.ci]!==undefined&&v>progi[c.ci]) v=progi[c.ci]*(1+rnd()*0.03);
      const sty=c.typ==="kwota"&&st&&!c.calk?st:stylLos(c);
      if(c.calk) v=Math.round(v); else { const p=Math.pow(10,sty.decs||2); v=Math.round(v*p)/p; }
      row[c.ci]=formatujLiczbe(v,sty); });
    if(losujEnc){ const en=losujEnc(); let nm=en.nazwa;
      if(rnd()<udzWar){ const w=ri(0,2); nm=w===0?nm.toUpperCase():w===1?stylNazwy(pick([en.wzor+" Sp. z o.o.",en.wzor+" SPZOO",en.wzor]),en.baza):stylNazwy(en.wzor,literowka(en.baza)); }
      if(!(rnd()<(pustych.get(encja.ci)||0))) row[encja.ci]=nm;
      for(const ci in en.dep){ if(rnd()<(pustych.get(+ci)||0)) continue; let v=en.dep[ci];
        if(en.nip&&en.nip[ci]){ const c=byCi.get(+ci); v=nipFormat(v,c.style&&c.style.length?pickW(c.style.map(s=>s[0]),c.style.map(s=>s[1])):"ciągły"); } row[ci]=v; } }
    for(const c of txtCol){ if(c.metoda==="wyczysc"||!c.pelne.length) continue; if(rnd()<c.nPel/n) row[c.ci]=c.metoda==="fraza"?pick(FRAZY):pick(c.pelne); }
    for(const q of reszta){ let v=pick(q.vals); if(!pusty(v)&&q.c.metoda==="fikcyjne"&&S[q.c.ci]) v=S[q.c.ci](v); row[q.c.ci]=v; }
    out.push(row);
  }
  /* daty wyliczane z innych dat (np. termin platnosci) */
  for(const zd of Z.daty){ const c=byCi.get(zd.cel); if(!c||c.metoda==="usun") continue; const los=sampler(zd.rozklad.map(x=>x[0]),zd.rozklad.map(x=>x[1]));
    for(const row of out){ const p=parsujDate(row[zd.a]); if(!p||rnd()<(pustych.get(zd.cel)||0)) continue; row[zd.cel]=formatujDate(p.dzien+los(),p.fmt,p.pad); } }
  /* liczby wyliczane (netto = ilosc x cena, VAT, brutto) */
  stosujZaleznosci(out,P.map(c=>({...c,metoda:c.metoda==="zostaw"?"szum":c.metoda})),Z,r=>stylW.get(r));
  /* kolejnosc wg pierwszej daty, potem nowe numery dokumentow */
  const d0=aktyw.find(c=>c.typ==="data"&&!Z.pochodne.has(c.ci));
  if(d0){ const kl=out.map((row,i)=>[parsujDate(row[d0.ci])?.dzien??1e9,i]); kl.sort((a,b)=>a[0]-b[0]||a[1]-b[1]); out=kl.map(x=>out[x[1]]); }
  for(const c of idCol){ let nr=0; for(const row of out) row[c.ci]=nowyId(wzorId[c.ci],++nr,d0?parsujDate(row[d0.ci])?.dzien:null); }
  /* zdublowane wiersze w takim udziale jak w oryginale */
  const dup=udzialDuplikatow(wiersze);
  if(dup>0){ const wyn=[]; for(const row of out){ wyn.push(row); if(rnd()<dup) wyn.push(row.slice()); } return wyn; }
  return out;
}
function udzialDuplikatow(w){ const s=new Set(); let d=0; for(const r of w){ const k=r.join("\u0001"); if(s.has(k)) d++; else s.add(k); } return w.length?d/w.length:0; }

/* ---------- metryki ---------- */
function metryki(kolO,wierszeO,res,spec){
  const P=res.P; const byName=new Map(res.kol.map((k,i)=>[k,i]));
  const cols=P.filter(c=>c.metoda!=="usun");
  const outIdx=c=>byName.get(c.nazwa);
  const kolW=(w,ci)=>w.map(r=>r[ci]);
  const wyn={kolumny:[],bal:[],ryzyka:[],wiern:0,priv:{}};
  /* wiernosc per kolumna */
  const sims=[];
  for(const c of cols){
    const oi=outIdx(c); const ow=kolW(wierszeO,c.ci), sw=kolW(res.wiersze,oi);
    let sim=null, info="";
    const maF=arr=>arr.some(isFinite);
    if(c.typ==="kwota"||c.typ==="liczba"){ const a=ow.map(parsujLiczbe), b=sw.map(parsujLiczbe); if(!maF(a)||!maF(b)){ wyn.kolumny.push({nazwa:c.nazwa,typ:c.typ,metoda:c.metoda,sim:null,info:"brak liczb do porównania"}); continue; } const d=ks(a,b); sim=1-d;
      info=`średnia ${fmtL(srednia(a))} → ${fmtL(srednia(b))}; mediana ${fmtL(kwantyl(posortowane(a),.5))} → ${fmtL(kwantyl(posortowane(b),.5))}`; }
    else if(c.typ==="data"){ const a=ow.map(v=>parsujDate(v)?.dzien??NaN), b=sw.map(v=>parsujDate(v)?.dzien??NaN); if(!maF(a)||!maF(b)){ wyn.kolumny.push({nazwa:c.nazwa,typ:c.typ,metoda:c.metoda,sim:null,info:"brak dat do porównania"}); continue; } sim=1-ks(a,b); info=`zakres ${zakresDat(a)} → ${zakresDat(b)}`; }
    else if(c.typ==="kat"&&c.metoda==="zostaw"&&ow.some(v=>v)&&sw.some(v=>v)){ sim=1-tvd(ow,sw); info=`liczba kategorii: ${new Set(ow.filter(Boolean)).size} → ${new Set(sw.filter(Boolean)).size}`; }
    if(sim!==null) sims.push(sim);
    wyn.kolumny.push({nazwa:c.nazwa,typ:c.typ,metoda:c.metoda,sim,info});
  }
  /* korelacje */
  const num=cols.filter(c=>c.typ==="kwota"||c.typ==="liczba");
  let dk=null;
  if(num.length>=2){ const cm=(w,idx)=>{ const z=num.map(c=>wynikiNormalne(w.map(r=>parsujLiczbe(r[idx(c)])))); return z.map(a=>z.map(b=>korelacja(a,b))); };
    const CO=cm(wierszeO,c=>c.ci), CS=cm(res.wiersze,outIdx); let s=0,cnt=0; for(let i=0;i<num.length;i++) for(let j=i+1;j<num.length;j++){ s+=Math.abs(CO[i][j]-CS[i][j]); cnt++; }
    dk=cnt?s/cnt:0; sims.push(1-Math.min(1,dk)); wyn.korelacje={kol:num.map(c=>c.nazwa),O:CO,S:CS,roznica:dk}; }
  wyn.wiern=sims.length?sims.reduce((a,b)=>a+b,0)/sims.length:null;
  /* balagan */
  for(const c of cols){ const oi=outIdx(c); const ow=kolW(wierszeO,c.ci), sw=kolW(res.wiersze,oi);
    const pO=ow.filter(v=>v==null||String(v).trim()==="").length/ow.length, pS=sw.filter(v=>v==null||String(v).trim()==="").length/(sw.length||1);
    if(pO>0||pS>0) wyn.bal.push({co:`Puste pola: ${c.nazwa}`,o:pct(pO),s:pct(pS)});
    if(c.typ==="data"){ const f=w=>new Set(w.map(v=>parsujDate(v)?.fmt).filter(Boolean)).size; wyn.bal.push({co:`Formaty dat: ${c.nazwa}`,o:f(ow),s:f(sw)}); }
    if(c.typ==="nip"){ const f=w=>new Set(w.filter(Boolean).map(nipStyl)).size; const z=w=>{ const x=w.filter(Boolean); return x.length?x.filter(v=>!nipPoprawny(nipCyfry(v))).length/x.length:0; };
      wyn.bal.push({co:`Formaty zapisu NIP: ${c.nazwa}`,o:f(ow),s:f(sw)}); wyn.bal.push({co:`Błędne NIP-y: ${c.nazwa}`,o:pct(z(ow)),s:pct(z(sw))}); }
    if(c.typ==="firma"){ const f=w=>{ const x=w.filter(Boolean); const raw=new Set(x).size; const nk=new Set(x.map(kluczNazwy)).size; return raw&&nk?`zapisy: ${raw}, firmy: ${nk}`:"–"; }; wyn.bal.push({co:`Warianty nazw: ${c.nazwa}`,o:f(ow),s:f(sw)}); }
  }
  wyn.bal.push({co:"Zdublowane wiersze",o:pct(udzialDuplikatow(wierszeO)),s:pct(udzialDuplikatow(res.wiersze))});
  wyn.bal.push({co:"Liczba wierszy",o:fmtI(wierszeO.length),s:fmtI(res.wiersze.length)});
  /* prywatnosc: odleglosc do najblizszego rekordu */
  const feat=cols.filter(c=>["kwota","liczba","data","kat"].includes(c.typ)&&c.metoda!=="usun");
  const skale=feat.map(c=>{ if(c.typ==="kat") return null; const v=kolW(wierszeO,c.ci).map(c.typ==="data"?(x=>parsujDate(x)?.dzien??NaN):parsujLiczbe); const s=posortowane(v); const iqr=kwantyl(s,.75)-kwantyl(s,.25); return iqr||odch(v)||1; });
  const wek=(w,idx)=>w.map(r=>feat.map((c,j)=>{ const v=r[idx(c)]; if(c.typ==="kat") return v; return c.typ==="data"?(parsujDate(v)?.dzien??NaN)/skale[j]:parsujLiczbe(v)/skale[j]; }));
  const lim=(a,m)=>{ if(a.length<=m) return a; const out=[]; const st=a.length/m; for(let i=0;i<m;i++) out.push(a[Math.floor(i*st)]); return out; };
  const O=lim(wek(wierszeO,c=>c.ci),3000), Sx=lim(wek(res.wiersze,outIdx),900);
  /* puste pole w obu wierszach = zgodnosc, puste tylko w jednym = roznica */
  const brak=v=>v==null||v===""||(typeof v==="number"&&!isFinite(v));
  const dist=(a,b)=>{ let s=0; const d=a.length; if(!d) return 1; for(let j=0;j<d;j++){ const x=a[j],y=b[j]; const bx=brak(x), by=brak(y);
    if(bx||by){ if(bx!==by) s+=1; continue; }
    if(typeof x==="string"||typeof y==="string"){ s+=x===y?0:1; continue; } s+=Math.min(4,(x-y)**2); } return Math.sqrt(s/d); };
  const nn=(A,B,pom)=>A.map((a,ia)=>{ let m=Infinity; for(let ib=0;ib<B.length;ib++){ if(pom&&pom===ib+1) continue; const d=dist(a,B[ib]); if(d<m) m=d; if(m===0) break; } return m; });
  const dcr=nn(Sx,O);
  const half=O.filter((_,i)=>i%2===0), half2=O.filter((_,i)=>i%2===1);
  const ref=nn(lim(half,600),half2);
  const refMed=kwantyl(posortowane(ref),.5)||0.01;
  const blisko=dcr.filter(d=>d<refMed*0.1).length/dcr.length;
  const bazowe=ref.filter(d=>d<refMed*0.1).length/ref.length;
  const bazoweKopie=ref.filter(d=>d===0).length/ref.length;
  const kopie=dcr.filter(d=>d===0).length/dcr.length;
  wyn.priv={dcr,ref,refMed,blisko,bazowe,bazoweKopie,kopie,medDcr:kwantyl(posortowane(dcr),.5)};
  /* rzadkie kombinacje */
  const qi=cols.filter(c=>c.typ==="kat"&&c.metoda==="zostaw");
  if(qi.length>=2){ const klO=new Map(); for(const r of wierszeO){ const k=qi.map(c=>r[c.ci]).join("|"); klO.set(k,(klO.get(k)||0)+1); }
    let rz=0; for(const r of res.wiersze){ const k=qi.map(c=>r[outIdx(c)]).join("|"); if(klO.get(k)===1) rz++; }
    wyn.priv.rzadkieKomb=rz/res.wiersze.length; wyn.priv.qi=qi.map(c=>c.nazwa); }
  /* wartosci skrajne */
  wyn.priv.skrajne=[];
  for(const c of cols.filter(c=>c.typ==="kwota")){ const a=posortowane(kolW(wierszeO,c.ci).map(parsujLiczbe)), b=posortowane(kolW(res.wiersze,outIdx(c)).map(parsujLiczbe));
    if(!a.length||!b.length) continue; const mo=a[a.length-1], ms=b[b.length-1]; const p99=kwantyl(a,.99);
    if(mo>p99*2 && ms>=mo*0.97) wyn.priv.skrajne.push({kol:c.nazwa,mo,ms}); }
  /* nietkniete wrazliwe */
  wyn.priv.nietkniete=P.filter(c=>c.wrazliwa&&c.metoda==="zostaw").map(c=>c.nazwa);
  /* ocena ryzyka */
  const R2=[]; let poziom=0;
  if(wyn.priv.nietkniete.length){ R2.push({p:2,t:`Kolumny wrażliwe bez zmian: ${wyn.priv.nietkniete.join(", ")}.`,fix:"wrazliwe"}); poziom=2; }
  const mask=res.opc&&res.opc.tryb==="maskowanie";
  const fixRz=res.opc&&!res.opc.rzadkie&&cols.some(c=>c.typ==="kat")?"rzadkie":undefined;
  const malo=wierszeO.length<300?" Przy małym pliku to częste, bo prawie każdy wiersz jest wyjątkowy.":"";
  if(kopie>Math.max(0.001,2*bazoweKopie+0.01)){ const pk=mask||kopie>0.1?2:1; R2.push({p:pk,t:`${pct(kopie)} wierszy to dokładne kopie wierszy oryginału (w porównywanych kolumnach).${mask?"":malo}`,fix:mask?"synteza":fixRz}); poziom=Math.max(poziom,pk); }
  if(mask){ if(blisko>0.05){ R2.push({p:1,t:`Wiersze nadal opisują prawdziwe transakcje: ${pct(blisko)} z nich leży bardzo blisko swoich odpowiedników w oryginale. Tak działa maskowanie. Jeśli wykonawca nie potrzebuje prawdziwych transakcji, wybierz pełną syntezę.`,fix:"synteza"}); poziom=Math.max(poziom,1); } }
  else if(blisko>Math.max(0.05,3*bazowe)){ R2.push({p:2,t:`${pct(blisko)} wierszy jest bardzo podobnych do konkretnych wierszy oryginału.${malo}`,fix:fixRz}); poziom=2; }
  else if(blisko>Math.max(0.01,2*bazowe)){ R2.push({p:1,t:`${pct(blisko)} wierszy jest bardzo podobnych do konkretnych wierszy oryginału.${malo}`,fix:fixRz}); poziom=Math.max(poziom,1); }
  if(wyn.priv.skrajne.length){ R2.push({p:1,t:`Wartości skrajne są prawie niezmienione w kolumnie: ${wyn.priv.skrajne.map(s=>s.kol).join(", ")}. Po nich łatwo rozpoznać największe transakcje.`,fix:"skrajne"}); poziom=Math.max(poziom,1); }
  if(mask&&(wyn.priv.rzadkieKomb||0)>0.1){ R2.push({p:1,t:`${pct(wyn.priv.rzadkieKomb)} wierszy ma rzadkie połączenie cech (${wyn.priv.qi.join(" + ")}), które w oryginale występuje tylko raz.`,fix:fixRz}); poziom=Math.max(poziom,1); }
  if(res.opc&&res.opc.tryb==="maskowanie"&&!res.opc.tasuj){ R2.push({p:1,t:"Kolejność wierszy jest taka jak w oryginale, co ułatwia dopasowanie.",fix:"tasuj"}); poziom=Math.max(poziom,1); }
  if(!R2.length) R2.push({p:0,t:"Nie wykryto typowych zagrożeń. Przed wysłaniem przejdź jeszcze listę kontrolną poniżej."});
  wyn.ryzyka=R2; wyn.poziom=poziom;
  return wyn;
}
const fmtL=v=>isFinite(v)?v.toLocaleString("pl-PL",{maximumFractionDigits:2}):"–";
const fmtI=v=>v.toLocaleString("pl-PL");
const pct=v=>(v*100).toLocaleString("pl-PL",{maximumFractionDigits:1})+"%";
function zakresDat(a){ const s=posortowane(a); if(!s.length) return "–"; return formatujDate(s[0],"DD.MM.RRRR",true)+"–"+formatujDate(s[s.length-1],"DD.MM.RRRR",true); }

/* ---------- przykladowy zbior (fikcyjna firma) ---------- */
function przykladowyZbior(N){
  const R0=R; R=mulberry32(2026);
  const MIASTA=["Poznań","Wrocław","Łódź","Kraków","Gdańsk","Warszawa","Katowice","Lublin","Bydgoszcz","Szczecin","Rzeszów","Kielce","Opole","Olsztyn","Toruń","Radom","Płock","Kalisz","Leszno","Konin"];
  const HAND=["Anna Nowak","Marek Wiśniewski","Paweł Zając","Katarzyna Lewandowska","Tomasz Mazur","Ewa Kaczmarek"];
  const PROD=[["Cement 25 kg",28,"Materiały"],["Klej do płytek",42,"Chemia"],["Płyta OSB 18 mm",96,"Drewno"],["Kątownik stalowy",64,"Stal"],["Farba elewacyjna 10 l",189,"Chemia"],["Wełna mineralna",118,"Izolacja"],["Styropian EPS",74,"Izolacja"],["Pręt zbrojeniowy 12",38,"Stal"],["Bloczek betonowy",9.5,"Materiały"],["Rura PVC 110",31,"Instalacje"],["Kabel YDY 3x2,5",3.9,"Elektryka"],["Gips szpachlowy",36,"Chemia"],["Łata dachowa",12,"Drewno"],["Papa termozgrzewalna",215,"Izolacja"],["Membrana dachowa",265,"Izolacja"],["Śruby M8 (opak.)",19,"Stal"],["Zaprawa murarska",22,"Materiały"],["Grunt głęboko penetrujący",58,"Chemia"],["Kostka brukowa m2",44,"Materiały"],["Rynna PCV 3 m",47,"Instalacje"]];
  const FORMY=[" Sp. z o.o."," S.A."," Sp. j."," s.c.",""];
  const uz=new Set(); const firmy=[];
  for(let i=0;i<180;i++){ const b=nowaFirma(uz); const pref=rnd()<0.3?"PHU ":rnd()<0.15?"Hurtownia ":""; firmy.push({n:pref+b+pick(FORMY),nip:nowyNip(rnd()>0.02),m:pick(MIASTA),tel:`${pick(["601","602","509","512","695","881"])} ${ri(100,999)} ${ri(100,999)}`,w:1/Math.pow(i+1,0.9)}); }
  firmy[0].w=6;
  const kol=["Nr faktury","Data wystawienia","Termin płatności","Kontrahent","NIP","Miasto","Telefon","Handlowiec","Produkt","Grupa","Ilość","Cena netto","Wartość netto","VAT","Wartość brutto","Status","Uwagi"];
  const w=[];
  const sezon=[0.7,0.75,1,1.2,1.3,1.25,1.1,1.05,1.2,1.15,0.9,0.6];
  const dni=[]; for(let d=0;d<365;d++){ const m=new Date(Date.UTC(2026,0,1+d)).getUTCMonth(); const dw=new Date(Date.UTC(2026,0,1+d)).getUTCDay(); if(dw===0) continue; dni.push([d,sezon[m]*(dw===6?0.3:1)]); }
  const UW=["Dzwonić do p. Nowaka przed dostawą, tel. 601 234 567","Rabat 5% uzgodniony z prezesem","Dostawa na budowę ul. Lipowa 12","Klient prosi o fakturę na maila","Reklamacja – uszkodzone 2 palety","Płatność po odbiorze robót","Pilne!!!","odbiór własny","Uwaga: opóźnienia w płatnościach","Zamówienie telefoniczne od p. Kowalskiej"];
  const d0=Math.round(Date.UTC(2026,0,1)/864e5);
  while(w.length<N){ const i=w.length;
    const f=pickW(firmy,firmy.map(x=>x.w)); const p=pick(PROD);
    const dz=d0+pickW(dni.map(x=>x[0]),dni.map(x=>x[1]));
    const fmt=pickW(["DD.MM.RRRR","RRRR-MM-DD","DD/MM/RRRR"],[70,22,8]); const pad=fmt!=="DD/MM/RRRR"||rnd()<0.5;
    let il=Math.max(1,Math.round(Math.exp(gauss()*0.8+(f===firmy[0]?4.2:2.4))));
    const cena=Math.round(p[1]*(0.92+rnd()*0.16)*100)/100;
    const netto=Math.round(il*cena*100)/100, vat=Math.round(netto*0.23*100)/100, brutto=Math.round((netto+vat)*100)/100;
    const st={dec:",",decs:2,thou:rnd()<0.5?" ":"",suf:""};
    let nazwa=f.n; const r0=rnd(); if(r0<0.05) nazwa=nazwa.toUpperCase(); else if(r0<0.08) nazwa=nazwa.replace(" Sp. z o.o."," SPZOO").replace(" S.A."," SA"); else if(r0<0.1&&nazwa.length>8){ const k=ri(2,nazwa.length-3); nazwa=nazwa.slice(0,k)+nazwa[k+1]+nazwa[k]+nazwa.slice(k+2); }
    const nipS=pickW(["ciągły","3-3-2-2","PL ciągły"],[60,30,10]);
    w.push([`FV/${String(i+1).padStart(4,"0")}/${String(new Date(dz*864e5).getUTCMonth()+1).padStart(2,"0")}/2026`,
      formatujDate(dz,fmt,pad), formatujDate(dz+pick([14,14,21,30,30,45]),fmt,pad), nazwa,
      rnd()<0.015?"":nipFormat(f.nip,nipS), rnd()<0.02?"":f.m, rnd()<0.3?f.tel:"", pick(HAND), p[0], p[2], String(il),
      formatujLiczbe(cena,st), formatujLiczbe(netto,st), formatujLiczbe(vat,st), formatujLiczbe(brutto,st),
      pickW(["Zapłacona","Niezapłacona","Częściowo zapłacona"],[70,22,8]), rnd()<0.25?pick(UW):""]);
    if(rnd()<0.01&&w.length<N) w.push(w[w.length-1].slice());
  }
  R=R0;
  return {kol,wiersze:w};
}

window.SYNT={parsujCSV,rozpoznajKolumny,metodyDlaTypu,TYPY,przetworz,metryki,przykladowyZbior,parsujLiczbe,parsujDate,kwantyl,posortowane,pct,fmtI,fmtL,lc};
})();
