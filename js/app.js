{
/* ССЫЛКИ НА СОЦСЕТИ — замените "#" на свои ссылки */
const SICON={WhatsApp:'<path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.6 14.2c-.2.7-1.4 1.3-2 1.4-.5.1-1.2.1-1.9-.1-.4-.1-1-.3-1.7-.6-3-1.3-4.9-4.3-5.1-4.5-.1-.2-1.2-1.6-1.2-3.1s.8-2.2 1-2.5c.3-.3.6-.4.8-.4h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.3.5-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.4 2.4 1.5.3.1.5.1.7-.1l.9-1.1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.5.3.1.2.1.7-.1 1.4z"/>',Telegram:'<path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.7.8l-4.8-3.6-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2l-11 6.9-4.7-1.5c-1-.3-1-1 .2-1.5l18.5-7.1c.9-.3 1.6.2 1.4 1.3z"/>',Instagram:'<path d="M12 7.3a4.7 4.7 0 1 0 0 9.4 4.7 4.7 0 0 0 0-9.4zm0 7.7a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm6-7.9a1.1 1.1 0 1 1-2.2 0 1.1 1.1 0 0 1 2.2 0zM21.9 8c0-1.6-.4-3-1.5-4.1S17.8 2.1 16.2 2c-1.7-.1-6.7-.1-8.4 0-1.6.1-3 .4-4.1 1.5S1.9 6.2 1.8 7.8c-.1 1.7-.1 6.7 0 8.4.1 1.6.4 3 1.5 4.1s2.5 1.5 4.1 1.5c1.7.1 6.7.1 8.4 0 1.6-.1 3-.4 4.1-1.5s1.5-2.5 1.5-4.1c.1-1.7.1-6.7 0-8.4zm-2.2 10.3a3.3 3.3 0 0 1-1.9 1.9c-1.3.5-4.4.4-5.8.4s-4.6.1-5.8-.4a3.3 3.3 0 0 1-1.9-1.9c-.5-1.3-.4-4.4-.4-5.8s-.1-4.6.4-5.8a3.3 3.3 0 0 1 1.9-1.9c1.3-.5 4.4-.4 5.8-.4s4.6-.1 5.8.4a3.3 3.3 0 0 1 1.9 1.9c.5 1.3.4 4.4.4 5.8s.1 4.6-.4 5.8z"/>',Facebook:'<path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.3v7A10 10 0 0 0 22 12z"/>',LinkedIn:'<path d="M20.4 2H3.6A1.6 1.6 0 0 0 2 3.6v16.8A1.6 1.6 0 0 0 3.6 22h16.8a1.6 1.6 0 0 0 1.6-1.6V3.6A1.6 1.6 0 0 0 20.4 2zM8 19H5V9.5h3V19zM6.5 8.2a1.7 1.7 0 1 1 0-3.5 1.7 1.7 0 0 1 0 3.5zM19 19h-3v-4.6c0-1.1 0-2.5-1.5-2.5S12.7 13 12.7 14.3V19h-3V9.5h2.8v1.3h.1c.4-.7 1.4-1.5 2.8-1.5 3 0 3.6 2 3.6 4.6V19z"/>'};
document.addEventListener('click',e=>{const a=e.target.closest('a[data-soon]');if(a)e.preventDefault()});
/* карта: на телефоне открываем приложение 2ГИС, на компьютере — сайт */
{
  const ua=navigator.userAgent,isAnd=/Android/i.test(ua);
  const web='https://2gis.kz/karaganda/geo/11822584677072527/73.160842,49.795671';
  const intent=u=>'intent://'+u.replace('https://','')+'#Intent;scheme=https;package=ru.dublgis.dgismobile;S.browser_fallback_url='+encodeURIComponent(u)+';end';
  if(isAnd){document.getElementById('go2gis').href=intent(web);}
  const initMap=()=>{if(!window.L)return;try{
    const P=[49.795671,73.160842];
    const m=L.map('lmap',{scrollWheelZoom:false,dragging:!L.Browser.mobile,tap:false,zoomControl:false,attributionControl:true}).setView(P,16);
    L.control.zoom({position:'bottomright',zoomInTitle:'Приблизить',zoomOutTitle:'Отдалить'}).addTo(m);m.attributionControl.setPrefix(false);
    L.tileLayer('https://tile{s}.maps.2gis.com/tiles?x={x}&y={y}&z={z}&v=1',{subdomains:'0123',maxZoom:18,attribution:'© <a href="https://2gis.kz">2ГИС</a>'}).addTo(m);
    const ic=L.divIcon({className:'',iconSize:[34,46],iconAnchor:[17,46],html:'<svg class="dpin" viewBox="0 0 34 46"><path d="M17 0C7.6 0 0 7.6 0 17c0 12.7 17 29 17 29s17-16.3 17-29C34 7.6 26.4 0 17 0z" fill="#e31e24"/><circle cx="17" cy="17" r="6.5" fill="#fff"/></svg>'});
    L.marker(P,{icon:ic,title:'Bayanaul Geology'}).addTo(m).on('click',()=>{location.href=document.getElementById('go2gis').href});
    const box=document.getElementById('lmap'),card=document.querySelector('.mcard');
    const center=()=>{m.invalidateSize(false);m.setView(P,16,{animate:false});
      if(!matchMedia('(max-width:760px)').matches){const off=(card.offsetWidth+24)/2;m.panBy([-off,0],{animate:false})}};
    new ResizeObserver(()=>center()).observe(box);addEventListener('load',center);center();
  }catch(e){}};
  /* Leaflet (JS 144 КБ + CSS) грузим, только когда карта приблизилась к экрану */
  const loadMap=()=>{if(window.L)return initMap();const css=document.createElement('link');css.rel='stylesheet';css.href='vendor/leaflet/leaflet.css';document.head.appendChild(css);const sc=document.createElement('script');sc.src='vendor/leaflet/leaflet.js';sc.onload=initMap;document.head.appendChild(sc)};
  const mapEl=document.getElementById('lmap');
  if(mapEl&&'IntersectionObserver' in window){const io=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){io.disconnect();loadMap()}},{rootMargin:'600px'});io.observe(mapEl)}else loadMap();

}
const {esc}=window.BGU;
/* Ссылки из content/*.json (CMS): схемы javascript:, data:, vbscript: и т.п. отбрасываем; допустимы http(s), mailto, tel и относительные пути. */
const safeUrl=u=>{u=String(u??'').trim();const t=u.replace(/[\u0000-\u0020]/g,'');return(/^[a-z][a-z0-9+.-]*:/i.test(t)&&!/^(https?|mailto|tel):/i.test(t))?'':u};
const sel=document.getElementById('f-svc');
/* Телефон: ссылки на соцсети и карты открываются в приложениях.
   Android — через intent с запасной ссылкой на сайт; iPhone — через универсальные ссылки (обычный переход в той же вкладке). */
{
  const APPS=[[/(^|\.)instagram\.com$/,'com.instagram.android'],[/^wa\.me$|(^|\.)whatsapp\.com$/,'com.whatsapp'],[/^t\.me$|^telegram\.me$/,'org.telegram.messenger'],
    [/(^|\.)facebook\.com$|^fb\.com$/,'com.facebook.katana'],[/(^|\.)linkedin\.com$/,'com.linkedin.android'],[/(^|\.)2gis\.(kz|ru|com)$/,'ru.dublgis.dgismobile'],[/(^|\.)yandex\.(kz|ru)$/,'ru.yandex.yandexmaps']];
  const isAnd=/Android/i.test(navigator.userAgent);
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[href^="https://"]');if(!a||a.hasAttribute('data-soon')||e.defaultPrevented)return;
    let u;try{u=new URL(a.href)}catch(_){return}
    const app=APPS.find(([re])=>re.test(u.hostname));if(!app)return;
    e.preventDefault();
    if(isAnd){location.href='intent://'+u.host+u.pathname+u.search+u.hash+'#Intent;scheme=https;package='+app[1]+';S.browser_fallback_url='+encodeURIComponent(u.href)+';end'}
    else location.href=u.href; /* та же вкладка: iOS сам откроет приложение, если оно установлено */
  });
}
/* Разделы-страницы: пункт меню показывает только свой раздел */
{
  const PAGES=['services','works','equipment','team','awards','news','request','cabinet'];
  const secs=[...document.querySelectorAll('[data-pg]')],links=[...document.querySelectorAll('[data-nav]')],pn=document.getElementById('pgnav');
  const route=()=>{
    const h=decodeURIComponent(location.hash.slice(1));
    const page=PAGES.includes(h)?h:(h==='docs'||h==='admin'?'cabinet':(h===''||h==='top'?'home':null));
    if(!page)return; /* например #map — просто прокрутка */
    secs.forEach(x=>x.classList.toggle('off',!x.dataset.pg.split(' ').includes(page)));
    links.forEach(a=>a.classList.toggle('on',a.dataset.nav===page));
    document.documentElement.dataset.page=page;
    pn.hidden=page==='home'||page==='request'||page==='cabinet';
    const ft=document.querySelector('body>footer');if(ft)ft.hidden=page==='cabinet'; /* в кабинете подвала нет */
    const mb=document.querySelector('.mbar');if(mb)mb.hidden=page==='cabinet'
    scrollTo({top:0,behavior:'instant'});
    if(page!=='home'){const t=document.getElementById(page);if(t)t.classList.remove('off')}
  };
  addEventListener('hashchange',route);route();
}

