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
  if(/session missing|session_not_found|JWT expired|invalid.*(token|jwt)/i.test(m))return 'Сессия не найдена: ссылка из письма уже использована или устарела. Нажмите «Забыли пароль?» на странице входа, чтобы получить новую ссылку, или войдите по паролю.';
  if(/invalid totp|mfa.*(verification|challenge).*(fail|invalid)|code.*invalid/i.test(m))return 'Неверный код. Введите свежий 6-значный код из приложения и проверьте время на телефоне.';
  if(/Email not confirmed/i.test(m))return 'Подтвердите email по ссылке из письма и войдите снова.';
  if(/rate limit|too many/i.test(m))return 'Слишком много писем: у сервера лимит на отправку (несколько писем в час). Подождите около часа или попросите руководство выдать временный пароль: Кабинет → Сотрудники → «Новый временный пароль».';
  if(/valid email|invalid.*email/i.test(m))return 'Проверьте адрес email.';
  return 'Не получилось: '+m};

/* ---------- Хранилище: два одинаковых по интерфейсу бэкенда ---------- */
/* Сессия: «запомнить на этом устройстве» — localStorage (вход один раз), иначе sessionStorage (до закрытия вкладки) */
const REM=()=>{try{return localStorage.getItem('bg_remember')!=='0'}catch(e){return true}};
const store={
  getItem(k){try{return localStorage.getItem(k)??sessionStorage.getItem(k)}catch(e){return null}},
  setItem(k,v){try{const a=REM()?localStorage:sessionStorage,b=REM()?sessionStorage:localStorage;a.setItem(k,v);b.removeItem(k)}catch(e){}},
  removeItem(k){try{localStorage.removeItem(k);sessionStorage.removeItem(k)}catch(e){}}
};
let sbp=null;
function loadSb(){
  /* один общий запрос: раздел кабинета, админка и документы просят клиент одновременно */
  return sbp||(sbp=(async()=>{
    await new Promise((ok,bad)=>{const s=document.createElement('script');s.src='vendor/supabase.js';s.onload=ok;s.onerror=()=>bad(new Error('Не удалось загрузить Supabase (нет интернета?)'));document.head.appendChild(s)});
    return window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true,storage:store}});
  })().catch(e=>{sbp=null;throw e}));
}
const live={
  async user(){const c=await loadSb();const {data}=await c.auth.getSession();return data.session?data.session.user:null},
  async signIn(email,pass,captchaToken){const c=await loadSb();const {data,error}=await c.auth.signInWithPassword({email,password:pass,options:captchaToken?{captchaToken}:undefined});if(error)throw error;return data.user},
  async signOut(){const c=await loadSb();await c.auth.signOut({scope:'local'})},
  async setPassword(p){const c=await loadSb();const s=await c.auth.getSession();if(!s.data.session)throw new Error('Auth session missing!');const {error}=await c.auth.updateUser({password:p,data:{must_change_password:false}});if(error)throw error},
  async claim(){const c=await loadSb();await c.rpc('claim_session');await c.rpc('log_event',{p_action:'auth.login'})},
  async logOut(){try{const c=await loadSb();await c.rpc('log_event',{p_action:'auth.logout'})}catch(e){}},
  async sessionOk(){const c=await loadSb();const {data,error}=await c.rpc('session_ok');if(error)return true;return data!==false},
  async aal(){const c=await loadSb();const {data,error}=await c.auth.mfa.getAuthenticatorAssuranceLevel();if(error)throw error;return data},
  async mfaFactorId(){const c=await loadSb();const {data,error}=await c.auth.mfa.listFactors();if(error)throw error;const f=(data.totp||[])[0];return f?f.id:null},
  async mfaStart(){const c=await loadSb();const l=await c.auth.mfa.listFactors();if(l.error)throw l.error;
    for(const f of (l.data.all||[]))if(f.status==='unverified')await c.auth.mfa.unenroll({factorId:f.id});
    const {data,error}=await c.auth.mfa.enroll({factorType:'totp',issuer:'Bayanaul Geology',friendlyName:'Телефон '+new Date().toISOString().slice(0,10)});if(error)throw error;
    return {id:data.id,qr:data.totp.qr_code,secret:data.totp.secret}},
  async mfaVerify(id,code){const c=await loadSb();const {error}=await c.auth.mfa.challengeAndVerify({factorId:id,code});if(error)throw error},
  async reset(email){const c=await loadSb();const {error}=await c.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname+'#cabinet'});if(error)throw error},
  async role(u){const c=await loadSb();const {data}=await c.from('profiles').select('role,active').eq('id',u.id).maybeSingle();return data&&data.active?data.role:null},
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
  async aal(){return {currentLevel:'aal1',nextLevel:'aal1'}},
  async claim(){},async logOut(){},async sessionOk(){return true},
  async reset(){},
  async role(){return 'admin'},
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

