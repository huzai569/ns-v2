const $ = s => document.querySelector(s);

if (localStorage.getItem('token')) location.href = '/app.html';

function show(which) {
  $('#loadMsg').classList.add('hidden');
  $('#setupForm').classList.toggle('hidden', which !== 'setup');
  $('#loginForm').classList.toggle('hidden', which !== 'login');
}

async function post(url, body) {
  const r = await fetch('/api' + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Kuch masla ho gaya');
  return d;
}

(async () => {
  try {
    const s = await (await fetch('/api/status')).json();
    show(s.setup ? 'setup' : 'login');
  } catch (e) {
    $('#loadMsg').textContent = '❌ Server connect nahi hua. Terminal mein "npm start" chala kar http://localhost:3000 kholein.';
  }
})();

$('#setupForm').onsubmit = async e => {
  e.preventDefault();
  $('#sErr').textContent = '';
  if ($('#sPass').value !== $('#sPass2').value) return $('#sErr').textContent = '❌ Dono passwords same nahi hain';
  try {
    await post('/setup', { name: $('#sName').value, username: $('#sUser').value, password: $('#sPass').value });
    const d = await post('/login', { username: $('#sUser').value, password: $('#sPass').value });
    localStorage.setItem('token', d.token);
    localStorage.setItem('user', JSON.stringify(d.user));
    location.href = '/app.html';
  } catch (ex) { $('#sErr').textContent = '❌ ' + ex.message; }
};

$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  $('#lErr').textContent = '';
  try {
    const d = await post('/login', { username: $('#lUser').value, password: $('#lPass').value });
    localStorage.setItem('token', d.token);
    localStorage.setItem('user', JSON.stringify(d.user));
    location.href = '/app.html';
  } catch (ex) { $('#lErr').textContent = '❌ ' + ex.message; }
};

/* ================= PASSWORD SHOW / HIDE (paste at the very END of login.js AND app.js) ================= */
(function () {
  if (window.__pwEyeLoaded) return;
  window.__pwEyeLoaded = true;

  var EYE = '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>' +
    '<circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF = '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a18.5 18.5 0 0 1 5.06-5.94"/>' +
    '<path d="M9.9 4.24A9.1 9.1 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>' +
    '<path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  var css = document.createElement('style');
  css.textContent =
    '.pw-wrap{position:relative;display:block;width:100%;}' +
    '.pw-wrap>input{padding-right:46px !important;}' +
    '.pw-eye{position:absolute;top:50%;right:8px;transform:translateY(-50%);width:34px;height:34px;padding:0;margin:0;border:0;' +
    'border-radius:9px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;background:transparent;' +
    'color:var(--muted,#6b7280);transition:background .2s,color .2s;}' +
    '.pw-eye:hover{background:rgba(99,102,241,.14);color:var(--primary,#6366f1);}' +
    '.pw-eye.on{color:var(--primary,#6366f1);}' +
    '.pw-eye:focus-visible{outline:2px solid var(--primary,#6366f1);outline-offset:1px;}';
  document.head.appendChild(css);

  function attach(input) {
    if (input.dataset.pwfix === '1') return;
    input.dataset.pwfix = '1';

    var hadFocus = document.activeElement === input;
    var wrap = document.createElement('span');
    wrap.className = 'pw-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pw-eye';
    btn.innerHTML = EYE;
    btn.title = 'Password dekhein';
    btn.setAttribute('aria-label', 'Password dekhein');
    btn.onmousedown = function (e) { e.preventDefault(); };   // input se focus na hate
    btn.onclick = function () {
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.innerHTML = show ? EYE_OFF : EYE;
      btn.classList.toggle('on', show);
      btn.title = show ? 'Password chhupayein' : 'Password dekhein';
      btn.setAttribute('aria-label', btn.title);
      input.focus();
      try { var n = input.value.length; input.setSelectionRange(n, n); } catch (e) {}
    };
    wrap.appendChild(btn);

    if (hadFocus) input.focus();
  }

  function scan() {
    var ins = document.querySelectorAll('input[type="password"]');
    for (var i = 0; i < ins.length; i++) attach(ins[i]);
  }

  function start() {
    var timer = null;
    new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () { timer = null; scan(); }, 30);
    }).observe(document.body, { childList: true, subtree: true });
    scan();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= PASSWORD: pehle se VISIBLE, button se HIDE (paste at the very END of login.js AND app.js) ================= */