const IC={
 geo:'<svg class="i" viewBox="0 0 24 24"><path d="M3 7h18M3 12h18M3 17h18"/><path d="M12 3v18"/><circle cx="12" cy="20" r="1.5"/></svg>',
 water:'<svg class="i" viewBox="0 0 24 24"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/><path d="M9 15a3 3 0 0 0 3 3"/></svg>',
 survey:'<svg class="i" viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="5" rx="1"/><path d="M12 8v3M12 11l-6 10M12 11l6 10M12 11v10"/></svg>',
 ore:'<svg class="i" viewBox="0 0 24 24"><path d="M6 9l6-6 6 6-6 12z"/><path d="M6 9h12M9 9l3 12 3-12"/></svg>',
 ok:'<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/></svg>'
};
let svc=[];const SVCI=['geo','water','survey','ore'];
const renderSvc=()=>{document.getElementById('cards').innerHTML=svc.map((s,i)=>`<article class="card"><div class="ic">${IC[SVCI[i%4]]}</div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p><ul>${(s.items||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul><a class="more btn o" href="#request" data-svc="${esc(s.title)}">Заказать эту услугу</a></article>`).join('');
  sel.innerHTML=[...svc.map(s=>s.title),'Комплексные изыскания','Другое'].map(t=>`<option>${esc(t)}</option>`).join('')};

