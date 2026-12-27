// Coche: conecta la app con Firebase (datos y sesión) y con el lector de fotos de Claude.
// Sustituye a window.claude.use(...) que la app usaba dentro de Claude.
(function () {
  'use strict';
  var READER = 'https://claude.ai/artifact/HqpxzSYimnE89b38268psH';
  var cfg = window.FIREBASE_CONFIG || {};
  var configured = !!(cfg.apiKey && cfg.projectId);
  var $ = function (i) { return document.getElementById(i); };

  // ---------- estilos de la pantalla de entrada y los botones de fotos ----------
  var css = document.createElement('style');
  css.textContent =
    'html,body{overflow-x:hidden;max-width:100%;overscroll-behavior-x:none}main{overflow-x:hidden}' +
    '*{touch-action:pan-x pan-y}' +
    '#gate{position:fixed;inset:0;z-index:50;background:var(--bg);display:flex;align-items:center;justify-content:center;padding:20px}' +
    '#gate form{width:100%;max-width:340px;display:grid;gap:10px;text-align:center}' +
        '#gate h2{margin:0 0 6px;font-size:28px;font-weight:800;letter-spacing:-.02em}' +
    '#gate input{font:inherit;font-size:16px;padding:11px 12px;border-radius:10px;border:1px solid var(--rule);background:var(--panel);color:var(--ink)}' +
    '#gate button{font:inherit;font-weight:800;padding:12px;border:0;border-radius:10px;background:var(--acc);color:var(--onacc);cursor:pointer}' +
    '#gate p{margin:0;font-size:14px;color:var(--mute);min-height:1.4em}' +
    '.fhead .photo.on{display:flex;flex-direction:row;align-items:center;gap:6px}' +
    '.photo button.pick{font:inherit;font-size:13px;background:transparent;border:1.5px dashed var(--acc);border-radius:999px;color:var(--acc);font-weight:700;cursor:pointer;padding:2px 12px;min-height:34px}' +
    '#sess{margin-top:4px}' +
    '.photo label.pick.icon{padding:2px 12px}.photo label.pick.icon svg{width:18px;height:18px}' +
    '.fhead{flex-wrap:nowrap!important}.photo.on{flex:none}';
  document.head.appendChild(css);
  // la página no se amplía al pellizcar (Safari ignora user-scalable=no)
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); }, { passive: false });

  // ---------- Firebase ----------
  var fbApp = null, auth = null, fs = null, dbReady, resolveDb;
  dbReady = new Promise(function (r) { resolveDb = r; });
  if (configured) {
    fbApp = firebase.initializeApp(cfg);
    auth = firebase.auth();
    fs = firebase.firestore();
    // Safari 26.4+ (y todo iPhone) retiene las respuestas de la conexión continua: los cambios no se suben
    // ni llegan los de otros. Con "long polling" cada respuesta se cierra y no se queda atascada.
    // https://github.com/firebase/firebase-js-sdk/issues/9789
    var ua = navigator.userAgent;
    if (/AppleWebKit/.test(ua) && !/Chrome|Chromium|Android/.test(ua)) {
      try { fs.settings({ experimentalForceLongPolling: true, experimentalAutoDetectLongPolling: false, merge: true }); } catch (_) {}
    }
    // si no se puede guardar en el aparato, la app avisa de que no se cierre con cambios sin subir
    try { fs.enablePersistence({ synchronizeTabs: true }).catch(function () { window.cocheSinDisco = true; }); } catch (_) { window.cocheSinDisco = true; }
    // al volver a la app, el iPhone puede dejar muerta la conexión anterior: se abre una nueva
    var oculta = 0;
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { oculta = Date.now(); return; }
      if (!oculta || Date.now() - oculta < 5000) return;
      oculta = 0;
      reconectar();
    });
  }

  function reconectar() {
    var on = function () { return fs.enableNetwork(); };
    return fs.disableNetwork().then(on, on).catch(function () {});
  }

  // Mientras queden cambios sin subir lo dice al pie y reabre la conexión cada cierto tiempo
  var vigilando = false, otra = false;
  function vigilar() {
    if (!fs) return;
    if (vigilando) { otra = true; return; }
    vigilando = true; otra = false;
    var t = null, espera = 8000;
    var aviso = function (s) { var e = $('pend'); if (e) e.textContent = s; };
    var fin = function () { clearTimeout(t); aviso(''); vigilando = false; if (otra) vigilar(); };
    var paso = function () {
      aviso(' · Hay cambios sin subir');
      if (!document.hidden && navigator.onLine !== false) reconectar();
      espera = Math.min(espera * 2, 60000);
      t = setTimeout(paso, espera);
    };
    t = setTimeout(paso, espera);
    fs.waitForPendingWrites().then(fin, fin);
  }
  window.cocheVigilar = vigilar;

  function showGate(msg) {
    var g = $('gate');
    if (!g) {
      g = document.createElement('div'); g.id = 'gate';
      g.innerHTML = '<form autocomplete="on"><h2>Coche</h2>' +
        '<input id="gmail" type="email" name="email" autocomplete="username" placeholder="Email" required>' +
        '<input id="gpass" type="password" name="password" autocomplete="current-password" placeholder="Contraseña" required>' +
        '<button type="submit">Entrar</button><p id="gmsg" role="status"></p></form>';
      document.body.appendChild(g);
      g.querySelector('form').addEventListener('submit', function (e) {
        e.preventDefault();
        if (!auth) return;
        $('gmsg').textContent = 'Entrando…';
        auth.signInWithEmailAndPassword($('gmail').value.trim(), $('gpass').value).catch(function (err) {
          var c = err && err.code || '';
          $('gmsg').textContent = /invalid|wrong|not-found|credential/.test(c) ? 'Email o contraseña incorrectos.' :
            /network/.test(c) ? 'Sin conexión. Prueba otra vez.' : /too-many/.test(c) ? 'Demasiados intentos. Espera un poco.' : 'No se ha podido entrar.';
        });
      });
    }
    g.hidden = false;
    if (!configured) { g.querySelector('form').innerHTML = '<h2>Coche</h2><p>Falta configurar Firebase (archivo firebase-config.js).</p>'; return; }
    $('gmsg').textContent = msg || '';
  }

  function sessionLine(user) {
    var f = $('backup'); if (!f) return;
    var p = $('sess');
    if (!p) {
      p = document.createElement('div'); p.id = 'sess';
      p.innerHTML = '<span></span><span id="pend"></span> · <button type="button" class="lnk" id="logout">Salir</button>';
      f.appendChild(p);
      $('logout').addEventListener('click', function () { auth.signOut().then(function () { location.reload(); }); });
    }
    p.firstChild.textContent = 'Sesión: ' + user.email;
  }

  function start() {
    if (!configured) { showGate(); return; }
    auth.onAuthStateChanged(function (user) {
      if (!user) { showGate(); return; }
      // comprobar que esta cuenta tiene permiso antes de abrir la app
      fs.doc('meta/backup').get().then(function () {
        var g = $('gate'); if (g) g.hidden = true;
        sessionLine(user);
        resolveDb(fs); vigilar();
      }).catch(function (err) {
        if (err && err.code === 'permission-denied') {
          auth.signOut(); showGate('Esta cuenta no tiene acceso a los datos.');
        } else {
          // sin conexión: seguir con lo guardado en el móvil
          var g = $('gate'); if (g) g.hidden = true;
          sessionLine(user); resolveDb(fs); vigilar();
        }
      });
    });
  }

  // ---------- descargas (copia de seguridad / Excel) ----------
  var downloads = {
    save: function (o) {
      var type = /\.json$/.test(o.filename) ? 'application/json' : 'text/csv';
      var file = new File([o.data], o.filename, { type: type });
      var mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if (mobile && navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file], title: o.filename });
      }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = o.filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      return Promise.resolve();
    }
  };

  // ---------- fotos: abrir el lector de Claude y pegar lo que devuelve ----------
  var pasted = null;
  var PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  var sample = {
    limits: function () { return Promise.resolve({ images: { maxCount: 4, mediaTypes: ['image/png'] } }); },
    json: function () {
      var r = pasted; pasted = null;
      return r ? Promise.resolve(r) : Promise.reject({ code: 'no_data' });
    }
  };

  function parsePayload(t) {
    t = String(t || '').trim();
    var i = t.indexOf('COCHE:');
    if (i < 0) return null;
    try { var o = JSON.parse(t.slice(i + 6)); return o && typeof o === 'object' ? o : null; } catch (_) { return null; }
  }

  function feed(inputId, thumbsId, data) {
    var inp = $(inputId);
    var bin = atob(PIXEL), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    var f = new File([u], 'datos.png', { type: 'image/png' });
    pasted = data;
    Object.defineProperty(inp, 'files', { configurable: true, get: function () { return [f]; } });
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    delete inp.files;
    var th = $(thumbsId); if (th) setTimeout(function () { th.innerHTML = ''; }, 0);
  }

  function setupPhotos() {
    [['photo', 'pics', 'thumbs', 'pmsg', 'g'], ['photo2', 'pics2', 'thumbs2', 'pmsg2', 'f']].forEach(function (p) {
      var box = $(p[0]); if (!box) return;
      var label = box.querySelector('label.pick');
      label.title = 'Abrir el lector de fotos en Claude';
      var sp = label.querySelector('span'); if (sp) sp.remove();
      label.setAttribute('aria-label', 'Fotos'); label.classList.add('icon');
      label.addEventListener('click', function (e) {
        e.preventDefault();
        window.open(READER, '_blank', 'noopener');
        $(p[3]).textContent = 'Cuando Claude lea las fotos, pulsa "Copiar datos", vuelve aquí y pulsa Pegar.';
      });
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'pick'; b.textContent = 'Pegar';
      b.title = 'Pegar los datos copiados del lector de fotos';
      box.appendChild(b);
      b.addEventListener('click', function () {
        var go = function (text) {
          var o = parsePayload(text);
          if (!o) { $(p[3]).textContent = 'No hay datos copiados del lector. Pulsa "Copiar datos" en Claude y vuelve a probar.'; return; }
          if (o.m !== p[4]) {
            $(p[3]).textContent = o.m === 'f' ? 'Eso son datos de una factura: pégalos en Gastos.' : 'Eso son datos de un repostaje: pégalos en Gasolina.';
            return;
          }
          feed(p[1], p[2], o);
        };
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(go, function () { go(window.prompt('Pega aquí los datos copiados:') || ''); });
        } else go(window.prompt('Pega aquí los datos copiados:') || '');
      });
    });
  }

  window.claude = {
    use: function (name) {
      if (name === 'db') return dbReady;
      if (name === 'sample') return Promise.resolve(sample);
      if (name === 'downloads') return Promise.resolve(downloads);
      return Promise.resolve(null);
    }
  };

  function ready() { setupPhotos(); start(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    var hadCtrl = !!navigator.serviceWorker.controller, reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      // hay una versión nueva de la app: recargar una vez para verla
      if (hadCtrl && !reloaded) { reloaded = true; location.reload(); }
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (r) { r.update(); }).catch(function () {});
  }
})();