function shellAuth(){navName('');window.bgSyncAuth&&window.bgSyncAuth();
  root.innerHTML=`
  <div class="cabauth fcard">
    <h3>Вход для сотрудников</h3>
    <p class="mail">Аккаунт создаёт руководство. Самостоятельная регистрация отключена.</p>
    <form class="form" id="cabform" novalidate>
      <label class="full">Email<input id="c-email" type="email" autocomplete="email" required></label>
      <label class="full">Пароль<input id="c-pass" type="password" autocomplete="current-password" required></label>
      ${LIVE&&CFG.turnstileSiteKey?'<div class="full" id="c-ts"></div>':''}
      <label class="full chk"><input id="c-rem" type="checkbox" ${REM()?'checked':''}> Запомнить меня на этом устройстве</label>
      <div class="full act"><button class="btn p" type="submit">Войти</button><span class="err" id="c-err" role="alert"></span></div>
      ${LIVE?'<div class="full"><button type="button" class="lnk" id="c-reset">Забыли пароль?</button></div>':''}
    </form>
    ${LIVE?'':'<p class="demo">Демо-режим: кабинет пока не подключён к серверу, данные хранятся только в этом браузере.</p>'}
  </div>`;
  const f=$('cabform'),err=$('c-err');let tsId=null,tsTok='';
  if(LIVE&&CFG.turnstileSiteKey&&$('c-ts'))captcha($('c-ts'),t=>{tsTok=t}).then(id=>{tsId=id}).catch(()=>note(err,'Не удалось загрузить проверку «я не робот». Обновите страницу.'));
  try{const m=localStorage.getItem('bg_email');if(m)$('c-email').value=m}catch(e){}
  f.onsubmit=async e=>{
    e.preventDefault();
    const email=$('c-email').value.trim(),pass=$('c-pass').value;
    if(!/^\S+@\S+\.\S+$/.test(email)){note(err,'Проверьте адрес email.');return}
    if(!pass){note(err,'Введите пароль.');return}
    if(LIVE&&CFG.turnstileSiteKey&&!tsTok){note(err,'Подтвердите, что вы не робот.');return}
    const btn=f.querySelector('button[type=submit]');btn.disabled=true;note(err,'Подождите…',true);
    try{
      try{localStorage.setItem('bg_remember',$('c-rem').checked?'1':'0');if($('c-rem').checked)localStorage.setItem('bg_email',email);else localStorage.removeItem('bg_email')}catch(e){}
      user=await api.signIn(email,pass,tsTok);FRESH=true;
      await afterLogin();
    }catch(x){note(err,ru(x.message));btn.disabled=false;if(tsId!==null&&window.turnstile){try{window.turnstile.reset(tsId)}catch(e){}tsTok=''}}
  };
  const rs=$('c-reset');if(rs)rs.onclick=async()=>{const email=$('c-email').value.trim();if(!email){note(err,'Введите email и нажмите снова.');return}try{await api.reset(email);note(err,'Если такой аккаунт есть, мы отправили письмо для сброса пароля.',true)}catch(x){note(err,ru(x.message))}};
}