let gal=[];
// ===== Интерактивная карта «Объекты» =====
(async()=>{
  const svg=document.getElementById('kzmap');if(!svg)return;
  /* карта не нужна, пока раздел далеко от экрана: не качаем и не рисуем её заранее (на телефоне это заметно ускоряет страницу) */
  if('IntersectionObserver' in window)await new Promise(ok=>{const io=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){io.disconnect();ok()}},{rootMargin:'700px'});io.observe(svg)});
  let MAP,OBJ;
  /* телефон: облегчённые контуры регионов (43 КБ вместо 293 КБ) */
  const small=matchMedia('(max-width:700px), (pointer:coarse) and (max-width:1000px)').matches;
  try{[MAP,OBJ]=await Promise.all([fetch(small?'content/kzmap-sm.json':'content/kzmap.json').then(r=>r.json()),fetch('content/objects.json').then(r=>r.json())]);}catch(e){return}
  
  const has=id=>OBJ.regions&&OBJ.regions[id]&&OBJ.regions[id].works&&OBJ.regions[id].works.length;
  svg.setAttribute('viewBox',`0 0 ${MAP.W} ${MAP.H}`);
  svg.insertAdjacentHTML('beforeend','<defs><linearGradient id="spkGrad" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#c8161c"/><stop offset=".55" stop-color="#e8622a"/><stop offset="1" stop-color="#ffcf6a"/></linearGradient></defs>');
  let FULL=[0,0,MAP.W,MAP.H];let VB=FULL.slice(),raf=0;
  const RM=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const setVB=v=>{VB=v;svg.setAttribute('viewBox',v.join(' '))};
  /* плавный перелёт камеры: масштаб меняется по экспоненте (ровное приближение/отдаление), центр — линейно */
  const easeOut=t=>1-Math.pow(1-t,4),easeIO=t=>-(Math.cos(Math.PI*t)-1)/2;
  const flyTo=(to,ms=900,ease=easeOut)=>{
    cancelAnimationFrame(raf);const from=VB.slice();if(RM){setVB(to);return}
    const cx0=from[0]+from[2]/2,cy0=from[1]+from[3]/2,cx1=to[0]+to[2]/2,cy1=to[1]+to[3]/2;
    const lw0=Math.log(from[2]),lw1=Math.log(to[2]),lh0=Math.log(from[3]),lh1=Math.log(to[3]);
    const t0=performance.now();
    const f=now=>{
      const t=Math.min(1,(now-t0)/ms),e=ease(t);
      const w=Math.exp(lw0+(lw1-lw0)*e),h=Math.exp(lh0+(lh1-lh0)*e),cx=cx0+(cx1-cx0)*e,cy=cy0+(cy1-cy0)*e;
      setVB(t<1?[cx-w/2,cy-h/2,w,h]:to.slice());
      if(t<1)raf=requestAnimationFrame(f)};
    raf=requestAnimationFrame(f);
  };
  MAP.regions.forEach((r,i)=>{
    const p=document.createElementNS('http://www.w3.org/2000/svg','path');
    p.setAttribute('d',r.d);p.setAttribute('class','reg'+(has(r.id)?' act':''));p.setAttribute('data-id',r.id);
    p.setAttribute('tabindex','0');p.setAttribute('role','button');p.setAttribute('aria-label',r.name);
    p.style.setProperty('--i',i);
    svg.appendChild(p);
  });
  const NS='http://www.w3.org/2000/svg',cg=document.createElementNS(NS,'g');cg.setAttribute('class','cities');cg.setAttribute('aria-hidden','true');
  (MAP.cities||[]).forEach((c,i)=>{
    const g=document.createElementNS(NS,'g');g.setAttribute('class','city'+(/^(Усть-Каменогорск|Кокшетау|Тараз|Туркестан)$/.test(c.n)?' mh':''));g.style.setProperty('--i',i);
    const d=document.createElementNS(NS,'circle');d.setAttribute('cx',c.x);d.setAttribute('cy',c.y);d.setAttribute('r',3.6);
    const t=document.createElementNS(NS,'text');t.setAttribute('x',c.a==='e'?c.x-7:c.x+7);t.setAttribute('y',c.y+4);t.setAttribute('text-anchor',c.a==='e'?'end':'start');t.textContent=c.n;
    g.appendChild(d);g.appendChild(t);cg.appendChild(g);
  });
  svg.appendChild(cg);
  /* телефон: показываем не всю страну, а область с объектами — карта крупнее, точки легко нажимать */
  const MQ=matchMedia('(max-width:700px), (pointer:coarse) and (max-width:1000px)');
  const cropFull=()=>{
    if(!MQ.matches)return[0,0,MAP.W,MAP.H];
    const act=[...svg.querySelectorAll('.reg.act')];if(!act.length)return[0,0,MAP.W,MAP.H];
    let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
    act.forEach(n=>{const b=n.getBBox();x0=Math.min(x0,b.x);y0=Math.min(y0,b.y);x1=Math.max(x1,b.x+b.width);y1=Math.max(y1,b.y+b.height)});
    const px=(x1-x0)*.12,py=(y1-y0)*.12;x0=Math.max(0,x0-px);y0=Math.max(0,y0-py);x1=Math.min(MAP.W,x1+px);y1=Math.min(MAP.H,y1+py);
    return[x0,y0,x1-x0,y1-y0];
  };
  /* зона нажатия точек: не меньше ~48 px на любом телефоне */
  const fitHit=()=>{
    const w=svg.getBoundingClientRect().width;if(!w)return;
    const k=FULL[2]/w,coarse=matchMedia('(pointer:coarse)').matches||MQ.matches;
    svg.style.setProperty('--hit',(coarse?Math.max(16,25*k):16).toFixed(1)+'px');
    svg.style.setProperty('--core',(coarse?Math.max(6.5,8*k):6.5).toFixed(1)+'px');
    /* подпись города, рядом с которым стоит метка, сдвигаем вправо, чтобы метка её не закрывала */
    svg.querySelectorAll('.city').forEach((n,i)=>{const c=MAP.cities[i],t=n.querySelector('text');if(!c||!t||c.a==='e')return;t.setAttribute('x',c.x+7+(coarse&&c.n==='Караганда'?Math.max(6.5,8*k)+4:0))});
  };
  const refit=()=>{FULL=cropFull();svg.style.aspectRatio=MQ.matches?FULL[2].toFixed(1)+' / '+FULL[3].toFixed(1):''; /* высота блока = высота обрезанной карты (иначе под картой остаётся наложение) */if(!svg.classList.contains('zoomed'))setVB(FULL.slice());fitHit()};
  FULL=cropFull();setVB(FULL.slice());fitHit();
  addEventListener('resize',refit);addEventListener('orientationchange',()=>setTimeout(refit,250));
  const byId=id=>MAP.regions.find(r=>r.id===id);
  const card=document.getElementById('objcard'),vid=document.getElementById('objvid');
  let vt=0;
  const back=document.createElement('button');back.type='button';back.className='btn o sm mapback';back.textContent='← Вся карта';svg.parentElement.appendChild(back);
  const focusReg=id=>{
    const el=svg.querySelector(`.reg[data-id="${id}"]`);if(!el)return;
    const b=el.getBBox();
    let z=Math.max(Math.min(MAP.W/(b.width*1.35),MAP.H/(b.height*1.35),3.4),1.15);
    const w=MAP.W/z,h=MAP.H/z,cx=b.x+b.width/2,cy=b.y+b.height/2;
    svg.classList.add('zoomed');svg.style.setProperty('--z',z.toFixed(3));svg.style.setProperty('--s',(1/z).toFixed(3));
    flyTo([cx-w/2,cy-h/2,w,h],1300,easeIO);
    svg.querySelectorAll('.pt').forEach(n=>{const q=PBY(n.dataset.id);n.classList.toggle('out',q.rid!==id)});
    svg.querySelectorAll('.city').forEach((n,i)=>{const c=MAP.cities[i];let inside=false;try{inside=el.isPointInFill(new DOMPoint(c.x,c.y))}catch(e){}n.classList.toggle('dim',!inside)});
    back.classList.add('show');
  };
  const reset=()=>{
    svg.classList.remove('zoomed');svg.style.setProperty('--z',1);svg.style.setProperty('--s',1);
    flyTo(FULL,1400,easeIO);clearTimeout(sot);setOpen(null);
    svg.querySelectorAll('.reg').forEach(n=>n.classList.remove('on'));
    svg.querySelectorAll('.pt').forEach(n=>n.classList.remove('out','on'));
    svg.querySelectorAll('.city').forEach(n=>n.classList.remove('dim'));
    back.classList.remove('show');closeVid();card.classList.remove('show');setTimeout(()=>{if(!svg.classList.contains('zoomed'))card.innerHTML=''},400);
  };
  back.addEventListener('click',reset);
  const header=(r,sub)=>{card.classList.remove('show');requestAnimationFrame(()=>{card.innerHTML=`<div class="objhd"><span class="pin"></span><div><h3>${esc(r.name)}</h3>${sub?`<span class="objcity">${esc(sub)}</span>`:(r.city?`<span class="objcity">${esc(r.city)}</span>`:'')}</div></div>`;setTimeout(()=>card.classList.add('show'),420)})};
  const closeVid=()=>{const v=vid.querySelector('video');vid.classList.remove('show');svg.querySelectorAll('.pt.on').forEach(n=>n.classList.remove('on'));clearTimeout(vt);vt=setTimeout(()=>{if(v)v.pause();vid.innerHTML=''},650)};
  let sot=0;
  const select=id=>{
    const r=byId(id);if(!r)return;clearTimeout(sot);sot=setTimeout(()=>setOpen(id==='KZ-35'?'k0':null),id==='KZ-35'?500:0);
    svg.querySelectorAll('.reg').forEach(n=>n.classList.toggle('on',n.dataset.id===id));
    closeVid();header(r);focusReg(id);
  };
  // ===== модальное окно точки: карусель, сначала видео, затем фото =====
  const pm=document.createElement('div');pm.className='pm';pm.id='pm';pm.setAttribute('role','dialog');pm.setAttribute('aria-modal','true');pm.setAttribute('aria-hidden','true');
  pm.innerHTML='<div class="pmb"><button class="pmx" type="button" aria-label="Закрыть">✕</button><div class="pmh"><h3 id="pmt"></h3><span id="pmw"></span></div><div class="pms" id="pms"></div><button class="pmn pmp" type="button" aria-label="Назад">‹</button><button class="pmn pmq" type="button" aria-label="Вперёд">›</button><div class="pmf"><div class="pmth" id="pmth"></div><span class="pmc" id="pmc"></span></div></div>';
  document.body.appendChild(pm);
  let PM=[],PI=0,pmLast=null;
  const pmStage=pm.querySelector('#pms'),pmTh=pm.querySelector('#pmth');
  const pmShow=i=>{
    if(!PM.length)return;PI=(i%PM.length+PM.length)%PM.length;
    pmStage.querySelectorAll('.pmi').forEach((n,k)=>{const on=k===PI;n.classList.toggle('on',on);const v=n.querySelector('video');if(v){if(on){v.currentTime=0;const pr=v.play();if(pr&&pr.catch)pr.catch(()=>{})}else v.pause()}});
    pmTh.querySelectorAll('.pmtb').forEach((n,k)=>n.classList.toggle('on',k===PI));
    pm.querySelector('#pmc').textContent=PM.length>1?`${PI+1} / ${PM.length}`:'';
    pm.classList.toggle('single',PM.length<2);
  };
  const openPM=pt=>{
    PM=(pt.media||[]).slice().sort((a,b)=>(a.type==='video'?0:1)-(b.type==='video'?0:1));
    if(!PM.length)return;pmLast=document.activeElement;
    pm.querySelector('#pmt').textContent=pt.name;pm.querySelector('#pmw').textContent=pt.work||'';
    pmStage.innerHTML=PM.map(m=>m.type==='video'
      ?`<div class="pmi"><video src="${esc(m.src)}" poster="${esc(m.poster||'')}" muted loop playsinline preload="${m.poster?'none':'metadata'}" disablepictureinpicture></video></div>`
      :`<div class="pmi"><img src="${esc(m.src)}" alt="${esc(pt.name)}" draggable="false"></div>`).join('');
    pmTh.innerHTML=PM.map((m,k)=>`<button class="pmtb${m.type==='video'?' vid':''}" type="button" data-k="${k}" aria-label="${m.type==='video'?'Видео':'Фото'} ${k+1}"><img src="${esc(m.type==='video'?(m.poster||''):m.src)}" alt="" draggable="false"></button>`).join('');
    pm.classList.add('open');pm.setAttribute('aria-hidden','false');document.documentElement.style.overflow='hidden';
    pmShow(0);pm.querySelector('.pmx').focus({preventScroll:true});
  };
  const closePM=()=>{if(!pm.classList.contains('open'))return;pm.classList.remove('open');pm.setAttribute('aria-hidden','true');document.documentElement.style.overflow='';pmStage.querySelectorAll('video').forEach(v=>v.pause());setTimeout(()=>{if(!pm.classList.contains('open'))pmStage.innerHTML=''},400);if(pmLast&&pmLast.focus)pmLast.focus({preventScroll:true})};
  pm.addEventListener('click',e=>{
    if(e.target===pm){closePM();return}
    if(e.target.closest('.pmx')){closePM();return}
    if(e.target.closest('.pmp')){pmShow(PI-1);return}
    if(e.target.closest('.pmq')){pmShow(PI+1);return}
    const tb=e.target.closest('.pmtb');if(tb){pmShow(+tb.dataset.k);return}
    const v=e.target.closest('.pmi.on video');if(v){v.paused?v.play():v.pause()}
  });
  document.addEventListener('keydown',e=>{if(!pm.classList.contains('open'))return;if(e.key==='Escape'){e.stopImmediatePropagation();closePM()}else if(e.key==='ArrowLeft')pmShow(PI-1);else if(e.key==='ArrowRight')pmShow(PI+1)},true);
  const showPt=pt=>{
    const r=byId(pt.rid);clearTimeout(vt);setOpen(pt.parent||(PT.some(q=>q.parent===pt.id)?pt.id:null));
    svg.querySelectorAll('.reg').forEach(n=>n.classList.toggle('on',n.dataset.id===pt.rid));
    svg.querySelectorAll('.pt').forEach(n=>n.classList.toggle('on',n.dataset.id===pt.id));
    header(r,pt.name+' · '+pt.work);focusReg(pt.rid);
    openPM(pt);
  };
  const lg=document.createElementNS(NS,'g');lg.setAttribute('class','lks');svg.appendChild(lg);
  const pg=document.createElementNS(NS,'g');pg.setAttribute('class','pts');
  const PT=OBJ.points||[],PBY=id=>PT.find(q=>q.id===id);
  let kid=0;
  PT.forEach((pt,i)=>{
    const par=pt.parent&&PBY(pt.parent);
    const g=document.createElementNS(NS,'g');g.setAttribute('class','pt'+(par?' sub':''));g.dataset.id=pt.id;g.style.setProperty('--i',i);
    g.setAttribute('transform',`translate(${pt.x} ${pt.y})`);g.setAttribute('role','button');g.setAttribute('tabindex',par?'-1':'0');g.setAttribute('aria-label',pt.name+' — '+pt.work);
    if(par){g.dataset.par=par.id;g.style.setProperty('--fx',(par.x-pt.x)+'px');g.style.setProperty('--fy',(par.y-pt.y)+'px');g.style.setProperty('--j',kid++);
      const l=document.createElementNS(NS,'line');l.setAttribute('class','lk');l.dataset.par=par.id;l.setAttribute('x1',par.x);l.setAttribute('y1',par.y);l.setAttribute('x2',pt.x);l.setAttribute('y2',pt.y);l.setAttribute('pathLength','1');l.style.setProperty('--j',kid-1);lg.appendChild(l)}
    const w=Math.max(96,pt.name.length*8.6+30);
    g.innerHTML=`<g class="pi"><circle class="hit" r="16"/><g class="spike"><ellipse class="spk-sh" cx="0" cy="1" rx="9" ry="3"/><rect class="spk-bar" x="-2.3" y="-52" width="4.6" height="52" rx="2.3"/><circle class="spk-tip" cx="0" cy="-52" r="4.6"/></g><circle class="ring" r="7"/><circle class="ring r2" r="7"/><circle class="core" r="6.5"/><g class="tip"><rect x="${-w/2}" y="-44" width="${w}" height="26" rx="13"/><text y="-27" text-anchor="middle">${esc(pt.name)}</text></g>${par?`<text class="plab" x="${pt.x<par.x-20?-11:11}" y="4.5" text-anchor="${pt.x<par.x-20?'end':'start'}">${esc(pt.name)}</text>`:''}</g>`;
    g.addEventListener('click',e=>{e.stopPropagation();showPt(pt)});
    g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();showPt(pt)}});
    pg.appendChild(g);
  });
  svg.appendChild(pg);
  /* ===== телефон: подсказка, список объектов карточками и свайп в окне просмотра ===== */
  const wrapEl=svg.closest('.objwrap');
  if(wrapEl){
    const hint=document.createElement('p');hint.className='objhint';hint.innerHTML='Нажмите на точку на карте или выберите объект из списка ниже';wrapEl.parentElement.insertBefore(hint,wrapEl);
    const names=new Set(PT.map(q=>q.name));
    svg.querySelectorAll('.city').forEach((n,i)=>{if(names.has(MAP.cities[i].n))n.classList.add('keep')}); /* на телефоне подписываем только города с объектами */
    const list=document.createElement('div');list.className='objlist';
    const thumb=q=>{const m=(q.media||[]).find(x=>x.type==='image')||(q.media||[])[0];return m?(m.type==='video'?(m.poster||''):m.src):''};
    const tag=q=>{const v=(q.media||[]).filter(x=>x.type==='video').length,f=(q.media||[]).filter(x=>x.type!=='video').length;return[v?'видео':'',f?f+' фото':''].filter(Boolean).join(' · ')};
    const regs=[...new Set(PT.map(q=>q.region))];
    list.innerHTML='<h3 class="olh">Объекты</h3>'+regs.map(rn=>`<div class="olr"><div class="olrn">${esc(rn)}</div>`+PT.filter(q=>q.region===rn).map(q=>{
      const has=(q.media||[]).length,th=thumb(q);
      return `<${has?'button type="button"':'div'} class="olc${has?'':' off'}" data-id="${esc(q.id)}"><span class="olt">${th?`<img src="${esc(th)}" alt="" loading="lazy" decoding="async" width="64" height="64">`:'<i></i>'}</span><span class="olx"><b>${esc(q.name)}</b><span>${esc(q.work||'')}</span></span><em>${has?esc(tag(q)):'фото скоро'}</em></${has?'button':'div'}>`}).join('')+'</div>').join('');
    wrapEl.after(list);
    list.addEventListener('click',e=>{const b=e.target.closest('button.olc');if(b){const q=PBY(b.dataset.id);if(q)openPM(q)}});
  }
  /* свайп влево/вправо листает фото в окне просмотра */
  let sx=0,sy=0;
  pmStage.addEventListener('touchstart',e=>{sx=e.touches[0].clientX;sy=e.touches[0].clientY},{passive:true});
  pmStage.addEventListener('touchend',e=>{const t=e.changedTouches[0],dx=t.clientX-sx,dy=t.clientY-sy;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.5)pmShow(PI+(dx<0?1:-1))},{passive:true});
  const setOpen=fam=>svg.querySelectorAll('.pt.sub,.lk').forEach(n=>{const on=n.dataset.par===fam;n.classList.toggle('open',on);if(n.classList.contains('pt'))n.setAttribute('tabindex',on?'0':'-1')});
  svg.addEventListener('click',e=>{const p=e.target.closest('.reg');if(p)select(p.dataset.id);else if(svg.classList.contains('zoomed'))reset()});
  svg.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.classList.contains('reg')){e.preventDefault();select(e.target.dataset.id)}});
})();
const lb=document.getElementById('lb'),lbi=document.getElementById('lbi'),lbc=document.getElementById('lbc');
let LBSET=[],LBI=0;const lbprev=document.getElementById('lbprev'),lbnext=document.getElementById('lbnext'),lbthumbs=document.getElementById('lbthumbs');
const lbThumbs=()=>{const multi=LBSET.length>1;lbprev.style.display=lbnext.style.display=multi?'grid':'none';lbthumbs.style.display=multi?'flex':'none';if(!multi){lbthumbs.innerHTML='';return}lbthumbs.innerHTML=LBSET.map((s,i)=>`<button class="lbth${i===LBI?' on':''}" data-i="${i}" aria-label="Фото ${i+1}"><img src="${esc(s)}" alt=""></button>`).join('');const on=lbthumbs.querySelector('.lbth.on');if(on)on.scrollIntoView({inline:'center',block:'nearest'})};
const showLb=i=>{if(!LBSET.length)return;LBI=(i%LBSET.length+LBSET.length)%LBSET.length;lbi.src=LBSET[LBI];lbThumbs()};
const openSet=(list,i,cap,nowm)=>{lb.classList.toggle('nowm',!!nowm);LBSET=list||[];lbc.textContent=cap||'';lbi.alt=cap||'';showLb(i||0);lb.classList.add('open')};
const openImg=(src,cap)=>openSet([src],0,cap);
const openLb=i=>openSet(gal.map(g=>g.image),i,gal[i].caption);
const closeLb=()=>lb.classList.remove('open');
lbprev.addEventListener('click',()=>showLb(LBI-1));
lbnext.addEventListener('click',()=>showLb(LBI+1));
lbthumbs.addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(b)showLb(+b.dataset.i)});
addEventListener('keydown',e=>{if(!lb.classList.contains('open')||LBSET.length<2)return;if(e.key==='ArrowLeft')showLb(LBI-1);else if(e.key==='ArrowRight')showLb(LBI+1)});
const G=document.getElementById('gal');
if(G){G.addEventListener('click',e=>{const f=e.target.closest('figure');if(f)openLb(+f.dataset.i)});
G.addEventListener('keydown',e=>{const f=e.target.closest('figure');if(f&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openLb(+f.dataset.i)}});}
lb.addEventListener('click',e=>{if(e.target===lb||e.target===lbc)closeLb()});
document.getElementById('lbx').addEventListener('click',e=>{e.stopPropagation();closeLb()});
addEventListener('keydown',e=>{if(e.key==='Escape')closeLb()});

