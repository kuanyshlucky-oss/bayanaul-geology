// Защита от кликджекинга (clickjacking): GitHub Pages не даёт выставить заголовок
// X-Frame-Options/frame-ancestors, а в CSP через <meta> frame-ancestors браузер игнорирует.
// Поэтому страница сама проверяет, что её не открыли во фрейме чужого сайта, и если да — уводит
// из фрейма (а если это вообще запрещено кросс-доменной политикой — просто скрывает содержимое).
(function () {
  try {
    if (window.top !== window.self) {
      window.top.location.href = window.self.location.href;
    }
  } catch (e) {
    document.documentElement.style.display = 'none';
  }
})();