/* Экран «Задайте пароль» только по ссылке из письма (приглашение, сброс): там пароля ещё нет. Пароль, заданный админом, остаётся как есть. */
function mustSetPassword(){return LIVE&&LINK}
/* Кнопка в шапке: после входа показывает имя сотрудника вместо «Кабинет» */
/* проверка «я не робот» (Cloudflare Turnstile): включается, если в js/config.js указан turnstileSiteKey */
function captcha(el,cb){return new Promise((ok,bad)=>{const go=()=>ok(window.turnstile.render(el,{sitekey:CFG.turnstileSiteKey,callback:cb,'expired-callback':()=>cb(''),language:'ru'}));
  if(window.turnstile)return go();const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.async=true;s.onload=go;s.onerror=()=>bad(new Error('turnstile'));document.head.appendChild(s)})}
let ACC=null;
async function doOut(){closeAcc();try{await api.logOut()}catch(e){}try{await api.signOut()}catch(e){}user=null;goTab=null;shellAuth()}
function closeAcc(){const m=document.getElementById('accmenu');if(m)m.hidden=true;const b=document.getElementById('cabbtn');if(b)b.setAttribute('aria-expanded','false')}
function navName(n,mail){const b=document.getElementById('cabbtn');if(!b)return;try{if(n)localStorage.setItem('bg_name',n);else localStorage.removeItem('bg_name')}catch(e){}b.textContent=n||'Кабинет';b.title=n?'Кабинет: '+n:'';ACC=n?{n,mail:mail||''}:null;
  const nm=document.getElementById('accmenu');if(nm){nm.querySelector('.an').textContent=n||'';nm.querySelector('.av').textContent=(n||'?').trim().charAt(0).toUpperCase();nm.querySelector('.am').textContent=mail||''}
  const o=document.getElementById('navout');if(o)o.hidden=!n;
  if(n){b.setAttribute('aria-haspopup','menu');b.setAttribute('aria-expanded','false')}else{b.removeAttribute('aria-haspopup');b.removeAttribute('aria-expanded');closeAcc()}}
