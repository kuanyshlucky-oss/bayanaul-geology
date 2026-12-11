/* Документы сотрудников: разделы, загрузка, версии, поиск, просмотр Word/Excel/PDF, скачивание.
   Работает с Supabase (таблицы и функции из supabase/) или в демо-режиме на примерах (js/docs-demo.js). */
(function(){
'use strict';
let root=null;
const CFG=window.BG_CONFIG||{},LIVE=!!(CFG.supabaseUrl&&CFG.supabaseKey);
const {$,esc,note}=window.BGU;
const TYPES={contract:'Договор',offer:'Коммерческое предложение',invoice:'Счёт на оплату',act:'Акт выполненных работ',recon:'Акт сверки'};
const SECS=[{id:'contract',name:'Договоры'},{id:'offer',name:'Коммерческие предложения'},{id:'invoice',name:'Счета на оплату'},{id:'act',name:'Акт выполненных работ'},{id:'recon',name:'Акт сверок'}];
const CKI='<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';
const STAT={draft:['Черновик','n'],signing:['На подписи','w'],active:['Действует','g'],done:['Выполнен','g'],closed:['Закрыт','n']};
const money=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₸';
const parseAmt=v=>{const n=parseFloat(String(v||'').replace(/[\s ]/g,'').replace(',','.'));return isFinite(n)&&n>=0?n:null};
const DEPS=SECS.slice(1).map(x=>x.id);
const IDX={pending:['В очереди','w'],indexing:['Индексируется','w'],done:['В поиске','g'],error:['Не прочитан','r'],unsupported:['Без поиска','n']};
/* значок типа файла: PDF, Excel, Word */
const FI={pdf:['#d93a2f','PDF'],xlsx:['#1d7a46','Excel'],xls:['#1d7a46','Excel'],docx:['#2a5db0','Word'],doc:['#2a5db0','Word']};
function fico(name,sz){
  const e=((String(name||'').toLowerCase().match(/\.([a-z0-9]+)$/)||[])[1])||'',f=FI[e]||['#8a8f98','FILE'],s=sz||30;
  return `<svg class="fico" width="${s}" height="${Math.round(s*1.2)}" viewBox="0 0 30 36" aria-hidden="true"><path d="M3 1.5h17l7 7V33a1.5 1.5 0 0 1-1.5 1.5h-22A1.5 1.5 0 0 1 2 33V3A1.5 1.5 0 0 1 3.5 1.5z" fill="#fff" stroke="${f[0]}" stroke-width="1.3"/><path d="M20 1.5v7h7" fill="none" stroke="${f[0]}" stroke-width="1.3"/><rect x="2" y="18" width="26" height="10" rx="1.5" fill="${f[0]}"/><text x="15" y="25.6" text-anchor="middle" font-family="Jost,Arial,sans-serif" font-size="${f[1].length>3?6.6:7.6}" font-weight="700" fill="#fff">${f[1]}</text></svg>`;
}
async function photosToPdf(files){
  const pages=[];
  for(const f of files){
    const bmp=await createImageBitmap(f),k=Math.min(1,2000/Math.max(bmp.width,bmp.height)),w=Math.round(bmp.width*k),h=Math.round(bmp.height*k);
    const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(bmp,0,0,w,h);
    const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.85));if(!blob)throw new Error('Не удалось обработать фото');
    pages.push({w,h,data:new Uint8Array(await blob.arrayBuffer())});
  }
  const enc=new TextEncoder(),chunks=[],offs=[];let len=0;
  const put=b=>{const u=typeof b==='string'?enc.encode(b):b;chunks.push(u);len+=u.length};
  const obj=(n,body)=>{offs[n]=len;put(n+' 0 obj\n');put(body);put('\nendobj\n')};
  const n=pages.length;put('%PDF-1.4\n');
  obj(1,'<</Type/Catalog/Pages 2 0 R>>');
  obj(2,'<</Type/Pages/Count '+n+'/Kids ['+pages.map((_,i)=>(3+3*i)+' 0 R').join(' ')+']>>');
  pages.forEach((p,i)=>{
    const pw=Math.round(p.w*.75),ph=Math.round(p.h*.75),cs='q '+pw+' 0 0 '+ph+' 0 0 cm /Im0 Do Q';
    obj(3+3*i,'<</Type/Page/Parent 2 0 R/MediaBox [0 0 '+pw+' '+ph+']/Resources<</XObject<</Im0 '+(5+3*i)+' 0 R>>>>/Contents '+(4+3*i)+' 0 R>>');
    obj(4+3*i,'<</Length '+cs.length+'>>\nstream\n'+cs+'\nendstream');
    offs[5+3*i]=len;put((5+3*i)+' 0 obj\n');put('<</Type/XObject/Subtype/Image/Width '+p.w+'/Height '+p.h+'/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length '+p.data.length+'>>\nstream\n');put(p.data);put('\nendstream\nendobj\n');
  });
  const total=3*n+3,xr=len;
  put('xref\n0 '+total+'\n0000000000 65535 f \n'+Array.from({length:total-1},(_,i)=>String(offs[i+1]).padStart(10,'0')+' 00000 n \n').join(''));
  put('trailer\n<</Size '+total+'/Root 1 0 R>>\nstartxref\n'+xr+'\n%%EOF');
  return new File(chunks,'Фото документа.pdf',{type:'application/pdf'});
}
const IMG=/\.(jpe?g|png|webp|bmp|gif)$/i;
const EXT=/\.(docx|doc|xlsx|xls|pdf)$/i,MAXMB=50;
const size=n=>!n?'':n<1024?n+' Б':n<1048576?Math.round(n/1024)+' КБ':(n/1048576).toFixed(1)+' МБ';
const fd=d=>{if(!d)return '';try{return new Date(d).toLocaleDateString('ru-RU',{day:'numeric',month:'short',year:'numeric'})}catch(e){return ''}};
const ext=n=>((String(n).match(/\.([A-Za-z0-9]+)$/)||[])[1]||'').toLowerCase();
const mark=s=>esc(s).replace(/\[\[/g,'<mark>').replace(/\]\]/g,'</mark>');
const loadJs=src=>new Promise((ok,bad)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>bad(new Error('Не удалось загрузить библиотеку просмотра (нет интернета?)'));document.head.appendChild(s)});
const libs={};
const lib=(k,src,test)=>libs[k]||(libs[k]=test()?Promise.resolve():loadJs(src));

/* ============ Данные: сервер ============ */
let sb=null;
async function client(){return sb||(sb=await window.BGSb.load())}
async function fn(name,body){
  const c=await client();const r=await c.functions.invoke(name,{body});
  if(r.error){let m=r.error.message||'Ошибка сервера';try{const j=await r.error.context.json();if(j&&j.error)m=j.error}catch(e){}throw new Error(m)}
  if(r.data&&r.data.error)throw new Error(r.data.error);return r.data;
}
const ck=r=>{if(r.error)throw new Error(r.error.message||'Ошибка');return r.data};
const sha256=async f=>{try{const h=await crypto.subtle.digest('SHA-256',await f.arrayBuffer());return [...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,'0')).join('')}catch(e){return null}};
const DOCSEL='id,object_id,doc_type,title,doc_number,doc_date,keywords,current_version_id,updated_at,deleted_at,parent_id,status,valid_until,signed,paid';
const KIDSEL='id,doc_type,title,doc_number,doc_date,parent_id,updated_at,signed,paid';
/* суммы видит только руководство: колонка amount закрыта для прямого чтения, отдаёт её функция doc_amounts */
async function withAmounts(c,rows){
  if(!rows.length||!isAdmin())return rows;
  try{const a=ck(await c.rpc('doc_amounts',{p_ids:rows.map(r=>r.id)}))||[];const m=new Map(a.map(x=>[x.id,x.amount]));return rows.map(r=>({...r,amount:m.has(r.id)?m.get(r.id):null}))}catch(e){return rows}
}
/* сервер отказал (нет прав) — оставляем след в журнале, чтобы руководство видело попытку */
function denied(c,e,what,id){if(/только руководство/i.test(String(e&&e.message)))c.rpc('log_event',{p_action:'doc.denied',p_details:{what,doc:id}}).then(()=>{},()=>{})}
const live={
  async me(){const c=await client();const {data}=await c.auth.getSession();const u=data.session&&data.session.user;if(!u)return null;
    const r=await c.from('profiles').select('role,active').eq('id',u.id).maybeSingle();
    return r.data&&r.data.active&&['employee','admin'].includes(r.data.role)?{id:u.id,role:r.data.role}:null},
  async objects(){return SECS.slice()},
  async docs(obj,trash){
    const c=await client();let q=c.from('documents').select(DOCSEL);
    if(!trash)q=q.eq('doc_type',obj);
    q=trash?q.not('deleted_at','is',null):q.is('deleted_at',null);
    const ds=await withAmounts(c,ck(await q.order('updated_at',{ascending:false}).limit(1000))||[]);if(!ds.length)return [];
    const vs=ck(await c.from('document_versions').select('id,document_id,version_no,file_name,size_bytes,created_at,comment,index_status,index_error').in('document_id',ds.map(d=>d.id)).order('version_no',{ascending:false}))||[];
    return ds.map(d=>({...d,current:d.current_version_id,versions:vs.filter(v=>v.document_id===d.id)}));
  },
  async contracts(){
    const c=await client();return ck(await c.from('documents').select('id,title,doc_number,doc_date,status,valid_until').eq('doc_type','contract').is('deleted_at',null).order('updated_at',{ascending:false}).limit(500))||[];
  },
  async children(ids){
    if(!ids.length)return [];const c=await client();
    return withAmounts(c,ck(await c.from('documents').select(KIDSEL).in('parent_id',ids).is('deleted_at',null).order('doc_date',{ascending:false,nullsFirst:false}).limit(1000))||[]);
  },
  async attention(){
    const c=await client();
    const cs=ck(await c.from('documents').select('id,title,doc_number,status,valid_until,signed').eq('doc_type','contract').is('deleted_at',null).limit(1000))||[];
    const ks=ck(await c.from('documents').select('id,title,doc_type,doc_number,parent_id,signed,paid').neq('doc_type','contract').is('deleted_at',null).limit(3000))||[];
    return {contracts:cs,kids:ks,unlinked:ks.filter(k=>!k.parent_id)};
  },
  async docFile(id){
    const c=await client();const d=ck(await c.from('documents').select('id,title,doc_number,current_version_id').eq('id',id).maybeSingle());
    if(!d||!d.current_version_id)throw new Error('У документа нет файла');
    const v=ck(await c.from('document_versions').select('id,file_name,version_no').eq('id',d.current_version_id).maybeSingle())||{};
    return {vid:d.current_version_id,file_name:v.file_name,no:v.version_no,title:d.title,doc_number:d.doc_number};
  },
  async parents(ids){
    if(!ids.length)return {};const c=await client();const r={};
    for(const d of ck(await c.from('documents').select('id,parent_id').in('id',ids))||[])r[d.id]=d.parent_id;return r;
  },
  async pack(id){
    const c=await client();
    const ds=ck(await c.from('documents').select('id,title,doc_type,doc_number,current_version_id').or('id.eq.'+id+',parent_id.eq.'+id).is('deleted_at',null))||[];
    const vs=ds.length?ck(await c.from('document_versions').select('id,file_name').in('id',ds.map(d=>d.current_version_id).filter(Boolean))):[];
    return ds.map(d=>({...d,file_name:(vs.find(v=>v.id===d.current_version_id)||{}).file_name,vid:d.current_version_id}));
  },
  async upload(p){
    const c=await client(),vid=crypto.randomUUID(),path=vid+'/file.'+ext(p.file.name),mime=p.file.type||'application/octet-stream';
    const up=await c.storage.from('documents').upload(path,p.file,{contentType:mime,upsert:false});if(up.error)throw new Error(up.error.message);
    const id=ck(await c.rpc('upload_document',{p_document:p.docId||null,p_object:null,p_request:null,p_type:p.type||null,p_title:p.title||null,p_version:vid,p_path:path,p_name:p.file.name,p_mime:mime,p_size:p.file.size,p_sha:await sha256(p.file),p_comment:p.comment||null}));
    if(!p.docId){const m={};if(p.number)m.doc_number=p.number;if(p.date)m.doc_date=p.date;if(p.keywords&&p.keywords.length)m.keywords=p.keywords;if(p.parent)m.parent_id=p.parent;if(isAdmin()){if(p.status)m.status=p.status;if(p.until)m.valid_until=p.until;if(p.signed)m.signed=true;if(p.paid)m.paid=true;if(p.amount)m.amount=p.amount}
      if(Object.keys(m).length)await c.from('documents').update(m).eq('id',id)}
    let idx='',dup='';try{const r=await fn('index-document',{version_id:vid});if(r&&r.duplicates&&r.duplicates.length)dup=' Внимание: такой же файл уже есть в документе «'+r.duplicates[0].title+'»'+(r.duplicates.length>1?' (и ещё '+(r.duplicates.length-1)+')':'')+'.';if(r&&r.status&&r.status!=='done')idx=r.message||''}catch(e){idx='Файл загружен, но не прочитан для поиска: '+e.message}
    if(p.ocr){try{const pages=await p.ocr;if(pages&&pages.some(x=>x.text&&x.text.trim().length>10)){const r=await fn('index-document',{version_id:vid,ocr_pages:pages});if(r&&r.status==='done')idx=''}else idx=idx||'Скан не удалось распознать: поиск по тексту недоступен.'}catch(e){idx='Файл загружен, но распознать скан не получилось: '+e.message}}
    return idx||dup?(idx||'Документ загружен.')+dup:'';
  },
  async update(id,m){const c=await client();try{ck(await c.from('documents').update(m).eq('id',id))}catch(e){denied(c,e,'изменение данных',id);throw e}},
  async setCurrent(vid){const c=await client();ck(await c.rpc('make_current_version',{p_version:vid}))},
  async remove(id){const c=await client();try{ck(await c.rpc('delete_document',{p_id:id}))}catch(e){denied(c,e,'удаление',id);throw e}},
  async restore(id){const c=await client();ck(await c.rpc('restore_document',{p_id:id}))},
  async suggest(q){const c=await client();return ck(await c.rpc('suggest_documents',{q,lim:8}))||[]},
  async history(id,all){const c=await client();return ck(await c.rpc('doc_history',{p_doc:id,p_all:!!all}))||[]},
  async search(f){const c=await client();return ck(await c.rpc('search_documents',{q:f.q,p_object:null,p_type:f.type||null,p_ext:f.ext||null,p_from:f.from||null,p_to:f.to||null,p_old:!!f.old}))||[]},
  async url(vid,mode){return (await fn('doc-access',{version_id:vid,mode})).url},
  async bytes(vid){const r=await fetch(await this.url(vid,'view'));if(!r.ok)throw new Error('Не удалось скачать файл ('+r.status+')');return r.arrayBuffer()}
};

