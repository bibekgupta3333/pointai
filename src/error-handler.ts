window.onerror = function (msg, url, line) {
  document.body.innerHTML +=
    '<div style="position:fixed;top:0;left:0;right:0;background:red;color:#fff;padding:8px;font:12px monospace;z-index:9999">JS ERROR: ' +
    msg +
    ' @ ' +
    url +
    ':' +
    line +
    '</div>';
};