const steps=[["Заявка","Позвоните или оставьте заявку: расскажите об объекте и задаче."], ["Выезд и смета","Уточняем объём работ, согласуем сроки и стоимость."], ["Полевые работы","Бригада выезжает на участок: бурение, съёмка, отбор проб."], ["Отчёт","Передаём заключение и документы для проектирования и экспертизы."]];
document.getElementById('steps').innerHTML=steps.map((s,i)=>`<div class="step"><div class="n">${i+1}</div><h3>${s[0]}</h3><p>${s[1]}</p></div>`).join('');

const who=["Частные заказчики", "Строительные компании", "Проектные организации", "Застройщики", "Сельские хозяйства", "Промышленные предприятия", "Добывающие компании", "Государственные организации"];
document.getElementById('wl').innerHTML=who.map(x=>`<div>${IC.ok}${x}</div>`).join('');

const MON=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const fdate=d=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(d||'');return m?`${+m[3]} ${MON[+m[2]-1]} ${m[1]}`:esc(d||'')};
let NEWS=[],NSHOW=4;
const npics=n=>(n.images&&n.images.length)?n.images:(n.image?[n.image]:[]);
const nimg=n=>{const p=npics(n)[0];return `<div class="nimg">${p?`<img src="${esc(p)}" alt="" loading="lazy">`:`<div class="ncover"><img src="media/logo-mark.png" alt=""></div>`}${npics(n).length>1?`<span class="eqcount">${npics(n).length} фото</span>`:''}</div>`};
const nmeta=n=>`<div class="nmeta">${n.tag?`<span class="ntag">${esc(n.tag)}</span>`:''}<time>${fdate(n.date)}</time></div>`;
const renderNews=nw=>{if(nw)NEWS=[...nw].sort((a,b)=>(b.date||'').localeCompare(a.date||''));
  const L=NEWS.slice(0,NSHOW),[f,...rest]=L,box=document.getElementById('newsl');
  if(!f){box.innerHTML='';return}
  box.innerHTML=`<button class="nfeat" data-n="0">${nimg(f)}<div class="nb">${nmeta(f)}<h3>${esc(f.title)}</h3><p>${esc(f.text)}</p><span class="nmore">Читать полностью →</span></div></button>`
   +(rest.length?`<div class="ngrid">${rest.map((n,i)=>`<button class="ncard" data-n="${i+1}">${nimg(n)}<div class="nb">${nmeta(n)}<h3>${esc(n.title)}</h3><p>${esc(n.text)}</p><span class="nmore">Подробнее →</span></div></button>`).join('')}</div>`:'')
   +(NEWS.length>NSHOW?`<button class="btn o nall" id="nall">Показать ещё новости</button>`:'');
};
{
  const nm=document.getElementById('nm'),box=document.getElementById('newsl');
  let CI=0,CP=[];const nmi=document.getElementById('nmi');
  const drawCar=()=>{if(!CP.length){nmi.innerHTML='';return}if(CP.length===1){nmi.innerHTML=`<div class="nimg"><img src="${esc(CP[0])}" alt=""></div>`;return}
    nmi.innerHTML=`<div class="nmcar"><div class="nmframe">${CP.map((s,k)=>`<img src="${esc(s)}" alt="" class="${k===CI?'on':''}" loading="lazy">`).join('')}</div><button class="nmnav nmprev" aria-label="Назад">‹</button><button class="nmnav nmnext" aria-label="Вперёд">›</button><div class="nmdots">${CP.map((s,k)=>`<button class="${k===CI?'on':''}" data-d="${k}" aria-label="Фото ${k+1}"></button>`).join('')}</div></div>`};
  const car=k=>{CI=(k%CP.length+CP.length)%CP.length;drawCar()};
  nmi.addEventListener('click',e=>{if(e.target.closest('.nmnext'))return car(CI+1);if(e.target.closest('.nmprev'))return car(CI-1);const d=e.target.closest('[data-d]');if(d)car(+d.dataset.d)});
  const open=i=>{const n=NEWS[i];if(!n)return;CP=npics(n);CI=0;drawCar();document.getElementById('nmm').innerHTML=nmeta(n).replace(/^<div class="nmeta">|<\/div>$/g,'');
    document.getElementById('nmt').textContent=n.title||'';document.getElementById('nmtx').textContent=n.text||'';
    document.getElementById('nml').innerHTML=safeUrl(n.link)?`<a class="btn o" href="${esc(safeUrl(n.link))}">${/instagram\.com/.test(n.link)?'Открыть пост в Instagram':'Открыть ссылку'}</a>`:'';
    nm.classList.add('open');document.getElementById('nmx').focus()};
  const close=()=>nm.classList.remove('open');
  box.addEventListener('click',e=>{if(e.target.id==='nall'){NSHOW+=6;renderNews();return}const c=e.target.closest('[data-n]');if(c)open(+c.dataset.n)});
  document.getElementById('nmx').addEventListener('click',close);
  nm.addEventListener('click',e=>{if(e.target===nm)close()});
  addEventListener('keydown',e=>{if(e.key==='Escape')close();else if(nm.classList.contains('open')&&CP.length>1){if(e.key==='ArrowLeft')car(CI-1);else if(e.key==='ArrowRight')car(CI+1)}});
}