/* ============ Данные: демо (в памяти) ============ */
const D=()=>window.BGDocsDemo;
const mem=new Map();
const demo={
  async me(){try{return JSON.parse(localStorage.getItem('bg_demo_user'))?{id:'demo',role:localStorage.getItem('bg_demo_role')==='employee'?'employee':'admin'}:null}catch(e){return null}},
  async objects(){return SECS.slice()},
  async docs(obj,trash){return D().docs.filter(d=>(trash||d.doc_type===obj)&&!!d.deleted===!!trash).map(d=>({...d,current_version_id:d.current,versions:d.versions.slice().sort((a,b)=>b.version_no-a.version_no)}))},
  async contracts(){return D().docs.filter(d=>d.doc_type==='contract'&&!d.deleted).map(d=>({id:d.id,title:d.title,doc_number:d.doc_number,doc_date:d.doc_date,status:d.status||null,valid_until:d.valid_until||null}))},
  async children(ids){return D().docs.filter(d=>ids.includes(d.parent_id)&&!d.deleted).map(d=>({id:d.id,doc_type:d.doc_type,title:d.title,doc_number:d.doc_number,doc_date:d.doc_date,parent_id:d.parent_id,updated_at:d.updated_at,signed:!!d.signed,paid:!!d.paid,amount:d.amount||null}))},
  async attention(){
    const ds=D().docs.filter(d=>!d.deleted),ks=ds.filter(d=>d.doc_type!=='contract').map(d=>({id:d.id,title:d.title,doc_type:d.doc_type,doc_number:d.doc_number,parent_id:d.parent_id||null,signed:!!d.signed,paid:!!d.paid}));
    return {contracts:ds.filter(d=>d.doc_type==='contract').map(d=>({id:d.id,title:d.title,doc_number:d.doc_number,status:d.status||null,valid_until:d.valid_until||null,signed:!!d.signed})),kids:ks,unlinked:ks.filter(k=>!k.parent_id)};
  },
  async docFile(id){const d=D().docs.find(x=>x.id===id);if(!d)throw new Error('Документ не найден');const v=d.versions.find(x=>x.id===d.current)||d.versions[0];if(!v)throw new Error('У документа нет файла');return {vid:v.id,file_name:v.file_name,no:v.version_no,title:d.title,doc_number:d.doc_number}},
  async parents(ids){const r={};for(const d of D().docs)if(ids.includes(d.id))r[d.id]=d.parent_id||null;return r},
  async pack(id){return D().docs.filter(d=>(d.id===id||d.parent_id===id)&&!d.deleted).map(d=>{const v=d.versions.find(x=>x.id===d.current)||d.versions[0]||{};return {id:d.id,title:d.title,doc_type:d.doc_type,doc_number:d.doc_number,file_name:v.file_name,vid:v.id}})},
  async upload(p){
    const vid='u'+Date.now(),v={id:vid,version_no:1,file_name:p.file.name,size_bytes:p.file.size,created_at:new Date().toISOString(),comment:p.comment||'',index_status:'unsupported'};mem.set(vid,p.file);
    if(p.docId){const d=D().docs.find(x=>x.id===p.docId);v.version_no=Math.max(...d.versions.map(x=>x.version_no))+1;d.versions.push(v);d.current=vid;d.updated_at=v.created_at}
    else D().docs.unshift({id:'d'+Date.now(),object_id:null,doc_type:p.type||'contract',title:p.title||p.file.name,doc_number:p.number||'',doc_date:p.date||'',keywords:p.keywords||[],parent_id:p.parent||null,status:p.status||null,valid_until:p.until||null,signed:!!p.signed,paid:!!p.paid,amount:p.amount||null,current:vid,updated_at:v.created_at,versions:[v]});
    return 'Демо-режим: файл виден только в этом окне, поиск по его тексту работает на сервере.';
  },
  async update(id,m){Object.assign(D().docs.find(d=>d.id===id),m)},
  async setCurrent(vid){const d=D().docs.find(x=>x.versions.some(v=>v.id===vid));d.current=vid;d.updated_at=new Date().toISOString()},
  async remove(id){const x=D().docs.find(d=>d.id===id);x.deleted=true;if(x.doc_type==='contract')D().docs.forEach(k=>{if(k.parent_id===id)k.parent_id=null})}, /* как в БД (миграция 023): акты отвязываются от удалённого договора */
  async restore(id){D().docs.find(d=>d.id===id).deleted=false},
  async suggest(q){const t=q.trim().toLowerCase(),out=[],kws=new Set();
    for(const d of D().docs){if(d.deleted)continue;const cur=d.versions.find(v=>v.id===d.current)||d.versions[0]||{};
      const ti=d.title.toLowerCase(),r=ti.startsWith(t)?0:ti.includes(' '+t)?1:(d.doc_number||'').toLowerCase().startsWith(t)?1:(cur.file_name||'').toLowerCase().startsWith(t)?2:null;
      if(r!==null)out.push({r,kind:'doc',label:d.title,doc_id:d.id,hint:[TYPES[d.doc_type]||'',d.doc_number?'№ '+d.doc_number:''].filter(Boolean).join(' · ')});
      (d.keywords||[]).forEach(k=>{if(k.toLowerCase().startsWith(t)&&!kws.has(k)){kws.add(k);out.push({r:1,kind:'kw',label:k,doc_id:null,hint:'Ключевое слово'})}})}
    return out.sort((a,b)=>a.r-b.r||(a.kind==='kw')-(b.kind==='kw')||a.label.length-b.label.length).slice(0,8)},
  async history(id){const d=D().docs.find(x=>x.id===id);return d?d.versions.map(v=>({id:v.id,at:v.created_at,action:v.version_no>1?'doc.new_version':'doc.upload',details:{version:v.version_no,file:v.file_name},who_name:'Демо',who_email:'demo@example.com'})).reverse():[]},
  async search(f){
    const ws=f.q.toLowerCase().split(/\s+/).filter(Boolean),out=[];
    for(const d of D().docs){if(d.deleted||(f.type&&d.doc_type!==f.type))continue;
      const vs=f.old?d.versions:d.versions.filter(v=>v.id===d.current);
      for(const v of vs){if(f.ext&&ext(v.file_name)!==f.ext)continue;
        const o=null,base={document_id:d.id,version_id:v.id,version_no:v.version_no,title:d.title,object_name:o&&o.name,file_name:v.file_name,doc_type:d.doc_type};
        const src=v.chunksOf||v.id,hit=[];
        for(const c of D().chunks){if(c.v!==src)continue;const t=c.t.toLowerCase();if(ws.every(w=>t.includes(w))){
          const sn=c.t.replace(new RegExp('('+ws.map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')','gi'),'[[$1]]');
          hit.push({...base,location:c.s?'Вкладка «'+c.s+'», ячейка '+c.r:c.p?'Страница '+c.p:c.h?'Колонтитул':'Раздел «'+(c.c||'документ')+'»',snippet:sn,rank:1})}}
        out.push(...hit.slice(0,5));
        if(!hit.length&&(d.title.toLowerCase().includes(f.q.toLowerCase())||String(d.doc_number).toLowerCase()===f.q.toLowerCase()))out.push({...base,location:'Название и реквизиты',snippet:d.title,rank:2});
      }}
    return out;
  },
  async url(vid){const v=D().docs.flatMap(d=>d.versions).find(x=>x.id===vid);if(v&&v.url)return v.url;const f=mem.get(vid);if(f)return URL.createObjectURL(f);throw new Error('Файл недоступен')},
  async bytes(vid){const f=mem.get(vid);if(f)return f.arrayBuffer();const r=await fetch(await this.url(vid));if(!r.ok)throw new Error('Не удалось открыть демо-файл (запустите сайт через Live Server)');return r.arrayBuffer()}
};
const api=LIVE?live:demo;

