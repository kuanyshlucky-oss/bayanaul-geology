/* Админка аккаунтов сотрудников. Работает через Edge Function «admin-users», видна только роли admin. */
(function(){
'use strict';
let root=null;
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ROLE={admin:'Руководство',employee:'Сотрудник'};
const ago=d=>{if(!d)return 'ещё не входил';try{return new Date(d).toLocaleString('ru-RU',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}catch(e){return ''}};
const note=(el,t,good)=>{if(!el)return;el.textContent=t||'';el.className='err'+(good?' good':'')};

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

function draw({me,users},flash={}){
  const admins=users.filter(u=>u.role==='admin'&&u.active).length;
  root.innerHTML=`
  <div class="fcard">
    <h3>Создать аккаунт</h3>
    <form class="form cols" id="af" novalidate>
      <label>Имя<input id="a-name" autocomplete="off" required></label>
      <label>Email<input id="a-email" type="email" autocomplete="off" required></label>
      <label>Роль<select id="a-role"><option value="employee">Сотрудник</option><option value="admin">Руководство</option></select></label>
      <label class="full" id="a-pwl" hidden>Пароль (от 8 символов; если оставить пустым, сгенерируем)<input id="a-pw" type="text" autocomplete="off" minlength="8" maxlength="72"></label>
      <div class="full seg" role="radiogroup" aria-label="Способ входа">
                <label><input type="radio" name="a-mode" value="password" checked> Создать с логином и паролем (без письма)</label>
        <label><input type="radio" name="a-mode" value="invite"> Отправить приглашение на email</label>
      </div>
      <div class="full act"><button class="btn p" type="submit">Создать</button><span class="err ${flash.formGood?'good':''}" id="a-err" role="alert">${esc(flash.form||'')}</span></div>
    </form>
    <div id="a-out">${flash.pw?`<div class="pw"><p class="pwt">Аккаунт создан. Пароль виден только сейчас — скопируйте и передайте сотруднику.</p>
      <div class="pwr"><span>Логин</span><code id="pw-l">${esc(flash.pw.email)}</code><button type="button" class="btn o sm pwc" data-src="pw-l">Скопировать</button></div>
      <div class="pwr"><span>Пароль</span><code id="pw-p">${esc(flash.pw.value)}</code><button type="button" class="btn o sm pwc" data-src="pw-p">Скопировать</button></div></div>`:''}</div>
  </div>
  <div class="fcard">
    <h3>Сотрудники</h3>
    <table><thead><tr><th>Сотрудник</th><th>Роль</th><th>Статус</th><th>Последний вход</th><th></th></tr></thead><tbody id="a-rows">
    ${users.map(u=>{
      const self=u.id===me,lastAdmin=u.role==='admin'&&u.active&&admins<=1;
      return `<tr data-id="${esc(u.id)}" data-email="${esc(u.email)}">
        <td><b>${esc(u.full_name||'—')}</b><span class="sub">${esc(u.email)}</span></td>
        <td><select data-act="role" aria-label="Роль ${esc(u.full_name||u.email)}" ${lastAdmin?'disabled title="Последнего администратора менять нельзя"':''}>${Object.entries(ROLE).map(([k,v])=>`<option value="${k}" ${u.role===k?'selected':''}>${v}</option>`).join('')}</select></td>
        <td><span class="st ${u.active?'st-on':'st-off'}">${u.active?'Активен':'Заблокирован'}</span></td>
        <td>${esc(ago(u.last_sign_in_at))}</td>
        <td><div class="row-act">
          <button class="btn o sm" type="button" data-act="temp">Новый временный пароль</button>
          <button class="btn o sm" type="button" data-act="reset">Письмо для сброса</button>
          <button class="btn o sm" type="button" data-act="mfa">Сбросить 2FA</button>
          <button class="btn o sm" type="button" data-act="toggle" data-active="${u.active?'1':'0'}" ${self||lastAdmin?'disabled':''}>${u.active?'Заблокировать':'Разблокировать'}</button>
        </div></td></tr>`}).join('')||'<tr><td colspan="5">Сотрудников пока нет.</td></tr>'}
    </tbody></table>
    <p class="demo" id="a-msg" role="status">${esc(flash.msg||'')}</p>
  </div>`;

  const redraw=async f=>{try{draw(await call({action:'list'}),f)}catch(e){msg('Не удалось обновить список: '+esc(e.message))}};
  root.insertAdjacentHTML('beforeend','<div class="fcard" id="a-store"></div><div class="fcard" id="a-log"></div>');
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
      await redraw({form:r.tempPassword?'Аккаунт создан.':'Приглашение отправлено на '+body.email+'.',formGood:true,pw:r.tempPassword?{email:body.email,value:r.tempPassword}:null});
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

  $('a-rows').addEventListener('click',async e=>{
    const b=e.target.closest('button[data-act]');if(!b)return;
    const tr=b.closest('tr'),id=tr.dataset.id,email=tr.dataset.email;
    b.disabled=true;
    try{
      if(b.dataset.act==='temp'){
        if(!confirm('Выдать '+email+' новый временный пароль? Старый пароль перестанет работать.')){b.disabled=false;return}
        const r=await call({action:'setTempPassword',id});
        await redraw({msg:'Готово.',pw:{email,value:r.tempPassword}});return}
      if(b.dataset.act==='mfa'){
        if(!confirm('Сбросить двухфакторную защиту у '+email+'? При следующем входе сотрудник заново привяжет телефон.')){b.disabled=false;return}
        await call({action:'resetMfa',id});await redraw({msg:'Двухфакторная защита сброшена: при входе нужно привязать телефон заново.'});return}
      if(b.dataset.act==='reset'){await call({action:'resetPassword',email});$('a-msg').textContent='Письмо для сброса пароля отправлено на '+email+'.';b.disabled=false;return}
      const on=b.dataset.active==='1';
      if(on&&!confirm('Заблокировать '+email+'? Он потеряет доступ сразу.')){b.disabled=false;return}
      await call({action:'setActive',id,active:!on});
      await redraw({msg:on?'Сотрудник заблокирован.':'Сотрудник разблокирован.'});
    }catch(x){$('a-msg').textContent=x.message;b.disabled=false}
  });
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
const ACT={'doc.view':'Открыл документ','doc.download':'Скачал документ','doc.upload':'Загрузил документ','doc.new_version':'Загрузил новую версию','doc.restore_version':'Вернул старую версию','doc.delete':'Удалил в корзину','doc.undelete':'Восстановил из корзины','doc.purge':'Удалил окончательно','doc.index':'Файл прочитан для поиска','doc.integrity_mismatch':'Контрольная сумма не совпала','auth.login':'Вход','auth.logout':'Выход','auth.mfa_enroll':'Привязал 2FA','user.create':'Создал аккаунт','user.role':'Сменил роль','user.block':'Заблокировал аккаунт','user.unblock':'Разблокировал аккаунт','user.mfa_reset':'Сбросил 2FA','user.temp_password':'Выдал временный пароль','user.reset_password':'Отправил письмо сброса'};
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