/* Контент из админки: content/*.json */
let WA='77472792271';
const applySettings=st=>{
  const ph=(st.phone||'').trim(),digits=ph.replace(/\D/g,'');
  if(ph){document.querySelectorAll('[data-phone]').forEach(e=>e.textContent=ph);document.querySelectorAll('a[href^="tel:"]').forEach(a=>a.href='tel:+'+digits)}
  const w=(st.whatsapp||'').replace(/\D/g,'');if(w){WA=w;document.querySelectorAll('a[href^="https://wa.me/"]').forEach(a=>a.href='https://wa.me/'+w)}
  if(st.address)document.querySelectorAll('[data-addr]').forEach(e=>e.textContent=st.address);
  const S=[['WhatsApp',w?'https://wa.me/'+w:''],['Telegram',safeUrl(st.telegram)],['Instagram',safeUrl(st.instagram)],['Facebook',safeUrl(st.facebook)],['LinkedIn',safeUrl(st.linkedin)]];
  const h=S.map(([n,u])=>`<a href="${u?esc(u):'#'}" aria-label="${n}" title="${n}"${u?'':' data-soon'}><svg viewBox="0 0 24 24">${SICON[n]}</svg></a>`).join('');
  document.querySelectorAll('[data-soc]').forEach(el=>el.innerHTML=h);
};
const J=p=>fetch(p,{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null);
const renderPartners=ps=>{const one=ps.map(p=>{const inner=p.logo?`<img src="${esc(p.logo)}" alt="${esc(p.name)}" loading="lazy">`:`<span>${esc(p.name)}</span>`;
    return safeUrl(p.link)?`<a class="plogo" href="${esc(safeUrl(p.link))}" title="${esc(p.name)}">${inner}</a>`:`<div class="plogo" title="${esc(p.name)}">${inner}</div>`}).join('');
  const t=document.getElementById('mtrack');t.innerHTML=one+one.replace(/<(a|div) class="plogo"/g,'<$1 aria-hidden="true" tabindex="-1" class="plogo"');
  t.style.setProperty('--mdur',Math.max(20,ps.length*6)+'s');document.getElementById('partners').hidden=!ps.length};
let EQ=[];
/* превью 160 px лежат в media/equipment/t/*.webp (python build-thumbs.py); нет превью — показываем оригинал */
const thumbOf=u=>String(u).replace(/^(.*\/)([^/]+)\.(jpe?g|png|webp)$/i,'$1t/$2.webp');
const renderEq=e=>{EQ=e;document.getElementById('eql').innerHTML=e.map((x,i)=>{const ph=(x.photos&&x.photos.length)?x.photos:(x.photo?[x.photo]:[]);const main=ph[0]||'';const thumbs=ph.length>1?`<div class="eqthumbs">${ph.map((u,k)=>`<button class="eqth" data-ei="${i}" data-pi="${k}" aria-label="Открыть фото ${k+1}: ${esc(x.name)}"><img src="${esc(thumbOf(u))}" data-full="${esc(u)}" alt="${esc(x.name)}" loading="lazy"></button>`).join('')}</div>`:'';return `<article class="eqc"><div class="eqp" data-ei="${i}" data-pi="0">${main?'':''}${main?`<img src="${esc(main)}" alt="${esc(x.name)}" loading="lazy">`:''}${x.example?'<span class="eqbadge">Пример</span>':''}${ph.length>1?`<span class="eqcount">${ph.length} фото</span>`:''}</div><div class="eqb"><h3>${esc(x.name)}</h3>${thumbs}${x.text?`<p>${esc(x.text)}</p>`:''}${(x.specs||[]).length?`<table class="eqt"><tbody>${x.specs.map(r=>`<tr><td>${esc(r.label)}</td><td>${esc(r.value)}</td></tr>`).join('')}</tbody></table>`:''}<a class="btn o" href="#request">Заказать выезд</a></div></article>`}).join('')};
document.getElementById('eql').addEventListener('error',e=>{const i=e.target;if(i.tagName==='IMG'&&i.dataset.full&&!i.dataset.fb){i.dataset.fb='1';i.src=i.dataset.full}},true);
document.getElementById('eql').addEventListener('click',e=>{const t=e.target.closest('[data-ei]');if(!t)return;const x=EQ[+t.dataset.ei];if(!x)return;const list=(x.photos&&x.photos.length)?x.photos:(x.photo?[x.photo]:[]);if(list.length)openSet(list,+t.dataset.pi||0,x.name,true)});
const PERSON='<svg viewBox="0 0 100 100"><circle cx="50" cy="34" r="20"/><path d="M8 100c2-24 20-38 42-38s40 14 42 38z"/></svg>';
const soon=t=>`<p class="soon">${t}</p>`;
const renderTeam=t=>{document.querySelectorAll('[data-nav="team"]').forEach(a=>{a.hidden=!t.length}); /* пока людей нет, раздела в меню нет */
  if(!t.length){document.getElementById('teaml').innerHTML=soon('Информация о руководстве скоро появится.');return}
  document.getElementById('teaml').innerHTML=t.map(p=>`<article class="tm"><div class="tph">${p.photo?`<img src="${esc(p.photo)}" alt="${esc(p.name)}" loading="lazy">`:PERSON}</div><div class="tb"><h3>${esc(p.name)}</h3><div class="trole">${esc(p.role)}</div>${p.text?`<p>${esc(p.text)}</p>`:''}</div></article>`).join('')};
let AW=[];
const CERT='<svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="5"/><path d="M9 13.5 7.5 21l4.5-2.5 4.5 2.5L15 13.5"/></svg>';
const renderAwards=a=>{AW=a;if(!a.length){document.getElementById('awardl').innerHTML=soon('Награды и сертификаты скоро появятся.');return}document.getElementById('awardl').innerHTML=a.map((x,i)=>`<button class="aw" data-a="${i}"${x.image?'':' style="cursor:default"'}><div class="aph">${x.image?`<img src="${esc(x.image)}" alt="${esc(x.title)}" loading="lazy">`:`<div class="ph">${CERT}</div>`}</div><div class="ab"><b>${esc(x.title)}</b>${x.year?`<span>${esc(x.year)}</span>`:''}</div></button>`).join('')};
document.getElementById('awardl').addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b)return;const x=AW[+b.dataset.a];if(x&&x.image)openImg(x.image,[x.title,x.year].filter(Boolean).join(', '))});
{const LIC=['media/license/lic-1.jpg','media/license/lic-2.jpg','media/license/lic-3.jpg'];
 const dv=document.getElementById('dv');document.body.appendChild(dv);const dvs=document.getElementById('dvs'),dvc=document.getElementById('dvc');let dvLast=null;
 const dvOpen=()=>{dvLast=document.activeElement;dvs.innerHTML=LIC.map((u,k)=>`<div class="dvp"><img src="${u}" alt="Лицензия, страница ${k+1}" draggable="false"></div>`).join('');dvs.scrollTop=0;dvc.textContent='Страница 1 из '+LIC.length;dv.classList.add('open');dv.setAttribute('aria-hidden','false');document.documentElement.style.overflow='hidden';dvs.focus({preventScroll:true})};
 const dvClose=()=>{if(!dv.classList.contains('open'))return;dv.classList.remove('open');dv.setAttribute('aria-hidden','true');document.documentElement.style.overflow='';setTimeout(()=>{if(!dv.classList.contains('open'))dvs.innerHTML=''},350);if(dvLast&&dvLast.focus)dvLast.focus({preventScroll:true})};
 const lo=document.getElementById('licopen');if(lo)lo.addEventListener('click',dvOpen);
 document.getElementById('dvx').addEventListener('click',dvClose);
 dvs.addEventListener('scroll',()=>{const h=dvs.querySelectorAll('.dvp');let cur=1;const mid=dvs.getBoundingClientRect().top+dvs.clientHeight*.4;h.forEach((n,k)=>{if(n.getBoundingClientRect().top<=mid)cur=k+1});dvc.textContent='Страница '+cur+' из '+h.length},{passive:true});
 dv.addEventListener('contextmenu',e=>e.preventDefault());dv.addEventListener('dragstart',e=>e.preventDefault());dv.addEventListener('copy',e=>e.preventDefault());dv.addEventListener('cut',e=>e.preventDefault());
 document.addEventListener('keydown',e=>{if(!dv.classList.contains('open'))return;if(e.key==='Escape'){e.stopImmediatePropagation();dvClose();return}if((e.ctrlKey||e.metaKey)&&/^[spcuax]$/i.test(e.key))e.preventDefault()},true);
 lb.classList.add('nodl');lbi.setAttribute('draggable','false');
 lb.addEventListener('contextmenu',e=>e.preventDefault());
 document.addEventListener('keydown',e=>{if(!lb.classList.contains('open'))return;if((e.ctrlKey||e.metaKey)&&/^[spcua]$/i.test(e.key))e.preventDefault()});
 lbi.addEventListener('dragstart',e=>e.preventDefault());}