/* меню аккаунта в шапке: по нажатию на имя — выйти */
(function(){
  const b=document.getElementById('cabbtn');if(!b)return;
  const m=document.createElement('div');m.id='accmenu';m.className='accmenu';m.hidden=true;m.setAttribute('role','menu');
  m.innerHTML='<div class="ah"><span class="av" aria-hidden="true"></span><div class="at"><b class="an"></b><span class="am"></span></div></div><a href="#cabinet" role="menuitem" class="ai ao"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z"/></svg>Открыть кабинет</a><button type="button" role="menuitem" class="ai ax"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9"/></svg>Выйти</button>';
  m.querySelector('.ax').insertAdjacentHTML('beforebegin','<button type="button" role="menuitem" class="ai an2"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/></svg>Изменить имя</button>');
  b.insertAdjacentElement('afterend',m);
  b.addEventListener('click',e=>{if(!ACC)return;e.preventDefault();const open=m.hidden;m.hidden=!open;b.setAttribute('aria-expanded',String(open))});
  m.querySelector('.ax').addEventListener('click',doOut);
  m.querySelector('.an2').addEventListener('click',()=>{closeAcc();if(location.hash!=='#cabinet')location.hash='#cabinet';setTimeout(()=>openName(true),location.hash==='#cabinet'?0:300)});
  m.querySelector('.ao').addEventListener('click',closeAcc);
  document.addEventListener('click',e=>{if(!m.hidden&&!m.contains(e.target)&&e.target!==b)closeAcc()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeAcc()});
  const o=document.getElementById('navout');if(o)o.addEventListener('click',()=>{const mn=document.getElementById('menu');doOut();if(mn&&mn.getAttribute('aria-expanded')==='true')mn.click()});
})();
let CURPROF=null;
/* форма «Ваше имя»: показывается сама, пока имя пустое, и по пункту меню «Изменить имя» */
function openName(focus){
  const wk=document.querySelector('#cabinet .wk');if(!wk||!user||!CURPROF)return;
  let f=document.getElementById('c-name');if(f){if(focus)f.querySelector('input').focus();return}
  f=document.createElement('form');f.id='c-name';f.className='fcard cname form';f.noValidate=true;
  f.innerHTML=`<label class="full">Ваше имя<input id="c-nm" maxlength="120" autocomplete="name" placeholder="Например: Куаныш" value="${esc(CURPROF.full_name||'')}"></label><div class="full act"><button class="btn p sm" type="submit">Сохранить</button>${CURPROF.full_name?'<button class="btn o sm" type="button" id="c-nmx">Отмена</button>':''}<span class="err" id="c-nme" role="alert"></span></div><p class="demo" style="margin:0">Имя видно в шапке сайта и в истории документов.</p>`;
  wk.insertBefore(f,wk.firstChild);
  const x=f.querySelector('#c-nmx');if(x)x.onclick=()=>f.remove();
  f.onsubmit=async e=>{e.preventDefault();const er=document.getElementById('c-nme'),v=document.getElementById('c-nm').value.trim();
    if(!v){note(er,'Укажите имя.');return}
    try{await api.saveProfile(user,{full_name:v,phone:CURPROF.phone||''});CURPROF.full_name=v;navName(v,user.email);f.remove()}catch(x){note(er,ru(x.message))}};
  if(focus||!CURPROF.full_name)f.querySelector('input').focus({preventScroll:true});
}
let FRESH=false,WATCH=null;
async function kicked(){clearInterval(WATCH);try{await api.signOut()}catch(e){}user=null;shellAuth();const e=document.getElementById('c-err');if(e)note(e,'Выполнен вход с другого устройства: этот сеанс завершён. Войдите снова, если это были вы.')}
async function afterLogin(){
  if(mustSetPassword())return showSetPassword();
  if(await mfaGate())return;
  await showCab();
}
/* Двухфакторная защита: у сотрудников обязательна. Вход с кодом из приложения (Google Authenticator, Microsoft Authenticator, Authy и т. п.) */
async function mfaGate(){
  if(!LIVE||!CFG.requireMfa)return false;
  let a,role=null;
  try{[a,role]=await Promise.all([api.aal(),api.role(user)])}catch(x){return false}
  if(a.nextLevel==='aal2'&&a.currentLevel!=='aal2'){await showMfaChallenge();return true}
  if(a.nextLevel!=='aal2'&&(role==='employee'||role==='admin')){await showMfaEnroll();return true}
  return false;
}
const mfaShell=(title,lead,body)=>{root.innerHTML=`<div class="cabauth fcard"><h3>${title}</h3><p class="mail">${lead}</p>${body}</div>`};
const codeField=()=>`<label class="full">Код из приложения (6 цифр)<input id="m-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" required></label>`;
async function showMfaChallenge(){
  mfaShell('Введите код','Откройте приложение-аутентификатор на телефоне и введите 6-значный код для Bayanaul Geology.',
   `<form class="form" id="mfaform" novalidate>${codeField()}<div class="full act"><button class="btn p" type="submit">Войти</button><button class="btn o" type="button" id="m-out">Выйти</button><span class="err" id="m-err" role="alert"></span></div></form>`);
  const er=$('m-err');$('m-code').focus();
  $('m-out').onclick=async()=>{try{await api.signOut()}catch(e){}user=null;shellAuth()};
  $('mfaform').onsubmit=async e=>{e.preventDefault();const code=$('m-code').value.replace(/\D/g,'');if(code.length!==6){note(er,'Введите 6 цифр.');return}
    const b=e.target.querySelector('button[type=submit]');b.disabled=true;
    try{const id=await api.mfaFactorId();if(!id)throw new Error('Фактор не найден');await api.mfaVerify(id,code);await showCab()}catch(x){note(er,ru(x.message));b.disabled=false;$('m-code').select()}};
}
async function showMfaEnroll(){
  mfaShell('Включите двухфакторную защиту','Для сотрудников она обязательна: даже если пароль узнают, без кода с вашего телефона в раздел не войти. Нужно один раз.','<p class="demo">Готовим код…</p>');
  let f;try{f=await api.mfaStart()}catch(x){mfaShell('Двухфакторная защита',esc(ru(x.message)),'<div class="act"><button class="btn o" type="button" id="m-out">Выйти</button></div>');$('m-out').onclick=async()=>{try{await api.signOut()}catch(e){}user=null;shellAuth()};return}
  mfaShell('Включите двухфакторную защиту','Для сотрудников она обязательна: даже если пароль узнают, без кода с вашего телефона в раздел не войти. Нужно один раз.',
   `<ol class="mfa-steps"><li>Установите на телефон приложение <b>Google Authenticator</b>, Microsoft Authenticator или Authy.</li>
     <li>В приложении выберите «Добавить аккаунт» и отсканируйте этот QR-код.</li></ol>
    <div class="mfa-qr"><img src="${esc(f.qr)}" alt="QR-код для приложения-аутентификатора" width="200" height="200"></div>
    <p class="demo">Не получается сканировать? Введите ключ вручную: <code class="mfa-key">${esc(f.secret)}</code></p>
    <form class="form" id="mfaform" novalidate><p class="mail" style="margin:0">3. Введите 6-значный код, который покажет приложение.</p>${codeField()}
     <div class="full act"><button class="btn p" type="submit">Включить и войти</button><button class="btn o" type="button" id="m-out">Выйти</button><span class="err" id="m-err" role="alert"></span></div></form>`);
  const er=$('m-err');
  $('m-out').onclick=async()=>{try{await api.signOut()}catch(e){}user=null;shellAuth()};
  $('mfaform').onsubmit=async e=>{e.preventDefault();const code=$('m-code').value.replace(/\D/g,'');if(code.length!==6){note(er,'Введите 6 цифр.');return}
    const b=e.target.querySelector('button[type=submit]');b.disabled=true;
    try{await api.mfaVerify(f.id,code);await showCab()}catch(x){note(er,ru(x.message));b.disabled=false;$('m-code').select()}};
}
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
    try{await api.setPassword(p1);LINK=false;user=await api.user();FRESH=true;await afterLogin()}catch(x){note(er,ru(x.message));b.disabled=false}
  };
}

