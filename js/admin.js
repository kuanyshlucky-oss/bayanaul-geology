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
      <label class="full" id="a-pwl" hidden>Пароль (от 10 символов; если оставить пустым, сгенерируем)<input id="a-pw" type="text" autocomplete="off" minlength="10" maxlength="72"></label>
      <div class="full seg" role="radiogroup" aria-label="Способ входа">
                <label><input type="radio" name="a-mode" value="password" checked> Создать с логином и паролем (без письма)</label>
        <label><input type="radio" name="a-mode" value="invite"> Отправить приглашение на email</label>
      </div>
      <div class="full act"><button class="btn p" type="submit">Создать</button><span class="err ${flash.formGood?'good':''}" id="a-err" role="alert">${esc(flash.form||'')}</span></div>
    </form>
    <div id="a-out">${flash.pw?`<div class="pw"><p style="margin:0 0 8px">Пароль для <b>${esc(flash.pw.email)}</b> — показывается только сейчас, передайте его сотруднику:</p><code>${esc(flash.pw.value)}</code></div>`:''}</div>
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

  const sync=()=>{$('a-pwl').hidden=root.querySelector('input[name=a-mode]:checked').value!=='password'};
  root.querySelectorAll('input[name=a-mode]').forEach(r=>r.onchange=sync);sync();
  $('af').onsubmit=async e=>{
    e.preventDefault();
    const er=$('a-err');
    const body={action:'create',full_name:$('a-name').value.trim(),email:$('a-email').value.trim(),role:$('a-role').value,mode:root.querySelector('input[name=a-mode]:checked').value};
    if(body.mode==='password'){const pw=$('a-pw').value;if(pw&&(pw.length<10||pw.length>72)){note(er,'Пароль: от 10 до 72 символов.');return}if(pw)body.password=pw}
    if(!body.full_name){note(er,'Укажите имя.');return}
    if(!/^\S+@\S+\.\S+$/.test(body.email)){note(er,'Проверьте адрес email.');return}
    const btn=e.target.querySelector('button[type=submit]');btn.disabled=true;note(er,'Создаём…',true);
    try{
      const r=await call(body);
      await redraw({form:r.tempPassword?'Аккаунт создан.':'Приглашение отправлено на '+body.email+'.',formGood:true,pw:r.tempPassword?{email:body.email,value:r.tempPassword}:null});
    }catch(x){note(er,x.message);btn.disabled=false}
  };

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

window.BGAdmin={mount(el){root=el;root.classList.add('adm');return render()}};
})();
