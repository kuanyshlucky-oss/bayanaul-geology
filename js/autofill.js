/* Умная загрузка: читает файл в браузере, подставляет номер, дату, тип, заказчика и ключевые слова,
   а для сканов (PDF без текста) распознаёт текст (OCR), чтобы документ находился поиском.
   Всё делается на компьютере сотрудника: файл для этого никуда не отправляется. */
(function(){
const MON=['январ','феврал','март','апрел','ма','июн','июл','август','сентябр','октябр','ноябр','декабр'];
const pad=n=>String(n).padStart(2,'0');
const okd=(y,m,d)=>y>=1990&&y<=2100&&m>=1&&m<=12&&d>=1&&d<=31;
const iso=(y,m,d)=>`${y}-${pad(m)}-${pad(d)}`;
const ru=d=>{const m=String(d||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?`${m[3]}.${m[2]}.${m[1]}`:''};

/* все даты текста в порядке появления: [{iso,pos}] */
function dates(t){
  const out=[];
  for(const m of t.matchAll(/(\d{1,2})[./](\d{1,2})[./](\d{4})/g))if(okd(+m[3],+m[2],+m[1]))out.push({iso:iso(m[3],m[2],m[1]),pos:m.index});
  for(const m of t.matchAll(/(\d{4})-(\d{2})-(\d{2})/g))if(okd(+m[1],+m[2],+m[3]))out.push({iso:m[0],pos:m.index});
  for(const m of t.toLowerCase().matchAll(/(\d{1,2})\s+([а-яё]+)\s+(\d{4})/g)){const i=MON.findIndex(s=>m[2].startsWith(s));if(i>=0&&okd(+m[3],i+1,+m[1]))out.push({iso:iso(m[3],i+1,m[1]),pos:m.index})}
  return out.sort((a,b)=>a.pos-b.pos);
}
const clean=s=>String(s||'').replace(/[ \t ]+/g,' ').replace(/\s*[-–—]{1,3}\s*/g,'-').replace(/[.,;:]+$/,'').trim();

/* номер: после слов «акт / счёт / договор / исх. №», у акта формы Р-1 номер стоит без знака № */
function number(t){
  if(/АКТ\s+ВЫПОЛНЕННЫХ/i.test(t)){const a=t.match(/АКТ\s+ВЫПОЛНЕННЫХ[\s\S]{0,500}?(?<![\d.\/])(\d{1,6})\s+(?:\d{1,2}[./]\d{1,2}[./]\d{4}|\d{4}-\d{2}-\d{2})/i);if(a)return a[1]}
  const re=/(?:акт[^\n№]{0,80}|сч[её]т(?:\s+на\s+оплату)?|договор[^\n№]{0,60}|исх\.?|коммерческое\s+предложение[^\n№]{0,20}|смета|отч[её]т[^\n№]{0,60})\s*(?:№|N|No\.?)\s*([A-Za-zА-Яа-я0-9][A-Za-zА-Яа-я0-9\-–\/. ]{0,24})/i;
  const m=t.match(re);
  if(m){let v=m[1].replace(/\s+(от|г\.|года?)(?![А-Яа-яЁё]).*$/i,'').replace(/\s+\d{1,2}\s+[а-яё]+\s+\d{4}.*$/i,'').replace(/\s+\d{1,2}[./]\d{1,2}[./]\d{4}.*$/,'');v=clean(v);if(v)return v}
  const r1=t.match(/АКТ\s+ВЫПОЛНЕННЫХ\s+РАБОТ[^\d\n]{0,70}?\s(\d{1,6})\s+\d{1,2}[./]\d{1,2}[./]\d{4}/i);
  if(r1)return r1[1];
  const g=t.match(/(?:№|N)\s*([A-Za-zА-Яа-я0-9][A-Za-zА-Яа-я0-9\-–\/.]{0,22})/);
  return g?clean(g[1]):'';
}
function kind(t,name){
  const h=(t.slice(0,1500)+' '+name).toLowerCase();
  if(/предлагаем\s+выполнить|коммерческое\s+предложение/i.test(t.slice(0,3500)))return{type:'offer',label:'Коммерческое предложение',kw:'КП'};
  if(/коммерческое\s+предложение|предлагаем\s+выполнить/.test(h))return{type:'offer',label:'Коммерческое предложение',kw:'КП'};
  if(/сч[её]т\s+на\s+оплату|сч[её]т-фактур/.test(h))return{type:'invoice',label:'Счёт на оплату',kw:'счёт'};
  if(/акт\s+сверки|сверк[аи]\s+взаиморасч/.test(h))return{type:'recon',label:'Акт сверки',kw:'сверка'};
  if(/акт\s+выполненных|акт\s+сдачи|форма\s+р-1/.test(h))return{type:'act',label:'Акт выполненных работ',kw:'акт'};
  if(/договор/.test(h.slice(0,600)))return{type:'contract',label:'Договор',kw:'договор'};
  if(/смета/.test(h))return{type:'',label:'Смета',kw:'смета'};
  if(/технический\s+отч[её]т|отч[её]т/.test(h))return{type:'',label:'Технический отчёт',kw:'отчёт'};
  if(/изыскан/.test(h))return{type:'',label:'Изыскания',kw:'изыскания'};
  return{type:'',label:'',kw:''};
}
function orgs(t){
  const out=[];
  const z=t.match(/Заказчик[:\s][^«"“\n]{0,40}?(?:ТОО|ИП|АО|ОАО|ЗАО)\s*[«"“]\s*([^»"”\n]{2,50}?)\s*[»"”]/);if(z)out.push(z[1].trim());
  for(const m of t.matchAll(/(?:ТОО|ИП|АО|ОАО|ЗАО)\s*[«"“]\s*([^»"”\n]{2,50}?)\s*[»"”]/g)){const n=m[1].trim();if(!/bayanaul|банк/i.test(n)&&!out.includes(n))out.push(n)}
  return out;
}
function amounts(t){
  const out=[];
  for(const m of t.matchAll(/(?:итого|всего\s+к\s+оплате|сумма|стоимост[ьи]|цена\s+договора|в\s+размере)[^\d]{0,60}(\d{1,3}(?:[\s ]\d{3})+(?:[.,]\d{2})?|\d{4,}(?:[.,]\d{2})?)/gi)){const v=m[1].replace(/[\s ]/g,'').replace(',','.').split('.')[0];if(v&&!out.includes(v))out.push(v)}
  return out.slice(0,2);
}
function object(t){
  const m=t.match(/объект[ау]?:?\s*[«"“]([^»"”]{5,120})[»"”]/i);return m?m[1].replace(/\s+/g,' ').trim():'';
}

/* ссылка на договор в акте, акте сверки, коммерческом предложении: «к договору № 77 от …» */
function contractRefM(t){
  const tail="\\s*([^\\n]{1,40}?)(?=\\s+от\\s|\\s*[,;(]|\\s*$)";
  const A=new RegExp("(?:к|по|в\\s+рамках|во\\s+исполнение)\\s+договор[а-яё]*[^\\n№]{0,50}?(?:№|N|No)"+tail,"im");
  const B=new RegExp("(?:^|\\n)[ \\t]*договор[а-яё]*\\s*(?:№|N|No)"+tail,"im");
  return t.match(A)||t.match(B);
}
function contractRef(t){const m=contractRefM(t);return m?clean(m[1]):''}
function contractRefDate(t){
  const m=contractRefM(t);if(!m)return '';
  const rest=t.slice(m.index+m[0].length,m.index+m[0].length+60),d=dates(rest)[0];
  return d&&d.pos<40?d.iso:'';
}
/* итог: что подставить в форму */
function guess(text,fileName){
  const t=String(text||'').replace(/\r/g,'');
  const k=kind(t,fileName||''),num=number(t),ds=dates(t);
  /* дата документа: ближайшая после номера, иначе первая, но не дата приказа Минфина в шапке формы Р-1 */
  let d='';
  const skipOld=x=>x.iso!=='2012-12-20';
  const np=num?t.indexOf(num):-1;
  const after=np>=0?ds.find(x=>x.pos>=np&&x.pos-np<120&&skipOld(x)):null;
  d=(after||ds.find(skipOld)||{}).iso||'';
  const o=orgs(t),obj=object(t),sum=amounts(t);
  const kw=[...new Set([o[0],k.kw,...sum].filter(Boolean))];
  const title=k.label?`${k.label}${num?' № '+num:''}${d?' от '+ru(d):''}`:'';
  return{type:k.type,label:k.label,number:num,date:d,title,keywords:kw,org:o[0]||'',object:obj,amount:(sum[0]||''),contractRef:k.type==='contract'?'':contractRef(t),contractDate:k.type==='contract'?'':contractRefDate(t)};
}

/* ---------- чтение текста из файла ---------- */
const loaded={};
const loadJs=src=>loaded[src]||(loaded[src]=new Promise((ok,bad)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>{delete loaded[src];bad(new Error('Не удалось загрузить '+src))};document.head.appendChild(s)}));
const PDFJS='vendor/pdf.min.js',PDFW='vendor/pdf.worker.min.js';
async function pdfDoc(file){
  if(!window.pdfjsLib)await loadJs(PDFJS);
  window.pdfjsLib.GlobalWorkerOptions.workerSrc=PDFW;
  return window.pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false}).promise;
}
const ext=n=>(String(n).toLowerCase().match(/\.([a-z0-9]+)$/)||[])[1]||'';
async function readText(file){
  const e=ext(file.name);
  if(e==='pdf'){
    const doc=await pdfDoc(file),n=doc.numPages;let text='';
    for(let i=1;i<=Math.min(n,3);i++){const p=await doc.getPage(i),c=await p.getTextContent();text+=c.items.map(x=>x.str).join(' ')+'\n'}
    return{text,pages:n,scan:text.replace(/\s/g,'').length<40};
  }
  if(e==='docx'){
    if(!window.mammoth)await loadJs('vendor/mammoth.browser.min.js');
    const r=await window.mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()});return{text:r.value,pages:1,scan:false};
  }
  if(e==='xlsx'||e==='xls'){
    if(!window.XLSX)await loadJs('vendor/xlsx.full.min.js');
    const wb=window.XLSX.read(await file.arrayBuffer(),{type:'array',cellText:true,cellDates:true});let text='';
    for(const n of wb.SheetNames.slice(0,3)){const rows=window.XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true,defval:''});
      for(const r of rows.slice(0,80)){const v=r.map(x=>x instanceof Date?iso(x.getFullYear(),x.getMonth()+1,x.getDate()):String(x).trim()).filter(Boolean);if(v.length)text+=v.join(' | ')+'\n'}}
    return{text:text.replace(/ \| /g,'  '),pages:1,scan:false};
  }
  return{text:'',pages:1,scan:false};
}