/* ============ Состояние и каркас ============ */
const S={page:null,grpOpen:new Set(),flt:{q:'',status:'',signed:'',year:'',free:false,per:'',rest:''},lim:30,att:null,hitPar:{},contracts:[],kids:{},kidsOpen:new Set(),upParent:null,upType:null,flash:null,hist:new Set(),histAll:false,up:false,me:null,objects:[],obj:null,trash:false,docs:[],open:new Set(),edit:null,hits:null,fl:false,f:{q:'',all:false,type:'',ext:'',from:'',to:'',old:false}};
const isAdmin=()=>S.me&&S.me.role==='admin';
const msg=t=>{root.innerHTML=`<div class="fcard"><p class="demo" style="margin:0">${t}</p></div>`};
const fail=(e,el)=>{note(el||$('d-msg'),(e&&e.message)||String(e))};
const objName=id=>{const o=SECS.find(x=>x.id===id);return o?o.name:''};
const DEP=t=>DEPS.includes(t);
const daysTo=d=>{if(!d)return null;const t=new Date(String(d).slice(0,10)+'T00:00:00'),n=new Date();n.setHours(0,0,0,0);return Math.round((t-n)/864e5)};
const safeName=t=>String(t||'').replace(/[\\/:*?"<>|\r\n]+/g,' ').replace(/\s+/g,' ').trim().slice(0,120);
const niceName=(d,file)=>{const e=ext(file||'');return safeName(d.title)?(safeName(d.title)+(d.doc_number&&!String(d.title).includes(d.doc_number)?' № '+safeName(d.doc_number):'')+(e?'.'+e:'')):(file||'document')};
const cLabel=c=>(c.doc_number?'№ '+c.doc_number+' · ':'')+c.title+(c.doc_date?' · '+fd(c.doc_date):'');
const contractOpts=(sel,skip)=>'<option value="">— не привязан к договору —</option>'+S.contracts.filter(c=>c.id!==skip).map(c=>`<option value="${esc(c.id)}" ${c.id===sel?'selected':''}>${esc(cLabel(c))}</option>`).join('');
const normNo=v=>String(v||'').toLowerCase().replace(/no\.?|№/g,'').replace(/[^a-zа-яё0-9\/]/g,'');

async function access(){
  let me=null;try{if(!LIVE||window.BGSb)me=await api.me()}catch(e){}
  S.me=me;return me;
}
async function render(){
  if(!root)return;
  if(!(await access())){msg('Раздел для сотрудников. Войдите в аккаунт.');return}
  root.classList.toggle('emp',!isAdmin());
  if(!LIVE&&!D()){try{await loadJs('js/docs-demo.js')}catch(e){msg('Не удалось загрузить демо-данные.');return}}
  root.innerHTML='<p class="demo">Загрузка…</p>';
  try{S.objects=await api.objects()}catch(e){msg('Не удалось загрузить разделы: '+esc(e.message));return}
  if(!S.obj||!S.objects.some(o=>o.id===S.obj))S.obj=S.objects[0]?S.objects[0].id:null;
  shell();await view();
}

/* ============ Каркас: поиск всегда сверху, под ним папки или результаты ============ */
const typeOpts=(sel,all)=>(all?`<option value="">Любой тип</option>`:'')+Object.entries(TYPES).map(([k,v])=>`<option value="${k}" ${k===sel?'selected':''}>${v}</option>`).join('');
const nFilters=()=>['type','ext','from','to'].filter(k=>S.f[k]).length+(S.f.old?1:0)+(S.f.all?1:0);

function shell(){
  const f=S.f;
  root.innerHTML=`
  <form class="fcard dsb" id="d-sf" role="search" novalidate>
    <div class="dsrow">
      <div class="dsq"><input id="s-q" type="search" value="${esc(f.q)}" placeholder="Поиск" autocomplete="off" aria-label="Поиск по документам" role="combobox" aria-expanded="false" aria-controls="s-sg" aria-autocomplete="list"><ul id="s-sg" class="dsg" role="listbox" hidden></ul></div>
      <button class="btn p" type="submit">Найти</button>
      <button class="btn o" type="button" id="s-fl" aria-expanded="${S.fl}" aria-controls="s-filters"></button>
    </div>
    <div class="dflt cols" id="s-filters" ${S.fl?'':'hidden'}>
      <label>Тип документа<select id="s-type">${typeOpts(f.type,true)}</select></label>
      <label>Формат файла<select id="s-ext"><option value="">Любой</option>${[['xlsx','Excel (xlsx)'],['xls','Excel (xls)'],['docx','Word'],['pdf','PDF']].map(([x,l])=>`<option value="${x}" ${f.ext===x?'selected':''}>${l}</option>`).join('')}</select></label>
      <label>Дата документа: с<input id="s-from" type="date" value="${esc(f.from)}"></label>
      <label>по<input id="s-to" type="date" value="${esc(f.to)}"></label>
      <label class="chk"><input id="s-old" type="checkbox" ${f.old?'checked':''}> Искать и в старых версиях</label>
    </div>
    <p class="dhint">Ищем внутри Excel (все вкладки), Word и PDF, а также по названию, номеру и ключевым словам.</p>
  </form>
  <p class="err" id="d-msg" role="alert"></p>
  <div id="d-view"></div>`;
  const label=()=>{const n=nFilters();$('s-fl').textContent='Фильтры'+(n?' ('+n+')':'')};label();
  $('s-fl').onclick=()=>{S.fl=!S.fl;$('s-filters').hidden=!S.fl;$('s-fl').setAttribute('aria-expanded',S.fl)};
  suggestBox();
  $('d-sf').onsubmit=async e=>{
    e.preventDefault();note($('d-msg'),'');
    Object.assign(S.f,{q:$('s-q').value.trim(),type:$('s-type').value,ext:$('s-ext').value,from:$('s-from').value,to:$('s-to').value,old:$('s-old').checked});label();
    if(!S.f.q){S.hits=null;return view()}
    const b=e.target.querySelector('button[type=submit]');b.disabled=true;$('d-view').innerHTML='<p class="demo">Ищем…</p>';
    try{S.hitsType=S.f.type||'';S.hits=await api.search({...S.f,type:S.hitsType});drawHits()}catch(x){S.hits=null;await view();fail(x)}b.disabled=false;
  };
}
/* подсказки при вводе, как в YouTube: набираете «ку» — появляются документы и слова, которые так начинаются */
function suggestBox(){
  const q=$('s-q'),ul=$('s-sg'),form=$('d-sf');if(!q||!ul)return;
  let items=[],act=-1,tm=null,seq=0;
  const hide=()=>{ul.hidden=true;q.setAttribute('aria-expanded','false');act=-1;q.removeAttribute('aria-activedescendant')};
  const hl=(t,p)=>{const i=t.toLowerCase().indexOf(p.toLowerCase());return i<0?esc(t):esc(t.slice(0,i+p.length))+'<b>'+esc(t.slice(i+p.length))+'</b>'};
  const draw=p=>{
    if(!items.length){hide();return}
    ul.innerHTML=items.map((x,i)=>`<li role="option" id="sg${i}" data-i="${i}" aria-selected="false"><svg viewBox="0 0 24 24" aria-hidden="true">${x.kind==='kw'?'<path d="M20 12l-8 8-8-8V4h8z"/><circle cx="8.5" cy="8.5" r="1.2"/>':'<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'}</svg><span class="sgt">${hl(x.label,p)}</span>${x.hint?`<span class="sgh">${esc(x.hint)}</span>`:''}</li>`).join('');
    ul.hidden=false;q.setAttribute('aria-expanded','true');act=-1;
  };
  const mark=n=>{act=n;[...ul.children].forEach((li,i)=>{li.classList.toggle('on',i===n);li.setAttribute('aria-selected',i===n)});if(n>=0){q.setAttribute('aria-activedescendant','sg'+n);ul.children[n].scrollIntoView({block:'nearest'})}else q.removeAttribute('aria-activedescendant')};
  const pick=i=>{const x=items[i];if(!x)return;q.value=x.label;hide();form.requestSubmit()};
  q.addEventListener('input',()=>{
    clearTimeout(tm);const p=q.value.trim();
    if(!p){items=[];hide();return}
    tm=setTimeout(async()=>{const my=++seq;let r=[];try{r=await api.suggest(p)}catch(e){}if(my!==seq||q.value.trim()!==p)return;items=r;draw(p)},140);
  });
  q.addEventListener('keydown',e=>{
    if(ul.hidden)return;
    if(e.key==='ArrowDown'){e.preventDefault();mark((act+1)%items.length)}
    else if(e.key==='ArrowUp'){e.preventDefault();mark(act<=0?items.length-1:act-1)}
    else if(e.key==='Enter'&&act>=0){e.preventDefault();pick(act)}
    else if(e.key==='Escape'){hide()}
  });
  ul.addEventListener('mousedown',e=>{e.preventDefault()});   /* не терять фокус поля */
  ul.addEventListener('click',e=>{const li=e.target.closest('li[data-i]');if(li)pick(+li.dataset.i)});
  ul.addEventListener('mousemove',e=>{const li=e.target.closest('li[data-i]');if(li&&+li.dataset.i!==act)mark(+li.dataset.i)});
  q.addEventListener('blur',()=>setTimeout(hide,120));
  q.addEventListener('focus',()=>{if(items.length&&q.value.trim())draw(q.value.trim())});
  form.addEventListener('submit',()=>{clearTimeout(tm);seq++;hide()});
}
async function view(){
  if(S.hits)return drawHits();
  await loadDocs();drawDocs();
}
async function loadDocs(){
  S.docs=[];S.kids={};if(!S.obj)return;
  try{
    S.docs=await api.docs(S.obj,S.trash);
    S.contracts=await api.contracts();
    S.att=S.trash?null:await api.attention();
    if(S.obj==='contract'&&!S.trash&&S.docs.length)for(const k of await api.children(S.docs.map(d=>d.id)))(S.kids[k.parent_id]=S.kids[k.parent_id]||[]).push(k);
  }catch(e){fail(e)}
}

/* ============ Результаты поиска ============ */
function drawHits(){
  $('d-view').innerHTML=`<div class="dreshead"><div><b>Результаты по запросу «${esc(S.f.q)}»</b><span class="sub">${S.hits.length?'Найдено: '+S.hits.length+'. Нажмите на результат, чтобы открыть файл в нужном месте.':''}</span><span class="sub">${S.hitsType?'Ищем только в разделе «'+esc(objName(S.hitsType)||TYPES[S.hitsType]||'')+'». ':'Ищем во всех разделах. '}${S.hitsType&&!S.f.type?'<button class="lnk" type="button" id="s-allsec">Искать во всех разделах</button>':''}</span></div><button class="btn o sm" type="button" id="s-clear">Сбросить поиск</button></div>${hitsHtml(S.hits)}`;
  const as=$('s-allsec');if(as)as.onclick=()=>{S.f.all=true;const c=$('s-all');if(c)c.checked=true;$('d-sf').requestSubmit()};
  $('s-clear').onclick=()=>{S.hits=null;S.f.q='';$('s-q').value='';view()};
  fillHitCtr();
  $('d-view').querySelector('.dhits')&&($('d-view').querySelector('.dhits').onclick=async e=>{
    const g=e.target.closest('[data-hitc]');
    if(g){S.hits=null;S.f.q='';$('s-q').value='';S.obj='contract';S.kidsOpen.add(g.dataset.hitc);S.flash=g.dataset.hitc;S.open.clear();S.edit=null;S.up=false;await view();return scrollFlash()}
    const b=e.target.closest('[data-hit]');if(!b)return;const h=S.hits[+b.dataset.hit];openViewer({versionId:h.version_id,title:h.title,file:h.file_name,no:h.version_no,target:target(h)})});
}
async function fillHitCtr(){
  try{
    const ids=[...new Set((S.hits||[]).map(h=>h.document_id))];if(!ids.length)return;
    const par=await api.parents(ids);if(!S.contracts.length)S.contracts=await api.contracts();
    document.querySelectorAll('.hitctr[data-hp]').forEach(el=>{
      const pid=par[el.dataset.hp],c=pid&&S.contracts.find(x=>x.id===pid);
      if(c){el.innerHTML='Договор: <button type="button" class="lnk" data-hitc="'+esc(c.id)+'">'+esc(cLabel(c))+'</button>';el.hidden=false}
    });
  }catch(e){}
}
function target(h){
  const loc=h.location||'',m1=loc.match(/Вкладка «(.+)», ячейка ([A-Z]+\d+)/),m2=loc.match(/Страница (\d+)/);
  const words=[...String(h.snippet||'').matchAll(/\[\[(.+?)\]\]/g)].map(x=>x[1]);
  return m1?{sheet:m1[1],cell:m1[2],words}:m2?{page:+m2[1],words}:{words};
}
function hitsHtml(h){
  if(!h.length)return '<div class="fcard"><p class="empty" style="margin:0">Ничего не нашли. Попробуйте другое слово или уберите фильтры.</p></div>';
  return '<ul class="dhits">'+h.map((x,i)=>`<li><button type="button" data-hit="${i}" class="fcard"><span class="dhl">${fico(x.file_name,26)}<span class="dhb">
   <b>${esc(x.title)}</b><span class="sub">${esc(TYPES[x.doc_type]||'')} · ${esc(x.file_name)}${x.version_no?' · версия '+x.version_no:''}</span>
   <span class="loc">${esc(x.location)}</span><span class="snip">${mark(x.snippet)}</span></span></span></button><p class="hitctr" data-hp="${esc(x.document_id)}" hidden></p></li>`).join('')+'</ul>';
}

/* ============ Документы по разделам ============ */
function pageHtml(d){
  const kids=S.kids[d.id]||[],cur=d.versions.find(v=>v.id===d.current)||d.versions[0]||{};
  const meta=[TYPES[d.doc_type]||'',d.doc_number?'№ '+d.doc_number:'',d.doc_date?fd(d.doc_date):'',d.doc_type==='invoice'&&d.amount?money(d.amount):''].filter(Boolean).join(' · ');
  return `<div class="dpagewrap" id="d-list">
   <button type="button" class="lnk dpageback" id="d-pageback">← Назад к списку</button>
   <div class="fcard ditem dpagecard" data-id="${esc(d.id)}">
    <div class="dh"><div class="dhl">${fico(cur.file_name)}<div><b class="dt">${esc(d.title)}</b>${meta?`<span class="sub">${esc(meta)}</span>`:''}</div></div>
     <div class="dbadges">${badges(d)}</div></div>
    <div class="dfr"><p class="dfile">${esc(cur.file_name||'')} <small>${size(cur.size_bytes)} · обновлён ${fd(d.updated_at)}</small></p>
     <div class="row-act">
      <button class="btn p sm" type="button" data-act="view" data-v="${esc(cur.id)}">Открыть</button>
      <button class="btn o sm" type="button" data-act="dl" data-v="${esc(cur.id)}" data-n="${esc(niceName(d,cur.file_name))}">Скачать</button>
      <details class="dmenu"><summary class="btn o sm">Ещё</summary><div class="dmenup">
       <button type="button" data-act="vers">Версии и обновление файла (${d.versions.length})</button>
       <button type="button" data-act="hist">История документа</button>
       <button type="button" data-act="edit">Изменить название и данные</button>
       ${isAdmin()?'<button type="button" data-act="del" class="danger">Удалить</button>':''}</div></details>
     </div></div>
    ${(d.keywords||[]).length?`<p class="dkw">${d.keywords.map(k=>`<span>${esc(k)}</span>`).join('')}</p>`:''}
    ${S.up&&S.upParent===d.id?uploadForm():''}
    ${kidsHtml(d,kids)}
    ${S.edit===d.id?editHtml(d):''}${S.open.has(d.id)?versHtml(d):''}${S.hist.has(d.id)?'<div class="dpanel dhist" data-hist="'+esc(d.id)+'"><p class="demo">Загрузка истории…</p></div>':''}
   </div></div>`;
}
function drawDocs(){
  const trash=S.trash,body=$('d-view'),n=S.docs.length,sf=$('d-sf');
  if(S.page){
    const d=S.docs.find(x=>x.id===S.page);
    if(!d){S.page=null}else{
      if(sf)sf.style.display='none';
      body.innerHTML=pageHtml(d);
      $('d-pageback').onclick=()=>{S.page=null;S.up=false;drawDocs()};
      bindUpload();bindList();
      document.querySelectorAll('.ditem [data-hist]').forEach(b=>fillHist(b.closest('.ditem')));
      window.scrollTo({top:0,behavior:'smooth'});
      return;
    }
  }
  if(sf)sf.style.display='';
  const word=n%10===1&&n%100!==11?'документ':(n%10>=2&&n%10<=4&&(n%100<10||n%100>=20)?'документа':'документов');
  body.innerHTML=`<div class="dgrid">
   <aside class="fcard dobj"><h3>Разделы</h3>
    <select id="d-objsel" class="dobjsel" aria-label="Раздел">${S.objects.map(o=>`<option value="${esc(o.id)}" ${o.id===S.obj?'selected':''}>${o.id==='contract'?'':'↳ '}${esc(o.name)}</option>`).join('')}</select>
    <ul id="d-objs">${S.objects.map(o=>`<li class="${o.id==='contract'?'dmain0':'dsub'}"><button type="button" data-obj="${esc(o.id)}" class="${o.id===S.obj?'on':''}">${esc(o.name)}</button></li>`).join('')}</ul>
    ${isAdmin()?`<button class="lnk dtrash" type="button" id="d-trash">${trash?'← Назад к документам':'<svg class="dtico" viewBox="0 0 24 24" aria-hidden="true" width="16" height="16"><path d="M4 7h16M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7M6 7l1 13a2 2 0 0 0 2 1.9h6a2 2 0 0 0 2-1.9l1-13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 11v6M14 11v6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg> Корзина'}</button>`:''}
   </aside>
   <div class="dmain">
    ${S.obj?`<div class="dmh"><div><h3>${trash?'Корзина (все разделы)':esc(objName(S.obj))}</h3><span class="sub">${n?n+' '+word:(trash?'Пусто':'Пока нет документов')}</span></div>
      ${trash?'':`<button class="btn ${S.up?'o':'p'}" type="button" id="d-upbtn" aria-expanded="${S.up}">${S.up?'Закрыть форму':'＋ Загрузить документ'}</button>`}</div>`:''}
    ${trash?'<p class="demo" style="margin:0">Удалённые документы. Восстановить может руководство.</p>':uploadForm()}
    ${attHtml()}${fltHtml()}
    <div id="d-list">${listHtml()}</div>
   </div></div>`;
  const pick=async id=>{S.flt={q:'',status:'',signed:'',year:'',free:false,per:'',rest:''};S.lim=30;S.obj=id;S.open.clear();S.edit=null;S.up=false;S.upParent=null;S.upType=null;await loadDocs();drawDocs()};
  $('d-objs').onclick=e=>{const b=e.target.closest('button[data-obj]');if(b)pick(b.dataset.obj)};
  $('d-objsel').onchange=e=>pick(e.target.value);
  const tr=$('d-trash');if(tr)tr.onclick=async()=>{S.trash=!S.trash;S.up=false;S.open.clear();S.edit=null;await loadDocs();drawDocs()};
  bindUpload();bindList();bindFlt();
  document.querySelectorAll('.ditem [data-hist]').forEach(b=>fillHist(b.closest('.ditem')));
}
function bindFlt(){
  const redo=()=>{const l=$('d-list');if(l){l.innerHTML=listHtml();document.querySelectorAll('.ditem [data-hist]').forEach(b=>fillHist(b.closest('.ditem')))}const c=$('d-fl');if(c){const w=$('f-clear');if(w)w.hidden=!fltOn();else if(fltOn())drawDocs()}};
  const on=(id,k,ev,get)=>{const e=$(id);if(e)e.addEventListener(ev,()=>{S.flt[k]=get(e);S.lim=30;redo()})};
  on('f-q','q','input',e=>e.value);on('f-status','status','change',e=>e.value);on('f-signed','signed','change',e=>e.value);on('f-year','year','change',e=>e.value);on('f-per','per','change',e=>e.value);on('f-rest','rest','change',e=>e.value);on('f-free','free','change',e=>e.checked);
  const clr=()=>{S.flt={q:'',status:'',signed:'',year:'',free:false,per:'',rest:''};S.lim=30;drawDocs()};
  const tg=$('f-tog');if(tg)tg.onclick=()=>{S.flOpen=!S.flOpen;const w=$('d-fl');if(w)w.classList.toggle('open',S.flOpen);tg.setAttribute('aria-expanded',String(S.flOpen))};
  const cnt=()=>{const t=$('f-tog');if(!t)return;const f=S.flt,n=[f.status,f.signed,f.year,f.free,f.per,f.rest].filter(Boolean).length;t.classList.toggle('on',!!n);let b=t.querySelector('.dflc');if(!n){if(b)b.remove();return}if(!b){b=document.createElement('span');b.className='dflc';t.appendChild(b)}b.textContent=n};
  ['f-status','f-signed','f-year','f-per','f-rest','f-free'].forEach(id=>{const e=$(id);if(e)e.addEventListener('change',cnt)});
  const c=$('f-clear');if(c)c.onclick=clr;const c2=$('f-clear2');if(c2)c2.onclick=clr;
  const mo=$('f-more');if(mo)mo.onclick=()=>{S.lim+=30;const l=$('d-list');if(l){l.innerHTML=listHtml();bindFlt()}};
  const at=document.querySelector('.datt');if(at)at.onclick=async e=>{
    if(e.target.closest('#att-all')){S.attAll=!S.attAll;const d=document.querySelector('.datt');if(d)d.outerHTML=attHtml();bindFlt();return}
    const b=e.target.closest('button[data-go]');if(!b)return;
    S.flt={q:'',status:'',signed:'',year:'',free:false,per:'',rest:''};S.lim=30;
    if(b.dataset.go==='c'){S.obj='contract';S.page=b.dataset.id}else{S.obj=b.dataset.t;S.flash=b.dataset.id}
    S.open.clear();S.edit=null;S.up=false;await loadDocs();drawDocs();scrollFlash();
  };
}
function uploadForm(){
  if(!S.obj||!S.up)return '';
  const pc=S.upParent&&S.contracts.find(c=>c.id===S.upParent);
  const t0=S.upType||S.obj;
  return `<div class="fcard dup"><h3>${pc?'Документ к договору «'+esc(pc.title)+'»':'Загрузить в «'+esc(objName(S.obj))+'»'}</h3>
   <form class="form" id="d-up" novalidate>
    <label class="drop" id="u-drop"><input id="u-file" type="file" accept=".docx,.doc,.xlsx,.xls,.pdf,image/*" multiple><span class="dropt"><b>Выберите файл</b>, сфотографируйте или перетащите сюда</span><span class="drops" id="u-fn">Word, Excel или PDF, до ${MAXMB} МБ</span></label>
    <p class="demo" id="u-smart" aria-live="polite" style="margin:0"></p>
    <label>Название <small>(можно не заполнять — возьмём имя файла)</small><input id="u-title" maxlength="250"></label>
    <label>Тип документа<select id="u-type">${typeOpts(t0)}</select></label>
    <label id="u-plab" ${DEP(t0)?'':'hidden'}>К какому договору относится<select id="u-parent">${contractOpts(S.upParent)}</select></label>
    <div class="cols adm-only" id="u-cbox" ${t0==='contract'?'':'hidden'}><label>Статус договора<select id="u-status">${Object.entries(STAT).map(([k,v])=>`<option value="${k}" ${k==='active'?'selected':''}>${v[0]}</option>`).join('')}</select></label>
     <label>Действует до<input id="u-until" type="date"></label></div>
    <label class="chk adm-only"><input id="u-signed" type="checkbox"> Подписан (загружаю подписанный экземпляр)</label>
    <label class="chk adm-only" id="u-paidl" ${t0==='invoice'?'':'hidden'}><input id="u-paid" type="checkbox"> Оплачен</label>
    <p class="demo" id="u-phint" style="margin:0" hidden>Договор не выбран: документ не попадёт в состав договора. Привязать можно и позже: «Ещё → Изменить название и данные».</p>
    <details class="dmore"><summary>Номер, дата, ключевые слова</summary>
     <div class="cols"><label class="adm-only">Сумма, ₸<input id="u-amount" inputmode="decimal" maxlength="20"></label><label>Номер<input id="u-num" maxlength="60"></label><label>Дата документа<input id="u-date" type="date"></label>
     <label class="full">Ключевые слова (через запятую)<input id="u-kw" maxlength="200"></label></div>
     <p class="demo" style="margin-top:6px">Номер, дату, тип и ключевые слова мы подставляем из файла сами: проверьте их перед загрузкой.</p></details>
    <div class="act"><button class="btn p" type="submit">Загрузить</button><button class="btn o" type="button" id="u-cancel">Отмена</button><span class="err" id="u-err" role="alert"></span></div>
   </form></div>`;
}
/* промахнулись мимо поля — браузер не должен открывать файл вместо страницы */
if(!window.__bgNoDrop){window.__bgNoDrop=1;['dragover','drop'].forEach(t=>window.addEventListener(t,e=>{if(e.dataTransfer&&[...(e.dataTransfer.types||[])].includes('Files')&&!(e.target.closest&&e.target.closest('.drop')))e.preventDefault()}))}
function bindUpload(){
  const tb=$('d-upbtn');if(tb)tb.onclick=()=>{S.up=!S.up;S.upParent=null;S.upType=null;drawDocs()};
  const f=$('d-up');if(!f)return;
  const inp=$('u-file'),drop=$('u-drop'),fn=$('u-fn');
  const show=()=>{const x=inp.files[0];fn.textContent=x?x.name+' · '+size(x.size):'Word, Excel или PDF, до '+MAXMB+' МБ';drop.classList.toggle('has',!!x)};
  let job=null;
  const setv=(id,v,force)=>{const e=$(id);if(e&&v&&(force||!e.value.trim())){e.value=v;return true}return false};
  const syncParent=()=>{
    const dep=DEP($('u-type').value);$('u-plab').hidden=!dep;$('u-cbox').hidden=$('u-type').value!=='contract';$('u-paidl').hidden=$('u-type').value!=='invoice';
    $('u-phint').hidden=!(dep&&!$('u-parent').value&&S.contracts.length>0);
  };
  $('u-type').addEventListener('change',syncParent);$('u-parent').addEventListener('change',syncParent);syncParent();
  const fill=g=>{
    const done=[];
    if(setv('u-title',g.title))done.push('название');
    if(g.type&&TYPES[g.type]&&$('u-type').value!==g.type){$('u-type').value=g.type;done.push('тип');syncParent()}
    if(g.contractRef&&DEP($('u-type').value)&&!$('u-parent').value){
      let m=S.contracts.filter(c=>normNo(c.doc_number)===normNo(g.contractRef));
      if(m.length>1&&g.contractDate)m=m.filter(c=>String(c.doc_date||'').slice(0,10)===g.contractDate);
      if(m.length===1){$('u-parent').value=m[0].id;done.push('договор')}
    }
    if(setv('u-num',g.number))done.push('номер');
    if(setv('u-date',g.date))done.push('дату');
    if(g.keywords&&g.keywords.length&&!$('u-kw').value.trim()){$('u-kw').value=g.keywords.join(', ');done.push('ключевые слова')}
    const d=f.querySelector('details.dmore');if(d&&done.length)d.open=true;
    return done;
  };
  const smart=async file=>{
    job=null;if(!window.BGSmart||!file||!EXT.test(file.name))return;
    const msg=$('u-smart');if(msg)msg.textContent='Читаем файл…';
    try{
      const r=await window.BGSmart.readText(file);if(inp.files[0]!==file)return;
      const g=window.BGSmart.guess(r.text,file.name),done=fill(g);
      if(msg)msg.textContent=done.length?'Подставили из файла: '+done.join(', ')+'. Проверьте и исправьте при необходимости.':'';
      if(r.scan&&/\.pdf$/i.test(file.name)){
        const upd=(i,n)=>{if(inp.files[0]===file&&msg)msg.textContent='Это скан. Распознаём текст: страница '+Math.min(i+1,n)+' из '+n+'…'};
        const p=window.BGSmart.ocrPdf(file,upd,30).then(pages=>{
          if(inp.files[0]===file){const t=pages.map(x=>x.text).join('\n'),d2=fill(window.BGSmart.guess(t,file.name));
            if(msg)msg.textContent='Скан распознан: теперь документ ищется по тексту.'+(d2.length?' Подставили: '+d2.join(', ')+'.':'')}
          return pages});
        p.catch(e=>{if(msg)msg.textContent='Скан не удалось распознать ('+e.message+'). Документ найдётся только по названию и реквизитам.'});
        job=p;
      }
    }catch(e){if(msg)msg.textContent=''}
  };
  const intake=async()=>{
    const fs=[...inp.files];
    if(fs.length&&fs.every(f=>IMG.test(f.name)||/^image\//.test(f.type))){
      const msg=$('u-smart');if(msg)msg.textContent='Превращаем фото в PDF…';
      try{const pdf=await photosToPdf(fs),dt=new DataTransfer();dt.items.add(pdf);inp.files=dt.files}
      catch(e){inp.value='';if(msg)msg.textContent='';note($('u-err'),'Не удалось открыть фото: '+e.message+'. Попробуйте снимок в формате JPG или PNG.');show();return}
    }else if(fs.length>1){const dt=new DataTransfer();dt.items.add(fs[0]);inp.files=dt.files}
    show();smart(inp.files[0]);
  };
  inp.onchange=intake;
  ['dragenter','dragover'].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.add('over')}));
  ['dragleave','drop'].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.remove('over')}));
  drop.addEventListener('drop',e=>{if(e.dataTransfer&&e.dataTransfer.files.length){try{inp.files=e.dataTransfer.files}catch(x){}intake()}});
  $('u-cancel').onclick=()=>{S.up=false;S.upParent=null;S.upType=null;drawDocs()};
  f.onsubmit=async e=>{
    e.preventDefault();const er=$('u-err'),file=inp.files[0];
    const bad=checkFile(file);if(bad){note(er,bad);return}
    const b=f.querySelector('button[type=submit]');b.disabled=true;note(er,job?'Загружаем файл и дожидаемся распознавания скана…':'Загружаем и читаем файл…',true);
    try{
      const ptype=$('u-type').value,parent=DEP(ptype)?($('u-parent').value||null):null;
      const isCt=ptype==='contract'&&isAdmin(),A=isAdmin(),w=await api.upload({file,parent,status:isCt?$('u-status').value:null,until:isCt?$('u-until').value:'',signed:A&&$('u-signed').checked,paid:A&&ptype==='invoice'&&$('u-paid').checked,amount:A?parseAmt($('u-amount').value):null,title:$('u-title').value.trim(),type:ptype,number:$('u-num').value.trim(),date:$('u-date').value,keywords:$('u-kw').value.split(',').map(s=>s.trim()).filter(Boolean),ocr:job});
      S.up=false;const ut=$('u-type').value;
      if(parent){S.obj='contract';S.kidsOpen.add(parent);S.flash=parent;S.grpOpen.add(parent+':'+ut)}else if(TYPES[ut])S.obj=ut;
      S.upParent=null;S.upType=null;await loadDocs();drawDocs();note($('d-msg'),w||'Документ загружен.',!w);scrollFlash();
    }catch(x){note(er,x.message);b.disabled=false}
  };
}
function checkFile(f){
  if(!f)return 'Выберите файл.';
  if(!EXT.test(f.name))return 'Допустимы файлы Word, Excel и PDF или фото документа.';
  if(f.size>MAXMB*1048576)return 'Файл больше '+MAXMB+' МБ.';
  if(!f.size)return 'Файл пустой.';
  return '';
}
function flt(){
  const f=S.flt,q=f.q.trim().toLowerCase();
  return S.docs.filter(d=>{
    if(q&&!(String(d.title).toLowerCase().includes(q)||String(d.doc_number||'').toLowerCase().includes(q)))return false;
    if(f.status&&d.status!==f.status)return false;
    if(f.signed==='y'&&!d.signed)return false;if(f.signed==='n'&&d.signed)return false;
    if(f.year&&String(d.doc_date||'').slice(0,4)!==f.year)return false;
    if(f.free&&(d.parent_id||!DEP(d.doc_type)))return false;
    if(f.rest&&d.doc_type==='contract'){const n=d.status==='closed'?0:leftover(d,S.kids[d.id]||[]).length;if(f.rest==='rest'&&!n)return false;if(f.rest==='ok'&&n)return false}
    if(f.per&&(Date.now()-new Date(d.updated_at).getTime())>f.per*864e5)return false;
    return true;
  });
}
const fltOn=()=>{const f=S.flt;return !!(f.q||f.status||f.signed||f.year||f.free||f.per||f.rest)};
function fltHtml(){
  if(!S.docs.length&&!fltOn())return '';
  const f=S.flt;
  if(S.trash)return `<div class="dfl" id="d-fl">
   <label class="dflq"><span class="sr">Фильтр по названию или номеру</span><input id="f-q" type="search" placeholder="Фильтр по названию или номеру" value="${esc(f.q)}" autocomplete="off"></label>
   ${fltOn()?'<button type="button" class="lnk" id="f-clear">Сбросить</button>':''}</div>`;
  const years=[...new Set(S.docs.map(d=>String(d.doc_date||'').slice(0,4)).filter(Boolean))].sort().reverse(),isC=S.obj==='contract';
  const nf=[f.status,f.signed,f.year,f.free,f.per,f.rest].filter(Boolean).length;
  return `<div class="dfl${S.flOpen?' open':''}" id="d-fl">
   <div class="dflr"><label class="dflq"><span class="sr">Фильтр по названию или номеру</span><input id="f-q" type="search" placeholder="${isC?'Поиск договора':'Поиск документа'}" value="${esc(f.q)}" autocomplete="off"></label>
   <button type="button" class="dflb${nf?' on':''}" id="f-tog" aria-expanded="${S.flOpen?'true':'false'}" aria-controls="f-x" title="Фильтры"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg><span class="sr">Фильтры</span>${nf?`<span class="dflc">${nf}</span>`:''}</button></div>
   <div class="dflx" id="f-x">
   ${isC?`<label><span class="sr">Что осталось</span><select id="f-rest"><option value="">Все договоры</option><option value="rest" ${f.rest==='rest'?'selected':''}>Есть что доделать</option><option value="ok" ${f.rest==='ok'?'selected':''}>Всё подписано и оплачено</option></select></label>`:''}
   ${isC?`<label><span class="sr">Статус</span><select id="f-status"><option value="">Любой статус</option>${Object.entries(STAT).map(([k,v])=>`<option value="${k}" ${f.status===k?'selected':''}>${v[0]}</option>`).join('')}</select></label>`:''}
   <label><span class="sr">Подпись</span><select id="f-signed"><option value="">Подписанные и нет</option><option value="y" ${f.signed==='y'?'selected':''}>Только подписанные</option><option value="n" ${f.signed==='n'?'selected':''}>Ждут подписи</option></select></label>
   ${years.length>1?`<label><span class="sr">Год</span><select id="f-year"><option value="">Все годы</option>${years.map(y=>`<option ${f.year===y?'selected':''}>${y}</option>`).join('')}</select></label>`:''}
   <label><span class="sr">Период</span><select id="f-per"><option value="">За всё время</option><option value="30" ${f.per==='30'?'selected':''}>Изменены за 30 дней</option><option value="7" ${f.per==='7'?'selected':''}>Изменены за 7 дней</option></select></label>
   ${isC?'':`<label class="chk"><input id="f-free" type="checkbox" ${f.free?'checked':''}> Без договора</label>`}
   ${fltOn()?'<button type="button" class="lnk" id="f-clear">Сбросить</button>':''}</div></div>`;
}
/* «Что требует внимания»: одна строка на договор, задачи — понятными метками; отдельно — документы без договора */
const plural=(n,a,b,c)=>{const m=n%100,d=n%10;return m>10&&m<20?c:d===1?a:d>=2&&d<=4?b:c};
const AI={sign:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',pay:'<rect x="2" y="6" width="20" height="13" rx="2"/><path d="M2 10h20"/>',act:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M12 13v5M9.5 15.5h5"/>',
  inv:'<path d="M4 4h16v16l-3-2-3 2-2-2-2 2-3-2-3 2z"/><path d="M8 9h8M8 13h5"/>',time:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  go:'<path d="M9 6l6 6-6 6"/>'};