Promise.all([J('content/settings.json'),J('content/services.json'),J('content/gallery.json'),J('content/news.json'),J('content/team.json'),J('content/awards.json'),J('content/equipment.json'),J('content/partners.json')]).then(([st,sv,gl,nw,tm,aw,eq,pt])=>{
  if(Array.isArray(pt))renderPartners(pt);
  if(Array.isArray(eq))renderEq(eq);
  if(Array.isArray(tm))renderTeam(tm);
  if(Array.isArray(aw))renderAwards(aw);
  if(st)applySettings(st);
  if(Array.isArray(sv)){svc=sv;renderSvc()}
  if(Array.isArray(gl))gal=gl;
  if(Array.isArray(nw))renderNews(nw);
});

const menu=document.getElementById('menu'),nav=document.getElementById('nav');
menu.addEventListener('click',()=>{const o=nav.classList.toggle('open');menu.setAttribute('aria-expanded',o)});
nav.addEventListener('click',e=>{if(e.target.tagName==='A'){nav.classList.remove('open');menu.setAttribute('aria-expanded',false)}});

document.getElementById('cards').addEventListener('click',e=>{const a=e.target.closest('a.more');if(!a)return;const o=[...sel.options].find(o=>o.text===a.dataset.svc);if(o)sel.value=o.value});

