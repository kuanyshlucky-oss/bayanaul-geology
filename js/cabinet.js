/* Личный кабинет: вход, регистрация, профиль, заявки. Supabase или демо-режим (localStorage). */
(function(){
'use strict';
const CFG=window.BG_CONFIG||{};
const LIVE=!!(CFG.supabaseUrl&&CFG.supabaseKey);
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ST={new:'Новая',work:'В работе',done:'Выполнена',cancel:'Отменена'};
const SVC=['Инженерно-геологические изыскания','Бурение скважины на воду','Гидрогеологические исследования','Топографическая съёмка','Разведка ТПИ','Комплексные изыскания','Другое'];
const ru=m=>{m=String(m||'');
  if(/Invalid login/i.test(m))return 'Неверный email или пароль.';
  if(/already registered|already been registered/i.test(m))return 'Этот email уже зарегистрирован — войдите.';
  if(/Password should be/i.test(m))return 'Пароль слишком простой: минимум 6 символов.';
  if(/Email not confirmed/i.test(m))return 'Подтвердите email по ссылке из письма и войдите снова.';
  if(/rate limit/i.test(m))return 'Слишком много попыток. Подождите минуту.';
  if(/valid email|invalid.*email/i.test(m))return 'Проверьте адрес email.';
  return 'Не получилось: '+m};

/* ---------- Хранилище: два одинаковых по интерфейсу бэкенда ---------- */
let sbp=null;
function loadSb(){
  /* один общий запрос: раздел кабинета, админка и документы просят клиент одновременно */
  return sbp||(sbp=(async()=>{
    await new Promise((ok,bad)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';s.onload=ok;s.onerror=()=>bad(new Error('Не удалось загрузить Supabase (нет интернета?)'));document.head.appendChild(s)});
    return window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true}});
  })().catch(e=>{sbp=null;throw e}));
}
const live={
  async user(){const c=await loadSb();const {data}=await c.auth.getSession();return data.session?data.session.user:null},
  async signIn(email,pass){const c=await loadSb();const {data,error}=await c.auth.signInWithPassword({email,password:pass});if(error)throw error;return data.user},
  async signOut(){const c=await loadSb();await c.auth.signOut()},
  async setPassword(p){const c=await loadSb();const {error}=await c.auth.updateUser({password:p,data:{must_change_password:false}});if(error)throw error},
  async reset(email){const c=await loadSb();const {error}=await c.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname+'#cabinet'});if(error)throw error},
  async profile(u){const c=await loadSb();const {data}=await c.from('profiles').select('full_name,phone').eq('id',u.id).maybeSingle();return data||{full_name:'',phone:''}},
  async saveProfile(u,p){const c=await loadSb();const {error}=await c.from('profiles').update({full_name:p.full_name,phone:p.phone}).eq('id',u.id);if(error)throw error},
  async list(u){const c=await loadSb();const {data,error}=await c.from('requests').select('id,service,message,status,created_at').eq('user_id',u.id).order('created_at',{ascending:false});if(error)throw error;return data||[]},
  async add(u,r){const c=await loadSb();const {error}=await c.from('requests').insert({user_id:u?u.id:null,name:r.name,phone:r.phone,service:r.service,message:r.message});if(error)throw error}
};
const K='bg_demo_';
const rd=(k,d)=>{try{return JSON.parse(localStorage.getItem(K+k))??d}catch(e){return d}};
const wr=(k,v)=>{try{localStorage.setItem(K+k,JSON.stringify(v))}catch(e){}};
const demo={
  async user(){return rd('user',null)},
  async signIn(email){const u={id:'demo',email};wr('user',u);return u},
  async signOut(){wr('user',null)},
  async setPassword(){},
  async reset(){},
  async profile(){return rd('profile',{full_name:'',phone:''})},
  async saveProfile(u,p){wr('profile',p)},
  async list(){return rd('reqs',[])},
  async add(u,r){if(!u)return;const a=rd('reqs',[]);a.unshift({id:Date.now(),service:r.service,message:r.message,status:'new',created_at:new Date().toISOString()});wr('reqs',a)}
};
const api=LIVE?live:demo;
window.BGSb={LIVE,load:loadSb};

