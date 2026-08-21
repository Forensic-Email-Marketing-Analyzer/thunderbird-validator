// main-world.js - Se ejecuta en el contexto MAIN de la página para acceder a GLOBALS sin violar CSP
(function() {
  function syncGmailContext() {
    try {
      let ik = '';
      if (typeof window.GLOBALS !== 'undefined' && Array.isArray(window.GLOBALS) && window.GLOBALS.length > 9) {
        ik = window.GLOBALS[9] || '';
      }
      if (!ik && typeof window.GM_ACTION_TOKEN === 'string') {
        ik = window.GM_ACTION_TOKEN;
      }
      if (ik) {
        document.documentElement.setAttribute('data-eti-ik', ik);
      }
    } catch (e) {
      // Ignorar errores de acceso
    }
  }

  syncGmailContext();
  // Monitorear cambios cuando Gmail carga dinámicamente
  setInterval(syncGmailContext, 1000);
})();