(function () {
  if (window.__pwEye2) return;
  window.__pwEye2 = true;

  var EYE = '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>' +
    '<circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF = '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a18.5 18.5 0 0 1 5.06-5.94"/>' +
    '<path d="M9.9 4.24A9.1 9.1 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>' +
    '<path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  var css = document.createElement('style');
  css.textContent =
    '.pw-wrap{position:relative;display:block;width:100%;}' +
    '.pw-wrap>input{padding-right:46px !important;}' +
    '.pw-eye{position:absolute;top:50%;right:8px;transform:translateY(-50%);width:34px;height:34px;padding:0;margin:0;border:0;' +
    'border-radius:9px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;background:transparent;' +
    'color:var(--primary,#6366f1);transition:background .2s,color .2s;}' +
    '.pw-eye:hover{background:rgba(99,102,241,.14);}' +
    '.pw-eye.off{color:var(--muted,#6b7280);}' +
    '.pw-eye:focus-visible{outline:2px solid var(--primary,#6366f1);outline-offset:1px;}';
  document.head.appendChild(css);

  function paint(btn, shown) {
    btn.innerHTML = shown ? EYE : EYE_OFF;          // dikh raha hai = khuli aankh, chhupa hai = kati hui aankh
    btn.classList.toggle('off', !shown);
    btn.title = shown ? 'Password chhupayein' : 'Password dekhein';
    btn.setAttribute('aria-label', btn.title);
  }

  function attach(input) {
    if (input.dataset.pw2 === '1') return;
    input.dataset.pw2 = '1';

    var wrap = input.parentNode;
    if (!wrap || !wrap.classList || !wrap.classList.contains('pw-wrap')) {
      var hadFocus = document.activeElement === input;
      wrap = document.createElement('span');
      wrap.className = 'pw-wrap';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      if (hadFocus) input.focus();
    }
    input.dataset.pwfix = '1';                      // purana code dobara button na lagaye

    // purana (ulta kaam karne wala) button hata do
    var olds = wrap.querySelectorAll('.pw-eye');
    for (var i = 0; i < olds.length; i++) olds[i].remove();

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pw-eye';
    btn.onmousedown = function (e) { e.preventDefault(); };   // input se focus na hate

    // shuru mein password SAAF dikhega
    input.type = 'text';
    paint(btn, true);

    btn.onclick = function () {
      var shown = input.type === 'text';
      input.type = shown ? 'password' : 'text';
      paint(btn, !shown);
      input.focus();
      try { var n = input.value.length; input.setSelectionRange(n, n); } catch (e) {}
    };
    wrap.appendChild(btn);
  }

  function scan() {
    var ins = document.querySelectorAll('input[type="password"], input[data-pwfix="1"]');
    for (var i = 0; i < ins.length; i++) attach(ins[i]);
  }

  function start() {
    var timer = null;
    new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () { timer = null; scan(); }, 30);
    }).observe(document.body, { childList: true, subtree: true });
    scan();
    setTimeout(scan, 200);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= FAVICON (paste at the very END of login.js AND app.js) ================= */