const aico=k=>`<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${AI[k]}</svg>`;
const cName=c=>{const t=String(c.title||'').trim(),n=String(c.doc_number||'').trim();return n&&!normNo(t).includes(normNo(n))?t+' № '+n:t};
const ATT_N=5;
function attHtml(){
  const a=S.att;if(!a||S.trash)return '';
  const rows=[],tot={sign:0,pay:0,act:0};
  for(const c of a.contracts){
    if(c.status==='closed')continue;
    const tasks=[];let lvl='w',ord=1000;
    const lf=leftover(c,(a.kids||[]).filter(k=>k.parent_id===c.id));
    const sg=lf.filter(x=>x.k==='sign').length,py=lf.filter(x=>x.k==='pay').length,na=lf.some(x=>x.k==='act'),ni=lf.find(x=>x.k==='inv');
    if(sg){tasks.push({k:'sign',c:'n',t:'Подписать '+sg+' '+plural(sg,'документ','документа','документов')});tot.sign+=sg}
    if(py){tasks.push({k:'pay',c:'n',t:'Оплатить '+py+' '+plural(py,'счёт','счёта','счетов')});tot.pay+=py}
    if(na){tasks.push({k:'act',c:'n',t:'Нет акта выполненных работ'});tot.act++}
    if(ni)tasks.push({k:'inv',c:'n',t:ni.t});
    if(!tasks.length)continue;
    rows.push({c,tasks,lvl,ord:ord*100-tasks.length});
  }
  rows.sort((x,y)=>x.ord-y.ord);
  const un=a.unlinked||[];
  if(!rows.length&&!un.length)return '';
  const sum=[rows.length?rows.length+' '+plural(rows.length,'договор','договора','договоров'):'',tot.sign?'подписать: '+tot.sign:'',tot.pay?'оплатить: '+tot.pay:'',tot.act?'без акта: '+tot.act:'',un.length?'без договора: '+un.length:''].filter(Boolean);
  const all=S.attAll,shown=all?rows:rows.slice(0,ATT_N),ushown=all?un:un.slice(0,3),more=rows.length-shown.length+un.length-ushown.length;
  const row=r=>`<li class="dai dai-${r.lvl}"><button type="button" data-go="c" data-id="${esc(r.c.id)}" aria-label="Открыть договор ${esc(cName(r.c))}">
    <span class="dam"><b class="dat">${esc(cName(r.c))}</b><span class="datk">${r.tasks.map(t=>`<span class="dtk dtk-${t.c}">${aico(t.k)}${esc(t.t)}</span>`).join('')}</span></span>
    <span class="dago">Открыть${aico('go')}</span></button></li>`;
  const urow=u=>`<li class="dai dai-n"><button type="button" data-go="k" data-id="${esc(u.id)}" data-t="${esc(u.doc_type)}" aria-label="Открыть документ ${esc(u.title)}">
    <span class="dam"><b class="dat">${esc(u.title)}</b><span class="datk"><span class="dtk dtk-n">${aico('link')}${esc(TYPES[u.doc_type]||'Документ')} без договора — привяжите его</span></span></span>
    <span class="dago">Открыть${aico('go')}</span></button></li>`;
  return `<details class="fcard datt" open><summary><span class="dah"><b>Что требует внимания</b><span class="dacnt">${rows.length+un.length}</span></span><span class="dasum">${esc(sum.join(' · '))}</span></summary>
   ${rows.length?`<ul class="dalist">${shown.map(row).join('')}</ul>`:''}
   ${un.length?`<p class="dasub">Документы без договора</p><ul class="dalist">${ushown.map(urow).join('')}</ul>`:''}
   ${more>0||all&&rows.length+un.length>ATT_N+3?`<button type="button" class="lnk damore" id="att-all">${all?'Свернуть':'Показать все ('+(rows.length+un.length)+')'}</button>`:''}</details>`;
}
function listHtml(){
  if(S.docs.length&&!flt().length)return `<div class="fcard"><p class="empty" style="margin:0">По фильтрам ничего нет. <button type="button" class="lnk" id="f-clear2">Сбросить фильтры</button></p></div>`;

  if(!S.docs.length)return S.trash?'':`<div class="fcard"><p class="empty" style="margin:0">Здесь пока пусто. Нажмите «＋ Загрузить документ».</p></div>`;
  const all=flt(),shown=all.slice(0,S.lim);
  return '<ul class="dlist">'+shown.map(docHtml).join('')+'</ul>'+(all.length>shown.length?`<p class="dmore2"><button type="button" class="btn o" id="f-more">Показать ещё (${all.length-shown.length})</button></p>`:'');
}
function docHtml(d){
  const trash=S.trash;
  const cur=d.versions.find(v=>v.id===d.current)||d.versions[0]||{};
  const ix=IDX[cur.index_status]||IDX.pending;
  const meta=[TYPES[d.doc_type]||'',d.doc_number?'№ '+d.doc_number:'',d.doc_date?fd(d.doc_date):'',d.doc_type==='invoice'&&d.amount?money(d.amount):''].filter(Boolean).join(' · ');
  const open=S.open.has(d.id),edit=S.edit===d.id;
  const kids=S.kids[d.id]||[],isC=d.doc_type==='contract';
  const par=d.parent_id&&S.contracts.find(c=>c.id===d.parent_id);
  return `<li class="fcard ditem${S.flash===d.id?' flash':''}" data-id="${esc(d.id)}">
   <div class="dh"><div class="dhl">${fico(cur.file_name)}<div>${trash?`<b class="dt">${esc(d.title)}</b>`:isC?`<button type="button" class="dt dtlink" data-act="page" title="Открыть страницу договора">${esc(d.title)} <span class="chev" aria-hidden="true">›</span></button>`:par?`<button type="button" class="dt dtlink" data-act="gocontract" data-p="${esc(par.id)}" title="Перейти к договору">${esc(d.title)}</button>`:`<b class="dt">${esc(d.title)}</b>`}${meta?`<span class="sub">${esc(meta)}</span>`:''}</div></div>
    <div class="dbadges">${cur.index_status&&cur.index_status!=='done'?`<span class="st st-${ix[1]}" ${cur.index_error?`title="${esc(cur.index_error)}"`:''}>${ix[0]}</span>`:''}${d.versions.length>1?`<span class="st st-v">версия ${cur.version_no}</span>`:''}${badges(d)}</div></div>
   ${!isC&&!trash&&DEP(d.doc_type)?(par?`<div class="dtree"><button type="button" class="dtroot" data-act="gocontract" data-p="${esc(par.id)}"><span class="tg">Главный</span> ${esc(cLabel(par))} <span class="go">Открыть договор →</span></button><div class="dbr"><span class="tg2">${esc(TYPES[d.doc_type])}</span> этот документ</div></div>`
      :`<p class="dpar dpar0">${d.parent_id?'Договор удалён.':'Не привязан к договору.'} <button type="button" class="lnk" data-act="edit">Привязать</button></p>`):''}
   <div class="dfr">
   <p class="dfile">${esc(cur.file_name||'')} <small>${size(cur.size_bytes)} · обновлён ${fd(d.updated_at)}</small></p>
   <div class="row-act">
    ${trash?(isAdmin()?`${d.doc_type==='contract'?'':`<select class="u-rparent" data-k="${esc(d.id)}">${contractOpts(d.parent_id)}</select>`}<button class="btn o sm" type="button" data-act="restore">Восстановить</button>`:''):`
    <button class="btn p sm" type="button" data-act="view" data-v="${esc(cur.id)}">Открыть</button>
    <button class="btn o sm" type="button" data-act="dl" data-v="${esc(cur.id)}" data-n="${esc(niceName(d,cur.file_name))}">Скачать</button>
    ${isC?`<button class="btn o sm" type="button" data-act="page">Связанные документы (${kids.length})</button>`:''}
    <details class="dmenu"><summary class="btn o sm">Ещё</summary><div class="dmenup">
     <button type="button" data-act="vers">Версии и обновление файла (${d.versions.length})</button>
     <button type="button" data-act="hist">История документа</button>
     <button type="button" data-act="edit">Изменить название и данные</button>
     ${isAdmin()?'<button type="button" data-act="del" class="danger">Удалить</button>':''}</div></details>`}
   </div></div>
   ${(d.keywords||[]).length?`<p class="dkw">${d.keywords.map(k=>`<span>${esc(k)}</span>`).join('')}</p>`:''}
   ${edit?editHtml(d):''}${open?versHtml(d):''}${S.hist.has(d.id)?'<div class="dpanel dhist" data-hist="'+esc(d.id)+'"><p class="demo">Загрузка истории…</p></div>':''}
  </li>`;
}
function badges(d){
  if(S.trash)return '';
  let h='';
  if(d.doc_type==='contract'&&d.status&&STAT[d.status])h+=d.status==='closed'?`<span class="cst cst-closed"><span class="ck">${CKI}</span>${STAT.closed[0]}</span>`:`<span class="cst cst-${d.status}">${STAT[d.status][0]}</span>`;
  if(d.doc_type==='contract'&&d.valid_until&&d.status!=='done'&&d.status!=='closed'){
    const n=daysTo(d.valid_until);
    h+=n<0?`<span class="st st-r">Срок истёк ${fd(d.valid_until)}</span>`:n<=30?`<span class="st st-w">Заканчивается через ${n} дн.</span>`:`<span class="stx">до ${fd(d.valid_until)}</span>`;
  }
  h+=d.signed?`<span class="stx stx-ok">${CKI}Подписан</span>`:'<span class="stx">Без подписи</span>';
  if(d.doc_type==='contract'){
    if(d.status!=='closed'){const n=leftover(d,S.kids[d.id]||[]).length;h+=n?`<span class="st st-w">Осталось: ${n}</span>`:`<span class="stx stx-ok">${CKI}Всё подписано и оплачено</span>`}
  }
  if(d.doc_type==='invoice')h+=d.paid?'<span class="st st-g">Оплачен</span>':'<span class="st st-w">Не оплачен</span>';
  return h;
}
/* что осталось по договору: подписи, оплата, акт (всё отмечается вручную) */
function leftover(c,kids){
  const out=[];
  if(!c.signed)out.push({k:'sign',id:c.id,t:'Договор не подписан',title:c.title,type:'contract'});
  for(const k of kids){
    if(!k.signed)out.push({k:'sign',id:k.id,t:'Не подписан: '+TYPES[k.doc_type].toLowerCase(),title:k.title,type:k.doc_type});
    if(k.doc_type==='invoice'&&!k.paid)out.push({k:'pay',id:k.id,t:'Не оплачен счёт',title:k.title,type:'invoice'});
  }
  if(!kids.some(k=>k.doc_type==='act'))out.push({k:'act',id:c.id,t:'Нет акта выполненных работ',title:'',type:'act'});
  const m=moneyOf(c,kids);
  if(m.tot&&m.inv<m.tot)out.push({k:'inv',id:c.id,t:'Не выставлено счетов на '+money(m.tot-m.inv),title:'',type:'invoice'});
  return out;
}
/* деньги по договору: сумма, выставлено, оплачено, сдано по актам */
function moneyOf(c,kids){
  const sm=(ts,f)=>kids.filter(k=>ts.includes(k.doc_type)&&(!f||f(k))).reduce((a,k)=>a+(Number(k.amount)||0),0);
  const tot=Number(c.amount)||0,inv=sm(['invoice']),paid=sm(['invoice'],k=>k.paid),act=sm(['act','field']);
  return {tot,inv,paid,act,wait:Math.max(0,inv-paid),left:Math.max(0,tot-paid),free:Math.max(0,tot-inv)};
}
function leftHtml(d,kids){
  const closed=d.status==='closed',items=leftover(d,kids);
  if(closed&&!items.length)return `<div class="dleft ok"><span class="dok-i">${CKI}</span><div class="dok-t"><b>Договор закрыт</b><span>Всё подписано и оплачено.</span></div>${isAdmin()?'<button class="btn o sm" type="button" data-act="reopen">Открыть заново</button>':''}</div>`;
  if(!items.length)return `<div class="dleft ok"><b>Всё подписано и оплачено</b><span>${isAdmin()?'Можно закрывать договор.':'Закрыть договор может руководство.'}</span>${isAdmin()?'<button class="btn p sm" type="button" data-act="closec">Закрыть договор</button>':''}</div>`;
  const head=closed?`<b>Договор отмечен закрытым, но не всё готово (${items.length})</b> ${isAdmin()?'<button class="btn o sm" type="button" data-act="reopen">Открыть заново</button>':''}`:`<b>Что осталось по договору (${items.length})</b>`;
  return `<div class="dleft">${head}<ul>${items.map(i=>`<li><span class="st st-${i.k==='act'?'n':'w'}">${esc(i.t)}</span>${i.title?` <span class="lt">${esc(i.title)}</span>`:''}
   ${i.k==='sign'?(!isAdmin()?'':`<button class="btn o sm" type="button" data-act="tsign" data-k="${esc(i.id)}">Отметить подписанным</button>`):i.k==='pay'?(!isAdmin()?'':`<button class="btn o sm" type="button" data-act="tpaid" data-k="${esc(i.id)}">Отметить оплаченным</button>`):i.k==='inv'?`<button class="btn o sm" type="button" data-act="addkid" data-t="invoice">＋ Добавить счёт</button>`:`<button class="btn o sm" type="button" data-act="addkid" data-t="act">＋ Добавить акт</button>`}</li>`).join('')}</ul></div>`;
}
function sumHtml(d,kids){
  if(!isAdmin())return '';
  const m=moneyOf(d,kids),pc=v=>m.tot?Math.max(0,Math.min(100,v/m.tot*100)):0;
  if(!m.tot&&!m.inv)return '';
  const cell=(l,v,c)=>`<div><span>${l}</span><b${c?` class="${c}"`:''}>${money(v)}</b></div>`;
  const pP=pc(m.paid),pW=pc(m.wait);
  return `<div class="dmoney2">
   <div class="dmn">${m.tot?cell('Сумма договора',m.tot):''}${cell('Оплачено',m.paid,'m-ok')}${cell('Ждём оплату по счетам',m.wait,m.wait?'m-w':'')}${m.tot?cell('Осталось получить',m.left):cell('Выставлено счетов',m.inv)}</div>
   ${m.tot?`<div class="dbar" role="img" aria-label="Оплачено ${Math.floor(pP)}%, выставлено и не оплачено ${Math.round(pW)}%"><i class="m-ok" style="width:${pP}%"></i><i class="m-w" style="width:${pW}%"></i></div>
   <p class="dleg"><span><i class="m-ok"></i>Оплачено ${Math.floor(pP)}%</span><span><i class="m-w"></i>Выставлено, не оплачено ${Math.round(pW)}%</span><span><i></i>Не выставлено ${Math.round(pc(m.free))}%</span>${m.act?`<span class="r">Сдано по актам ${money(m.act)}${m.act<m.tot?' · осталось сдать '+money(m.tot-m.act):''}</span>`:''}</p>`:''}
  </div>`;
}
const GRP_N=5;
function kidsHtml(d,kids){
  const sg=kids.filter(k=>k.signed).length+(d.signed?1:0),tot=kids.length+1;
  const grp=DEPS.map(t=>{
    const ks=kids.filter(k=>k.doc_type===t).sort((x,y)=>String(y.doc_date||'').localeCompare(String(x.doc_date||''))),key=d.id+':'+t,all=S.grpOpen.has(key),shown=all?ks:ks.slice(0,GRP_N);
    return `<li class="dbg" data-g="${t}"><div class="dbgh"><span class="tg2">${esc(TYPES[t])} <small>${ks.length}</small></span><button class="btn o sm" type="button" data-act="addkid" data-t="${t}">＋ Добавить</button></div>
     ${ks.length?`<ul>${shown.map(k=>`<li class="dkrow ${S.flash===k.id?'flash':''}"><button type="button" class="dkid" data-act="kopen" data-k="${esc(k.id)}" title="Открыть документ"><b>${esc(k.title)}</b><span class="sub">${esc([k.doc_number?'№ '+k.doc_number:'',k.doc_date?fd(k.doc_date):'',k.doc_type==='invoice'&&k.amount?money(k.amount):''].filter(Boolean).join(' · '))}</span></button>
      <span class="dkact">${isAdmin()?`<button class="st st-${k.signed?'g':'w'} stbtn" type="button" data-act="tsign" data-k="${esc(k.id)}" title="Нажмите, чтобы изменить отметку">${k.signed?'Подписан':'Не подписан'}</button>${k.doc_type==='invoice'?`<button class="st st-${k.paid?'g':'w'} stbtn" type="button" data-act="tpaid" data-k="${esc(k.id)}" title="Нажмите, чтобы изменить отметку">${k.paid?'Оплачен':'Не оплачен'}</button>`:''}`:`<span class="st st-${k.signed?'g':'w'}">${k.signed?'Подписан':'Не подписан'}</span>${k.doc_type==='invoice'?`<span class="st st-${k.paid?'g':'w'}">${k.paid?'Оплачен':'Не оплачен'}</span>`:''}`}<span class="dkbtn"><button class="ibtn" type="button" data-act="kdl" data-k="${esc(k.id)}" aria-label="Скачать" title="Скачать"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v12"/><path d="m7 11 5 5 5-5"/><path d="M5 20h14"/></svg></button><details class="dmenu"><summary class="ibtn" aria-label="Ещё действия" title="Ещё"><svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></summary><div class="dmenup"><button type="button" data-act="kopen" data-k="${esc(k.id)}">Открыть</button><button type="button" data-act="kdl" data-k="${esc(k.id)}">Скачать</button>${isAdmin()?`<button type="button" data-act="tsign" data-k="${esc(k.id)}">${k.signed?'Отметить неподписанным':'Отметить подписанным'}</button>${k.doc_type==='invoice'?`<button type="button" data-act="tpaid" data-k="${esc(k.id)}">${k.paid?'Отметить неоплаченным':'Отметить оплаченным'}</button>`:''}`:''}<button type="button" data-act="gokid" data-k="${esc(k.id)}" data-t="${esc(k.doc_type)}">Открыть в разделе</button>${isAdmin()?`<button type="button" data-act="kdel" data-k="${esc(k.id)}" class="danger">Удалить</button>`:''}</div></details></span></span></li>`).join('')}</ul>
      ${ks.length>GRP_N?`<button type="button" class="lnk dgmore" data-act="grp" data-g="${key}">${all?'Свернуть':'Показать все ('+ks.length+')'}</button>`:''}`:'<p class="dgempty">Пока пусто</p>'}</li>`;
  }).join('');
  return `<div class="dpanel dkids"><div class="dtmain"><span class="tg">Главный</span> ${esc(d.title)}</div>
   ${leftHtml(d,kids)}${sumHtml(d,kids)}<p class="dsum">Всего в ветке: <b>${tot}</b> · подписано <b>${sg}</b> из ${tot}</p>
   <ul class="dbranch">${grp}</ul>
   ${kids.length?`<div class="act"><button class="btn o sm" type="button" data-act="zip">Скачать всё одним архивом</button></div>`:''}</div>`;
}
function scrollFlash(){
  const id=S.flash;if(!id)return;
  setTimeout(()=>{const el=document.querySelector('.ditem[data-id="'+id+'"]');if(el){el.scrollIntoView({behavior:'smooth',block:'center'})}setTimeout(()=>{S.flash=null;document.querySelectorAll('.ditem.flash').forEach(x=>x.classList.remove('flash'))},2200)},60);
}
function editHtml(d){
  return `<form class="form cols dpanel" data-form="edit" novalidate>
   <label>Название<input name="title" maxlength="250" value="${esc(d.title)}"></label>
   <label>Тип<select name="type">${typeOpts(d.doc_type)}</select></label>
   ${d.doc_type==='contract'?'':`<label class="full">К какому договору относится<select name="parent">${contractOpts(d.parent_id,d.id)}</select></label>`}
   ${d.doc_type==='contract'&&isAdmin()?`<label>Статус договора<select name="status"><option value="">— не указан —</option>${Object.entries(STAT).map(([k,v])=>`<option value="${k}" ${d.status===k?'selected':''}>${v[0]}</option>`).join('')}</select></label>
   <label>Действует до<input name="until" type="date" value="${esc(d.valid_until||'')}"></label>`:''}
   ${isAdmin()?`<label class="chk full"><input name="signed" type="checkbox" ${d.signed?'checked':''}> Подписан (есть подписанный экземпляр)</label>`:''}
   ${d.doc_type==='invoice'&&isAdmin()?`<label class="chk full"><input name="paid" type="checkbox" ${d.paid?'checked':''}> Оплачен</label>`:''}
   ${isAdmin()?`<label>Сумма, ₸<input name="amount" inputmode="decimal" maxlength="20" value="${d.amount?esc(String(d.amount)):''}"></label>`:''}
   <label>Номер<input name="num" maxlength="60" value="${esc(d.doc_number||'')}"></label>
   <label>Дата<input name="date" type="date" value="${esc(d.doc_date||'')}"></label>
   <label class="full">Ключевые слова (через запятую)<input name="kw" maxlength="200" value="${esc((d.keywords||[]).join(', '))}"></label>
   <div class="full act"><button class="btn p sm" type="submit">Сохранить</button><button class="btn o sm" type="button" data-act="cancel">Отмена</button><span class="err" role="alert"></span></div></form>`;
}
function versHtml(d){
  return `<div class="dpanel"><h4>Версии файла</h4><ul class="dvers">${d.versions.map(v=>{const ix=IDX[v.index_status]||IDX.pending,cur=v.id===d.current;return `
   <li data-v="${esc(v.id)}"><div class="dhl">${fico(v.file_name,24)}<div><b>Версия ${v.version_no}</b>${cur?' <span class="st st-g">текущая</span>':''} <span class="sub">${esc(v.file_name)} · ${size(v.size_bytes)} · ${fd(v.created_at)} · ${ix[0]}</span>${v.comment?`<span class="sub">${esc(v.comment)}</span>`:''}</div></div>
    <div class="row-act"><button class="btn o sm" type="button" data-act="view" data-v="${esc(v.id)}">Открыть</button><button class="btn o sm" type="button" data-act="dl" data-v="${esc(v.id)}" data-n="${esc(v.file_name)}">Скачать</button>${cur?'':`<button class="btn o sm" type="button" data-act="cur" data-v="${esc(v.id)}">Сделать текущей</button>`}</div></li>`}).join('')}</ul>
   <form class="form cols" data-form="ver" novalidate><div class="full drop vdrop"><input type="file" name="file" accept=".docx,.doc,.xlsx,.xls,.pdf" aria-label="Новая версия (файл)"><span class="dropt"><b>Выберите файл</b> или перетащите его сюда</span><span class="drops">Новая версия: Word, Excel или PDF, до '+MAXMB+' МБ</span></div><label>Что изменилось <small>(необязательно)</small><input name="comment" maxlength="300"></label>
   <div class="full act"><button class="btn p sm" type="submit">Загрузить версию</button><button class="btn o sm" type="button" data-act="vcancel">Отмена</button><span class="err" role="alert"></span></div></form></div>`;
}
function bindList(){
  const list=$('d-list');if(!list)return;
  const redraw=async()=>{await loadDocs();drawDocs()};
  list.onclick=async e=>{
    const b=e.target.closest('button[data-act]');if(!b)return;
    const dm=b.closest('details.dmenu');if(dm)dm.removeAttribute('open');
    const li=b.closest('.ditem'),id=li&&li.dataset.id,d=S.docs.find(x=>x.id===id),a=b.dataset.act;
    try{
      if(a==='view'){const v=d.versions.find(x=>x.id===b.dataset.v)||{};openViewer({versionId:b.dataset.v,title:d.title,file:v.file_name,no:v.version_no});return}
      if(a==='dl'){b.disabled=true;await download(b.dataset.v,b.dataset.n);b.disabled=false;return}
      if(a==='vers'){S.open.has(id)?S.open.delete(id):S.open.add(id);return refreshItem(li,d)}
      if(a==='hist'){S.hist.has(id)?S.hist.delete(id):S.hist.add(id);return refreshItem(li,d)}
      if(a==='hclose'){S.hist.delete(id);return refreshItem(li,d)}
      if(a==='kids'){S.kidsOpen.has(id)?S.kidsOpen.delete(id):S.kidsOpen.add(id);return refreshItem(li,d)}
      if(a==='page'){S.page=id;S.edit=null;S.up=false;drawDocs();return}
      if(a==='zip'){b.disabled=true;const t=b.textContent;b.textContent='Собираем архив…';try{await zipPack(d)}finally{b.disabled=false;b.textContent=t}return}
      if(a==='kopen'||a==='kdl'){
        b.disabled=true;
        try{const f=await api.docFile(b.dataset.k);
          if(a==='kopen')openViewer({versionId:f.vid,title:f.title,file:f.file_name,no:f.no});
          else await download(f.vid,niceName(f,f.file_name));
        }finally{b.disabled=false}return}
      if(a==='tsign'||a==='tpaid'){
        const kid=b.dataset.k,ks=S.kids[id]||[],it=kid===id?d:ks.find(x=>x.id===kid);if(!it)return;
        b.disabled=true;await api.update(kid,a==='tsign'?{signed:!it.signed}:{paid:!it.paid});
        S.flash=null;await loadDocs();S.kidsOpen.add(id);drawDocs();return}
      if(a==='kdel'){
        const kid=b.dataset.k,ks=S.kids[id]||[],it=ks.find(x=>x.id===kid);if(!it)return;
        if(!confirm('Удалить «'+it.title+'»? Документ уйдёт в корзину, руководство сможет его восстановить.'))return;
        b.disabled=true;await api.remove(kid);S.kidsOpen.add(id);await loadDocs();drawDocs();return}
      if(a==='closec'||a==='reopen'){b.disabled=true;await api.update(id,{status:a==='closec'?'closed':'active'});S.kidsOpen.add(id);await loadDocs();drawDocs();return}
      if(a==='grp'){const k=b.dataset.g;S.grpOpen.has(k)?S.grpOpen.delete(k):S.grpOpen.add(k);return refreshItem(li,d)}
      if(a==='addkid'){S.up=true;S.upParent=id;S.upType=b.dataset.t||'act';drawDocs();const f=$('d-up');if(f)f.scrollIntoView({behavior:'smooth',block:'center'});return}
      if(a==='gocontract'){S.obj='contract';S.page=b.dataset.p;S.open.clear();S.edit=null;S.up=false;await loadDocs();drawDocs();return}
      if(a==='gokid'){S.obj=b.dataset.t;S.flash=b.dataset.k;S.open.clear();S.edit=null;S.up=false;await loadDocs();drawDocs();return scrollFlash()}
      if(a==='edit'){S.edit=id;return refreshItem(li,d)}
      if(a==='cancel'){S.edit=null;return refreshItem(li,d)}
      if(a==='vcancel'){S.open.delete(id);return refreshItem(li,d)}
      if(a==='cur'){await api.setCurrent(b.dataset.v);return redraw()}
      if(a==='del'){if(!confirm('Удалить «'+d.title+'»? Документ уйдёт в корзину, руководство сможет его восстановить.'))return;await api.remove(id);return redraw()}
      if(a==='restore'){const sel=li.querySelector('.u-rparent'),np=sel?sel.value||null:undefined;if(np!==undefined&&np!==d.parent_id)await api.update(id,{parent_id:np});await api.restore(id);await redraw();note($('d-msg'),'Документ «'+d.title+'» восстановлен.',true);return}
    }catch(x){b.disabled=false;fail(x)}
  };
  /* перетаскивание файла в окно «новая версия» */
  const vz=e=>e.target.closest&&e.target.closest('.vdrop');
  const showV=z=>{const x=z.querySelector('input[type=file]').files[0],t=z.querySelector('.drops');if(!t.dataset.d)t.dataset.d=t.textContent;t.textContent=x?x.name+' · '+size(x.size):t.dataset.d;z.classList.toggle('has',!!x)};
  ['dragenter','dragover'].forEach(t=>list.addEventListener(t,e=>{const z=vz(e);if(z){e.preventDefault();z.classList.add('over')}}));
  list.addEventListener('dragleave',e=>{const z=vz(e);if(z&&!z.contains(e.relatedTarget))z.classList.remove('over')});
  list.addEventListener('drop',e=>{const z=vz(e);if(!z)return;e.preventDefault();z.classList.remove('over');
    if(e.dataTransfer&&e.dataTransfer.files.length){try{z.querySelector('input[type=file]').files=e.dataTransfer.files}catch(x){}showV(z)}});
  list.addEventListener('change',e=>{const z=vz(e);if(z)showV(z)});
  list.onsubmit=async e=>{
    e.preventDefault();const f=e.target,li=f.closest('.ditem'),id=li.dataset.id,er=f.querySelector('.err'),btn=f.querySelector('button[type=submit]');
    try{
      if(f.dataset.form==='edit'){
        const m={title:f.title.value.trim(),doc_type:f.type.value,parent_id:DEP(f.type.value)&&f.parent?(f.parent.value||null):null,doc_number:f.num.value.trim()||null,doc_date:f.date.value||null,keywords:f.kw.value.split(',').map(s=>s.trim()).filter(Boolean)};
        if(isAdmin())Object.assign(m,{signed:f.signed.checked,paid:f.type.value==='invoice'&&f.paid?f.paid.checked:false,amount:parseAmt(f.amount.value),status:f.type.value==='contract'&&f.status?(f.status.value||null):null,valid_until:f.type.value==='contract'&&f.until?(f.until.value||null):null});
        if(!m.title){note(er,'Укажите название.');return}
        btn.disabled=true;await api.update(id,m);S.edit=null;return redraw();
      }
      const file=f.file.files[0],bad=checkFile(file);if(bad){note(er,bad);return}
      btn.disabled=true;note(er,'Загружаем и читаем файл…',true);
      const w=await api.upload({file,docId:id,comment:f.comment.value.trim()});S.open.add(id);await redraw();note($('d-msg'),w||'Версия загружена.',!w);
    }catch(x){note(er,x.message);btn.disabled=false}
  };
}
function refreshItem(li,d){
  if(S.page===d.id)return drawDocs();
  const t=document.createElement('div');t.innerHTML=docHtml(d);const n=t.firstElementChild;li.replaceWith(n);fillHist(n)
}
/* история документа: кто и когда загрузил, изменил, удалил */
const HA={'doc.upload':'Загрузил документ','doc.new_version':'Загрузил новую версию','doc.restore_version':'Сделал текущей другую версию','doc.edit':'Изменил данные','doc.delete':'Удалил в корзину','doc.undelete':'Восстановил из корзины','doc.view':'Открыл','doc.download':'Скачал','doc.integrity_mismatch':'Файл не прошёл проверку целостности'};
const HF={title:'название',doc_type:'тип',doc_number:'номер',doc_date:'дату',keywords:'ключевые слова',object:'объект'};
const hv=(k,v)=>v==null||v===''?'—':k==='doc_type'?(TYPES[v]||v):k==='doc_date'?fd(v):Array.isArray(v)?(v.join(', ')||'—'):String(v);
const hdet=x=>{const d=x.details||{};
  if(x.action==='doc.edit'&&d.changes)return Object.entries(d.changes).map(([k,c])=>k==='object'?'перенёс в другой объект':HF[k]+': '+esc(hv(k,c.from))+' → '+esc(hv(k,c.to))).join('<br>');
  if(d.file)return 'версия '+esc(d.version)+' · '+esc(d.file);if(d.version&&x.action==='doc.restore_version')return '';return ''};