/* Рабочее пространство после входа: вкладки «Документы», «Заявки», «Профиль», «Сотрудники» (руководство) */
let WK='docs',goTab=null;
const GO={docs:'docs',admin:'staff'};
async function showCab(){
  window.bgSyncAuth&&window.bgSyncAuth();
  root.innerHTML='<p class="demo">Загрузка…</p>';
  let role=null,prof={full_name:'',phone:''};
  try{[role,prof]=await Promise.all([api.role(user),api.profile(user)])}catch(x){}
  const staff=role==='employee'||role==='admin';
  if(LIVE&&staff){
    if(FRESH){FRESH=false;try{await api.claim()}catch(e){}}
    else if(!(await api.sessionOk())){kicked();return}
    clearInterval(WATCH);WATCH=setInterval(async()=>{if(user&&!(await api.sessionOk()))kicked()},20000);
    window.onfocus=async()=>{if(user&&!(await api.sessionOk()))kicked()};
  }
  const tabs=[staff&&['docs','Документы'],role==='admin'&&['staff','Сотрудники']].filter(Boolean);
  if(!tabs.some(t=>t[0]===WK))WK=tabs[0]?tabs[0][0]:'';
  CURPROF=prof;const name=prof.full_name||user.email;navName(name,user.email);
  root.innerHTML=`
  <div class="wk">
    <div class="wkhead"><div class="tabs wktabs" role="tablist"${tabs.length<2?' hidden':''}>${tabs.map(t=>`<button type="button" role="tab" data-wk="${t[0]}">${t[1]}</button>`).join('')}</div><button type="button" class="btn o sm" id="c-dark" aria-pressed="false"></button></div>
    <div id="wk-body"></div>
    ${LIVE?'':'<p class="demo">Демо-режим: кабинет пока не подключён к серверу, данные хранятся только в этом браузере.</p>'}
  </div>`;
  const dk=$('c-dark'),paintDk=()=>{const on=document.documentElement.classList.contains('cab-dark');dk.setAttribute('aria-pressed',on);dk.innerHTML=(on?'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/></svg>Светлый фон':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>Тёмный фон')};
  paintDk();dk.onclick=()=>{const on=!document.documentElement.classList.contains('cab-dark');document.documentElement.classList.toggle('cab-dark',on);try{localStorage.setItem('bg_dark',on?'1':'0')}catch(e){}paintDk()};
  const sel=k=>{WK=k;root.querySelectorAll('.wktabs button').forEach(b=>{const on=b.dataset.wk===k;b.classList.toggle('on',on);b.setAttribute('aria-selected',on)});paintTab(k,prof)};
  root.querySelector('.wktabs').onclick=e=>{const b=e.target.closest('button[data-wk]');if(b)sel(b.dataset.wk)};
  goTab=k=>{if(tabs.some(t=>t[0]===k))sel(k)};
  sel(WK);
  if(!prof.full_name)openName(false);
}
/* модули docs.js и admin.js грузятся после кабинета: ждём, пока появятся */
const mod=async n=>{for(let i=0;i<200&&!window[n];i++)await new Promise(r=>setTimeout(r,25));return window[n]};
async function paintTab(k,prof){
  const body=$('wk-body');
  if(k==='docs'){body.innerHTML='<div class="dcs"></div>';const el=body.firstChild,m=await mod('BGDocs');if(m&&WK==='docs')return m.mount(el);if(!m)el.innerHTML='<p class="err">Не удалось загрузить раздел.</p>';return}
  if(k==='staff'){body.innerHTML='<div></div>';const el=body.firstChild,m=await mod('BGAdmin');if(m&&WK==='staff')return m.mount(el);if(!m)el.innerHTML='<p class="err">Не удалось загрузить раздел.</p>';return}
  if(k==='me'||!k){body.innerHTML='<p class="demo">Доступ к разделам кабинета выдаёт администратор.</p>';return}
  body.innerHTML='<p class="demo">Загрузка…</p>';
  let list=[],fail='';try{list=await api.list(user)}catch(x){fail=ru(x.message)}
  if(WK!=='reqs')return;
  body.innerHTML=`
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
  </div>`;
  $('newform').onsubmit=async e=>{e.preventDefault();const er=$('n-err'),msg=$('n-msg').value.trim();
    const p=await api.profile(user).catch(()=>prof)||prof,pn=p.full_name||user.email,pp=p.phone;
    if(!pp||pp.replace(/\D/g,'').length<10){note(er,'Сначала укажите телефон во вкладке «Профиль».');return}
    if(!msg){note(er,'Опишите объект и задачу.');return}
    const btn=e.target.querySelector('button[type=submit]');btn.disabled=true;
    try{await api.add(user,{name:pn,phone:pp,service:$('n-svc').value,message:msg});$('n-msg').value='';note(er,'Заявка отправлена. Мы свяжемся с вами.',true);
      $('reqlist').innerHTML=renderList(await api.list(user))}catch(x){note(er,ru(x.message))}btn.disabled=false};
}
function paintProfile(body,prof){
  body.innerHTML=`
  <div class="fcard cabauth" style="margin:0">
    <h3>Профиль</h3><p class="mail">${esc(user.email||'')}</p>
    <form class="form" id="proform" novalidate>
      <label class="full">Имя<input id="p-name" value="${esc(prof.full_name)}" autocomplete="name"></label>
      <label class="full">Телефон<input id="p-phone" type="tel" value="${esc(prof.phone)}" autocomplete="tel"></label>
      <div class="full act"><button class="btn p" type="submit">Сохранить</button><span class="err" id="p-err" role="status"></span></div>
    </form>
    ${LIVE?'<p class="mail" id="p-mfa" style="margin-top:18px"></p>':''}
  </div>`;
  if(LIVE)api.aal().then(a=>{const p=$('p-mfa');if(p)p.innerHTML=a.nextLevel==='aal2'?'<b>Двухфакторная защита включена.</b> При входе нужен код из приложения. Если потеряли телефон, попросите руководство сбросить её.':'Двухфакторная защита не включена.'}).catch(()=>{});
  $('proform').onsubmit=async e=>{e.preventDefault();const p={full_name:$('p-name').value.trim(),phone:$('p-phone').value.trim()},er=$('p-err');
    try{await api.saveProfile(user,p);prof.full_name=p.full_name;prof.phone=p.phone;note(er,'Сохранено',true);navName(p.full_name||user.email,user.email)}catch(x){note(er,ru(x.message))}};
}
function renderList(a){
  if(!a.length)return '<p class="empty">Заявок пока нет. Отправьте первую — она появится здесь, и вы увидите статус.</p>';
  return '<ul class="reqs">'+a.map(r=>`<li><div class="rh"><b>${esc(r.service||'Заявка')}</b><span class="st st-${esc(r.status)}">${esc(ST[r.status]||r.status)}</span></div><p>${esc(r.message||'')}</p><small>${fmt(r.created_at)}</small></li>`).join('')+'</ul>';
}

/* есть ли в браузере сохранённая сессия Supabase: без неё на главной не грузим библиотеку (218 КБ) только ради имени в шапке */
const hasSession=()=>{try{for(const st of [localStorage,sessionStorage])for(let i=0;i<st.length;i++)if(/^sb-.+-auth-token$/.test(st.key(i)))return true}catch(e){}return false};
const BADLINK=LIVE&&/error_code=|error=access_denied/.test(location.hash); /* Supabase вернул ошибку ссылки (хэш запоминаем до смены на #cabinet) */
let started=false;
async function init(){
  if(started)return;started=true;
  root.innerHTML='<p class="demo">Загрузка…</p>';
    try{user=await api.user()}catch(x){root.innerHTML=`<p class="err">${esc(ru(x.message))}</p>`;started=false;return}
  /* вход по ссылке из письма: сессия появляется не мгновенно */
  for(let i=0;LINK&&!user&&i<20;i++){await new Promise(r=>setTimeout(r,150));try{user=await api.user()}catch(e){}}
  if(LINK&&!user){LINK=false;shellAuth();note($('c-err'),ru('Auth session missing'));return}
  if(user)return afterLogin();
  shellAuth();
  if(BADLINK)note($('c-err'),'Ссылка из письма недействительна или уже использована. Нажмите «Забыли пароль?», чтобы получить новую.');
}
const hid=()=>location.hash.slice(1);
addEventListener('hashchange',()=>{const t=GO[hid()];if(t){WK=t;if(goTab)goTab(t);init()}else if(hid()==='cabinet')init()});
if(LINK){api.user().then(()=>{location.hash='#cabinet';init()}).catch(()=>{location.hash='#cabinet';init()})}
else if(GO[hid()]){WK=GO[hid()];init()}
else if(hid()==='cabinet')init();
else if(BADLINK){location.hash='#cabinet';init()}
else if(LIVE&&hasSession()){let s='';try{s=localStorage.getItem('bg_name')||''}catch(e){}if(s)navName(s);
  api.user().then(async u=>{if(!u){navName('');return}const p=await api.profile(u).catch(()=>null);navName((p&&p.full_name)||u.email)}).catch(()=>{})}

/* заявка с главной формы тоже попадает в базу */
window.BGCab={async submitRequest(r){try{let u=null;try{u=await api.user()}catch(e){}if(!LIVE&&!u)return;await api.add(u,r)}catch(e){console.warn('Заявка не сохранена в кабинете:',e.message)}}};
})();