const form=document.getElementById('form'),err=document.getElementById('err'),ok=document.getElementById('ok');
form.addEventListener('submit',e=>{
  e.preventDefault();
  const n=document.getElementById('f-name').value.trim(),p=document.getElementById('f-phone').value.trim(),msg=document.getElementById('f-msg').value.trim();
  if(!n||p.replace(/\D/g,'').length<10){err.textContent='Укажите имя и телефон (не менее 10 цифр).';return}
  err.textContent='';
  if(window.BGCab)BGCab.submitRequest({name:n,phone:p,service:sel.value,message:msg});
  const text=`Здравствуйте! Заявка с сайта.\nИмя: ${n}\nТелефон: ${p}\nУслуга: ${sel.value}`+(msg?`\nОбъект и задача: ${msg}`:'');
  ok.innerHTML=`<b>Спасибо, ${esc(n)}!</b> Нажмите кнопку — сообщение с заявкой уже составлено.<div class="act"><a class="btn wa" href="https://wa.me/${WA}?text=${encodeURIComponent(text)}">Отправить в WhatsApp</a><a class="btn o" href="tel:+77472792271">Позвонить</a></div>`;
  ok.classList.add('show');
});
document.getElementById('yr').textContent='© '+new Date().getFullYear()+' Bayanaul Geology. Все права защищены.';

}

/* защита от случайного копирования картинки лицензии (раньше inline-обработчик, он запрещён политикой CSP) */
(function(){const b=document.getElementById('licopen');if(b)b.addEventListener('contextmenu',e=>e.preventDefault())})();

/* Вошли в аккаунт — сверху нет полосы с контактами и соцсетями на всех разделах сайта; вышли — полоса снова на месте. */
(function(){
  const authed=()=>{try{
    const d=localStorage.getItem('bg_demo_user');if(d&&d!=='null')return true;
    for(const st of [localStorage,sessionStorage])for(let i=0;i<st.length;i++){const k=st.key(i);if(/^sb-.+-auth-token$/.test(k)&&st.getItem(k))return true}
  }catch(e){}return false};
  const sync=()=>document.documentElement.classList.toggle('in-auth',authed());
  window.bgSyncAuth=sync;sync();addEventListener('storage',sync);
})();

try{if(localStorage.getItem('bg_dark')==='1')document.documentElement.classList.add('cab-dark')}catch(e){}