const hwhen=d=>{try{return new Date(d).toLocaleString('ru-RU',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})}catch(e){return ''}};
async function fillHist(root){
  const box=(root&&root.querySelector&&root.querySelector('[data-hist]'))||null;if(!box)return;
  const id=box.dataset.hist;
  let rows;try{rows=await api.history(id,S.histAll)}catch(e){box.innerHTML='<p class="err">Не удалось загрузить историю: '+esc(e.message)+'</p>';return}
  box.innerHTML='<h4>История документа</h4><label class="hchk"><input type="checkbox" data-hall '+(S.histAll?'checked':'')+'> Показывать открытия и скачивания</label>'+
   (rows.length?'<ol class="hl">'+rows.map(x=>'<li><span class="hw">'+esc(hwhen(x.at))+'</span><div><b>'+esc(HA[x.action]||x.action)+'</b><span class="hwho">'+esc(x.who_name||'')+(x.who_email?'<a href="mailto:'+esc(x.who_email)+'">'+esc(x.who_email)+'</a>':'')+'</span>'+(hdet(x)?'<span class="sub">'+hdet(x)+'</span>':'')+'</div></li>').join('')+'</ol>':'<p class="empty">Записей пока нет. История ведётся с 3 декабря 2026.</p>')+
   '<div class="row-act" style="margin-top:10px"><button class="btn o sm" type="button" data-act="hclose">Закрыть</button></div>';
  const cb=box.querySelector('[data-hall]');cb.onchange=()=>{S.histAll=cb.checked;fillHist(root)};
}
/* ============ Просмотр .xlsx «как в Excel»: стили читает ExcelJS, форматированный текст даёт SheetJS ============ */
const THEME=['FFFFFF','000000','E7E6E6','44546A','4472C4','ED7D31','A5A5A5','FFC000','5B9BD5','70AD47'];
const XIDX={8:'000000',9:'FFFFFF',10:'FF0000',11:'00FF00',12:'0000FF',13:'FFFF00',14:'FF00FF',15:'00FFFF'};
function tint(hex,t){
  if(!t)return hex;let r=parseInt(hex.slice(0,2),16)/255,g=parseInt(hex.slice(2,4),16)/255,b=parseInt(hex.slice(4,6),16)/255;
  const mx=Math.max(r,g,b),mn=Math.min(r,g,b);let h=0,sa=0,l=(mx+mn)/2;
  if(mx!==mn){const d=mx-mn;sa=l>.5?d/(2-mx-mn):d/(mx+mn);h=mx===r?(g-b)/d+(g<b?6:0):mx===g?(b-r)/d+2:(r-g)/d+4;h/=6}
  l=t<0?l*(1+t):l*(1-t)+t;
  const f=(p,q,x)=>{if(x<0)x+=1;if(x>1)x-=1;return x<1/6?p+(q-p)*6*x:x<1/2?q:x<2/3?p+(q-p)*(2/3-x)*6:p};
  let R,G,B;if(!sa){R=G=B=l}else{const q=l<.5?l*(1+sa):l+sa-l*sa,p2=2*l-q;R=f(p2,q,h+1/3);G=f(p2,q,h);B=f(p2,q,h-1/3)}
  return [R,G,B].map(x=>Math.round(Math.max(0,Math.min(1,x))*255).toString(16).padStart(2,'0')).join('');
}
function xcol(c){if(!c)return null;
  if(c.argb){const a=String(c.argb);if(!/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(a))return null;return '#'+(a.length===8?a.slice(2):a)}
  if(c.theme!=null&&THEME[c.theme])return '#'+tint(THEME[c.theme],c.tint);
  if(c.indexed!=null&&XIDX[c.indexed])return '#'+XIDX[c.indexed];
  return null}