/* ---------- OCR сканов (русский + английский) ---------- */
const TESS='vendor/tess/tesseract.min.js';
async function ocrPdf(file,onProgress,maxPages){
  const doc=await pdfDoc(file),n=Math.min(doc.numPages,maxPages||30);
  if(!window.Tesseract)await loadJs(TESS);
  const worker=await window.Tesseract.createWorker('rus+eng',1,{logger:()=>{},workerPath:new URL('vendor/tess/worker.min.js',document.baseURI).href,corePath:new URL('vendor/tess/',document.baseURI).href,langPath:new URL('vendor/lang/',document.baseURI).href,workerBlobURL:false});
  const pages=[];
  try{
    for(let i=1;i<=n;i++){
      if(onProgress)onProgress(i-1,n);
      const p=await doc.getPage(i),vp=p.getViewport({scale:2.2}),cv=document.createElement('canvas');
      cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height);
      await p.render({canvasContext:cv.getContext('2d'),viewport:vp}).promise;
      const r=await worker.recognize(cv);pages.push({page:i,text:r.data.text||''});
      cv.width=cv.height=0;
    }
    if(onProgress)onProgress(n,n);
  }finally{try{await worker.terminate()}catch(e){}}
  return pages;
}

window.BGSmart={guess,readText,ocrPdf,dates};
})();
