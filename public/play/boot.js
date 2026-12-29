// إن لم تبدأ اللعبة (انقطاع، أو نسخة جديدة لم يكتمل انتشارها) يُعاد التحميل مرة واحدة.
setTimeout(function () {
  try {
    if (document.getElementById('app').childElementCount) return sessionStorage.removeItem('xoyz_boot');
    if (!sessionStorage.getItem('xoyz_boot')) { sessionStorage.setItem('xoyz_boot', '1'); location.reload(); }
  } catch (e) { /* التخزين ممنوع */ }
}, 6000);