(function () {
  if (window.__favicon) return;
  window.__favicon = true;

  function draw(size) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var x = c.getContext('2d');

    var g = x.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, '#6366f1');
    g.addColorStop(1, '#8b5cf6');

    var r = size * 0.24;
    x.beginPath();
    x.moveTo(r, 0);
    x.arcTo(size, 0, size, size, r);
    x.arcTo(size, size, 0, size, r);
    x.arcTo(0, size, 0, 0, r);
    x.arcTo(0, 0, size, 0, r);
    x.closePath();
    x.fillStyle = g;
    x.fill();

    x.strokeStyle = '#ffffff';
    x.lineWidth = size * 0.13;
    x.lineCap = 'round';
    x.lineJoin = 'round';
    x.beginPath();
    x.moveTo(size * 0.26, size * 0.53);
    x.lineTo(size * 0.43, size * 0.70);
    x.lineTo(size * 0.75, size * 0.33);
    x.stroke();

    return c.toDataURL('image/png');
  }

  function setLink(rel, href, sizes) {
    var l = document.createElement('link');
    l.rel = rel;
    l.type = 'image/png';
    if (sizes) l.sizes = sizes;
    l.href = href;
    document.head.appendChild(l);
  }

  function apply() {
    try {
      var old = document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="shortcut icon"]');
      for (var i = 0; i < old.length; i++) old[i].remove();

      setLink('icon', draw(64), '64x64');
      setLink('apple-touch-icon', draw(180), '180x180');

      if (!document.querySelector('meta[name="theme-color"]')) {
        var m = document.createElement('meta');
        m.name = 'theme-color';
        m.content = '#6366f1';
        document.head.appendChild(m);
      }
    } catch (e) {}
  }

  if (document.head) apply(); else document.addEventListener('DOMContentLoaded', apply);
})();

/* ================= SCHOOL LOGO FAVICON + NAME (paste at the very END of login.js AND app.js) ================= */
(function () {
  if (window.__favLogo) return;
  window.__favLogo = true;

  var SCHOOL = 'N.S High School';
  var LOGO = '/logo.png';          // agar logo jpg hai to '/logo.jpg' likhein

  /* browser tab ka title */
  try {
    if (document.title.indexOf(SCHOOL) === -1) {
      var base = document.title && document.title.trim() ? document.title.trim() : 'Class 10 Attendance';
      document.title = SCHOOL + ' | ' + base;
    }
  } catch (e) {}

  function canvas(size) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    return c;
  }

  /* logo na mile to "NS" wala icon */
  function fallback(size) {
    var c = canvas(size), x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, '#6366f1');
    g.addColorStop(1, '#8b5cf6');
    var r = size * 0.24;
    x.beginPath();
    x.moveTo(r, 0);
    x.arcTo(size, 0, size, size, r);
    x.arcTo(size, size, 0, size, r);
    x.arcTo(0, size, 0, 0, r);
    x.arcTo(0, 0, size, 0, r);
    x.closePath();
    x.fillStyle = g;
    x.fill();
    x.fillStyle = '#fff';
    x.font = '800 ' + Math.round(size * 0.46) + 'px Poppins, Arial, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText('NS', size / 2, size / 2 + size * 0.03);
    return c.toDataURL('image/png');
  }

  /* logo ko square canvas mein poora (kate baghair) bithao */
  function fromLogo(img, size) {
    var c = canvas(size), x = c.getContext('2d');
    var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    var k = Math.min(size / w, size / h);
    var dw = w * k, dh = h * k;
    x.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
    return c.toDataURL('image/png');
  }

  function put(rel, href, sizes) {
    var l = document.createElement('link');
    l.rel = rel;
    l.type = 'image/png';
    if (sizes) l.sizes = sizes;
    l.href = href;
    document.head.appendChild(l);
  }

  function apply(u64, u180) {
    var old = document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="shortcut icon"]');
    for (var i = 0; i < old.length; i++) old[i].remove();
    put('icon', u64, '64x64');
    put('apple-touch-icon', u180, '180x180');
    if (!document.querySelector('meta[name="theme-color"]')) {
      var m = document.createElement('meta');
      m.name = 'theme-color';
      m.content = '#6366f1';
      document.head.appendChild(m);
    }
  }

  function run() {
    try {
      var img = new Image();
      img.onload = function () {
        try { apply(fromLogo(img, 64), fromLogo(img, 180)); }
        catch (e) { apply(fallback(64), fallback(180)); }
      };
      img.onerror = function () { apply(fallback(64), fallback(180)); };
      img.src = LOGO + '?v=1';
    } catch (e) {}
  }

  if (document.head) run(); else document.addEventListener('DOMContentLoaded', run);
})();