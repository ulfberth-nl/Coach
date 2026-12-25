// Installeerpagina: op een Android-telefoon staan de Android-stappen meteen open (v0.47.25). Zonder script: iPhone.
(function () {
  try { if (/Android/i.test(navigator.userAgent)) { var a = document.getElementById('os-and'); if (a) a.checked = true; } } catch (e) { /* niets */ }
})();