const BST={thin:'1px solid',hair:'1px solid',medium:'2px solid',thick:'3px solid',dashed:'1px dashed',mediumDashed:'2px dashed',dotted:'1px dotted',double:'3px double',dashDot:'1px dashed',slantDashDot:'1px dashed',mediumDashDot:'2px dashed',dashDotDot:'1px dotted',mediumDashDotDot:'2px dotted'};
const bcss=(b)=>b&&b.style&&BST[b.style]?BST[b.style]+' '+(xcol(b.color)||'#000'):null;
const colL=n=>{let s='';for(n++;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
const FONTS={Calibri:'Calibri,Carlito,"Segoe UI",Arial,sans-serif',Arial:'Arial,Helvetica,sans-serif','Times New Roman':'"Times New Roman",Times,serif','Courier New':'"Courier New",monospace',Cambria:'Cambria,Georgia,serif',Verdana:'Verdana,sans-serif',Tahoma:'Tahoma,sans-serif'};
function showExcelX(box,wbS,wbE,tg){
  const X=window.XLSX,names=wbS.SheetNames;let cur=names.includes(tg.sheet)?tg.sheet:names[0],sel=null;
  const draw=()=>{
    const ws=wbS.Sheets[cur],we=wbE.getWorksheet(cur),dest=box.querySelector('.dxb');
    if(!ws||!ws['!ref']||!we){dest.innerHTML='<p class="empty">Лист пустой.</p>';return}
    const rg=X.utils.decode_range(ws['!ref']),r1=Math.min(rg.e.r,MAXR-1),c1=Math.min(rg.e.c,MAXC-1);
    const grid=!(we.views&&we.views[0]&&we.views[0].showGridLines===false);
    const dcw=(we.properties&&we.properties.defaultColWidth)||8.43,drh=(we.properties&&we.properties.defaultRowHeight)||15;
    /* объединённые ячейки */
    const skip=new Set(),span={};
    ((we.model&&we.model.merges)||[]).forEach(m=>{const q=X.utils.decode_range(m);
      for(let i=q.s.r;i<=q.e.r;i++)for(let j=q.s.c;j<=q.e.c;j++)skip.add(i+','+j);skip.delete(q.s.r+','+q.s.c);span[q.s.r+','+q.s.c]=q});
    const cw=[],hid=[];for(let j=0;j<=c1;j++){const c=we.getColumn(j+1);hid[j]=!!c.hidden;cw[j]=hid[j]?0:Math.max(14,Math.round(((c.width||dcw))*7+5))}
    const tw=46+cw.reduce((a,b)=>a+b,0);
    const g=grid?'#d4d4d4':'transparent';
    let h=`<table class="dxe" style="width:${tw}px"><colgroup><col style="width:46px">${cw.map((w,j)=>hid[j]?'':`<col style="width:${w}px">`).join('')}</colgroup><thead><tr><th class="cn"></th>${cw.map((w,j)=>hid[j]?'':`<th class="ch">${colL(j)}</th>`).join('')}</tr></thead><tbody>`;
    for(let i=0;i<=r1;i++){
      const row=we.getRow(i+1);if(row.hidden)continue;
      const ht=Math.round((row.height||drh)*4/3);
      h+=`<tr style="height:${ht}px"><th class="rh">${i+1}</th>`;
      for(let j=0;j<=c1;j++){
        if(hid[j]||skip.has(i+','+j))continue;
        const a=X.utils.encode_cell({r:i,c:j}),sc=ws[a],ce=row.getCell(j+1),sp=span[i+','+j];
        const t=sc?String(sc.w??sc.v??''):'';
        let st='',cls=[];
        const fl=ce.fill;let bg=null;
        if(fl&&fl.type==='pattern'&&fl.pattern==='solid')bg=xcol(fl.fgColor);else if(fl&&fl.type==='gradient'&&fl.stops&&fl.stops[0])bg=xcol(fl.stops[0].color);
        if(bg)st+=`background:${bg};`;
        const f=ce.font||{};
        if(f.bold)st+='font-weight:700;';if(f.italic)st+='font-style:italic;';
        const dec=[f.underline?'underline':'',f.strike?'line-through':''].filter(Boolean).join(' ');if(dec)st+=`text-decoration:${dec};`;
        const fc=xcol(f.color);if(fc&&fc.toLowerCase()!=='#000000')st+=`color:${fc};`;
        if(f.size&&f.size!==11)st+=`font-size:${(f.size*1.25).toFixed(1)}px;`;
        if(f.name&&f.name!=='Calibri')st+=`font-family:${FONTS[f.name]||'"'+String(f.name).replace(/["<>]/g,'')+'",Calibri,Arial,sans-serif'};`;
        const al=ce.alignment||{};
        let ha=al.horizontal;if(!ha||ha==='general')ha=sc&&(sc.t==='n'||sc.t==='d')?'right':sc&&(sc.t==='b'||sc.t==='e')?'center':'left';
        if(ha==='centerContinuous')ha='center';if(ha==='fill'||ha==='distributed')ha='left';
        st+=`text-align:${ha};`;
        if(al.vertical)st+=`vertical-align:${al.vertical==='middle'?'middle':al.vertical==='top'?'top':'bottom'};`;
        if(al.indent&&ha==='left')st+=`padding-left:${6+al.indent*9}px;`;
        const wrap=!!al.wrapText;if(wrap)st+='white-space:pre-wrap;';
        /* рамки: у объединённой области берём края с её угловых ячеек */
        let b=ce.border||{};
        if(sp){const tr=we.getRow(sp.s.r+1).getCell(sp.e.c+1).border||{},bl=we.getRow(sp.e.r+1).getCell(sp.s.c+1).border||{};b={top:b.top,left:b.left,right:tr.right,bottom:bl.bottom}}
        const d=bg?bg:g;
        const sd=(k,v)=>`border-${k}:${bcss(v)||('1px solid '+d)};`;
        st+=sd('top',b.top)+sd('right',b.right)+sd('bottom',b.bottom)+sd('left',b.left);
        const nx=ws[X.utils.encode_cell({r:i,c:j+1})];
        if(t&&!wrap&&!(sp&&sp.e.c>sp.s.c)&&ha==='left'&&(!nx||nx.v===undefined||nx.v==='')&&!/\n/.test(t))cls.push('fl');
        if(cur===tg.sheet&&a===tg.cell)cls.push('hit');
        if(sel&&sel.s===cur&&sel.a===a)cls.push('sel');
        h+=`<td data-a="${a}" style="${esc(st)}"${cls.length?` class="${cls.join(' ')}"`:''}${sp&&sp.e.r>sp.s.r?` rowspan="${sp.e.r-sp.s.r+1}"`:''}${sp&&sp.e.c>sp.s.c?` colspan="${sp.e.c-sp.s.c+1}"`:''}>${esc(t)}</td>`;
      }
      h+='</tr>';
    }
    h+='</tbody></table>'+(rg.e.r>r1||rg.e.c>c1?'<p class="demo">Показана часть листа. Полный файл можно скачать.</p>':'');
    dest.innerHTML=h;
    const hit=dest.querySelector('.hit');if(hit){hit.scrollIntoView({block:'center',inline:'center'});info(hit.dataset.a)}
    else info(null);
  };
  /* строка формул: адрес ячейки и её содержимое */
  const info=a=>{
    const n=box.querySelector('.dxn'),v=box.querySelector('.dxv');if(!n||!v)return;
    if(!a){n.textContent='';v.textContent='';return}
    const ws=wbS.Sheets[cur],c=ws[a],ce=wbE.getWorksheet(cur).getCell(a);n.textContent=a;
    const val=ce&&ce.value&&typeof ce.value==='object'&&ce.value.formula?'='+ce.value.formula:(c?String(c.w??c.v??''):'');
    v.textContent=val;
  };
  const tabs=()=>names.map(n=>{const w=wbE.getWorksheet(n),c=w&&w.properties&&xcol(w.properties.tabColor);
    return `<button type="button" data-s="${esc(n)}"${c?` style="--tc:${c}"`:''}>${esc(n)}</button>`}).join('');
  box.innerHTML=`<div class="dxf"><span class="dxn"></span><span class="dxfx" aria-hidden="true">fx</span><span class="dxv"></span></div><div class="dxb dxbe"></div><div class="dxt dxte" role="tablist">${tabs()}</div>`;
  const sync=()=>box.querySelectorAll('.dxt button').forEach(b=>b.classList.toggle('on',b.dataset.s===cur));
  box.querySelector('.dxt').onclick=e=>{const b=e.target.closest('button[data-s]');if(b){cur=b.dataset.s;sel=null;sync();draw()}};
  box.querySelector('.dxb').onclick=e=>{const td=e.target.closest('td[data-a]');if(!td)return;
    const o=box.querySelector('td.sel');if(o)o.classList.remove('sel');td.classList.add('sel');sel={s:cur,a:td.dataset.a};info(td.dataset.a)};
  sync();draw();
}
async function zipPack(d){
  await lib('jszip','vendor/jszip.min.js',()=>window.JSZip);
  const items=(await api.pack(d.id)).filter(x=>x.vid),zip=new window.JSZip(),used=new Set();
  if(!items.length)throw new Error('В ветке нет файлов.');
  let ok=0;
  for(const it of items){
    const dir=it.id===d.id?'':safeName(TYPES[it.doc_type]||'Другое')+'/';
    let nm=dir+niceName(it,it.file_name),i=1;const base=nm;
    while(used.has(nm.toLowerCase())){nm=base.replace(/(\.[A-Za-z0-9]+)?$/,' ('+(++i)+')$1')}
    used.add(nm.toLowerCase());
    try{zip.file(nm,await api.bytes(it.vid));ok++}catch(e){zip.file(dir+'НЕ СКАЧАЛСЯ - '+safeName(it.title)+'.txt','Файл не удалось получить: '+e.message)}
  }
  const blob=await zip.generateAsync({type:'blob'}),a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download=safeName('Договор '+(d.doc_number?'№ '+d.doc_number+' ':'')+d.title)+' — пакет.zip';document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},4000);
  note($('d-msg'),'Архив готов: файлов '+ok+' из '+items.length+'.',ok===items.length);
}
async function download(vid,name){
  const u=await api.url(vid,'download');
  /* сначала скачиваем файл сами и сохраняем под его именем; если браузер не даёт, открываем ссылку напрямую */
  try{
    const r=await fetch(u);if(!r.ok)throw new Error('HTTP '+r.status);
    const blob=await r.blob(),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name||'document';document.body.appendChild(a);a.click();
    setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},4000);
  }catch(e){window.location.assign(u)}
}
/* меню «Ещё» закрывается кликом вне его */
document.addEventListener('click',e=>document.querySelectorAll('details.dmenu[open]').forEach(d=>{if(!d.contains(e.target))d.removeAttribute('open')}));

