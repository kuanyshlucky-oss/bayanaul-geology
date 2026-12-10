/* Уведомление об использовании cookies и локального хранилища. Показывается один раз. */
(function(){
'use strict';
const K='bg_cookies_ok';
try{if(localStorage.getItem(K))return}catch(e){return}
function show(){
  const d=document.createElement('div');d.className='ckb';d.setAttribute('role','region');d.setAttribute('aria-label','Уведомление о cookies');
  d.innerHTML='<p>Сайт использует cookies и локальное хранилище браузера, чтобы работали вход в кабинет и сохранение сессии. Рекламных и отслеживающих cookies нет.</p><button class="btn p sm" type="button">Понятно</button>';
  const base=document.body.style.paddingBottom;
  const fit=()=>{document.body.style.paddingBottom='calc('+(parseInt(getComputedStyle(document.body).paddingBottom)||0)+'px + '+d.offsetHeight+'px)'};
  const off=()=>{document.body.style.paddingBottom=base;removeEventListener('resize',onr)};
  /* плашка фиксирована внизу: даём странице запас (и пересчитываем при повороте телефона), чтобы нижние кнопки можно было прокрутить выше неё */
  const onr=()=>{document.body.style.paddingBottom=base;fit()};
  d.querySelector('button').onclick=()=>{try{localStorage.setItem(K,'1')}catch(e){}d.remove();off()};
  document.body.appendChild(d);fit();addEventListener('resize',onr);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',show);else show();
})();