/* ---------- Интерфейс ---------- */
const root=$('cab');if(!root)return;
let user=null,LINK=LIVE&&/access_token=/.test(location.hash)&&/type=(invite|recovery)/.test(location.hash);
const fmt=d=>{try{return new Date(d).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'})}catch(e){return ''}};
const note=(el,t,good)=>{el.textContent=t||'';el.className='err'+(good?' good':'')};

function shellAuth(){
  root.innerHTML=`
  <div class="cabauth fcard">
    <h3>Вход для сотрудников</h3>
    <p class="mail">Аккаунт создаёт руководство. Самостоятельная регистрация отключена.</p>
    <form class="form" id="cabform" novalidate>
      <label class="full">Email<input id="c-email" type="email" autocomplete="email" required></label>
      <label class="full">Пароль<input id="c-pass" type="password" autocomplete="current-password" required></label>
      <div class="full act"><button class="btn p" type="submit">Войти</button><span class="err" id="c-err" role="alert"></span></div>
      ${LIVE?'<div class="full"><button type="button" class="lnk" id="c-reset">Забыли пароль?</button></div>':''}
    </form>
    ${LIVE?'':'<p class="demo">Демо-режим: кабинет пока не подключён к серверу, данные хранятся только в этом браузере.</p>'}
  </div>`;
  const f=$('cabform'),err=$('c-err');
  f.onsubmit=async e=>{
    e.preventDefault();
    const email=$('c-email').value.trim(),pass=$('c-pass').value;
    if(!/^\S+@\S+\.\S+$/.test(email)){note(err,'Проверьте адрес email.');return}
    if(!pass){note(err,'Введите пароль.');return}
    const btn=f.querySelector('button[type=submit]');btn.disabled=true;note(err,'Подождите…',true);
    try{
      user=await api.signIn(email,pass);
      await afterLogin();
    }catch(x){note(err,ru(x.message));btn.disabled=false}
  };
  const rs=$('c-reset');if(rs)rs.onclick=async()=>{const email=$('c-email').value.trim();if(!email){note(err,'Введите email и нажмите снова.');return}try{await api.reset(email);note(err,'Если такой аккаунт есть, мы отправили письмо для сброса пароля.',true)}catch(x){note(err,ru(x.message))}};
}

/* Первый вход по приглашению / временному паролю / сбросу: сотрудник сам задаёт пароль */
function mustSetPassword(){return LIVE&&(LINK||(user&&user.user_metadata&&user.user_metadata.must_change_password===true))}
async function afterLogin(){mustSetPassword()?showSetPassword():await showCab()}
function showSetPassword(){
  root.innerHTML=`
  <div class="cabauth fcard">
    <h3>Задайте пароль</h3>
    <p class="mail">${esc(user&&user.email||'')}</p>
    <form class="form" id="pwform" novalidate>
      <label class="full">Новый пароль (не короче 8 символов)<input id="n-pass" type="password" autocomplete="new-password" minlength="8" required></label>
      <label class="full">Повторите пароль<input id="n-pass2" type="password" autocomplete="new-password" required></label>
      <div class="full act"><button class="btn p" type="submit">Сохранить и войти</button><span class="err" id="n-err" role="alert"></span></div>
    </form>
  </div>`;
  $('pwform').onsubmit=async e=>{
    e.preventDefault();const er=$('n-err'),p1=$('n-pass').value,p2=$('n-pass2').value;
    if(p1.length<8){note(er,'Пароль — минимум 8 символов.');return}
    if(p1!==p2){note(er,'Пароли не совпадают.');return}
    const b=e.target.querySelector('button[type=submit]');b.disabled=true;
    try{await api.setPassword(p1);LINK=false;user=await api.user();await showCab()}catch(x){note(er,ru(x.message));b.disabled=false}
  };
}

async function showCab(){
  root.innerHTML='<p class="demo">Загрузка…</p>';
  let prof={full_name:'',phone:''},list=[],fail='';
  try{[prof,list]=await Promise.all([api.profile(user),api.list(user)])}catch(x){fail=ru(x.message)}
  const name=prof.full_name||user.email;
  root.innerHTML=`
  <div class="cabgrid">
    <div class="fcard cabside">
      <h3>${esc(name)}</h3><p class="mail">${esc(user.email||'')}</p>
      <form class="form" id="proform" novalidate>
        <label class="full">Имя<input id="p-name" value="${esc(prof.full_name)}" autocomplete="name"></label>
        <label class="full">Телефон<input id="p-phone" type="tel" value="${esc(prof.phone)}" autocomplete="tel"></label>
        <div class="full act"><button class="btn o sm" type="submit">Сохранить</button><span class="err" id="p-err" role="status"></span></div>
      </form>
      <button class="btn o sm" id="c-out" type="button">Выйти</button>
      ${LIVE?'':'<p class="demo">Демо-режим: данные только в этом браузере.</p>'}
    </div>
    <div class="cabmain">
      <div class="fcard">
        <h3>Новая заявка</h3>
        <form class="form" id="newform" novalidate>
          <label class="full">Услуга<select id="n-svc">${SVC.map(s=>`<option>${esc(s)}</option>`).join('')}</select></label>
          <label class="full">Объект и задача<textarea id="n-msg" rows="3" placeholder="Например: участок 10 соток, нужна скважина и геология под дом"></textarea></label>
          <div class="full act"><button class="btn p" type="submit">Отправить заявку</button><span class="err" id="n-err" role="alert"></span></div>
        </form>
      </div>
      <div class="fcard">
        <h3>Мои заявки</h3>
        <div id="reqlist">${fail?`<p class="err">${esc(fail)}</p>`:renderList(list)}</div>
      </div>
    </div>
  </div>`;
  $('c-out').onclick=async()=>{try{await api.signOut()}catch(e){}user=null;shellAuth()};
  $('proform').onsubmit=async e=>{e.preventDefault();const p={full_name:$('p-name').value.trim(),phone:$('p-phone').value.trim()},er=$('p-err');
    try{await api.saveProfile(user,p);note(er,'Сохранено',true);root.querySelector('.cabside h3').textContent=p.full_name||user.email}catch(x){note(er,ru(x.message))}};
  $('newform').onsubmit=async e=>{e.preventDefault();const er=$('n-err'),msg=$('n-msg').value.trim();
    const pn=$('p-name').value.trim()||prof.full_name||user.email,pp=$('p-phone').value.trim()||prof.phone;
    if(!pp||pp.replace(/\D/g,'').length<10){note(er,'Сначала укажите телефон в профиле слева и сохраните.');return}
    if(!msg){note(er,'Опишите объект и задачу.');return}
    const btn=e.target.querySelector('button[type=submit]');btn.disabled=true;
    try{await api.add(user,{name:pn,phone:pp,service:$('n-svc').value,message:msg});$('n-msg').value='';note(er,'Заявка отправлена. Мы свяжемся с вами.',true);
      $('reqlist').innerHTML=renderList(await api.list(user))}catch(x){note(er,ru(x.message))}btn.disabled=false};
}
function renderList(a){
  if(!a.length)return '<p class="empty">Заявок пока нет. Отправьте первую — она появится здесь, и вы увидите статус.</p>';
  return '<ul class="reqs">'+a.map(r=>`<li><div class="rh"><b>${esc(r.service||'Заявка')}</b><span class="st st-${esc(r.status)}">${esc(ST[r.status]||r.status)}</span></div><p>${esc(r.message||'')}</p><small>${fmt(r.created_at)}</small></li>`).join('')+'</ul>';
}

let started=false;
async function init(){
  if(started)return;started=true;
  root.innerHTML='<p class="demo">Загрузка…</p>';
  try{user=await api.user()}catch(x){root.innerHTML=`<p class="err">${esc(ru(x.message))}</p>`;started=false;return}
  user?await afterLogin():shellAuth();
}
addEventListener('hashchange',()=>{if(location.hash==='#cabinet')init()});
if(LINK){api.user().then(()=>{location.hash='#cabinet';init()}).catch(()=>{location.hash='#cabinet';init()})}
else if(location.hash==='#cabinet')init();
else if(LIVE)api.user().then(u=>{const b=$('cabbtn');if(b&&u)b.textContent='Мой кабинет'}).catch(()=>{});

/* заявка с главной формы тоже попадает в базу */
window.BGCab={async submitRequest(r){try{let u=null;try{u=await api.user()}catch(e){}if(!LIVE&&!u)return;await api.add(u,r)}catch(e){console.warn('Заявка не сохранена в кабинете:',e.message)}}};
})();