/* ============ Просмотр файлов ============ */
let vw=null,lastFocus=null;
/* iPhone не даёт отдалить страницу меньше вписанной ширины: пока открыто окно просмотра, разрешаем уменьшение до 30%
   (широкая таблица Excel или лист PDF видны целиком); при закрытии возвращаем исходную настройку. */
let vpMeta=null,vpOrig=null;
function zoomOutOn(){const m=document.querySelector('meta[name=viewport]');if(!m||vpMeta)return;vpMeta=m;vpOrig=m.getAttribute('content')||'';m.setAttribute('content',vpOrig.replace(/,?\s*(minimum|maximum)-scale=[^,]*/g,'')+', minimum-scale=0.3, maximum-scale=6')}
function zoomOutOff(){if(vpMeta){vpMeta.setAttribute('content',vpOrig);vpMeta=vpOrig=null}}
function closeViewer(){if(!vw)return;zoomOutOff();if(vw.url)URL.revokeObjectURL(vw.url);vw.el.remove();vw=null;document.body.classList.remove('dv-open');document.removeEventListener('keydown',onKey);if(lastFocus)lastFocus.focus()}
function onKey(e){if(e.key==='Escape')closeViewer()}
/* PDF через pdf.js: iPhone и Android не умеют показывать PDF во встроенном окне */
async function showPdf(box,buf,page){
  const L=window.pdfjsLib;L.GlobalWorkerOptions.workerSrc='vendor/pdf.worker.min.js';
  const pdf=await L.getDocument({data:new Uint8Array(buf).slice(),isEvalSupported:false}).promise;if(!vw)return;
  box.innerHTML='<div class="dvpages"></div>';const wrap=box.firstChild;
  const w=Math.max(280,Math.min(box.clientWidth||window.innerWidth,1000)-16),dpr=Math.min(window.devicePixelRatio||1,2);
  const slots=[];
  for(let n=1;n<=pdf.numPages;n++){
    const pg=await pdf.getPage(n);if(!vw)return;
    const v0=pg.getViewport({scale:1}),sc=w/v0.width,v=pg.getViewport({scale:sc*dpr});
    const c=document.createElement('canvas');c.className='dvcan';c.width=Math.floor(v.width);c.height=Math.floor(v.height);c.style.width=Math.floor(v.width/dpr)+'px';c.style.height=Math.floor(v.height/dpr)+'px';
    c.setAttribute('role','img');c.setAttribute('aria-label','Страница '+n);wrap.appendChild(c);slots.push([pg,c,v]);
  }
  if(page&&slots[page-1])slots[page-1][1].scrollIntoView();
  for(const [pg,c,v] of slots){if(!vw)return;await pg.render({canvasContext:c.getContext('2d'),viewport:v}).promise}
}
async function openViewer(o){
  closeViewer();lastFocus=document.activeElement;
  const el=document.createElement('div');el.className='dvw';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label',o.title);
  el.innerHTML=`<div class="dvbox"><div class="dvh"><div class="dhl">${fico(o.file,26)}<div><b>${esc(o.title)}</b><span class="sub">${esc(o.file||'')}${o.no?' · v'+o.no:''}</span></div></div>
   <div class="row-act"><button class="btn o sm" type="button" id="dv-dl">Скачать</button><button class="btn p sm" type="button" id="dv-x">Закрыть</button></div></div>
   <div class="dvb" id="dv-body"><p class="demo">Открываем файл…</p></div></div>`;
  document.body.appendChild(el);document.body.classList.add('dv-open');zoomOutOn();vw={el,url:null};
  $('dv-x').onclick=closeViewer;el.addEventListener('click',e=>{if(e.target===el)closeViewer()});document.addEventListener('keydown',onKey);$('dv-x').focus();
  $('dv-dl').onclick=async e=>{try{e.target.disabled=true;await download(o.versionId,o.file)}catch(x){body().innerHTML=`<p class="err">${esc(x.message)}</p>`}e.target.disabled=false};
  const body=()=>$('dv-body');
  try{
    const e=ext(o.file||''),tg=o.target||{};
    if(e==='pdf'){
      const buf=await api.bytes(o.versionId);if(!vw)return;vw.url=URL.createObjectURL(new Blob([buf],{type:'application/pdf'}));
      const touch=matchMedia('(pointer:coarse)').matches||/iP(hone|ad|od)/.test(navigator.userAgent);
      let done=false;
      if(touch){try{await lib('pdfjs','vendor/pdf.min.js',()=>window.pdfjsLib);if(!vw)return;await showPdf(body(),buf,tg.page);done=true}catch(x){console.warn('pdf.js не сработал:',x);if(vw)body().innerHTML=`<p class="err">Не удалось показать PDF: ${esc(x&&x.message||String(x))}. Нажмите «Скачать».</p>`;return}}
      if(!done&&vw)body().innerHTML=`<iframe class="dvpdf" title="${esc(o.title)}" src="${vw.url}${tg.page?'#page='+tg.page:''}"></iframe><p class="demo">Если файл не отображается, нажмите «Скачать».</p>`;
    }else if(e==='xlsx'||e==='xls'){
      await lib('xlsx','vendor/xlsx.full.min.js',()=>window.XLSX);
      const buf=await api.bytes(o.versionId);if(!vw)return;
      const wbS=window.XLSX.read(buf,{type:'array',cellDates:true,cellText:true});
      /* .xlsx показываем как в Excel (цвета, рамки, шрифты, вкладки); если не вышло или формат .xls — упрощённый вид */
      let wbE=null;if(e==='xlsx'){try{await lib('exceljs','vendor/exceljs.min.js',()=>window.ExcelJS);wbE=new window.ExcelJS.Workbook();await wbE.xlsx.load(buf)}catch(x){wbE=null}}
      if(!vw)return;
      try{if(wbE)showExcelX(body(),wbS,wbE,tg);else showExcel(body(),wbS,tg)}catch(x){console.warn('Excel-вид не получился:',x);showExcel(body(),wbS,tg)}
    }else if(e==='docx'){
      await lib('mammoth','vendor/mammoth.browser.min.js',()=>window.mammoth);
      const buf=await api.bytes(o.versionId);if(!vw)return;const r=await window.mammoth.convertToHtml({arrayBuffer:buf});if(!vw)return;showWord(body(),r.value,tg.words||[]);
    }else body().innerHTML='<p class="empty">Файлы в старом формате .doc нельзя показать в браузере. Скачайте файл или пересохраните его как .docx.</p>';
  }catch(x){if(vw)body().innerHTML=`<p class="err">${esc(x.message)}</p>`}
}
const MAXR=3000,MAXC=60;
function showExcel(box,wb,tg){
  const names=wb.SheetNames;let cur=names.includes(tg.sheet)?tg.sheet:names[0];
  const X=window.XLSX;
  const draw=()=>{
    const ws=wb.Sheets[cur];let html='';
    if(ws&&ws['!ref']){
      const r=X.utils.decode_range(ws['!ref']),r1=Math.min(r.e.r,r.s.r+MAXR-1),c1=Math.min(r.e.c,r.s.c+MAXC-1);
      /* объединённые ячейки, ширина столбцов и высота строк, как в самом файле */
      const skip=new Set(),span={};
      (ws['!merges']||[]).forEach(m=>{for(let i=m.s.r;i<=m.e.r;i++)for(let j=m.s.c;j<=m.e.c;j++)skip.add(i+','+j);skip.delete(m.s.r+','+m.s.c);span[m.s.r+','+m.s.c]=[m.e.r-m.s.r+1,m.e.c-m.s.c+1]});
      const used=new Set();for(const k in ws){if(k[0]==='!')continue;const p=X.utils.decode_cell(k);if(ws[k].v!==undefined&&ws[k].v!=='')used.add(p.c)}
      (ws['!merges']||[]).forEach(m=>{for(let j=m.s.c;j<=m.e.c;j++)used.add(j)});
      const cols=[];for(let j=r.s.c;j<=c1;j++)if(used.has(j)){const w=(ws['!cols']||[])[j];cols.push([j,w?(w.wpx||(w.wch?w.wch*7+10:0)||(w.width?w.width*7+10:0)):64])}
      const hid=(ws['!cols']||[]);
      const vis=cols.filter(([j])=>!(hid[j]&&hid[j].hidden));
      const tw=44+vis.reduce((s,[,w])=>s+Math.max(24,Math.round(w)),0);
      html=`<table class="dxl" style="width:${tw}px"><colgroup><col style="width:44px">${vis.map(([j,w])=>`<col style="width:${Math.max(24,Math.round(w))}px">`).join('')}</colgroup><tbody>`;
      for(let i=r.s.r;i<=r1;i++){
        const rw=(ws['!rows']||[])[i];if(rw&&rw.hidden)continue;
        html+=`<tr${rw&&(rw.hpx||rw.hpt)?` style="height:${Math.round(rw.hpx||rw.hpt*1.33)}px"`:''}><th>${i+1}</th>`;
        for(const [j] of cols){if(hid[j]&&hid[j].hidden)continue;if(skip.has(i+','+j))continue;
          const a=X.utils.encode_cell({r:i,c:j}),c=ws[a],t=c?String(c.w??c.v??''):'',s=span[i+','+j];
          const nx=ws[X.utils.encode_cell({r:i,c:j+1})],flow=t&&!(s&&s[1]>1)&&(!nx||nx.v===undefined||nx.v==='')&&!/\n/.test(t);
          html+=`<td data-a="${a}"${s&&s[0]>1?` rowspan="${s[0]}"`:''}${s&&s[1]>1?` colspan="${s[1]}"`:''}${(flow||cur===tg.sheet&&a===tg.cell)?` class="${flow?'fl ':''}${cur===tg.sheet&&a===tg.cell?'hit':''}"`:''}>${esc(t)}</td>`}
        html+='</tr>'}
      html+='</tbody></table>'+(r.e.r>r1||r.e.c>c1?'<p class="demo">Показана часть листа. Полный файл можно скачать.</p>':'');
    }else html='<p class="empty">Лист пустой.</p>';
    box.querySelector('.dxb').innerHTML=html;
    const h=box.querySelector('.hit');if(h)h.scrollIntoView({block:'center',inline:'center'});
  };
  box.innerHTML=`<div class="dxt" role="tablist">${names.map(n=>`<button type="button" data-s="${esc(n)}">${esc(n)}</button>`).join('')}</div><div class="dxb"></div>`;
  const sync=()=>box.querySelectorAll('.dxt button').forEach(b=>b.classList.toggle('on',b.dataset.s===cur));
  box.querySelector('.dxt').onclick=e=>{const b=e.target.closest('button[data-s]');if(b){cur=b.dataset.s;sync();draw()}};
  sync();draw();
}
function showWord(box,html,words){
  const t=new DOMParser().parseFromString(html,'text/html');
  t.querySelectorAll('script,iframe,object,embed,style,link').forEach(n=>n.remove());
  t.querySelectorAll('*').forEach(n=>[...n.attributes].forEach(a=>{if(/^on/i.test(a.name)||(/^(href|src)$/i.test(a.name)&&/^\s*javascript:/i.test(a.value)))n.removeAttribute(a.name)}));
  box.innerHTML='<article class="dword"></article>';const art=box.firstChild;art.innerHTML=t.body.innerHTML;
  if(!art.textContent.trim())art.innerHTML='<p class="empty">В документе нет текста.</p>';
  const ws=words.map(w=>w.toLowerCase()).filter(Boolean);if(!ws.length)return;
  const tw=document.createTreeWalker(art,NodeFilter.SHOW_TEXT);let n;
  while((n=tw.nextNode())){const low=n.nodeValue.toLowerCase();const w=ws.find(x=>low.includes(x));if(!w)continue;
    const i=low.indexOf(w),mid=n.splitText(i);mid.splitText(w.length);const m=document.createElement('mark');mid.parentNode.replaceChild(m,mid);m.appendChild(mid);m.scrollIntoView({block:'center'});break}
}

/* ============ Запуск: раздел встраивается в кабинет ============ */
window.BGDocs={mount(el){closeViewer();root=el;return render()}};
})();
