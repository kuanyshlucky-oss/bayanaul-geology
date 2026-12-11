/* Админка аккаунтов сотрудников. Работает через Edge Function «admin-users», видна только роли admin. */
(function(){
'use strict';
let root=null;
const {$,esc,note}=window.BGU;
const ROLE={admin:'Руководство',employee:'Сотрудник'};
const ago=d=>{if(!d)return 'ещё не входил';try{return new Date(d).toLocaleString('ru-RU',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}catch(e){return ''}};

let sb=null,isAdmin=false;

async function role(){
  if(!window.BGSb||!window.BGSb.LIVE)return null;
  sb=sb||await window.BGSb.load();
  const {data}=await sb.auth.getSession();
  const u=data.session&&data.session.user;if(!u)return null;
  const r=await sb.from('profiles').select('role,active').eq('id',u.id).maybeSingle();
  return r.data&&r.data.active?r.data.role:null;
}
async function call(body){
  sb=sb||await window.BGSb.load();
  const r=await sb.functions.invoke('admin-users',{body});
  if(r.error){
    let m=r.error.message||'Ошибка';
    try{const j=await r.error.context.json();if(j&&j.error)m=j.error}catch(e){}
    throw new Error(m);
  }
  if(r.data&&r.data.error)throw new Error(r.data.error);
  return r.data;
}


function msg(t){root.innerHTML=`<div class="fcard"><p class="demo" style="margin:0">${t}</p></div>`}

async function render(){
  if(!window.BGSb||!window.BGSb.LIVE){msg('Админка заработает после подключения сервера: заполните <code>js/config.js</code> (см. README).');return}
  root.innerHTML='<p class="demo">Загрузка…</p>';
  let r=null;try{r=await role()}catch(e){}
  isAdmin=r==='admin';
  if(!isAdmin){msg(r?'Эта страница доступна только руководству.':'Войдите в аккаунт руководства.');return}
  let data;try{data=await call({action:'list'})}catch(e){msg('Не удалось загрузить список: '+esc(e.message));return}
  draw(data);
}

/* вкладки раздела «Сотрудники»: запоминаем выбор и поиск между перерисовками */
const TABS=[['staff','Сотрудники'],['add','Добавить'],['log','Журнал'],['store','Хранилище']];
let TAB='staff',Q='',FLT='all',CARD=null,CMSG='';
try{const t=sessionStorage.getItem('bg-adm-tab');if(TABS.some(x=>x[0]===t))TAB=t}catch(e){}
const FLTS=[['all','Все'],['on','Активные'],['off','Заблокированные'],['admin','Руководство']];
const initials=n=>(String(n||'').trim().split(/\s+/).slice(0,2).map(w=>w[0]||'').join('')||'?').toUpperCase();
const hue=t=>{let h=0;for(const c of String(t||''))h=(h*31+c.charCodeAt(0))%360;return h};
const ICO={
  more:'<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  plus:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  search:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'};

function draw({me,users},flash={}){
  if(flash.tab)TAB=flash.tab;
  const admins=users.filter(u=>u.role==='admin'&&u.active).length;
  const cnt={all:users.length,on:users.filter(u=>u.active).length,off:users.filter(u=>!u.active).length,admin:users.filter(u=>u.role==='admin').length};
  root.innerHTML=`
  <div class="atabs tabs" role="tablist" aria-label="Разделы">${TABS.map(([k,l])=>`<button type="button" role="tab" id="at-${k}" data-tab="${k}" aria-controls="ap-${k}">${l}${k==='staff'?` <span class="acnt">${users.length}</span>`:''}</button>`).join('')}</div>
  <div id="a-out">${flash.pw?`<div class="pw"><p class="pwt">${esc(flash.pwTitle||'Пароль виден только сейчас — скопируйте и передайте сотруднику.')}</p>
      <div class="pwr"><span>Логин</span><code id="pw-l">${esc(flash.pw.email)}</code><button type="button" class="btn o sm pwc" data-src="pw-l">Скопировать</button></div>
      <div class="pwr"><span>Пароль</span><code id="pw-p">${esc(flash.pw.value)}</code><button type="button" class="btn o sm pwc" data-src="pw-p">Скопировать</button></div></div>`:''}</div>

  <section class="apanel" id="ap-staff" role="tabpanel" aria-labelledby="at-staff">
  <div id="a-ucard" ${CARD?'':'hidden'}></div>
  <div class="fcard" id="a-list" ${CARD?'hidden':''}>
    <div class="atool">
      <label class="asearch"><span class="sr">Поиск сотрудника</span>${ICO.search}<input id="a-q" type="search" placeholder="Поиск по имени или email" autocomplete="off" value="${esc(Q)}"></label>
      <div class="achips" role="group" aria-label="Показать">${FLTS.map(([k,l])=>`<button type="button" class="achip" data-f="${k}" aria-pressed="${FLT===k}">${l} <span>${cnt[k]}</span></button>`).join('')}</div>
      <button class="btn p sm aadd" type="button" data-go="add">${ICO.plus}Добавить сотрудника</button>
    </div>
    <div class="tw"><table><thead><tr><th>Сотрудник</th><th>Роль</th><th>Статус</th><th>Последний вход</th><th><span class="sr">Действия</span></th></tr></thead><tbody id="a-rows">
    ${users.map(u=>{
      const self=u.id===me,lastAdmin=u.role==='admin'&&u.active&&admins<=1,nm=u.full_name||u.email;
      return `<tr data-id="${esc(u.id)}" data-email="${esc(u.email)}" data-q="${esc((u.full_name+' '+u.email).toLowerCase())}" data-on="${u.active?1:0}" data-role="${esc(u.role)}">
        <td><div class="aperson"><span class="aava" style="--h:${hue(nm)}" aria-hidden="true">${esc(initials(u.full_name||u.email))}</span><div><button type="button" class="aname" data-open="${esc(u.id)}" title="Открыть карточку: что делал, когда входил">${esc(u.full_name||'—')}</button>${self?' <span class="ame">это вы</span>':''}<span class="sub">${esc(u.email)}</span></div></div></td>
        <td><select data-act="role" aria-label="Роль ${esc(nm)}" ${lastAdmin?'disabled title="Последнего администратора менять нельзя"':''}>${Object.entries(ROLE).map(([k,v])=>`<option value="${k}" ${u.role===k?'selected':''}>${v}</option>`).join('')}</select></td>
        <td><span class="st ${u.active?'st-on':'st-off'}">${u.active?'Активен':'Заблокирован'}</span></td>
        <td class="alast">${esc(ago(u.last_sign_in_at))}</td>
        <td class="aact"><details class="dmenu"><summary class="btn o sm" aria-label="Действия: ${esc(nm)}">Действия ${ICO.more}</summary><div class="dmenup">
          <button type="button" data-act="temp">Выдать временный пароль</button>
          <button type="button" data-act="reset">Отправить письмо для сброса пароля</button>
          <button type="button" data-act="mfa">Сбросить 2FA</button>
          <button type="button" data-act="toggle" data-active="${u.active?'1':'0'}" class="${u.active?'danger':''}" ${self||lastAdmin?'disabled title="'+(self?'Себя заблокировать нельзя':'Последнего администратора блокировать нельзя')+'"':''}>${u.active?'Заблокировать':'Разблокировать'}</button>
        </div></details></td></tr>`}).join('')||'<tr><td colspan="5">Сотрудников пока нет.</td></tr>'}
    </tbody></table></div>
    <p class="demo" id="a-none" hidden>Никого не найдено. Измените поиск или фильтр.</p>
    <p class="demo" id="a-msg" role="status">${esc(flash.msg||'')}</p>
  </div>
  </section>

  <section class="apanel" id="ap-add" role="tabpanel" aria-labelledby="at-add">
  <div class="fcard">
    <h3>Новый сотрудник</h3>
    <p class="demo" style="margin:-4px 0 16px">Сотрудник видит и загружает документы. Руководство дополнительно управляет аккаунтами и видит журнал.</p>
    <form class="form cols" id="af" novalidate>
      <label>Имя<input id="a-name" autocomplete="off" required></label>
      <label>Email<input id="a-email" type="email" autocomplete="off" required></label>
      <label>Роль<select id="a-role"><option value="employee">Сотрудник</option><option value="admin">Руководство</option></select></label>
      <div class="full seg" role="radiogroup" aria-label="Способ входа">
        <label><input type="radio" name="a-mode" value="password" checked> Создать с логином и паролем (без письма)</label>
        <label><input type="radio" name="a-mode" value="invite"> Отправить приглашение на email</label>
      </div>
      <label class="full" id="a-pwl" hidden>Пароль (от 8 символов; если оставить пустым, сгенерируем)<input id="a-pw" type="text" autocomplete="off" minlength="8" maxlength="72"></label>
      <div class="full act"><button class="btn p" type="submit">Создать</button><span class="err ${flash.formGood?'good':''}" id="a-err" role="alert">${esc(flash.form||'')}</span></div>
    </form>
  </div>
  </section>

  <section class="apanel" id="ap-log" role="tabpanel" aria-labelledby="at-log"><div class="fcard" id="a-log"></div></section>
  <section class="apanel" id="ap-store" role="tabpanel" aria-labelledby="at-store"><div class="fcard" id="a-store"></div></section>`;

  const showTab=k=>{TAB=k;try{sessionStorage.setItem('bg-adm-tab',k)}catch(e){}
    root.querySelectorAll('.atabs button').forEach(b=>{const on=b.dataset.tab===k;b.classList.toggle('on',on);b.setAttribute('aria-selected',on);b.tabIndex=on?0:-1});
    root.querySelectorAll('.apanel').forEach(p=>{p.hidden=p.id!=='ap-'+k})};
  root.querySelector('.atabs').onclick=e=>{const b=e.target.closest('button[data-tab]');if(b)showTab(b.dataset.tab)};
  root.querySelector('.atabs').onkeydown=e=>{if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;const i=TABS.findIndex(t=>t[0]===TAB),n=TABS[(i+(e.key==='ArrowRight'?1:TABS.length-1))%TABS.length][0];showTab(n);$('at-'+n).focus()};
  root.querySelector('.aadd').onclick=()=>{showTab('add');$('a-name').focus()};
  showTab(TAB);

  const filter=()=>{let n=0;root.querySelectorAll('#a-rows tr[data-id]').forEach(tr=>{
      const ok=(!Q||tr.dataset.q.includes(Q))&&(FLT==='all'||(FLT==='on'&&tr.dataset.on==='1')||(FLT==='off'&&tr.dataset.on==='0')||(FLT==='admin'&&tr.dataset.role==='admin'));
      tr.hidden=!ok;if(ok)n++});
    $('a-none').hidden=n>0||!users.length};
  $('a-q').oninput=e=>{Q=e.target.value.trim().toLowerCase();filter()};
  root.querySelector('.achips').onclick=e=>{const b=e.target.closest('button[data-f]');if(!b)return;FLT=b.dataset.f;root.querySelectorAll('.achip').forEach(x=>x.setAttribute('aria-pressed',x===b));filter()};
  filter();
  $('a-rows').addEventListener('click',e=>{const b=e.target.closest('button[data-open]');if(!b)return;e.stopPropagation();openCard(b.dataset.open)},true);
  const openCard=id=>{CARD=id;$('a-list').hidden=true;$('a-ucard').hidden=false;showTab('staff');card(users.find(u=>u.id===id),me,admins,redraw);window.scrollTo&&window.scrollTo(0,0)};
  /* меню действий: открыто только одно, закрывается кликом мимо */
  root.addEventListener('toggle',e=>{if(e.target.matches&&e.target.matches('details.dmenu')&&e.target.open)root.querySelectorAll('details.dmenu[open]').forEach(d=>{if(d!==e.target)d.open=false})},true);
  if(!draw.outside){draw.outside=true;document.addEventListener('click',e=>{if(root&&!e.target.closest('details.dmenu'))root.querySelectorAll('details.dmenu[open]').forEach(d=>d.open=false)})}

  const redraw=async f=>{try{draw(await call({action:'list'}),f)}catch(e){msg('Не удалось обновить список: '+esc(e.message))}};
  if(CARD){const u=users.find(x=>x.id===CARD);if(u)card(u,me,admins,redraw);else{CARD=null;$('a-ucard').hidden=true;$('a-list').hidden=false}}
  store();auditLog();

  const sync=()=>{$('a-pwl').hidden=root.querySelector('input[name=a-mode]:checked').value!=='password'};
  root.querySelectorAll('input[name=a-mode]').forEach(r=>r.onchange=sync);sync();
  $('af').onsubmit=async e=>{
    e.preventDefault();
    const er=$('a-err');
    const body={action:'create',full_name:$('a-name').value.trim(),email:$('a-email').value.trim(),role:$('a-role').value,mode:root.querySelector('input[name=a-mode]:checked').value};
    if(body.mode==='password'){const pw=$('a-pw').value;if(pw&&(pw.length<8||pw.length>72)){note(er,'Пароль: от 8 до 72 символов.');return}if(pw)body.password=pw}
    if(!body.full_name){note(er,'Укажите имя.');return}
    if(!/^\S+@\S+\.\S+$/.test(body.email)){note(er,'Проверьте адрес email.');return}
    const btn=e.target.querySelector('button[type=submit]');btn.disabled=true;note(er,'Создаём…',true);
    try{
      const r=await call(body);
      const done=r.tempPassword?'Аккаунт создан.':'Приглашение отправлено на '+body.email+'.';
      await redraw({form:done,formGood:true,msg:done,tab:'staff',pwTitle:'Аккаунт создан. Пароль виден только сейчас — скопируйте и передайте сотруднику.',pw:r.tempPassword?{email:body.email,value:r.tempPassword}:null});
    }catch(x){note(er,x.message);btn.disabled=false}
  };

  document.querySelectorAll('.pwc').forEach(pc=>pc.onclick=async()=>{
    const t=$(pc.dataset.src).textContent;
    try{await navigator.clipboard.writeText(t)}catch(_){const a=document.createElement('textarea');a.value=t;document.body.appendChild(a);a.select();document.execCommand('copy');a.remove()}
    pc.textContent='Скопировано ✓';setTimeout(()=>{pc.textContent='Скопировать'},2500)});

  $('a-rows').addEventListener('change',async e=>{
    const s=e.target.closest('select[data-act=role]');if(!s)return;
    try{await call({action:'setRole',id:s.closest('tr').dataset.id,role:s.value});await redraw({msg:'Роль изменена.'})}
    catch(x){await redraw({msg:x.message})}
  });

  CMSG=flash.msg||'';
  const onAct=async e=>{
    const b=e.target.closest('button[data-act]');if(!b)return;
    const tr=b.closest('[data-id]'),id=tr.dataset.id,email=tr.dataset.email;
    const dm=b.closest('details');if(dm)dm.open=false;
    b.disabled=true;
    try{
      if(b.dataset.act==='temp'){
        if(!confirm('Выдать '+email+' новый временный пароль? Старый пароль перестанет работать.')){b.disabled=false;return}
        const r=await call({action:'setTempPassword',id});
        await redraw({msg:'Новый временный пароль выдан.',pwTitle:'Новый временный пароль для '+email+'. Он виден только сейчас — скопируйте и передайте сотруднику.',pw:{email,value:r.tempPassword}});return}
      if(b.dataset.act==='mfa'){
        if(!confirm('Сбросить двухфакторную защиту у '+email+'? При следующем входе сотрудник заново привяжет телефон.')){b.disabled=false;return}
        await call({action:'resetMfa',id});await redraw({msg:'Двухфакторная защита сброшена: при входе нужно привязать телефон заново.'});return}
      if(b.dataset.act==='reset'){await call({action:'resetPassword',email});(CARD&&$('a-cmsg')||$('a-msg')).textContent='Письмо для сброса пароля отправлено на '+email+'.';b.disabled=false;return}
      const on=b.dataset.active==='1';
      if(on&&!confirm('Заблокировать '+email+'? Он потеряет доступ сразу.')){b.disabled=false;return}
      await call({action:'setActive',id,active:!on});
      await redraw({msg:on?'Сотрудник заблокирован.':'Сотрудник разблокирован.'});
    }catch(x){const m=CARD&&$('a-cmsg')||$('a-msg');m.textContent=x.message;b.disabled=false}
  };
  $('a-rows').addEventListener('click',onAct);
  $('a-ucard').addEventListener('click',onAct);
}


/* ---------- Карточка сотрудника: что делал, когда входил ---------- */
const EV={'auth.login':['Вход в кабинет','in'],'auth.logout':['Выход из кабинета','out'],'auth.mfa_enroll':['Привязал двухфакторную защиту','key'],
  'doc.view':['Открыл документ','eye'],'doc.download':['Скачал документ','dl'],'doc.upload':['Загрузил документ','up'],'doc.new_version':['Загрузил новую версию','up'],
  'doc.restore_version':['Вернул старую версию','edit'],'doc.edit':['Изменил данные документа','edit'],'doc.delete':['Удалил документ в корзину','del'],'doc.undelete':['Восстановил из корзины','edit'],
  'doc.purge':['Удалил документы окончательно','del'],'doc.denied':['Действие отклонено','del'],'doc.integrity_mismatch':['Файл не прошёл проверку','del'],
  'user.create':['Руководство создало аккаунт','key'],'user.role':['Руководство сменило роль','key'],'user.block':['Руководство заблокировало аккаунт','del'],'user.unblock':['Руководство разблокировало аккаунт','key'],
  'user.mfa_reset':['Руководство сбросило 2FA','key'],'user.temp_password':['Руководство выдало временный пароль','key'],'user.reset_password':['Руководство отправило письмо для сброса пароля','key']};
const EICO={in:'<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="M10 17l5-5-5-5"/><path d="M15 12H3"/>',out:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  up:'<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/>',dl:'<path d="M12 4v12"/><path d="m7 11 5 5 5-5"/><path d="M5 20h14"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  del:'<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>',key:'<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3 21 2"/><path d="m16 7 3 3"/>'};
const GRP=[['','Все'],['auth','Входы и выходы'],['upload','Загрузки'],['view','Просмотры и скачивания'],['edit','Изменения'],['delete','Удаления'],['admin','Действия руководства']];
const PER=[[30,'30 дней'],[7,'7 дней'],[1,'Сегодня'],[0,'Всё время']];
const FLD={title:'название',doc_type:'тип',doc_number:'номер',doc_date:'дата',keywords:'ключевые слова',object:'раздел'};
const tm=d=>{try{return new Date(d).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}catch(e){return ''}};
const dkey=d=>{const x=new Date(d);return x.getFullYear()+'-'+x.getMonth()+'-'+x.getDate()};
const dayName=d=>{const x=new Date(d),t=new Date(),y=new Date();y.setDate(t.getDate()-1);const f=x.toLocaleDateString('ru-RU',{day:'numeric',month:'long'});
  return dkey(x)===dkey(t)?'Сегодня, '+f:dkey(x)===dkey(y)?'Вчера, '+f:x.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:x.getFullYear()===t.getFullYear()?undefined:'numeric'})};
const sinceTxt=d=>{const m=Math.round((Date.now()-new Date(d))/60000);if(m<1)return 'только что';if(m<60)return m+' мин назад';const h=Math.round(m/60);if(h<24)return h+' ч назад';return ago(d)};
const val=v=>v==null||v===''||(Array.isArray(v)&&!v.length)?'—':Array.isArray(v)?v.join(', '):/^\d{4}-\d{2}-\d{2}$/.test(String(v))?String(v).split('-').reverse().join('.'):String(v);
function evDetail(x){
  const d=x.details||{},t=x.doc_title||d.title||'';
  if(x.action==='auth.login')return d.device||'';
  if(x.action==='doc.edit'&&d.changes){const ch=Object.entries(d.changes).map(([k,v])=>v===true?FLD[k]||k:(FLD[k]||k)+' «'+val(v.from)+'» → «'+val(v.to)+'»');return (t?'«'+t+'»: ':'')+ch.join(', ')}
  if(x.action==='doc.denied')return [d.what,t&&'«'+t+'»'].filter(Boolean).join(' · ');
  if(x.action==='doc.purge')return d.title?'«'+d.title+'»':'';
  if(x.action.startsWith('user.'))return [x.actor_id&&x.actor_id!==CARD?'Кто: '+(x.actor_name||'—'):'',d.role?'роль: '+(ROLE[d.role]||d.role):''].filter(Boolean).join(' · ');
  return [t&&'«'+t+'»',d.file&&d.file!==t?d.file:'',d.version&&x.action==='doc.new_version'?'версия '+d.version:''].filter(Boolean).join(' · ');
}
let CS={grp:'',per:30,q:'',rows:[],done:false,tok:0};
async function card(u,me,admins,redraw){
  const box=$('a-ucard');if(!box||!u)return;
  const self=u.id===me,lastAdmin=u.role==='admin'&&u.active&&admins<=1,nm=u.full_name||u.email;
  CS={grp:CS.grp,per:CS.per,q:'',rows:[],done:false,tok:0};
  box.innerHTML=`<div class="ucard" data-id="${esc(u.id)}" data-email="${esc(u.email)}">
   <button type="button" class="lnk uback" id="a-back">← Все сотрудники</button>
   <div class="fcard uhead"><span class="aava uava" style="--h:${hue(nm)}" aria-hidden="true">${esc(initials(u.full_name||u.email))}</span>
    <div class="uwho"><h3>${esc(u.full_name||'—')}${self?' <span class="ame">это вы</span>':''}</h3><span class="sub">${esc([u.email,u.phone].filter(Boolean).join(' · '))}</span>
     <div class="ubadges"><span class="st st-off">${esc(ROLE[u.role]||u.role)}</span><span class="st ${u.active?'st-on':'st-off'}">${u.active?'Активен':'Заблокирован'}</span><span id="a-uon"></span></div></div>
    <div class="uacts">
     <button class="btn o sm" type="button" data-act="temp">Выдать временный пароль</button>
     <details class="dmenu"><summary class="btn o sm">Ещё ${ICO.more}</summary><div class="dmenup"><button type="button" data-act="reset">Отправить письмо для сброса пароля</button><button type="button" data-act="mfa">Сбросить 2FA</button></div></details>
     <button class="btn o sm ${u.active?'udanger':''}" type="button" data-act="toggle" data-active="${u.active?'1':'0'}" ${self||lastAdmin?'disabled title="'+(self?'Себя заблокировать нельзя':'Последнего администратора блокировать нельзя')+'"':''}>${u.active?'Заблокировать':'Разблокировать'}</button>
    </div></div>
   <p class="demo" id="a-cmsg" role="status">${esc(CMSG)}</p>
   <div class="ustats" id="a-ustats"><p class="demo">Загрузка…</p></div>
   <div class="ucols">
    <div class="fcard ufeed"><div class="ufh"><h3>Что делал</h3><label class="uper">Период<select id="a-uper">${PER.map(([v,l])=>`<option value="${v}" ${CS.per===v?'selected':''}>${l}</option>`).join('')}</select></label></div>
     <div class="achips" role="group" aria-label="Показать">${GRP.map(([k,l])=>`<button type="button" class="achip" data-g="${k}" aria-pressed="${CS.grp===k}">${l}</button>`).join('')}</div>
     <label class="asearch usearch"><span class="sr">Поиск по названию документа</span>${ICO.search}<input id="a-uq" type="search" placeholder="Поиск по названию документа" autocomplete="off"></label>
     <div id="a-ufeed"></div>
     <div class="row-act ucenter"><button class="btn o sm" type="button" id="a-umore" hidden>Показать ещё</button></div><p class="demo" id="a-umsg" role="status"></p></div>
    <div class="uside" id="a-uside"></div>
   </div></div>`;
  $('a-back').onclick=()=>{CARD=null;box.hidden=true;box.innerHTML='';$('a-list').hidden=false};
  box.querySelector('.achips').onclick=e=>{const b=e.target.closest('button[data-g]');if(!b)return;CS.grp=b.dataset.g;box.querySelectorAll('.achip').forEach(x=>x.setAttribute('aria-pressed',x===b));feed(u,true)};
  $('a-uper').onchange=e=>{CS.per=+e.target.value;feed(u,true);summary(u)};
  let qt;$('a-uq').oninput=e=>{clearTimeout(qt);qt=setTimeout(()=>{CS.q=e.target.value.trim();feed(u,true)},300)};
  $('a-umore').onclick=()=>feed(u,false);
  summary(u);feed(u,true);
}
async function summary(u){
  const st=$('a-ustats'),side=$('a-uside');if(!st)return;
  let c;try{const r=await sb.rpc('user_card',{p_user:u.id,p_days:CS.per||365});if(r.error)throw r.error;c=r.data||{}}
  catch(e){st.innerHTML='<p class="err">Не удалось загрузить сводку: '+esc(e.message)+'. Проверьте, что в Supabase выполнен файл 025_user_card.sql.</p>';side.innerHTML='';return}
  if(!$('a-ustats'))return;
  const n=c.counts||{},per=CS.per?CS.per===1?'сегодня':'за '+CS.per+' дн.':'за год';
  const tile=(v,l)=>`<div class="ustat"><b>${v||0}</b><span>${l}</span></div>`;
  st.innerHTML=tile(n.login,'входов '+per)+tile(n.upload,'загрузил документов')+tile(n.view,'открыл документов')+tile(n.download,'скачал файлов')+tile(n.edit,'изменил данных')+tile(n.delete,'удалил'+(n.denied?' · отклонено '+n.denied:''));
  const on=c.last&&c.last.action!=='auth.logout'&&Date.now()-new Date(c.last.at)<15*60000;
  const ue=$('a-uon');if(ue)ue.innerHTML=on?'<span class="st uon">Сейчас в кабинете</span>':c.last?`<span class="sub">Был(а) в кабинете ${esc(sinceTxt(c.last.at))}</span>`:'';
  const days=(c.per_day||[]),mx=Math.max(1,...days.map(d=>d.n));
  const bars=days.length>1?`<div class="ubars" role="img" aria-label="Действий по дням">${days.map((d,i)=>`<i title="${esc(new Date(d.d).toLocaleDateString('ru-RU'))}: ${d.n}" style="height:${Math.max(4,Math.round(d.n/mx*72))}px" class="${i===days.length-1?'now':d.n?'':'zero'}"></i>`).join('')}</div><div class="ubl"><span>${esc(new Date(days[0].d).toLocaleDateString('ru-RU',{day:'numeric',month:'short'}))}</span><span>сегодня</span></div>`:`<p class="demo">${days[0]?'Сегодня действий: '+days[0].n:''}</p>`;
  const row=(l,v)=>v?`<div class="urow"><span>${l}</span><b>${esc(v)}</b></div>`:'';
  side.innerHTML=`<div class="fcard"><h3>Активность ${esc(per)}</h3><p class="demo">Действий в день. Серые — дни без входа.</p>${bars}</div>
   <div class="fcard"><h3>Аккаунт</h3>
    ${row('Аккаунт создан',c.created_at?ago(c.created_at)+(c.created_by&&c.created_by.name?', создал(а) '+c.created_by.name:''):'')}
    ${row('Последний вход',c.last_sign_in_at?ago(c.last_sign_in_at):'ещё не входил')}
    ${row('Устройство',c.device||'')}
    ${c.mfa===null||c.mfa===undefined?'':row('Двухфакторная защита',c.mfa?'подключена':'не подключена')}
    ${row('Пароль выдавался',c.password_at?ago(c.password_at):'')}
    ${row('Роль',ROLE[c.role]||c.role||'')}</div>
   ${(c.top||[]).length?`<div class="fcard"><h3>Чаще всего открывал</h3><ol class="utop">${c.top.map(t=>`<li>${esc(t.title)} <span class="sub">· ${t.n} раз</span></li>`).join('')}</ol></div>`:''}`;
}
async function feed(u,reset){
  const box=$('a-ufeed'),more=$('a-umore'),m=$('a-umsg');if(!box)return;
  const tok=++CS.tok;
  if(reset){CS.rows=[];CS.done=false;box.innerHTML='<p class="demo">Загрузка…</p>'}
  more.disabled=true;
  let d;try{const r=await sb.rpc('user_events',{p_user:u.id,p_limit:50,p_before:reset||!CS.rows.length?null:CS.rows[CS.rows.length-1].id,p_group:CS.grp||null,p_days:CS.per||null,p_q:CS.q||null});if(r.error)throw r.error;d=r.data||[]}
  catch(e){if(tok!==CS.tok)return;box.innerHTML='';m.textContent='Не удалось загрузить действия: '+e.message;more.disabled=false;return}
  if(tok!==CS.tok)return;
  CS.rows=reset?d:CS.rows.concat(d);CS.done=d.length<50;m.textContent='';
  if(!CS.rows.length){box.innerHTML='<p class="demo uempty">За выбранный период ничего нет.</p>';more.hidden=true;return}
  let h='',cur='';
  for(const x of CS.rows){
    const k=dkey(x.at);if(k!==cur){if(cur)h+='</ul>';h+=`<div class="uday">${esc(dayName(x.at))}</div><ul class="uev">`;cur=k}
    const [lab,ic]=EV[x.action]||[x.action,'eye'],det=evDetail(x);
    h+=`<li><span class="ut">${esc(tm(x.at))}</span><span class="ui ui-${ic}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${EICO[ic]}</svg></span><div><b>${esc(lab)}</b>${det?`<span class="sub">${esc(det)}</span>`:''}</div></li>`;
  }
  box.innerHTML=h+'</ul>';more.hidden=CS.done;more.disabled=false;
}

/* ---------- Хранилище и корзина ---------- */
const STORAGE_LIMIT_MB=1024; /* лимит тарифа Supabase Free; при смене тарифа поменяйте число */
const mb=n=>n>=1073741824?(n/1073741824).toFixed(2)+' ГБ':(n/1048576).toFixed(1)+' МБ';
async function store(){
  const box=$('a-store');if(!box)return;
  box.innerHTML='<h3>Хранилище</h3><p class="demo">Считаем…</p>';
  let u;try{const r=await sb.rpc('storage_usage');if(r.error||!r.data)throw r.error||new Error('нет данных');u=r.data}catch(e){box.innerHTML='<h3>Хранилище</h3><p class="err">Не удалось получить данные: '+esc(e.message)+'</p>';return}
  const pct=Math.min(100,Math.round(u.bytes/(STORAGE_LIMIT_MB*1048576)*100));
  box.innerHTML=`<h3>Хранилище</h3>
  <p style="margin:0 0 8px">Занято <b>${mb(u.bytes)}</b> из ${STORAGE_LIMIT_MB>=1024?(STORAGE_LIMIT_MB/1024)+' ГБ':STORAGE_LIMIT_MB+' МБ'} (${pct}%), файлов: ${u.files}.</p>
  <div class="bar2" aria-hidden="true"><i style="width:${pct}%${pct>=80?';background:#c8161d':''}"></i></div>
  ${pct>=80?'<p class="err" style="margin:8px 0">Место почти закончилось. Освободите корзину или перейдите на тариф с большим объёмом.</p>':''}
  <p class="demo" style="margin:10px 0">В корзине: ${u.trash_docs} док., ${mb(u.trash_bytes)}. Старше 30 дней: ${u.old_trash_docs}.</p>
  <div class="row-act"><button class="btn o sm" type="button" id="a-purge" ${u.old_trash_docs?'':'disabled'}>Удалить из корзины всё старше 30 дней</button></div>
  <p class="demo" id="a-pmsg" role="status" style="margin:8px 0 0"></p>`;
  $('a-purge').onclick=async()=>{
    if(!confirm('Окончательно удалить '+u.old_trash_docs+' док. из корзины вместе с файлами? Восстановить их будет нельзя. Запись в журнале останется.'))return;
    const b=$('a-purge');b.disabled=true;
    try{const r=await call({action:'purgeTrash',days:30});await store();const m=$('a-pmsg');if(m)m.textContent='Удалено документов: '+r.docs+', файлов: '+r.files+'.';auditLog()}catch(x){$('a-pmsg').textContent=x.message;b.disabled=false}
  };
}

/* ---------- Журнал действий ---------- */
const ACT={'doc.view':'Открыл документ','doc.download':'Скачал документ','doc.upload':'Загрузил документ','doc.new_version':'Загрузил новую версию','doc.restore_version':'Вернул старую версию','doc.delete':'Удалил в корзину','doc.undelete':'Восстановил из корзины','doc.purge':'Удалил окончательно','doc.index':'Файл прочитан для поиска','doc.integrity_mismatch':'Контрольная сумма не совпала','auth.login':'Вход','auth.logout':'Выход','auth.mfa_enroll':'Привязал 2FA','doc.edit':'Изменил данные документа','doc.denied':'Действие отклонено','user.create':'Создал аккаунт','user.role':'Сменил роль','user.block':'Заблокировал аккаунт','user.unblock':'Разблокировал аккаунт','user.mfa_reset':'Сбросил 2FA','user.temp_password':'Выдал временный пароль','user.reset_password':'Отправил письмо сброса'};
const GROUPS=[['','Все события'],['doc.','Документы'],['auth.','Входы'],['user.','Аккаунты']];
let logState={rows:[],filter:'',done:false};
async function auditLog(reset=true){
  const box=$('a-log');if(!box)return;
  if(reset)logState={rows:[],filter:logState.filter,done:false};
  if(!$('a-lrows'))box.innerHTML=`<h3>Журнал действий</h3>
    <div class="row-act" style="margin-bottom:10px"><label style="display:flex;gap:8px;align-items:center">Показать<select id="a-lf">${GROUPS.map(([v,l])=>`<option value="${v}" ${v===logState.filter?'selected':''}>${l}</option>`).join('')}</select></label></div>
    <div class="tw"><table><thead><tr><th>Когда</th><th>Кто</th><th>Что</th><th>Подробности</th></tr></thead><tbody id="a-lrows"></tbody></table></div>
    <div class="row-act" style="margin-top:10px"><button class="btn o sm" type="button" id="a-lmore">Показать ещё</button></div><p class="demo" id="a-lmsg" role="status" style="margin:8px 0 0"></p>`;
  $('a-lf').onchange=e=>{logState.filter=e.target.value;auditLog(true)};
  $('a-lmore').onclick=()=>auditLog(false);
  const before=logState.rows.length?logState.rows[logState.rows.length-1].id:null;
  $('a-lmore').disabled=true;$('a-lmsg').textContent='Загрузка…';
  try{
    const r=await sb.rpc('audit_list',{p_limit:50,p_before:before,p_action:logState.filter||null});if(r.error)throw r.error;
    const d=Array.isArray(r.data)?r.data:[];
    logState.rows=reset?d:logState.rows.concat(d);logState.done=d.length<50;
  }catch(e){$('a-lmsg').textContent='Не удалось загрузить журнал: '+e.message;$('a-lmore').disabled=false;return}
  const det=x=>{const d=x.details||{};const t=[d.title,d.file,d.email,d.role&&('роль '+d.role)].filter(Boolean);return esc(t.join(' · '))};
  $('a-lrows').innerHTML=logState.rows.map(x=>`<tr><td>${esc(ago(x.at))}</td><td><b>${esc(x.who_name||'—')}</b><span class="sub">${esc(x.who_email||'')}</span></td><td>${esc(ACT[x.action]||x.action)}</td><td>${det(x)}</td></tr>`).join('')||'<tr><td colspan="4">Записей пока нет.</td></tr>';
  $('a-lmsg').textContent='';$('a-lmore').hidden=logState.done;$('a-lmore').disabled=false;
}

window.BGAdmin={mount(el){root=el;root.classList.add('adm');return render()}};
})();
