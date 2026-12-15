/* ================= Basics ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const token = localStorage.getItem('token');
let me = null;
try { me = JSON.parse(localStorage.getItem('user')); } catch (e) {}
if (!token || !me) location.href = '/';
const isTeacher = !!me && me.role === 'teacher';

function logout() { localStorage.clear(); location.href = '/'; }

async function api(path, method = 'GET', body) {
  const r = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: body ? JSON.stringify(body) : undefined
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { logout(); throw new Error('Session khatam'); }
  if (!r.ok) throw new Error(d.error || 'Kuch masla ho gaya');
  return d;
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const toStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => toStr(new Date());
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const pretty = s => parse(s).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shift = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return toStr(d); };
const ST = { P: 'Present', A: 'Absent', L: 'Leave', U: 'Mark nahi' };

/* 12-hour time, jaise: 4 Dec, 5:16 PM */
function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const mon = d.toLocaleString('en-GB', { month: 'short' });
  let h = d.getHours();
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${d.getDate()} ${mon}, ${h}:${pad(d.getMinutes())} ${ap}`;
}

function toast(msg, err) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

function modal(title, body, onSubmit, okText = 'Save') {
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<form class="modal-box card">
      <h3>${title}</h3>${body}
      <div class="err"></div>
      <div class="modal-actions">
        <button type="button" class="btn ghost" data-close>Cancel</button>
        <button class="btn primary">${okText}</button>
      </div></form>`;
  document.body.appendChild(m);
  const close = () => m.remove();
  m.onclick = e => { if (e.target === m || e.target.dataset.close !== undefined) close(); };
  const f = $('form', m);
  const first = $('input', m); if (first) first.focus();
  f.onsubmit = async e => {
    e.preventDefault();
    try { await onSubmit(f); close(); }
    catch (ex) { $('.err', m).textContent = '❌ ' + ex.message; }
  };
}

/* ================= Navigation ================= */
const PAGES = [
  { id: 'dashboard', icon: '📊', label: 'Dashboard' },
  { id: 'students', icon: '👥', label: 'Students' },
  { id: 'attendance', icon: '✅', label: 'Attendance', teacher: true },
  { id: 'report', icon: '📅', label: 'Report' },
  { id: 'mams', icon: '👩‍💼', label: 'Mam / Staff', teacher: true }
];
const RENDER = { dashboard: pageDashboard, students: pageStudents, attendance: pageAttendance, report: pageReport, mams: pageMams };
let timer = null;

$('#meName').textContent = me.name;
$('#meAv').textContent = me.name.charAt(0).toUpperCase();
$('#meRole').textContent = isTeacher ? 'Class Teacher' : 'Mam (sirf dekhne ke liye)';

$('#nav').innerHTML = PAGES.filter(p => !p.teacher || isTeacher).map(p =>
  `<button class="nav-btn" data-page="${p.id}"><span>${p.icon}</span><em>${p.label}</em></button>`).join('');
$('#nav').onclick = e => { const b = e.target.closest('[data-page]'); if (b) go(b.dataset.page); };

function go(id) {
  clearInterval(timer);
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.page === id));
  location.hash = id;
  $('#view').innerHTML = '<div class="loader">Load ho raha hai...</div>';
  RENDER[id]().catch(e => toast(e.message, true));
}

$('#outBtn').onclick = $('#outBtn2').onclick = logout;
$('#pwBtn').onclick = $('#pwBtn2').onclick = () => modal('🔑 Password badlein', `
  <div class="field"><label>Purana password</label><input name="old" type="password" required></div>
  <div class="field"><label>Naya password</label><input name="pass" type="password" minlength="6" required></div>
  <div class="field"><label>Naya password dobara</label><input name="pass2" type="password" minlength="6" required></div>`,
  async f => {
    if (f.pass.value !== f.pass2.value) throw new Error('Dono naye passwords same nahi hain');
    await api('/password', 'POST', { old: f.old.value, pass: f.pass.value });
    toast('✅ Password badal gaya, dobara login karein');
    setTimeout(logout, 1500);
  });

/* ================= DASHBOARD ================= */
let dashDate = todayStr(), dashFilter = 'all', dashQ = '', dashData = null;

async function pageDashboard() {
  $('#view').innerHTML = `
    <div class="page-head">
      <div>
        <h1>Assalam o Alaikum, ${esc(me.name)} 👋</h1>
        <p class="muted">Class 10 ki rozana attendance ek nazar mein</p>
      </div>
      <div class="datebar">
        <button class="icon-btn" id="dPrev">◀</button>
        <input type="date" id="dDate" max="${todayStr()}" value="${dashDate}">
        <button class="icon-btn" id="dNext">▶</button>
        <button class="btn ghost sm" id="dToday">Aaj</button>
      </div>
    </div>
    <div id="dashBody"><div class="loader">Load ho raha hai...</div></div>`;

  const setDate = d => { if (!d || d > todayStr()) return; dashDate = d; $('#dDate').value = d; loadDash(); };
  $('#dPrev').onclick = () => setDate(shift(dashDate, -1));
  $('#dNext').onclick = () => setDate(shift(dashDate, 1));
  $('#dToday').onclick = () => setDate(todayStr());
  $('#dDate').onchange = e => setDate(e.target.value);

  await loadDash();
  timer = setInterval(() => { if (dashDate === todayStr()) loadDash(true); }, 60000);
}

async function loadDash(silent) {
  try {
    dashData = await api('/dashboard?date=' + dashDate);
    if ($('#dashBody')) renderDash();
  } catch (e) { if (!silent) toast(e.message, true); }
}

const stuRow = s => `<div class="stu s${s.status || 'U'}">
  <span class="roll">${s.roll}</span><span class="nm">${esc(s.name)}</span><span class="tag">${ST[s.status || 'U']}</span></div>`;

function dashList() {
  let l = dashData.list;
  if (dashFilter !== 'all') l = l.filter(s => (s.status || 'U') === dashFilter);
  if (dashQ) {
    const q = dashQ.toLowerCase();
    l = l.filter(s => s.name.toLowerCase().includes(q) || String(s.roll) === q);
  }
  return l.length ? l.map(stuRow).join('') : '<div class="empty">Koi bachha nahi mila</div>';
}

function renderDash() {
  const d = dashData, c = d.counts;
  const body = $('#dashBody');

  if (d.total === 0) {
    body.innerHTML = `<div class="card onboard">
      <div class="ob-ico">🚀</div>
      <h2>Shuru karte hain!</h2>
      ${isTeacher ? `
        <ol>
          <li><b>Students</b> page par bachon ke naam add karein</li>
          <li><b>Mam / Staff</b> page par school ki mam ka login banayein</li>
          <li>Roz <b>Attendance</b> page par hazri lagayein</li>
        </ol>
        <button class="btn primary" data-go="students">👥 Students add karein</button>`
      : '<p class="muted">Abhi class teacher ne koi student add nahi kiya.</p>'}
    </div>`;
    const g = $('[data-go]', body); if (g) g.onclick = () => go('students');
    return;
  }

  const pct = d.taken ? Math.round(c.P * 100 / d.total) : 0;
  const at = fmtTime(d.at);
  const banner = d.taken
    ? `<div class="banner ok">✅ Attendance li ja chuki hai &nbsp;•&nbsp; ${esc(d.by)} &nbsp;•&nbsp; ${at}</div>`
    : `<div class="banner wait">⏳ ${pretty(d.date)} ki attendance abhi nahi li gayi.
        ${isTeacher ? '<button class="btn primary sm" id="goAtt">✅ Attendance lagayen</button>' : ''}</div>`;

  const maxBar = d.total || 1;
  const trend = d.trend.length ? `<div class="trend">${d.trend.map(t => `
      <div class="tcol ${t.date === d.date ? 'sel' : ''}" data-date="${t.date}" title="Present ${t.p} • Absent ${t.a} • Leave ${t.l}">
        <div class="tbar">
          <i class="tp" style="height:${t.p / maxBar * 100}%"></i>
          <i class="tl" style="height:${t.l / maxBar * 100}%"></i>
          <i class="ta" style="height:${t.a / maxBar * 100}%"></i>
        </div>
        <small>${t.date.slice(8)}/${t.date.slice(5, 7)}</small>
        <b>${t.a}</b>
      </div>`).join('')}</div>
      <div class="legend"><span><i class="dot g"></i>Present</span><span><i class="dot a"></i>Leave</span><span><i class="dot r"></i>Absent</span><span class="muted">(neeche number = absent)</span></div>`
    : '<div class="empty">Abhi koi attendance nahi lagi</div>';

  const low = d.low.length ? d.low.map(s => `
      <div class="low-item"><div><b>${esc(s.name)}</b><small>Roll ${s.roll}</small></div>
      <span class="badge A">${s.percent}%</span></div>`).join('')
    : '<div class="empty">🎉 Sab bachay theek hain!</div>';

  const F = [['all', 'Sab', d.total], ['P', 'Present', c.P], ['A', 'Absent', c.A], ['L', 'Leave', c.L], ['U', 'Baqi', c.U]];

  body.innerHTML = `
    ${banner}
    <div class="cards">
      <div class="stat"><div class="ico">👥</div><div class="num">${d.total}</div><div class="lbl">Total Students</div></div>
      <div class="stat sP"><div class="ico">✅</div><div class="num">${c.P}</div><div class="lbl">Present</div></div>
      <div class="stat sA"><div class="ico">❌</div><div class="num">${c.A}</div><div class="lbl">Absent</div></div>
      <div class="stat sL"><div class="ico">📝</div><div class="num">${c.L}</div><div class="lbl">Leave</div></div>
      <div class="stat ringcard">
        <div class="ring" style="--p:${pct}"><span>${pct}%</span></div>
        <div class="lbl">Hazri</div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h3>🧑‍🎓 ${d.date === todayStr() ? 'Aaj' : 'Is din'} kaun aaya, kaun nahi</h3>
        <input class="search" id="dQ" placeholder="🔍 Naam ya roll no..." value="${esc(dashQ)}">
      </div>
      <div class="filters">${F.map(([k, l, n]) =>
        `<button class="chip ${dashFilter === k ? 'on' : ''} c${k}" data-f="${k}">${l} <b>${n}</b></button>`).join('')}</div>
      <div class="stu-grid" id="dList">${dashList()}</div>
    </div>

    <div class="grid2">
      <div class="card"><h3>📈 Pichle din (bar par click karein)</h3>${trend}</div>
      <div class="card"><h3>⚠️ Kam attendance (75% se neeche)</h3>${low}</div>
    </div>`;

  const ga = $('#goAtt'); if (ga) ga.onclick = () => { attDate = dashDate; go('attendance'); };
  $('#dQ').oninput = e => { dashQ = e.target.value.trim(); $('#dList').innerHTML = dashList(); };
  $$('[data-f]', body).forEach(b => b.onclick = () => {
    dashFilter = b.dataset.f;
    $$('[data-f]', body).forEach(x => x.classList.toggle('on', x === b));
    $('#dList').innerHTML = dashList();
  });
  $$('.tcol', body).forEach(t => t.onclick = () => { dashDate = t.dataset.date; $('#dDate').value = dashDate; loadDash(); });
}

/* ================= STUDENTS ================= */
async function pageStudents() {
  const list = await api('/students');
  $('#view').innerHTML = `
    <div class="page-head"><div><h1>👥 Students</h1>
      <p class="muted">${isTeacher ? 'Pehle yahan bachon ke naam add karein, phir attendance lagayen.' : 'Class 10 ke bachon ki list'}</p></div>
      <div class="pill">Total: <b>${list.length}</b></div></div>

    ${isTeacher ? `
    <div class="grid2 eq">
      <form class="card" id="oneForm">
        <h3>➕ Ek student add karein</h3>
        <div class="row2">
          <div class="field"><label>Roll No (khali = auto)</label><input id="oRoll" type="number" min="1" max="999"></div>
          <div class="field"><label>Bachay ka naam</label><input id="oName" required maxlength="60"></div>
        </div>
        <button class="btn primary" type="submit">Add Karein</button>
      </form>
      <form class="card" id="bulkForm">
        <h3>📋 Poori list ek saath add karein</h3>
        <div class="field"><label>Har line mein ek naam (roll number khud lag jayenge)</label>
          <textarea id="bNames" rows="4" placeholder="Ali Khan&#10;Sara Ahmed&#10;Hamza Raza"></textarea></div>
        <button class="btn green" type="submit">Sab Add Karein</button>
      </form>
    </div>` : ''}

    <div class="card">
      <div class="card-head"><h3>Class 10 ki list</h3>
        <input class="search" id="sQ" placeholder="🔍 Naam ya roll no..."></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Roll</th><th>Naam</th><th>Present</th><th>Absent</th><th>Leave</th><th>Hazri %</th>${isTeacher ? '<th></th>' : ''}</tr></thead>
        <tbody id="sBody"></tbody></table></div>
    </div>`;

  const draw = () => {
    const q = $('#sQ').value.toLowerCase().trim();
    const l = list.filter(s => !q || s.name.toLowerCase().includes(q) || String(s.roll) === q);
    $('#sBody').innerHTML = l.length ? l.map(s => `
      <tr><td><b>${s.roll}</b></td><td>${esc(s.name)}</td>
        <td class="gtxt">${s.p}</td><td class="rtxt">${s.a}</td><td class="atxt">${s.l}</td>
        <td>${s.percent === null ? '<span class="muted">—</span>' : `<span class="badge ${s.percent >= 75 ? 'P' : 'A'}">${s.percent}%</span>`}</td>
        ${isTeacher ? `<td class="acts">
          <button class="btn ghost sm" data-edit="${s.id}">✏️</button>
          <button class="btn red sm" data-del="${s.id}">🗑</button></td>` : ''}
      </tr>`).join('') : `<tr><td colspan="7" class="empty">${list.length ? 'Koi nahi mila' : 'Abhi koi student add nahi hua'}</td></tr>`;
  };
  draw();
  $('#sQ').oninput = draw;

  if (!isTeacher) return;

  $('#oneForm').onsubmit = async e => {
    e.preventDefault();
    try {
      await api('/students', 'POST', { name: $('#oName').value, roll: $('#oRoll').value });
      toast('✅ Student add ho gaya'); pageStudents();
    } catch (ex) { toast(ex.message, true); }
  };
  $('#bulkForm').onsubmit = async e => {
    e.preventDefault();
    try {
      const r = await api('/students/bulk', 'POST', { names: $('#bNames').value });
      toast(`✅ ${r.added} students add hue` + (r.skipped ? ` (${r.skipped} pehle se the)` : '')); pageStudents();
    } catch (ex) { toast(ex.message, true); }
  };
  $('#sBody').onclick = async e => {
    const ed = e.target.closest('[data-edit]'), de = e.target.closest('[data-del]');
    if (ed) {
      const s = list.find(x => x.id == ed.dataset.edit);
      modal('✏️ Student edit karein', `
        <div class="field"><label>Roll No</label><input name="roll" type="number" min="1" max="999" value="${s.roll}" required></div>
        <div class="field"><label>Naam</label><input name="name" value="${esc(s.name)}" required maxlength="60"></div>`,
        async f => { await api('/students/' + s.id, 'PUT', { name: f.name.value, roll: f.roll.value }); toast('✅ Update ho gaya'); pageStudents(); });
    }
    if (de) {
      const s = list.find(x => x.id == de.dataset.del);
      if (!confirm(`${s.name} ko delete karna hai? Uski saari attendance bhi delete ho jayegi.`)) return;
      try { await api('/students/' + s.id, 'DELETE'); toast('Student delete ho gaya'); pageStudents(); }
      catch (ex) { toast(ex.message, true); }
    }
  };
}

/* ================= ATTENDANCE (teacher) ================= */
let attDate = todayStr(), attList = [], marks = {}, attQ = '';

async function pageAttendance() {
  $('#view').innerHTML = `
    <div class="page-head"><div><h1>✅ Attendance Lagayen</h1>
      <p class="muted" id="attInfo"></p></div>
      <div class="datebar">
        <button class="icon-btn" id="aPrev">◀</button>
        <input type="date" id="aDate" max="${todayStr()}" value="${attDate}">
        <button class="icon-btn" id="aNext">▶</button>
        <button class="btn ghost sm" id="aToday">Aaj</button>
      </div></div>

    <div class="toolbar">
      <input class="search grow" id="aQ" placeholder="🔍 Naam ya roll no...">
      <button class="btn green" id="allP">Sab Present</button>
      <button class="btn red" id="allA">Sab Absent</button>
      <button class="btn ghost" id="clr">Saaf karein</button>
    </div>
    <div class="counter" id="cnt"></div>
    <div id="attList"></div>
    <div class="savebar"><button class="btn primary big" id="saveBtn">💾 Attendance Save Karein</button></div>`;

  const setDate = d => { if (!d || d > todayStr()) return; attDate = d; $('#aDate').value = d; loadAtt(); };
  $('#aPrev').onclick = () => setDate(shift(attDate, -1));
  $('#aNext').onclick = () => setDate(shift(attDate, 1));
  $('#aToday').onclick = () => setDate(todayStr());
  $('#aDate').onchange = e => setDate(e.target.value);
  $('#aQ').oninput = e => { attQ = e.target.value.toLowerCase().trim(); renderAtt(); };

  const vis = () => attList.filter(s => !attQ || s.name.toLowerCase().includes(attQ) || String(s.roll) === attQ);
  $('#allP').onclick = () => { vis().forEach(s => marks[s.id] = 'P'); renderAtt(); };
  $('#allA').onclick = () => { vis().forEach(s => marks[s.id] = 'A'); renderAtt(); };
  $('#clr').onclick = () => { marks = {}; renderAtt(); };

  $('#attList').onclick = e => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    marks[b.dataset.id] = b.dataset.s;
    renderAtt();
  };

  $('#saveBtn').onclick = async () => {
    if (!Object.keys(marks).length) return toast('Pehle kisi ki attendance mark karein', true);
    const left = attList.filter(s => !marks[s.id]).length;
    if (left && !confirm(`${left} bachon ki attendance mark nahi hai. Phir bhi save karein?`)) return;
    try {
      const r = await api('/attendance', 'POST', { date: attDate, marks });
      toast(`✅ Attendance save ho gayi (${r.saved} students)`);
      loadAtt();
    } catch (ex) { toast(ex.message, true); }
  };

  await loadAtt();
}

async function loadAtt() {
  const d = await api('/attendance?date=' + attDate);
  attList = d.students;
  marks = {};
  attList.forEach(s => { if (s.status) marks[s.id] = s.status; });
  $('#attInfo').innerHTML = `📅 ${pretty(attDate)} &nbsp;•&nbsp; ` +
    (d.taken ? `✏️ Ye attendance ${esc(d.by)} ne li thi (${fmtTime(d.at)}), aap badal sakte hain` : 'Nayi attendance');
  renderAtt();
}

function renderAtt() {
  const q = attQ;
  const l = attList.filter(s => !q || s.name.toLowerCase().includes(q) || String(s.roll) === q);
  $('#attList').innerHTML = l.length ? l.map(s => `
    <div class="att-row ${marks[s.id] ? 'm' + marks[s.id] : ''}">
      <span class="roll">${s.roll}</span>
      <div class="info"><b>${esc(s.name)}</b></div>
      <div class="toggle">
        ${['P', 'A', 'L'].map(k => `<button class="tg t${k} ${marks[s.id] === k ? 'on' : ''}" data-id="${s.id}" data-s="${k}">${ST[k]}</button>`).join('')}
      </div>
    </div>`).join('')
    : `<div class="card empty">${attList.length ? 'Koi nahi mila' : 'Pehle "Students" page se bachon ke naam add karein.'}</div>`;
  const c = { P: 0, A: 0, L: 0 };
  attList.forEach(s => { if (marks[s.id]) c[marks[s.id]]++; });
  $('#cnt').innerHTML = `
    <span class="pill gtxt">Present: <b>${c.P}</b></span>
    <span class="pill rtxt">Absent: <b>${c.A}</b></span>
    <span class="pill atxt">Leave: <b>${c.L}</b></span>
    <span class="pill">Baqi: <b>${attList.length - c.P - c.A - c.L}</b></span>`;
}

/* ================= REPORT ================= */
let repMonth = todayStr().slice(0, 7), repData = null;

async function pageReport() {
  $('#view').innerHTML = `
    <div class="page-head"><div><h1>📅 Monthly Report</h1>
      <p class="muted">Mahine bhar ki attendance ka hisaab</p></div>
      <div class="datebar">
        <input type="month" id="rMonth" max="${todayStr().slice(0, 7)}" value="${repMonth}">
        <button class="btn primary sm" id="rPdf">📄 PDF Download</button>
        <button class="btn ghost sm" id="rCsv">⬇️ Excel (CSV)</button>
        <button class="btn ghost sm" id="rPrint">🖨 Print</button>
      </div></div>
    <div id="repBody"><div class="loader">Load ho raha hai...</div></div>`;

  $('#rMonth').onchange = e => { if (e.target.value) { repMonth = e.target.value; loadReport(); } };
  $('#rPrint').onclick = () => window.print();
  $('#rCsv').onclick = downloadCsv;
  $('#rPdf').onclick = downloadPdf;
  await loadReport();
}

async function loadReport() {
  repData = await api('/report?month=' + repMonth);
  const d = repData;
  const body = $('#repBody');
  if (!body) return;
  if (!d.rows.length) { body.innerHTML = '<div class="card empty">Abhi koi student nahi hai</div>'; return; }
  if (!d.dates.length) { body.innerHTML = '<div class="card empty">Is mahine mein abhi koi attendance nahi lagi</div>'; return; }

  const mname = parse(d.month + '-01').toLocaleString('en-GB', { month: 'long', year: 'numeric' });
  body.innerHTML = `<div class="card">
    <p class="muted" style="margin-bottom:6px"><b>${mname}</b>: is mahine attendance <b>${d.dates.length}</b> din lagi.</p>
    <p class="muted small" style="margin-bottom:14px">Upar wale number tareekh hain. Un ke neeche
      <span class="dcell P">P</span> Present &nbsp;<span class="dcell A">A</span> Absent &nbsp;<span class="dcell L">L</span> Leave</p>
    <div class="table-wrap"><table class="rep">
      <thead><tr><th>Roll</th><th>Naam</th>${d.dates.map(x => `<th class="dc" title="${pretty(x)}">${+x.slice(8)}</th>`).join('')}
        <th>Present</th><th>Absent</th><th>Leave</th><th>Hazri %</th></tr></thead>
      <tbody>${d.rows.map(r => `<tr><td><b>${r.roll}</b></td><td class="nm">${esc(r.name)}</td>
        ${d.dates.map(x => `<td class="dc"><span class="dcell ${r.days[x] || ''}">${r.days[x] || '·'}</span></td>`).join('')}
        <td class="gtxt">${r.p}</td><td class="rtxt">${r.a}</td><td class="atxt">${r.l}</td>
        <td>${r.percent === null ? '—' : `<span class="badge ${r.percent >= 75 ? 'P' : 'A'}">${r.percent}%</span>`}</td></tr>`).join('')}
      </tbody></table></div></div>`;
}

function downloadCsv() {
  const d = repData;
  if (!d || !d.dates.length) return toast('Is mahine ka koi data nahi', true);
  const q = v => '"' + String(v).replace(/"/g, '""') + '"';
  const rows = [['Roll', 'Name', ...d.dates, 'Present', 'Absent', 'Leave', 'Percent']];
  d.rows.forEach(r => rows.push([r.roll, r.name, ...d.dates.map(x => r.days[x] || ''), r.p, r.a, r.l, r.percent === null ? '' : r.percent + '%']));
  const csv = '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `attendance-${d.month}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- PDF download ---------- */
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('PDF library load nahi hui, internet check karein'));
    document.head.appendChild(s);
  });
}

async function ensurePdfLibs() {
  if (!(window.jspdf && window.jspdf.jsPDF)) {
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  }
  const probe = new window.jspdf.jsPDF();
  if (typeof probe.autoTable !== 'function') {
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  }
}

async function downloadPdf() {
  const d = repData;
  if (!d || !d.rows.length || !d.dates.length) return toast('Is mahine ka koi data nahi', true);

  const btn = $('#rPdf');
  const oldText = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳ PDF ban rahi hai...';

  try {
    await ensurePdfLibs();

    const { jsPDF } = window.jspdf;
    const nDates = d.dates.length;
    const compact = nDates > 9;
    const doc = new jsPDF({ orientation: compact ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
    const W = doc.internal.pageSize.getWidth();
    const H = doc.internal.pageSize.getHeight();
    const mname = parse(d.month + '-01').toLocaleString('en-GB', { month: 'long', year: 'numeric' });

    // Class summary
    let tp = 0, ta = 0, tl = 0;
    d.rows.forEach(r => { tp += r.p; ta += r.a; tl += r.l; });
    const marked = tp + ta + tl;
    const avg = marked ? Math.round(tp * 100 / marked) : 0;

    // Header
    doc.setFillColor(99, 102, 241);
    doc.rect(0, 0, W, 70, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text('Class 10 - Monthly Attendance Report', 36, 34);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12);
    doc.text(mname, 36, 54);

    doc.setTextColor(30, 27, 75);
    doc.setFontSize(10.5);
    doc.text(`Total Students: ${d.rows.length}     Attendance taken on: ${nDates} day(s)     Class average: ${avg}%`, 36, 92);
    doc.setFontSize(9);
    doc.setTextColor(100, 100, 100);
    doc.text('P = Present     A = Absent     L = Leave     - = not marked     Hazri % below 75 is shown in red', 36, 106);

    // Table
    const dateStart = 2, dateEnd = 2 + nDates - 1;
    const pctCol = dateEnd + 4;
    const head = [['Roll', 'Name', ...d.dates.map(x => String(+x.slice(8))), 'Present', 'Absent', 'Leave', 'Hazri %']];
    const body = d.rows.map(r => [
      r.roll, r.name,
      ...d.dates.map(x => r.days[x] || '-'),
      r.p, r.a, r.l,
      r.percent === null ? '-' : r.percent + '%'
    ]);

    const colStyles = { 0: { halign: 'center', cellWidth: 32 }, 1: { halign: 'left', cellWidth: compact ? 110 : 140 } };
    for (let i = dateStart; i <= dateEnd; i++) colStyles[i] = { halign: 'center', cellWidth: compact ? 17 : 24, cellPadding: 2 };
    for (let i = dateEnd + 1; i <= pctCol; i++) colStyles[i] = { halign: 'center' };

    doc.autoTable({
      head, body,
      startY: 116,
      margin: { left: 36, right: 36, bottom: 40 },
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: compact ? 8 : 9.5, cellPadding: 4, lineColor: [226, 228, 245], lineWidth: 0.5, textColor: [30, 27, 75], valign: 'middle' },
      headStyles: { fillColor: [79, 70, 229], textColor: 255, halign: 'center', fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 249, 255] },
      columnStyles: colStyles,
      didParseCell(h) {
        if (h.section !== 'body') return;
        const c = h.column.index, t = String(h.cell.raw);
        if (c >= dateStart && c <= dateEnd) {
          if (t === 'P') { h.cell.styles.fillColor = [220, 252, 231]; h.cell.styles.textColor = [22, 163, 74]; h.cell.styles.fontStyle = 'bold'; }
          else if (t === 'A') { h.cell.styles.fillColor = [254, 226, 226]; h.cell.styles.textColor = [239, 68, 68]; h.cell.styles.fontStyle = 'bold'; }
          else if (t === 'L') { h.cell.styles.fillColor = [254, 243, 199]; h.cell.styles.textColor = [217, 119, 6]; h.cell.styles.fontStyle = 'bold'; }
          else h.cell.styles.textColor = [160, 160, 160];
        }
        if (c === dateEnd + 1) h.cell.styles.textColor = [22, 163, 74];
        if (c === dateEnd + 2) h.cell.styles.textColor = [239, 68, 68];
        if (c === dateEnd + 3) h.cell.styles.textColor = [217, 119, 6];
        if (c === pctCol && t !== '-') {
          h.cell.styles.fontStyle = 'bold';
          h.cell.styles.textColor = parseInt(t) >= 75 ? [22, 163, 74] : [239, 68, 68];
        }
      },
      didDrawPage(h) {
        doc.setFontSize(8.5);
        doc.setTextColor(130, 130, 130);
        doc.text('Generated: ' + fmtTime(new Date().toISOString()), 36, H - 18);
        doc.text('Page ' + h.pageNumber, W - 36, H - 18, { align: 'right' });
      }
    });

    doc.save(`attendance-report-${d.month}.pdf`);
    toast('✅ PDF download ho gayi');
  } catch (e) {
    toast(e.message || 'PDF nahi ban saki', true);
  } finally {
    btn.disabled = false;
    btn.textContent = oldText;
  }
}

/* ================= MAM / STAFF (teacher) ================= */
async function pageMams() {
  const list = await api('/mams');
  $('#view').innerHTML = `
    <div class="page-head"><div><h1>👩‍💼 Mam / Staff</h1>
      <p class="muted">Yahan jin ka login banayenge wo roz dashboard par dekh sakti hain ke bachay aa rahe hain ya nahi (attendance badal nahi sakti).</p></div></div>

    <form class="card" id="mForm">
      <h3>➕ Nayi Mam add karein</h3>
      <div class="add-grid">
        <div class="field"><label>Naam</label><input id="mName" required maxlength="60" placeholder="e.g. Mam Fatima"></div>
        <div class="field"><label>Username</label><input id="mUser" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_.]+" title="Sirf letters, numbers, _ aur ."></div>
        <div class="field"><label>Password</label><input id="mPass" type="text" required minlength="6"></div>
        <button class="btn primary" type="submit">Add Karein</button>
      </div>
      <p class="muted small">Username aur password Mam ko bata dein. Wo Login page se login karengi.</p>
    </form>

    <div class="card">
      <h3>Staff list</h3>
      ${list.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Naam</th><th>Username</th><th></th></tr></thead>
        <tbody>${list.map(m => `<tr><td><b>${esc(m.name)}</b></td><td>${esc(m.username)}</td>
          <td class="acts"><button class="btn ghost sm" data-pw="${m.id}">🔑 Naya password</button>
          <button class="btn red sm" data-del="${m.id}">🗑</button></td></tr>`).join('')}</tbody></table></div>`
        : '<div class="empty">Abhi koi Mam add nahi hui</div>'}
    </div>`;

  $('#mForm').onsubmit = async e => {
    e.preventDefault();
    try {
      await api('/mams', 'POST', { name: $('#mName').value, username: $('#mUser').value, password: $('#mPass').value });
      toast('✅ Mam add ho gayi'); pageMams();
    } catch (ex) { toast(ex.message, true); }
  };
  $('#view').onclick = async e => {
    const pw = e.target.closest('[data-pw]'), de = e.target.closest('[data-del]');
    if (pw) {
      const m = list.find(x => x.id == pw.dataset.pw);
      modal(`🔑 ${esc(m.name)} ka naya password`, `<div class="field"><label>Naya password</label><input name="p" minlength="6" required></div>`,
        async f => { await api(`/mams/${m.id}/password`, 'PUT', { password: f.p.value }); toast('✅ Password badal gaya'); });
    }
    if (de) {
      const m = list.find(x => x.id == de.dataset.del);
      if (!confirm(`${m.name} ka account delete karna hai?`)) return;
      try { await api('/mams/' + m.id, 'DELETE'); toast('Account delete ho gaya'); pageMams(); }
      catch (ex) { toast(ex.message, true); }
    }
  };
}

/* ================= Start ================= */
const startPage = (location.hash || '').slice(1);
go(RENDER[startPage] && (isTeacher || !PAGES.find(p => p.id === startPage).teacher) ? startPage : 'dashboard');

/* ================= REPORT DATE FIX (paste at the very END of app.js) ================= */
(function () {
  var MN = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  var JSPDF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
  var AUTO_URL  = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js';

  function getMonth() {
    var i = document.querySelector('input[type="month"]');
    var v = i && i.value;
    if (!/^\d{4}-\d{2}$/.test(v || '')) {
      var d = new Date();
      v = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    }
    var p = v.split('-');
    return { y: +p[0], m: +p[1] };
  }

  function findTable() {
    var ts = document.querySelectorAll('table');
    for (var i = 0; i < ts.length; i++) {
      for (var r = 0; r < ts[i].rows.length && r < 3; r++) {
        if (/hazri/i.test(ts[i].rows[r].textContent) && !ts[i].rows[r].classList.contains('rp-group')) return ts[i];
      }
    }
    return null;
  }

  function headerRow(t) {
    for (var r = 0; r < t.rows.length; r++) {
      var row = t.rows[r];
      if (!row.classList.contains('rp-group') && /hazri/i.test(row.textContent)) return row;
    }
    return null;
  }

  function stName(txt) {
    var x = (txt || '').trim().toUpperCase();
    if (x.charAt(0) === 'P') return 'Present';
    if (x.charAt(0) === 'A') return 'Absent';
    if (x.charAt(0) === 'L') return 'Leave';
    return 'No record';
  }
  function stLetter(txt) {
    var s = stName(txt);
    return s === 'Present' ? 'P' : s === 'Absent' ? 'A' : s === 'Leave' ? 'L' : '-';
  }

  /* ---------- Screen par table ko saaf banana ---------- */
  function enhance() {
    var t = findTable();
    if (!t || t.dataset.fixed === '1') return;
    var hdr = headerRow(t);
    if (!hdr) return;
    var cells = [].slice.call(hdr.cells);
    var idx = [];
    cells.forEach(function (c, i) { if (/^\d{1,2}$/.test(c.textContent.trim())) idx.push(i); });
    if (!idx.length) return;

    var mo = getMonth();
    var mname = MN[mo.m - 1];

    idx.forEach(function (i) {
      var c = cells[i];
      var d = parseInt(c.textContent.trim(), 10);
      var wd = new Date(mo.y, mo.m - 1, d).toLocaleDateString('en-US', { weekday: 'short' });
      c.dataset.day = d;
      c.dataset.wd = wd;
      c.title = d + ' ' + mname + ' ' + mo.y + ' (' + wd + ')';
      c.innerHTML = '<div style="font-size:15px;font-weight:700;line-height:1.1">' + d + '</div>' +
                    '<div style="font-size:10px;font-weight:500;opacity:.85">' + wd + '</div>';
    });

    // upar ek group row: "TAREEKH"
    var first = idx[0], last = idx[idx.length - 1];
    var before = first, after = cells.length - 1 - last;
    var tr = document.createElement('tr');
    tr.className = 'rp-group';
    var th = function (txt, span, bg) {
      var e = document.createElement('th');
      e.colSpan = span;
      e.textContent = txt;
      e.style.cssText = 'text-align:center;padding:6px 8px;font-size:12px;letter-spacing:.5px;color:#fff;background:' + bg;
      return e;
    };
    if (before > 0) tr.appendChild(th('', before, '#64748b'));
    tr.appendChild(th('📅 TAREEKH (Date) — ' + mname + ' ' + mo.y, idx.length, '#4f46e5'));
    if (after > 0) tr.appendChild(th('📊 Month Total', after, '#0f766e'));
    hdr.parentNode.insertBefore(tr, hdr);

    // har box par hover/tap karne se naam + date + status
    for (var r = 0; r < t.rows.length; r++) {
      var row = t.rows[r];
      if (row === hdr || row.classList.contains('rp-group') || row.cells.length < cells.length) continue;
      if (row.parentNode.tagName === 'THEAD') continue;
      var name = '';
      for (var k = 0; k < first; k++) {
        var tx = row.cells[k].textContent.trim();
        if (tx && !/^\d+$/.test(tx)) { name = tx; break; }
      }
      idx.forEach(function (i) {
        var day = cells[i].dataset.day;
        row.cells[i].title = (name ? name + ' — ' : '') + day + ' ' + mname + ': ' + stName(row.cells[i].textContent);
      });
    }

    // samjhane wala box
    var old = document.querySelectorAll('.rp-help');
    for (var o = 0; o < old.length; o++) old[o].remove();
    var box = document.createElement('div');
    box.className = 'rp-help';
    box.style.cssText = 'background:#eef2ff;border:1px solid #c7d2fe;color:#1e1b4b;border-radius:12px;padding:12px 14px;margin:12px 0;font-size:13.5px;line-height:1.7';
    box.innerHTML =
      '<b>ℹ️ Report kaise parhein?</b><br>' +
      '• Upar <b>TAREEKH (Date)</b> wali row mein mahine ki dates hain. Jaise <b>4</b> ka matlab <b>4 ' + mname + '</b> (neeche din ka naam bhi likha hai, jaise Thu).<br>' +
      '• Us date ke neeche student ke samne: <b style="color:#16a34a">P = Present</b>, <b style="color:#dc2626">A = Absent</b>, <b style="color:#d97706">L = Leave</b>.<br>' +
      '• Aakhir ke columns mein poore mahine ka total (Present / Absent / Leave) aur Hazri % hai.<br>' +
      '• Kisi box par mouse rakhein (ya touch karein) to <b>student ka naam, date aur status</b> dikh jayega.';
    t.parentNode.insertBefore(box, t);

    t.dataset.fixed = '1';
  }

  /* ---------- PDF ---------- */
  function loadJs(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src; s.onload = res;
      s.onerror = function () { rej(new Error('load fail')); };
      document.head.appendChild(s);
    });
  }
  async function libs() {
    if (!(window.jspdf && window.jspdf.jsPDF)) await loadJs(JSPDF_URL);
    if (!window.jspdf.jsPDF.API.autoTable) await loadJs(AUTO_URL);
  }

  function buildPdf(t) {
    var hdr = headerRow(t);
    var cells = [].slice.call(hdr.cells);
    var idx = [];
    cells.forEach(function (c, i) { if (c.dataset.day) idx.push(i); });
    var first = idx[0], last = idx[idx.length - 1];
    var mo = getMonth();
    var mname = MN[mo.m - 1];
    var clean = function (s) { var x = (s || '').replace(/[^\x20-\x7E]/g, '').trim(); return x || (s || '').trim(); };

    var head1 = [], head2 = [];
    cells.forEach(function (c, i) {
      if (idx.indexOf(i) === -1) {
        head1.push({ content: clean(c.textContent), rowSpan: 2, styles: { valign: 'middle', halign: 'center' } });
      } else if (i === first) {
        head1.push({ content: 'DATE OF MONTH (Tareekh) - ' + mname + ' ' + mo.y, colSpan: idx.length, styles: { halign: 'center', fillColor: [79, 70, 229] } });
      }
    });
    idx.forEach(function (i) {
      head2.push({ content: cells[i].dataset.day + '\n' + cells[i].dataset.wd, styles: { halign: 'center' } });
    });

    var body = [];
    for (var r = 0; r < t.rows.length; r++) {
      var row = t.rows[r];
      if (row === hdr || row.classList.contains('rp-group') || row.cells.length < cells.length) continue;
      if (row.parentNode.tagName === 'THEAD') continue;
      var line = [];
      for (var c = 0; c < cells.length; c++) {
        var tx = row.cells[c].textContent;
        line.push(idx.indexOf(c) !== -1 ? stLetter(tx) : clean(tx));
      }
      body.push(line);
    }

    var J = window.jspdf.jsPDF;
    var doc = new J({ orientation: idx.length > 9 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
    var W = doc.internal.pageSize.getWidth();

    doc.setFontSize(18); doc.setTextColor(30, 27, 75);
    doc.text('Class 10 - Attendance Report', 40, 42);
    doc.setFontSize(11); doc.setTextColor(80);
    doc.text('Month: ' + mname + ' ' + mo.y + '   |   Students: ' + body.length + '   |   Days: ' + idx.length, 40, 60);

    doc.autoTable({
      head: [head1, head2],
      body: body,
      startY: 74,
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 4, halign: 'center', lineColor: [200, 200, 210], lineWidth: 0.4 },
      headStyles: { fillColor: [100, 116, 139], textColor: 255, fontStyle: 'bold' },
      columnStyles: (function () { var o = {}; cells.forEach(function (c, i) { if (idx.indexOf(i) === -1 && /name/i.test(c.textContent)) o[i] = { halign: 'left' }; }); return o; })(),
      didParseCell: function (d) {
        if (d.section !== 'body') return;
        var ci = d.column.index, v = String(d.cell.raw);
        if (idx.indexOf(ci) !== -1) {
          if (v === 'P') { d.cell.styles.fillColor = [220, 252, 231]; d.cell.styles.textColor = [22, 101, 52]; d.cell.styles.fontStyle = 'bold'; }
          else if (v === 'A') { d.cell.styles.fillColor = [254, 226, 226]; d.cell.styles.textColor = [153, 27, 27]; d.cell.styles.fontStyle = 'bold'; }
          else if (v === 'L') { d.cell.styles.fillColor = [254, 243, 199]; d.cell.styles.textColor = [146, 64, 14]; d.cell.styles.fontStyle = 'bold'; }
        }
        if (ci === cells.length - 1) {
          var n = parseFloat(v);
          if (!isNaN(n) && n < 75) { d.cell.styles.textColor = [185, 28, 28]; d.cell.styles.fontStyle = 'bold'; }
        }
      }
    });

    var y = (doc.lastAutoTable ? doc.lastAutoTable.finalY : 100) + 20;
    var H = doc.internal.pageSize.getHeight();
    if (y > H - 80) { doc.addPage(); y = 50; }
    doc.setFontSize(9.5); doc.setTextColor(60);
    doc.text('How to read: the top row shows the DATE of the month (e.g. 4 = 4 ' + mname + ').', 40, y);
    doc.text('Under each date:  P = Present,  A = Absent,  L = Leave.   Hazri % below 75 is shown in red.', 40, y + 14);

    var stamp = new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
    var pages = doc.internal.getNumberOfPages();
    for (var p = 1; p <= pages; p++) {
      doc.setPage(p);
      doc.setFontSize(8); doc.setTextColor(120);
      doc.text('Generated: ' + stamp, 40, H - 20);
      doc.text('Page ' + p + ' / ' + pages, W - 40, H - 20, { align: 'right' });
    }
    doc.save('attendance-report-' + mo.y + '-' + String(mo.m).padStart(2, '0') + '.pdf');
  }

  // PDF button ko hum sambhalte hain (purana handler skip ho jayega)
  document.addEventListener('click', async function (e) {
    var b = e.target.closest && e.target.closest('#rPdf');
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    var t = findTable();
    if (!t) { alert('Pehle report khulne dein, phir PDF dabayein.'); return; }
    enhance();
    var old = b.innerHTML;
    b.disabled = true;
    b.innerHTML = '⏳ PDF ban rahi hai...';
    try { await libs(); buildPdf(t); }
    catch (err) { console.error(err); alert('PDF nahi ban saki. Internet check karein aur dobara try karein.'); }
    b.disabled = false;
    b.innerHTML = old;
  }, true);

  // report jab bhi dikhe ya month badle, table khud theek ho jaye
  function start() {
    var timer;
    new MutationObserver(function () { clearTimeout(timer); timer = setTimeout(enhance, 80); })
      .observe(document.body, { childList: true, subtree: true });
    enhance();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= REPORT TOTALS FIX (paste at the very END of app.js) ================= */
(function () {
  function findTable() {
    var ts = document.querySelectorAll('table');
    for (var i = 0; i < ts.length; i++) {
      for (var r = 0; r < ts[i].rows.length && r < 3; r++) {
        var row = ts[i].rows[r];
        if (/hazri/i.test(row.textContent) && !row.classList.contains('rp-group')) return ts[i];
      }
    }
    return null;
  }

  function headerRow(t) {
    for (var r = 0; r < t.rows.length; r++) {
      var row = t.rows[r];
      if (!row.classList.contains('rp-group') && /hazri/i.test(row.textContent)) return row;
    }
    return null;
  }

  function fixTotals() {
    var t = findTable();
    if (!t || t.dataset.fixed2 === '1') return;
    var hdr = headerRow(t);
    if (!hdr) return;
    var cells = [].slice.call(hdr.cells);

    var cols = {};
    cells.forEach(function (c, i) {
      if (c.dataset && c.dataset.day) return;
      var tx = c.textContent.trim().toLowerCase();
      if (/^present/.test(tx)) cols[i] = { name: 'Present', color: '#16a34a', bg: '#dcfce7', label: '✅ Present' };
      else if (/^absent/.test(tx)) cols[i] = { name: 'Absent', color: '#dc2626', bg: '#fee2e2', label: '❌ Absent' };
      else if (/^leave/.test(tx)) cols[i] = { name: 'Leave', color: '#d97706', bg: '#fef3c7', label: '📝 Leave' };
    });
    var keys = Object.keys(cols);
    if (!keys.length) return;

    // header: Present (kitne din)
    keys.forEach(function (i) {
      var c = cells[i], m = cols[i];
      c.innerHTML = m.label + ' <span style="display:block;font-size:10px;font-weight:500;opacity:.85">(kitne din)</span>';
      c.title = 'Is mahine mein kitne din ' + m.name;
    });

    // har student ki row: 1  ->  1 din
    for (var r = 0; r < t.rows.length; r++) {
      var row = t.rows[r];
      if (row === hdr || row.classList.contains('rp-group')) continue;
      if (row.parentNode.tagName === 'THEAD') continue;
      if (row.cells.length < cells.length) continue;

      var name = '';
      for (var k = 0; k < row.cells.length; k++) {
        var tx = row.cells[k].textContent.trim();
        if (tx && !/^\d+(\s*din)?$/.test(tx) && !/^[PAL\-]$/i.test(tx) && !/%/.test(tx)) { name = tx; break; }
      }

      keys.forEach(function (i) {
        var cell = row.cells[i], m = cols[i];
        var txt = cell.textContent.trim();
        if (!/^\d+$/.test(txt)) return;
        var n = parseInt(txt, 10);
        cell.innerHTML = '<span style="display:inline-block;min-width:44px;padding:3px 8px;border-radius:999px;font-weight:700;' +
          'color:' + m.color + ';background:' + m.bg + '">' + n + ' din</span>';
        cell.title = (name ? name + ' — ' : '') + m.name + ': ' + n + ' din (is mahine mein)';
      });
    }

    // samjhane wale box mein ek line aur
    var help = document.querySelector('.rp-help');
    if (help && !help.querySelector('.rp-totals-note')) {
      var note = document.createElement('div');
      note.className = 'rp-totals-note';
      note.style.cssText = 'margin-top:6px';
      note.innerHTML = '• <b>Present / Absent / Leave</b> wale columns mein jo number hai (jaise <b>1 din</b>) wo is mahine ke <b>kul din</b> hain. Matlab student itne din present, absent ya leave par tha.';
      help.appendChild(note);
    }

    t.dataset.fixed2 = '1';
  }

  function start() {
    var timer;
    new MutationObserver(function () {
      clearTimeout(timer);
      timer = setTimeout(fixTotals, 250);
    }).observe(document.body, { childList: true, subtree: true });
    setTimeout(fixTotals, 300);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= REPORT HAZRI % FIX (paste at the very END of app.js) ================= */
(function () {
  function findTable() {
    var ts = document.querySelectorAll('table');
    for (var i = 0; i < ts.length; i++) {
      for (var r = 0; r < ts[i].rows.length && r < 3; r++) {
        var row = ts[i].rows[r];
        if (/hazri/i.test(row.textContent) && !row.classList.contains('rp-group')) return ts[i];
      }
    }
    return null;
  }

  function headerRow(t) {
    for (var r = 0; r < t.rows.length; r++) {
      var row = t.rows[r];
      if (!row.classList.contains('rp-group') && /hazri/i.test(row.textContent)) return row;
    }
    return null;
  }

  function look(n) {
    if (n >= 75) return { c: '#166534', bg: '#dcfce7', bar: '#22c55e', msg: 'Achi hazri' };
    if (n >= 50) return { c: '#92400e', bg: '#fef3c7', bar: '#f59e0b', msg: 'Hazri kam hai' };
    return { c: '#991b1b', bg: '#fee2e2', bar: '#ef4444', msg: 'Hazri bohat kam hai' };
  }

  function fixHazri() {
    var t = findTable();
    if (!t) return;
    var hdr = headerRow(t);
    if (!hdr) return;

    // samjhane wali line (box mein)
    var help = document.querySelector('.rp-help');
    if (help && !help.querySelector('.rp-hazri-note')) {
      var note = document.createElement('div');
      note.className = 'rp-hazri-note';
      note.style.cssText = 'margin-top:6px';
      note.innerHTML = '• <b>Hazri %</b> = student mahine ke kul din mein se kitne <b>percent din present</b> tha. ' +
        'Jaise 4 din mein se 3 present = <b>75%</b>. ' +
        '<b style="color:#16a34a">Hara (75% ya zyada)</b> = achi hazri, ' +
        '<b style="color:#d97706">Peela (50% se 74%)</b> = kam, ' +
        '<b style="color:#dc2626">Laal (50% se kam)</b> = bohat kam.';
      help.appendChild(note);
    }

    if (t.dataset.fixed3 === '1') return;

    var cells = [].slice.call(hdr.cells);
    var col = -1;
    cells.forEach(function (c, i) { if (/hazri/i.test(c.textContent) && col === -1) col = i; });
    if (col === -1) return;

    // header (Hazri lafz rakha hai taake baaqi code na tootay)
    var h = cells[col];
    h.innerHTML = '📊 Hazri % <span style="display:block;font-size:10px;font-weight:500;opacity:.85">(kitne % din present)</span>';
    h.title = 'Hazri % = Present din ÷ kul din × 100';

    // har student ki row
    for (var r = 0; r < t.rows.length; r++) {
      var row = t.rows[r];
      if (row === hdr || row.classList.contains('rp-group')) continue;
      if (row.parentNode.tagName === 'THEAD') continue;
      if (row.cells.length < cells.length) continue;

      var cell = row.cells[col];
      var m = cell.textContent.trim().match(/^(\d+(?:\.\d+)?)\s*%$/);
      if (!m) continue;
      var n = parseFloat(m[1]);
      var s = look(n);
      var w = Math.max(0, Math.min(100, n));

      var name = '';
      for (var k = 0; k < row.cells.length; k++) {
        var tx = row.cells[k].textContent.trim();
        if (tx && !/^\d+(\s*din)?$/.test(tx) && !/^[PAL\-]$/i.test(tx) && !/%/.test(tx)) { name = tx; break; }
      }

      cell.innerHTML =
        '<div style="display:inline-block;min-width:54px;padding:3px 10px;border-radius:999px;font-weight:700;color:' + s.c + ';background:' + s.bg + '">' + m[1] + '%</div>' +
        '<div style="height:5px;border-radius:99px;background:#e5e7eb;margin:5px auto 0;max-width:70px;overflow:hidden">' +
        '<div style="height:100%;width:' + w + '%;background:' + s.bar + '"></div></div>';
      cell.title = (name ? name + ' — ' : '') + 'Hazri ' + m[1] + '% (' + s.msg + ')';
    }

    t.dataset.fixed3 = '1';
  }

  function start() {
    var timer;
    new MutationObserver(function () {
      clearTimeout(timer);
      timer = setTimeout(fixHazri, 400);
    }).observe(document.body, { childList: true, subtree: true });
    setTimeout(fixHazri, 450);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= CLEAR ATTENDANCE FIX (paste at the very END of app.js) ================= */
(function () {
  function getToken() {
    var stores = [window.localStorage, window.sessionStorage];
    for (var s = 0; s < stores.length; s++) {
      try {
        for (var i = 0; i < stores[s].length; i++) {
          var v = stores[s].getItem(stores[s].key(i)) || '';
          var m = v.match(/eyJ[\w-]+\.[\w-]+\.[\w-]+/);
          if (m) return m[0];
        }
      } catch (e) {}
    }
    return '';
  }

  function getDate() {
    var ins = document.querySelectorAll('input[type="date"]');
    for (var i = 0; i < ins.length; i++) {
      if (ins[i].offsetParent !== null && ins[i].value) return ins[i].value;
    }
    return ins[0] ? ins[0].value : '';
  }

  function hasSaveButton() {
    var bs = document.querySelectorAll('button');
    for (var i = 0; i < bs.length; i++) {
      if (/save/i.test(bs[i].textContent) && bs[i].offsetParent !== null) return true;
    }
    return false;
  }

  function nice(d) {
    var p = d.split('-');
    var M = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    return parseInt(p[2], 10) + ' ' + M[parseInt(p[1], 10) - 1] + ' ' + p[0];
  }

  document.addEventListener('click', async function (e) {
    var b = e.target.closest && e.target.closest('button');
    if (!b) return;
    if (!/saaf|clear|reset/i.test(b.textContent)) return;
    if (b.closest('.modal, .rp-help')) return;

    var date = getDate();
    if (!date || !hasSaveButton()) return;   // sirf Attendance page par

    if (!confirm(nice(date) + ' ki SAB students ki attendance delete kar di jaye?\n\nYe wapas nahi aayegi.')) {
      e.stopImmediatePropagation();
      e.preventDefault();
      return;
    }

    try {
      var r = await fetch('/clear-attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ date: date })
      });
      var j = await r.json().catch(function () { return {}; });
      if (!r.ok) { alert(j.error || 'Attendance delete nahi ho saki'); return; }
      alert(j.deleted
        ? '✅ ' + nice(date) + ' ki attendance delete ho gayi.'
        : 'ℹ️ ' + nice(date) + ' ki koi attendance saved nahi thi.');
    } catch (err) {
      alert('Server se rabta nahi hua. Internet ya server check karein.');
    }
    // uske baad purana Clear code chalega aur screen ke nishan bhi hat jayenge
  }, true);
})();

/* ================= ATTENDANCE TIME REMINDER (paste at the very END of app.js) ================= */
(function () {
  var OFF_DAYS = [0];            // 0 = Sunday (chhutti). Friday off karna ho to [0,5] likhein
  var SNOOZE_MIN = 5;            // "baad mein yaad dilao" kitne minute baad
  var REPEAT_MIN = 2;            // banner khula rahe to har kitne minute baad awaaz

  var cfg = null, snoozeUntil = 0, shown = false, lastAlert = 0;
  var audioCtx = null, titleTimer = null, origTitle = document.title;

  function getToken() {
    var stores = [window.localStorage, window.sessionStorage];
    for (var s = 0; s < stores.length; s++) {
      try {
        for (var i = 0; i < stores[s].length; i++) {
          var v = stores[s].getItem(stores[s].key(i)) || '';
          var m = v.match(/eyJ[\w-]+\.[\w-]+\.[\w-]+/);
          if (m) return m[0];
        }
      } catch (e) {}
    }
    return '';
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function mins(t) { var p = t.split(':'); return (+p[0]) * 60 + (+p[1]); }
  function fmt12(t) { var p = t.split(':'), h = +p[0], ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + p[1] + ' ' + ap; }
  function mine(el) { return el.closest && el.closest('#attRemBanner,#attRemChip,#attRemPanel'); }

  /* ---------- awaaz, notification, title ---------- */
  function beep() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      [0, 0.3, 0.6].forEach(function (d) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime + d;
        o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
        g.gain.setValueAtTime(0.25, t); o.start(t); o.stop(t + 0.18);
      });
    } catch (e) {}
    try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) {}
  }
  function notify() {
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('⏰ Attendance ka waqt ho gaya!', {
          body: 'Class 10 ki aaj ki attendance abhi tak nahi li gayi. Abhi attendance lein.',
          tag: 'att-reminder'
        });
      }
    } catch (e) {}
  }
  function flashTitle(on) {
    if (on && !titleTimer) {
      var f = false;
      titleTimer = setInterval(function () { f = !f; document.title = f ? '⏰ ATTENDANCE LO!' : origTitle; }, 1000);
    } else if (!on && titleTimer) {
      clearInterval(titleTimer); titleTimer = null; document.title = origTitle;
    }
  }

  /* ---------- Attendance page par jana ---------- */
  function goAttendance() {
    var groups = ['nav a, nav button, aside a, aside button, .nav a, .nav button, .sidebar a, .sidebar button, [data-page]', 'a, button, li'];
    for (var g = 0; g < groups.length; g++) {
      var els = document.querySelectorAll(groups[g]);
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (mine(el)) continue;
        var t = el.textContent.trim();
        if (t.length < 40 && /attendance/i.test(t) && !/report|save|clear|saaf/i.test(t)) { el.click(); return; }
      }
    }
  }

  /* ---------- Banner ---------- */
  function banner(teacher) {
    var b = document.getElementById('attRemBanner');
    if (!b) {
      b = document.createElement('div');
      b.id = 'attRemBanner';
      document.body.appendChild(b);
    }
    var t = fmt12(cfg.time);
    if (teacher) {
      b.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;padding:12px 14px;color:#fff;font-size:15px;line-height:1.5;' +
        'background:linear-gradient(90deg,#dc2626,#ea580c);box-shadow:0 4px 18px rgba(0,0,0,.3);display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:center;text-align:center';
      b.innerHTML = '<b>⏰ Attendance ka waqt (' + t + ') ho gaya hai! Aaj ki attendance abhi tak nahi li gayi.</b>' +
        '<span><button id="attRemGo" style="border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer;background:#fff;color:#b91c1c">📝 Abhi attendance lein</button> ' +
        '<button id="attRemSnooze" style="border:1px solid #fff;border-radius:8px;padding:8px 12px;cursor:pointer;background:transparent;color:#fff">⏱ ' + SNOOZE_MIN + ' min baad yaad dilao</button></span>';
      document.getElementById('attRemGo').onclick = goAttendance;
      document.getElementById('attRemSnooze').onclick = function () {
        snoozeUntil = Date.now() + SNOOZE_MIN * 60000;
        hideBanner();
      };
    } else {
      b.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;padding:10px 14px;color:#78350f;font-size:14px;text-align:center;' +
        'background:#fef3c7;border-bottom:2px solid #f59e0b';
      b.innerHTML = '⚠️ Aaj ki attendance abhi tak nahi li gayi (waqt ' + t + ' tha).';
    }
  }
  function hideBanner() {
    var b = document.getElementById('attRemBanner');
    if (b) b.remove();
    shown = false;
    flashTitle(false);
  }

  /* ---------- Neeche chhota time wala chip + time badalne ka panel ---------- */
  function chip() {
    var c = document.getElementById('attRemChip');
    if (!c) {
      c = document.createElement('div');
      c.id = 'attRemChip';
      c.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:9998;background:#1e1b4b;color:#fff;border-radius:999px;padding:8px 14px;font-size:13px;box-shadow:0 4px 14px rgba(0,0,0,.3)';
      document.body.appendChild(c);
    }
    var teacher = cfg.role === 'teacher';
    c.innerHTML = '⏰ Attendance time: <b>' + fmt12(cfg.time) + '</b>' + (teacher ? ' ✏️' : '');
    c.style.cursor = teacher ? 'pointer' : 'default';
    c.title = teacher ? 'Time badalne ke liye dabayein' : 'Attendance ka muqarrar waqt';
    c.onclick = teacher ? openPanel : null;
  }
  function openPanel() {
    if (document.getElementById('attRemPanel')) return;
    var p = document.createElement('div');
    p.id = 'attRemPanel';
    p.style.cssText = 'position:fixed;left:12px;bottom:56px;z-index:99999;background:#fff;color:#111;border-radius:14px;padding:14px;width:250px;box-shadow:0 10px 30px rgba(0,0,0,.35);font-size:14px';
    p.innerHTML = '<b>⏰ Attendance ka waqt</b>' +
      '<div style="margin:10px 0"><input id="attRemTime" type="time" value="' + cfg.time + '" style="width:100%;padding:8px;font-size:16px;border:1px solid #cbd5e1;border-radius:8px"></div>' +
      '<div style="font-size:12px;color:#475569;margin-bottom:10px">Is waqt tak attendance na li gayi to teacher ko foran yaad dilaya jayega.</div>' +
      '<button id="attRemSave" style="border:0;background:#4f46e5;color:#fff;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer">Save</button> ' +
      '<button id="attRemCancel" style="border:1px solid #cbd5e1;background:#fff;border-radius:8px;padding:8px 12px;cursor:pointer">Cancel</button>';
    document.body.appendChild(p);
    document.getElementById('attRemCancel').onclick = function () { p.remove(); };
    document.getElementById('attRemSave').onclick = async function () {
      var v = document.getElementById('attRemTime').value;
      if (!v) { alert('Time chunein'); return; }
      try {
        var r = await fetch('/att-settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
          body: JSON.stringify({ time: v })
        });
        var j = await r.json().catch(function () { return {}; });
        if (!r.ok) { alert(j.error || 'Time save nahi hua'); return; }
        p.remove();
        snoozeUntil = 0;
        check();
        alert('✅ Attendance ka waqt ' + fmt12(v) + ' set ho gaya.');
      } catch (e) { alert('Server se rabta nahi hua'); }
    };
  }

  /* ---------- Asal check ---------- */
  function render() {
    if (!cfg) return;
    chip();
    var now = new Date();
    var nowMin = now.getHours() * 60 + now.getMinutes();
    var due = OFF_DAYS.indexOf(now.getDay()) === -1 && nowMin >= mins(cfg.time) && !cfg.taken;
    var teacher = cfg.role === 'teacher';

    if (!due) { hideBanner(); return; }
    if (teacher && Date.now() < snoozeUntil) return;

    banner(teacher);
    if (teacher) {
      var needAlert = !shown || (Date.now() - lastAlert > REPEAT_MIN * 60000);
      if (needAlert) { beep(); notify(); lastAlert = Date.now(); }
      flashTitle(true);
    }
    shown = true;
  }

  async function check() {
    var tk = getToken();
    if (!tk) return;
    try {
      var r = await fetch('/att-settings?date=' + today(), { headers: { 'Authorization': 'Bearer ' + tk } });
      if (!r.ok) return;
      cfg = await r.json();
      render();
    } catch (e) {}
  }

  // pehli dafa kisi bhi click par awaaz aur notification ki ijazat unlock hoti hai
  document.addEventListener('click', function (e) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (x) {}
    if (cfg && cfg.role === 'teacher' && 'Notification' in window && Notification.permission === 'default') {
      try { Notification.requestPermission(); } catch (x) {}
    }
    // Save dabane ke baad foran dobara check
    var b = e.target.closest && e.target.closest('button');
    if (b && /save/i.test(b.textContent) && !mine(b)) {
      setTimeout(check, 1500);
      setTimeout(check, 4000);
    }
  }, true);

  function start() {
    setTimeout(check, 800);
    setInterval(check, 20000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= ATTENDANCE TIME REMINDER (paste at the very END of app.js) ================= */
(function () {
  var OFF_DAYS = [0];            // 0 = Sunday (chhutti). Friday off karna ho to [0,5] likhein
  var SNOOZE_MIN = 5;            // "baad mein yaad dilao" kitne minute baad
  var REPEAT_MIN = 2;            // banner khula rahe to har kitne minute baad awaaz

  var cfg = null, snoozeUntil = 0, shown = false, lastAlert = 0;
  var audioCtx = null, titleTimer = null, origTitle = document.title;

  function getToken() {
    var stores = [window.localStorage, window.sessionStorage];
    for (var s = 0; s < stores.length; s++) {
      try {
        for (var i = 0; i < stores[s].length; i++) {
          var v = stores[s].getItem(stores[s].key(i)) || '';
          var m = v.match(/eyJ[\w-]+\.[\w-]+\.[\w-]+/);
          if (m) return m[0];
        }
      } catch (e) {}
    }
    return '';
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function mins(t) { var p = t.split(':'); return (+p[0]) * 60 + (+p[1]); }
  function fmt12(t) { var p = t.split(':'), h = +p[0], ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + p[1] + ' ' + ap; }
  function mine(el) { return el.closest && el.closest('#attRemBanner,#attRemChip,#attRemPanel'); }

  /* ---------- awaaz, notification, title ---------- */
  function beep() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      [0, 0.3, 0.6].forEach(function (d) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime + d;
        o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
        g.gain.setValueAtTime(0.25, t); o.start(t); o.stop(t + 0.18);
      });
    } catch (e) {}
    try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) {}
  }
  function notify() {
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('⏰ Attendance ka waqt ho gaya!', {
          body: 'Class 10 ki aaj ki attendance abhi tak nahi li gayi. Abhi attendance lein.',
          tag: 'att-reminder'
        });
      }
    } catch (e) {}
  }
  function flashTitle(on) {
    if (on && !titleTimer) {
      var f = false;
      titleTimer = setInterval(function () { f = !f; document.title = f ? '⏰ ATTENDANCE LO!' : origTitle; }, 1000);
    } else if (!on && titleTimer) {
      clearInterval(titleTimer); titleTimer = null; document.title = origTitle;
    }
  }

  /* ---------- Attendance page par jana ---------- */
  function goAttendance() {
    var groups = ['nav a, nav button, aside a, aside button, .nav a, .nav button, .sidebar a, .sidebar button, [data-page]', 'a, button, li'];
    for (var g = 0; g < groups.length; g++) {
      var els = document.querySelectorAll(groups[g]);
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (mine(el)) continue;
        var t = el.textContent.trim();
        if (t.length < 40 && /attendance/i.test(t) && !/report|save|clear|saaf/i.test(t)) { el.click(); return; }
      }
    }
  }

  /* ---------- Banner ---------- */
  function banner(teacher) {
    var b = document.getElementById('attRemBanner');
    if (!b) {
      b = document.createElement('div');
      b.id = 'attRemBanner';
      document.body.appendChild(b);
    }
    var t = fmt12(cfg.time);
    if (teacher) {
      b.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;padding:12px 14px;color:#fff;font-size:15px;line-height:1.5;' +
        'background:linear-gradient(90deg,#dc2626,#ea580c);box-shadow:0 4px 18px rgba(0,0,0,.3);display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:center;text-align:center';
      b.innerHTML = '<b>⏰ Attendance ka waqt (' + t + ') ho gaya hai! Aaj ki attendance abhi tak nahi li gayi.</b>' +
        '<span><button id="attRemGo" style="border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer;background:#fff;color:#b91c1c">📝 Abhi attendance lein</button> ' +
        '<button id="attRemSnooze" style="border:1px solid #fff;border-radius:8px;padding:8px 12px;cursor:pointer;background:transparent;color:#fff">⏱ ' + SNOOZE_MIN + ' min baad yaad dilao</button></span>';
      document.getElementById('attRemGo').onclick = goAttendance;
      document.getElementById('attRemSnooze').onclick = function () {
        snoozeUntil = Date.now() + SNOOZE_MIN * 60000;
        hideBanner();
      };
    } else {
      b.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;padding:10px 14px;color:#78350f;font-size:14px;text-align:center;' +
        'background:#fef3c7;border-bottom:2px solid #f59e0b';
      b.innerHTML = '⚠️ Aaj ki attendance abhi tak nahi li gayi (waqt ' + t + ' tha).';
    }
  }
  function hideBanner() {
    var b = document.getElementById('attRemBanner');
    if (b) b.remove();
    shown = false;
    flashTitle(false);
  }

  /* ---------- Neeche chhota time wala chip + time badalne ka panel ---------- */
  function chip() {
    var c = document.getElementById('attRemChip');
    if (!c) {
      c = document.createElement('div');
      c.id = 'attRemChip';
      c.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:9998;background:#1e1b4b;color:#fff;border-radius:999px;padding:8px 14px;font-size:13px;box-shadow:0 4px 14px rgba(0,0,0,.3)';
      document.body.appendChild(c);
    }
    var teacher = cfg.role === 'teacher';
    c.innerHTML = '⏰ Attendance time: <b>' + fmt12(cfg.time) + '</b>' + (teacher ? ' ✏️' : '');
    c.style.cursor = teacher ? 'pointer' : 'default';
    c.title = teacher ? 'Time badalne ke liye dabayein' : 'Attendance ka muqarrar waqt';
    c.onclick = teacher ? openPanel : null;
  }
  function openPanel() {
    if (document.getElementById('attRemPanel')) return;
    var p = document.createElement('div');
    p.id = 'attRemPanel';
    p.style.cssText = 'position:fixed;left:12px;bottom:56px;z-index:99999;background:#fff;color:#111;border-radius:14px;padding:14px;width:250px;box-shadow:0 10px 30px rgba(0,0,0,.35);font-size:14px';
    p.innerHTML = '<b>⏰ Attendance ka waqt</b>' +
      '<div style="margin:10px 0"><input id="attRemTime" type="time" value="' + cfg.time + '" style="width:100%;padding:8px;font-size:16px;border:1px solid #cbd5e1;border-radius:8px"></div>' +
      '<div style="font-size:12px;color:#475569;margin-bottom:10px">Is waqt tak attendance na li gayi to teacher ko foran yaad dilaya jayega.</div>' +
      '<button id="attRemSave" style="border:0;background:#4f46e5;color:#fff;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer">Save</button> ' +
      '<button id="attRemCancel" style="border:1px solid #cbd5e1;background:#fff;border-radius:8px;padding:8px 12px;cursor:pointer">Cancel</button>';
    document.body.appendChild(p);
    document.getElementById('attRemCancel').onclick = function () { p.remove(); };
    document.getElementById('attRemSave').onclick = async function () {
      var v = document.getElementById('attRemTime').value;
      if (!v) { alert('Time chunein'); return; }
      try {
        var r = await fetch('/att-settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
          body: JSON.stringify({ time: v })
        });
        var j = await r.json().catch(function () { return {}; });
        if (!r.ok) { alert(j.error || 'Time save nahi hua'); return; }
        p.remove();
        snoozeUntil = 0;
        check();
        alert('✅ Attendance ka waqt ' + fmt12(v) + ' set ho gaya.');
      } catch (e) { alert('Server se rabta nahi hua'); }
    };
  }

  /* ---------- Asal check ---------- */
  function render() {
    if (!cfg) return;
    chip();
    var now = new Date();
    var nowMin = now.getHours() * 60 + now.getMinutes();
    var due = OFF_DAYS.indexOf(now.getDay()) === -1 && nowMin >= mins(cfg.time) && !cfg.taken;
    var teacher = cfg.role === 'teacher';

    if (!due) { hideBanner(); return; }
    if (teacher && Date.now() < snoozeUntil) return;

    banner(teacher);
    if (teacher) {
      var needAlert = !shown || (Date.now() - lastAlert > REPEAT_MIN * 60000);
      if (needAlert) { beep(); notify(); lastAlert = Date.now(); }
      flashTitle(true);
    }
    shown = true;
  }

  async function check() {
    var tk = getToken();
    if (!tk) return;
    try {
      var r = await fetch('/att-settings?date=' + today(), { headers: { 'Authorization': 'Bearer ' + tk } });
      if (!r.ok) return;
      cfg = await r.json();
      render();
    } catch (e) {}
  }

  // pehli dafa kisi bhi click par awaaz aur notification ki ijazat unlock hoti hai
  document.addEventListener('click', function (e) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (x) {}
    if (cfg && cfg.role === 'teacher' && 'Notification' in window && Notification.permission === 'default') {
      try { Notification.requestPermission(); } catch (x) {}
    }
    // Save dabane ke baad foran dobara check
    var b = e.target.closest && e.target.closest('button');
    if (b && /save/i.test(b.textContent) && !mine(b)) {
      setTimeout(check, 1500);
      setTimeout(check, 4000);
    }
  }, true);

  function start() {
    setTimeout(check, 800);
    setInterval(check, 20000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= BEEP SOUND OFF (paste at the very END of app.js) ================= */
(function () {
  // Awaaz wala system band: ab reminder mein beep nahi bajega
  window.AudioContext = undefined;
  window.webkitAudioContext = undefined;

  // Phone ki vibration bhi band karni ho to neeche wali line ke shuru se // hata dein:
  // try { navigator.vibrate = function () { return false; }; } catch (e) {}
})();

/* ================= TIME CHIP MOVE + LOGOUT ICON (paste at the very END of app.js) ================= */
(function () {
  // 1) Attendance time chip aur panel ki nayi jagah: neeche right
  var css = document.createElement('style');
  css.textContent =
    '#attRemChip{left:auto !important;right:14px !important;bottom:14px !important;}' +
    '#attRemPanel{left:auto !important;right:14px !important;bottom:58px !important;}' +
    '[data-lo="1"]{display:inline-flex !important;align-items:center;justify-content:center;gap:8px;cursor:pointer;transition:background .2s,transform .15s,box-shadow .2s;}' +
    '[data-lo="1"] svg{flex:0 0 auto;transition:transform .2s;}' +
    '[data-lo="1"]:hover svg{transform:translateX(3px);}' +
    '[data-lo="1"]:active{transform:scale(.97);}';
  document.head.appendChild(css);

  // 2) Logout button par professional icon (door + arrow)
  var ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>' +
    '<polyline points="16 17 21 12 16 7"/>' +
    '<line x1="21" y1="12" x2="9" y2="12"/></svg>';

  function fixLogout() {
    var els = document.querySelectorAll('button, a');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.dataset.lo === '1') continue;
      if (el.closest('#attRemBanner,#attRemChip,#attRemPanel')) continue;
      var t = (el.textContent || '').trim();
      if (t.length > 25 || !/log\s?out|sign\s?out/i.test(t)) continue;
      el.dataset.lo = '1';
      el.title = 'Logout';
      el.setAttribute('aria-label', 'Logout');
      el.innerHTML = ICON + '<span>Logout</span>';
    }
  }

  function start() {
    var timer;
    new MutationObserver(function () {
      clearTimeout(timer);
      timer = setTimeout(fixLogout, 100);
    }).observe(document.body, { childList: true, subtree: true });
    fixLogout();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= REMINDER CLOSE (X) BUTTON (paste at the very END of app.js) ================= */
(function () {
  var KEY = 'attRemDismissDay';
  var ALERT_TITLE = '⏰ ATTENDANCE LO!';
  var baseTitle = document.title;

  function pad(n) { return String(n).padStart(2, '0'); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dismissed() { try { return localStorage.getItem(KEY) === today(); } catch (e) { return false; } }

  // CSS: band karne par banner chhup jaye, aur X ke liye jagah bane
  var css = document.createElement('style');
  css.textContent =
    'html.att-off #attRemBanner{display:none !important;}' +
    '#attRemBanner{padding-right:56px !important;}' +
    '#attRemX{position:fixed;top:8px;right:10px;z-index:100000;width:34px;height:34px;border-radius:50%;border:0;' +
    'display:flex;align-items:center;justify-content:center;cursor:pointer;background:rgba(0,0,0,.28);color:#fff;' +
    'transition:background .2s,transform .15s;padding:0;}' +
    '#attRemX:hover{background:rgba(0,0,0,.5);transform:scale(1.08);}';
  document.head.appendChild(css);

  // Title blink band karna (jab band kiya ho)
  try {
    var d = Object.getOwnPropertyDescriptor(Document.prototype, 'title');
    Object.defineProperty(document, 'title', {
      configurable: true,
      get: function () { return d.get.call(document); },
      set: function (v) {
        if (v !== ALERT_TITLE) baseTitle = v;
        if (dismissed() && v === ALERT_TITLE) { d.set.call(document, baseTitle); return; }
        d.set.call(document, v);
      }
    });
  } catch (e) {}

  // Browser notification bhi band
  try {
    var N = window.Notification;
    if (N) {
      var W = function (t, o) {
        if (dismissed() && o && o.tag === 'att-reminder') return { close: function () {} };
        return new N(t, o);
      };
      W.prototype = N.prototype;
      W.requestPermission = function () { return N.requestPermission.apply(N, arguments); };
      Object.defineProperty(W, 'permission', { get: function () { return N.permission; } });
      window.Notification = W;
    }
  } catch (e) {}

  function closeIt() {
    try { localStorage.setItem(KEY, today()); } catch (e) {}
    document.documentElement.classList.add('att-off');
    var x = document.getElementById('attRemX');
    if (x) x.remove();
    document.title = baseTitle;
  }

  function sync() {
    var off = dismissed();
    document.documentElement.classList.toggle('att-off', off);
    var banner = document.getElementById('attRemBanner');
    var x = document.getElementById('attRemX');

    if (banner && !off) {
      if (!x) {
        x = document.createElement('button');
        x.id = 'attRemX';
        x.type = 'button';
        x.title = 'Band karein';
        x.setAttribute('aria-label', 'Reminder band karein');
        x.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" ' +
          'stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">' +
          '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
        x.onclick = closeIt;
        document.body.appendChild(x);
      }
    } else if (x) {
      x.remove();
    }
  }

  function start() {
    setInterval(sync, 400);
    sync();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= PROFESSIONAL X + SHOW AGAIN AFTER REFRESH (paste at the very END of app.js) ================= */
(function () {
  var hidden = false;                       // sirf is page ke liye, refresh par khatam
  var ALERT_TITLE = '⏰ ATTENDANCE LO!';

  // Pichla "aaj poora din band" wala yaad mita do
  try { localStorage.removeItem('attRemDismissDay'); } catch (e) {}

  // ---------- Nayi professional look ----------
  var css = document.createElement('style');
  css.textContent =
    'html.att-hide #attRemBanner, html.att-hide #attRemX{display:none !important;}' +
    '#attRemX{top:50% !important;right:14px !important;transform:translateY(-50%);' +
    'width:30px !important;height:30px !important;border-radius:8px !important;' +
    'background:rgba(255,255,255,.18) !important;border:1px solid rgba(255,255,255,.55) !important;color:#fff !important;' +
    'box-shadow:0 1px 3px rgba(0,0,0,.2);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);' +
    'transition:background .2s,color .2s,border-color .2s,transform .15s !important;}' +
    '#attRemX svg{width:14px !important;height:14px !important;stroke-width:2.2 !important;}' +
    '#attRemX:hover{background:#fff !important;color:#b91c1c !important;border-color:#fff !important;transform:translateY(-50%) scale(1.06) !important;}' +
    '#attRemX:active{transform:translateY(-50%) scale(.94) !important;}' +
    '#attRemX:focus-visible{outline:2px solid #fff;outline-offset:2px;}' +
    '#attRemX.mam{background:rgba(120,53,15,.08) !important;border-color:rgba(120,53,15,.35) !important;color:#78350f !important;}' +
    '#attRemX.mam:hover{background:#78350f !important;color:#fff !important;border-color:#78350f !important;}';
  document.head.appendChild(css);

  // X ko banner ke beech (vertical) mein rakhne ke liye banner ka size dekhna
  function place() {
    var b = document.getElementById('attRemBanner');
    var x = document.getElementById('attRemX');
    if (!x) return;
    if (!b || hidden) return;
    var h = b.offsetHeight;
    x.style.top = Math.round(h / 2) + 'px';
    x.classList.toggle('mam', !document.getElementById('attRemGo'));
    x.title = 'Band karein';
  }

  // ---------- Click: sirf abhi ke liye hata do ----------
  document.addEventListener('click', function (e) {
    var x = e.target.closest && e.target.closest('#attRemX');
    if (!x) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    hidden = true;
    document.documentElement.classList.add('att-hide');
    try { document.title = document.title; } catch (er) {}
  }, true);

  // ---------- Hide ke baad title blink / notification / vibration band ----------
  try {
    var d = Object.getOwnPropertyDescriptor(document, 'title') ||
            Object.getOwnPropertyDescriptor(Document.prototype, 'title');
    var base = document.title;
    Object.defineProperty(document, 'title', {
      configurable: true,
      get: function () { return d.get.call(document); },
      set: function (v) {
        if (v !== ALERT_TITLE) base = v;
        if (hidden && v === ALERT_TITLE) { d.set.call(document, base); return; }
        d.set.call(document, v);
      }
    });
    setInterval(function () {
      if (hidden && d.get.call(document) === ALERT_TITLE) d.set.call(document, base);
    }, 500);
  } catch (e) {}

  try {
    var N = window.Notification;
    if (N) {
      var W = function (t, o) {
        if (hidden && o && o.tag === 'att-reminder') return { close: function () {} };
        return new N(t, o);
      };
      W.prototype = N.prototype;
      W.requestPermission = function () { return N.requestPermission.apply(N, arguments); };
      Object.defineProperty(W, 'permission', { get: function () { return N.permission; } });
      window.Notification = W;
    }
  } catch (e) {}

  try {
    var vib = navigator.vibrate && navigator.vibrate.bind(navigator);
    if (vib) navigator.vibrate = function () { return hidden ? false : vib.apply(null, arguments); };
  } catch (e) {}

  setInterval(place, 300);
})();

/* ================= X BUTTON INSIDE THE POPUP (paste at the very END of app.js) ================= */
(function () {
  var css = document.createElement('style');
  css.textContent =
    '#attRemBanner #attRemX{position:absolute !important;top:50% !important;right:14px !important;left:auto !important;bottom:auto !important;' +
    'transform:translateY(-50%) !important;z-index:2;}' +
    '#attRemBanner #attRemX:hover{transform:translateY(-50%) scale(1.06) !important;}' +
    '#attRemBanner #attRemX:active{transform:translateY(-50%) scale(.94) !important;}' +
    '#attRemBanner{padding-right:60px !important;}';
  document.head.appendChild(css);

  var ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
    '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

  function ensure() {
    var banner = document.getElementById('attRemBanner');

    // banner ke bahar jo purane/alag cross hain, unhein hata do
    var all = document.querySelectorAll('#attRemX');
    for (var i = 0; i < all.length; i++) {
      if (!banner || all[i].parentNode !== banner) all[i].remove();
    }
    if (!banner) return;

    var x = banner.querySelector('#attRemX');
    if (!x) {
      x = document.createElement('button');
      x.id = 'attRemX';
      x.type = 'button';
      x.title = 'Band karein';
      x.setAttribute('aria-label', 'Reminder band karein');
      x.innerHTML = ICON;
      banner.appendChild(x);
    }
    // Mam (peela) banner par bhoora cross, teacher (laal) par safed
    x.classList.toggle('mam', !banner.querySelector('#attRemGo'));
  }

  function start() {
    var timer = null;
    new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () { timer = null; ensure(); }, 0);
    }).observe(document.body, { childList: true, subtree: true });
    setInterval(ensure, 500);
    ensure();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= ATTENDANCE TIME CARD ON DASHBOARD (paste at the very END of app.js) ================= */
(function () {
  var cfg = null, fetching = false;

  // Neeche right wala purana chip aur panel chhupa do
  var css = document.createElement('style');
  css.textContent =
    '#attRemChip,#attRemPanel{display:none !important;}' +
    '#attTimeCard{display:flex;flex-wrap:wrap;align-items:center;gap:14px;margin:14px 0;padding:14px 16px;border-radius:16px;' +
    'background:linear-gradient(135deg,#eef2ff,#faf5ff);border:1px solid #c7d2fe;box-shadow:0 2px 10px rgba(79,70,229,.08);color:#1e1b4b;}' +
    '#attTimeCard .atc-ico{width:44px;height:44px;border-radius:12px;display:flex;align-items:center;justify-content:center;' +
    'background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#fff;flex:0 0 auto;}' +
    '#attTimeCard .atc-info{flex:1 1 200px;min-width:180px;}' +
    '#attTimeCard .atc-title{font-size:13px;font-weight:600;color:#4338ca;letter-spacing:.3px;}' +
    '#attTimeCard .atc-time{font-size:24px;font-weight:700;line-height:1.2;}' +
    '#attTimeCard .atc-sub{font-size:12px;color:#475569;margin-top:2px;}' +
    '#attTimeCard .atc-edit{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}' +
    '#attTimeCard input[type=time]{padding:8px 10px;font-size:15px;border:1px solid #c7d2fe;border-radius:10px;background:#fff;color:#111;}' +
    '#attTimeCard button{border:0;border-radius:10px;padding:9px 16px;font-weight:700;font-size:14px;cursor:pointer;color:#fff;' +
    'background:linear-gradient(135deg,#4f46e5,#7c3aed);transition:transform .15s,box-shadow .2s;}' +
    '#attTimeCard button:hover{box-shadow:0 4px 12px rgba(79,70,229,.35);}' +
    '#attTimeCard button:active{transform:scale(.96);}' +
    '#attTimeCard .atc-msg{font-size:12.5px;font-weight:600;width:100%;}';
  document.head.appendChild(css);

  function getToken() {
    var stores = [window.localStorage, window.sessionStorage];
    for (var s = 0; s < stores.length; s++) {
      try {
        for (var i = 0; i < stores[s].length; i++) {
          var v = stores[s].getItem(stores[s].key(i)) || '';
          var m = v.match(/eyJ[\w-]+\.[\w-]+\.[\w-]+/);
          if (m) return m[0];
        }
      } catch (e) {}
    }
    return '';
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function fmt12(t) { var p = t.split(':'), h = +p[0], ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + p[1] + ' ' + ap; }
  function visible(el) { return el && el.offsetParent !== null; }
  function ours(el) { return el.closest && el.closest('#attTimeCard,#attRemPanel,#attRemBanner,#attRemChip'); }

  /* ---------- Kya ye Dashboard page hai? (date bar hai, Save button nahi, month nahi) ---------- */
  function dashboardDate() {
    var ins = document.querySelectorAll('input[type="date"]'), d = null;
    for (var i = 0; i < ins.length; i++) if (visible(ins[i]) && !ours(ins[i])) { d = ins[i]; break; }
    if (!d) return null;
    var ms = document.querySelectorAll('input[type="month"]');
    for (var m = 0; m < ms.length; m++) if (visible(ms[m])) return null;
    var bs = document.querySelectorAll('button');
    for (var b = 0; b < bs.length; b++) {
      if (/save/i.test(bs[b].textContent) && visible(bs[b]) && !ours(bs[b])) return null;
    }
    return d;
  }

  /* ---------- Card kahan lagana hai: date bar ke theek neeche ---------- */
  function anchorOf(input) {
    var el = input;
    for (var n = 0; n < 8; n++) {
      var p = el.parentNode;
      if (!p || p === document.body) break;
      var own = getComputedStyle(el).display;
      var pc = getComputedStyle(p);
      var inline = /^inline/.test(own);
      var rowParent = (pc.display === 'grid') || (/flex/.test(pc.display) && !/column/.test(pc.flexDirection));
      if (inline || rowParent) { el = p; continue; }
      break;
    }
    return el;
  }

  function fill() {
    var card = document.getElementById('attTimeCard');
    if (!card || !cfg) return;
    card.querySelector('.atc-time').textContent = fmt12(cfg.time);
    var inp = card.querySelector('#attTimeInput');
    if (inp && document.activeElement !== inp) inp.value = cfg.time;
  }

  function build() {
    var teacher = cfg.role === 'teacher';
    var card = document.createElement('div');
    card.id = 'attTimeCard';
    card.innerHTML =
      '<div class="atc-ico"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg></div>' +
      '<div class="atc-info"><div class="atc-title">⏰ ATTENDANCE KA WAQT</div><div class="atc-time"></div>' +
      '<div class="atc-sub">' + (teacher
        ? 'Is waqt tak attendance na li gayi to teacher ko foran yaad dilaya jayega.'
        : 'Class teacher ne attendance lene ka ye waqt muqarrar kiya hai.') + '</div></div>' +
      (teacher
        ? '<div class="atc-edit"><input id="attTimeInput" type="time"><button id="attTimeSave" type="button">Save</button></div>'
        : '') +
      '<div class="atc-msg" id="attTimeMsg"></div>';
    if (teacher) {
      card.querySelector('#attTimeSave').onclick = save;
    }
    return card;
  }

  async function save() {
    var inp = document.getElementById('attTimeInput');
    var msg = document.getElementById('attTimeMsg');
    var v = inp && inp.value;
    if (!v) { msg.style.color = '#dc2626'; msg.textContent = 'Pehle time chunein.'; return; }
    try {
      var r = await fetch('/att-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ time: v })
      });
      var j = await r.json().catch(function () { return {}; });
      if (!r.ok) { msg.style.color = '#dc2626'; msg.textContent = j.error || 'Time save nahi hua.'; return; }
      cfg.time = v;
      fill();
      msg.style.color = '#16a34a';
      msg.textContent = '✅ Attendance ka waqt ' + fmt12(v) + ' set ho gaya.';
      setTimeout(function () { if (msg) msg.textContent = ''; }, 4000);
    } catch (e) {
      msg.style.color = '#dc2626';
      msg.textContent = 'Server se rabta nahi hua.';
    }
  }

  async function load() {
    if (fetching) return;
    var tk = getToken();
    if (!tk) return;
    fetching = true;
    try {
      var r = await fetch('/att-settings?date=' + today(), { headers: { 'Authorization': 'Bearer ' + tk } });
      if (r.ok) { cfg = await r.json(); fill(); }
    } catch (e) {}
    fetching = false;
  }

  /* ---------- Dashboard par card lagana, doosre page par hata dena ---------- */
  function ensure() {
    var card = document.getElementById('attTimeCard');
    var d = dashboardDate();
    if (!d) { if (card) card.remove(); return; }
    if (!cfg) { load(); return; }
    if (card && document.body.contains(card)) return;
    var a = anchorOf(d);
    card = build();
    a.parentNode.insertBefore(card, a.nextSibling);
    fill();
  }

  function start() {
    var timer = null;
    new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () { timer = null; ensure(); }, 60);
    }).observe(document.body, { childList: true, subtree: true });
    setInterval(ensure, 700);
    setInterval(load, 30000);
    load();
    ensure();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= DARK / LIGHT THEME (paste at the very END of app.js) ================= */
(function () {
  var KEY = 'portalTheme';

  function saved() { try { return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; } }
  function store(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }

  var css = document.createElement('style');
  css.textContent =
    'html{background:#fff;}' +
    'html[data-theme="dark"]{filter:invert(.92) hue-rotate(180deg);}' +
    'html[data-theme="dark"] img,html[data-theme="dark"] video{filter:invert(.92) hue-rotate(180deg);}' +
    'html.theme-anim,html.theme-anim body{transition:filter .35s ease,background-color .35s ease;}' +
    '@media print{html[data-theme="dark"],html[data-theme="dark"] img{filter:none !important;}}' +
    '#themeBtn{display:inline-flex;align-items:center;justify-content:center;gap:7px;cursor:pointer;font:inherit;font-size:13.5px;font-weight:600;' +
    'color:inherit;background:rgba(127,127,127,.14);border:1px solid rgba(127,127,127,.4);border-radius:10px;padding:8px 12px;margin-right:8px;' +
    'line-height:1;transition:background .2s,transform .15s,box-shadow .2s;}' +
    '#themeBtn:hover{background:rgba(127,127,127,.28);}' +
    '#themeBtn:active{transform:scale(.96);}' +
    '#themeBtn svg{flex:0 0 auto;transition:transform .35s;}' +
    '#themeBtn:hover svg{transform:rotate(20deg);}' +
    '#themeBtn.float{position:fixed;right:14px;bottom:14px;z-index:9997;margin:0;color:#1e1b4b;background:#fff;' +
    'border-color:#c7d2fe;box-shadow:0 4px 14px rgba(0,0,0,.2);border-radius:999px;padding:10px 14px;}' +
    '@media(max-width:600px){#themeBtn .tb-txt{display:none;}#themeBtn{padding:8px 10px;}}';
  document.head.appendChild(css);

  var MOON = '<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  var SUN = '<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/>' +
    '<path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';

  function apply(v) {
    document.documentElement.setAttribute('data-theme', v);
    var b = document.getElementById('themeBtn');
    if (b) paint(b, v);
  }
  function paint(b, v) {
    var dark = v === 'dark';
    b.innerHTML = (dark ? SUN : MOON) + '<span class="tb-txt">' + (dark ? 'Light' : 'Dark') + '</span>';
    b.title = dark ? 'Light mode lagayein' : 'Dark mode lagayein';
    b.setAttribute('aria-label', b.title);
  }

  // pehle se saved theme foran lagao
  apply(saved());

  function ensure() {
    var b = document.getElementById('themeBtn');
    if (!b) {
      b = document.createElement('button');
      b.id = 'themeBtn';
      b.type = 'button';
      paint(b, saved());
      b.onclick = function () {
        var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        document.documentElement.classList.add('theme-anim');
        store(next);
        apply(next);
        setTimeout(function () { document.documentElement.classList.remove('theme-anim'); }, 500);
      };
    }
    var lo = document.querySelector('[data-lo="1"]');
    if (!lo) {
      var all = document.querySelectorAll('button, a');
      for (var i = 0; i < all.length; i++) {
        if (all[i] !== b && /log\s?out|sign\s?out/i.test(all[i].textContent.trim()) && all[i].textContent.trim().length < 25) { lo = all[i]; break; }
      }
    }
    if (lo && lo.parentNode) {
      if (b.nextSibling !== lo || b.parentNode !== lo.parentNode) lo.parentNode.insertBefore(b, lo);
      b.classList.remove('float');
    } else if (b.parentNode !== document.body || !b.classList.contains('float')) {
      b.classList.add('float');
      document.body.appendChild(b);
    }
  }

  function start() {
    var timer = null;
    new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () { timer = null; ensure(); }, 80);
    }).observe(document.body, { childList: true, subtree: true });
    ensure();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= REAL DARK THEME + MOBILE THEME/LOGOUT BUTTON (paste at the very END of app.js) ================= */
(function () {
  var KEY = 'portalTheme';

  /* ---------- Dark theme CSS (aapki style.css ke colors ke mutabiq) ---------- */
  function r(sel, body) {
    return sel.split(',').map(function (s) { return 'html[data-theme="dark"] ' + s.trim(); }).join(',') + '{' + body + '}';
  }
  var dark = [
    'html[data-theme="dark"]{--bg:#0f1224;--card:#191d38;--ink:#e8eaff;--muted:#9aa3c7;--line:#2a2f55;' +
      '--green-bg:rgba(34,197,94,.16);--red-bg:rgba(239,68,68,.16);--amber-bg:rgba(245,158,11,.16);' +
      '--shadow:0 10px 30px rgba(0,0,0,.45);color-scheme:dark;background:#0f1224 !important;filter:none !important;}',
    'html[data-theme="dark"] img,html[data-theme="dark"] video{filter:none !important;}',

    r('.btn.ghost,.icon-btn', 'background:#262c55;color:#a5b4fc'),
    r('.icon-btn:hover', 'background:var(--primary);color:#fff'),
    r('.mtop .icon-btn', 'background:rgba(255,255,255,.2);color:#fff'),
    r('input,select,textarea', 'background:#141833;color:var(--ink);border-color:var(--line)'),
    r('input:focus,select:focus,textarea:focus', 'background:#1a1f40;border-color:var(--primary)'),
    r('input::placeholder,textarea::placeholder', 'color:#6b749d'),

    r('.pill,.stat', 'background:var(--card)'),
    r('.chip:not(.on)', 'background:var(--card)'),
    r('.tg:not(.on)', 'background:var(--card)'),
    r('.ring::before', 'background:var(--card)'),
    r('.ring', 'background:conic-gradient(var(--green) calc(var(--p)*1%),#2a2f55 0)'),

    r('.banner.ok', 'color:#86efac;border-color:rgba(134,239,172,.4)'),
    r('.banner.wait', 'color:#fcd34d;border-color:rgba(252,211,77,.4)'),

    r('.stu:not(.sP):not(.sA):not(.sL)', 'background:#1c2142'),
    r('.stu:not(.sP):not(.sA):not(.sL) .tag', 'background:#2a2f55;color:#cbd5e1'),
    r('.stu.sP', 'background:rgba(34,197,94,.1)'),
    r('.stu.sA', 'background:rgba(239,68,68,.1)'),
    r('.stu.sL', 'background:rgba(245,158,11,.1)'),
    r('.stu .roll,.att-row .roll', 'background:#262c55;color:#a5b4fc'),

    r('.att-row:not(.mP):not(.mA):not(.mL)', 'background:var(--card)'),
    r('.att-row.mP', 'background:rgba(34,197,94,.1)'),
    r('.att-row.mA', 'background:rgba(239,68,68,.1)'),
    r('.att-row.mL', 'background:rgba(245,158,11,.1)'),

    r('.tcol:hover,.tcol.sel', 'background:#232850'),
    r('.tbar', 'background:#262b4d'),
    r('tbody tr:hover td', 'background:#1e2347'),
    r('.dcell:not(.P):not(.A):not(.L)', 'background:#262b4d;color:#7c86b0'),

    r('#attTimeCard', 'background:linear-gradient(135deg,#1b1f45,#241b48);border-color:#3a3f75;color:var(--ink)'),
    r('#attTimeCard .atc-title', 'color:#a5b4fc'),
    r('#attTimeCard .atc-sub', 'color:var(--muted)'),
    r('#attTimeCard input[type=time]', 'background:#141833;color:var(--ink);border-color:#3a3f75'),
    r('.rp-help', 'background:#1b1f45 !important;color:var(--ink) !important;border-color:#3a3f75 !important')
  ].join('');

  var css = document.createElement('style');
  css.textContent =
    '@media screen{' + dark + '}' +
    /* mobile par theme button sirf upar wali bar mein, desktop par sirf side menu wala */
    '#themeBtn2{display:none;align-items:center;justify-content:center;cursor:pointer;padding:0;}' +
    '@media(max-width:900px){#themeBtn{display:none !important;}#themeBtn2{display:inline-flex;}}' +
    '.mtop [data-lo="1"]{width:40px;height:40px;padding:0 !important;border:0;border-radius:12px;background:rgba(255,255,255,.2);color:#fff;}' +
    '.mtop [data-lo="1"] span{display:none !important;}';
  document.head.appendChild(css);

  /* ---------- Icons ---------- */
  var MOON = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  var SUN = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/>' +
    '<path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var LOGOUT = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';

  function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
  function toggle() {
    var next = isDark() ? 'light' : 'dark';
    try { localStorage.setItem(KEY, next); } catch (e) {}
    document.documentElement.setAttribute('data-theme', next);
    paint();
  }
  function paint() {
    var b = document.getElementById('themeBtn2');
    if (!b) return;
    var st = isDark() ? 'dark' : 'light';
    if (b.dataset.st === st) return;
    b.dataset.st = st;
    b.innerHTML = st === 'dark' ? SUN : MOON;
    b.title = st === 'dark' ? 'Light mode lagayein' : 'Dark mode lagayein';
    b.setAttribute('aria-label', b.title);
  }

  function looksLikeLogout(el) {
    var s = ((el.id || '') + ' ' + (el.title || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' +
      (el.getAttribute('onclick') || '') + ' ' + (el.textContent || '')).toLowerCase();
    return /log\s?out|sign\s?out|logout|🚪|⏻|exit/.test(s);
  }

  /* ---------- Mobile top bar (.mtop) mein button lagana ---------- */
  function ensure() {
    var top = document.querySelector('.mtop');
    var b = document.getElementById('themeBtn2');
    if (!top) { if (b) b.remove(); return; }

    if (!b) {
      b = document.createElement('button');
      b.id = 'themeBtn2';
      b.type = 'button';
      b.className = 'icon-btn';
      b.onclick = toggle;
    }

    var first = null, els = top.querySelectorAll('button, a');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el === b) continue;
      if (!first) first = el;
      if (el.dataset.lo !== '1' && looksLikeLogout(el)) {
        el.dataset.lo = '1';
        el.title = 'Logout';
        el.setAttribute('aria-label', 'Logout');
        el.innerHTML = LOGOUT;
      }
    }

    var host = first ? first.parentNode : top;
    if (b.parentNode !== host) {
      if (first) host.insertBefore(b, first); else host.appendChild(b);
    }
    paint();
  }

  function start() {
    var timer = null;
    new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () { timer = null; ensure(); }, 80);
    }).observe(document.body, { childList: true, subtree: true });
    setInterval(ensure, 600);
    ensure();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= THEME BUTTON FIX: ek hi button, flicker nahi (paste at the very END of app.js) ================= */
(function () {
  var KEY = 'portalTheme';

  var css = document.createElement('style');
  css.textContent =
    /* purane dono buttons hamesha chhupe rahein */
    '#themeBtn,#themeBtn2{display:none !important;}' +
    /* desktop: side menu wala */
    '.thm-side{display:flex;align-items:center;gap:10px;width:100%;background:none;border:none;color:rgba(255,255,255,.85);' +
    'font-family:inherit;text-align:left;padding:9px 12px;border-radius:10px;cursor:pointer;font-size:.88rem;}' +
    '.thm-side:hover{background:rgba(255,255,255,.12);}' +
    '.thm-side svg{flex:0 0 auto;}' +
    /* mobile: upar wali bar wala */
    '.thm-top{display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0;}';
  document.head.appendChild(css);

  var MOON = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  var SUN = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/>' +
    '<path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';

  function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }

  function toggle() {
    var next = isDark() ? 'light' : 'dark';
    try { localStorage.setItem(KEY, next); } catch (e) {}
    document.documentElement.setAttribute('data-theme', next);
    paintAll();
  }

  function paint(b) {
    var st = isDark() ? 'dark' : 'light';
    if (b.dataset.st === st) return;
    b.dataset.st = st;
    var icon = st === 'dark' ? SUN : MOON;
    b.innerHTML = b.classList.contains('thm-side')
      ? icon + '<span>' + (st === 'dark' ? 'Light mode' : 'Dark mode') + '</span>'
      : icon;
    b.title = st === 'dark' ? 'Light mode lagayein' : 'Dark mode lagayein';
    b.setAttribute('aria-label', b.title);
  }
  function paintAll() {
    var bs = document.querySelectorAll('.thm-side,.thm-top');
    for (var i = 0; i < bs.length; i++) paint(bs[i]);
  }

  function make(cls) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.onclick = toggle;
    return b;
  }
  function isOld(el) { return el.id === 'themeBtn' || el.id === 'themeBtn2'; }
  function isMine(el) { return el.classList.contains('thm-side') || el.classList.contains('thm-top'); }
  function looksLikeLogout(el) {
    var s = ((el.id || '') + ' ' + (el.title || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' +
      (el.getAttribute('onclick') || '') + ' ' + (el.textContent || '')).toLowerCase();
    return /log\s?out|sign\s?out|logout|🚪|⏻|exit/.test(s);
  }
  function dedupe(cls) {
    var all = document.querySelectorAll('.' + cls);
    for (var i = 1; i < all.length; i++) all[i].remove();
  }

  function ensure() {
    /* ---- Desktop: side menu, Logout se pehle ---- */
    var foot = document.querySelector('.side-foot');
    if (foot) {
      dedupe('thm-side');
      var s = foot.querySelector('.thm-side');
      if (!s) s = make('thm-side');
      var lo = null, els = foot.querySelectorAll('button,a');
      for (var i = 0; i < els.length; i++) {
        if (isMine(els[i]) || isOld(els[i])) continue;
        if (looksLikeLogout(els[i])) { lo = els[i]; break; }
      }
      if (lo) {
        if (s.nextElementSibling !== lo) lo.parentNode.insertBefore(s, lo);
      } else if (s.parentNode !== foot) {
        foot.appendChild(s);
      }
    }

    /* ---- Mobile: upar wali bar ---- */
    var top = document.querySelector('.mtop');
    if (top) {
      dedupe('thm-top');
      var t = top.querySelector('.thm-top');
      if (!t) t = make('icon-btn thm-top');
      var first = null, es = top.querySelectorAll('button,a');
      for (var j = 0; j < es.length; j++) {
        if (isMine(es[j]) || isOld(es[j])) continue;
        first = es[j]; break;
      }
      if (first) {
        if (t.nextElementSibling !== first) first.parentNode.insertBefore(t, first);
      } else if (t.parentNode !== top) {
        top.appendChild(t);
      }
    }
    paintAll();
  }

  function start() {
    var timer = null;
    new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () { timer = null; ensure(); }, 120);
    }).observe(document.body, { childList: true, subtree: true });
    ensure();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= MOBILE TOP BAR: password, dark mode, logout ek level par (paste at the very END of app.js) ================= */
(function () {
  var css = document.createElement('style');
  css.textContent =
    '@media(max-width:900px){' +
      '.mtop{align-items:center !important;}' +
      '.mtop .icon-btn,.mtop [data-lo="1"],.mtop .thm-top{' +
        'display:inline-flex !important;align-items:center !important;justify-content:center !important;' +
        'width:40px !important;height:40px !important;min-width:40px;padding:0 !important;margin:0 !important;' +
        'line-height:1 !important;font-size:1.05rem;vertical-align:middle !important;' +
        'border:0 !important;border-radius:12px !important;flex:0 0 40px;box-sizing:border-box;' +
        'background:rgba(255,255,255,.2) !important;color:#fff !important;}' +
      '.mtop .icon-btn svg,.mtop [data-lo="1"] svg{display:block;margin:0;}' +
      '.mtop .icon-btn:active{transform:scale(.94);}' +
    '}';
  document.head.appendChild(css);

  // buttons jis box ke andar hain use bhi ek line mein barabar karna
  function level() {
    if (window.innerWidth > 900) return;
    var top = document.querySelector('.mtop');
    if (!top) return;
    var bs = top.querySelectorAll('button, a');
    var seen = [];
    for (var i = 0; i < bs.length; i++) {
      var p = bs[i].parentNode;
      if (p && seen.indexOf(p) === -1) {
        seen.push(p);
        p.style.display = 'flex';
        p.style.alignItems = 'center';
        p.style.gap = '6px';
      }
    }
  }

  function start() {
    var timer = null;
    new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () { timer = null; level(); }, 150);
    }).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', level);
    level();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= "PICHLE DIN" SECTION ARROWS (paste at the very END of app.js) ================= */
(function () {
  var MN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var taken = null;          // abhi dikhaye ja rahe din ki attendance li gayi ya nahi
  var lastDate = '', busy = false;

  // date bar wale purane arrows chhupa do (ab arrows is section mein hain)
  var css = document.createElement('style');
  css.textContent =
    '.icon-btn.dayNav{display:none !important;}' +
    '#trendNav{display:inline-flex;align-items:center;gap:8px;margin-left:auto;}' +
    '#trendNav .tn-btn{width:34px;height:34px;border-radius:10px;border:0;display:inline-flex;align-items:center;justify-content:center;' +
    'cursor:pointer;padding:0;background:#eef0ff;color:var(--primary);transition:.2s;}' +
    '#trendNav .tn-btn:hover:not(:disabled){background:var(--primary);color:#fff;}' +
    '#trendNav .tn-btn:disabled{opacity:.35;cursor:not-allowed;}' +
    '#trendNav .tn-lbl{font-size:.82rem;font-weight:600;min-width:74px;text-align:center;color:var(--ink);}' +
    'html[data-theme="dark"] #trendNav .tn-btn{background:#262c55;color:#a5b4fc;}' +
    'html[data-theme="dark"] #trendNav .tn-btn:hover:not(:disabled){background:var(--primary);color:#fff;}';
  document.head.appendChild(css);

  var LEFT = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
  var RIGHT = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';

  function getToken() {
    var stores = [window.localStorage, window.sessionStorage];
    for (var s = 0; s < stores.length; s++) {
      try {
        for (var i = 0; i < stores[s].length; i++) {
          var v = stores[s].getItem(stores[s].key(i)) || '';
          var m = v.match(/eyJ[\w-]+\.[\w-]+\.[\w-]+/);
          if (m) return m[0];
        }
      } catch (e) {}
    }
    return '';
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return iso(new Date()); }
  function shift(s, n) { var p = s.split('-'); return iso(new Date(+p[0], +p[1] - 1, +p[2] + n)); }
  function nice(s) { var p = s.split('-'); return (+p[2]) + ' ' + MN[+p[1] - 1] + ' ' + p[0]; }
  function visible(el) { return el && el.offsetParent !== null; }

  function dashDate() {
    var ins = document.querySelectorAll('input[type="date"]'), d = null;
    for (var i = 0; i < ins.length; i++) {
      if (visible(ins[i]) && !ins[i].closest('#attTimeCard')) { d = ins[i]; break; }
    }
    if (!d) return null;
    var ms = document.querySelectorAll('input[type="month"]');
    for (var m = 0; m < ms.length; m++) if (visible(ms[m])) return null;
    var bs = document.querySelectorAll('button');
    for (var b = 0; b < bs.length; b++) {
      if (/save/i.test(bs[b].textContent) && visible(bs[b]) && !bs[b].closest('#attTimeCard,#trendNav')) return null;
    }
    return d;
  }

  function mk(cls, html, title) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'tn-btn ' + cls;
    b.innerHTML = html;
    b.title = title;
    b.setAttribute('aria-label', title);
    return b;
  }

  function go(delta) {
    var d = dashDate();
    if (!d) return;
    var cur = d.value || today();
    var nxt = shift(cur, delta);
    if (delta > 0 && (nxt > today() || taken !== true)) return;
    d.value = nxt;
    d.dispatchEvent(new Event('change', { bubbles: true }));
    taken = null;
    refresh(true);
  }

  function ensure() {
    var d = dashDate();
    var nav = document.getElementById('trendNav');
    var trend = document.querySelector('.trend');
    if (!d || !trend || !visible(trend)) { if (nav) nav.remove(); return; }
    if (nav && document.body.contains(nav) && nav.closest('.card') === trend.closest('.card')) return;
    if (nav) nav.remove();

    var card = trend.closest('.card') || trend.parentNode;
    var head = card.querySelector('.card-head');
    nav = document.createElement('div');
    nav.id = 'trendNav';
    var prev = mk('tn-prev', LEFT, 'Pichla din');
    var next = mk('tn-next', RIGHT, 'Agla din');
    var lbl = document.createElement('span');
    lbl.className = 'tn-lbl';
    nav.appendChild(prev); nav.appendChild(lbl); nav.appendChild(next);
    prev.onclick = function () { go(-1); };
    next.onclick = function () { go(1); };

    if (head) {
      head.appendChild(nav);
    } else {
      var wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;justify-content:flex-end;margin-bottom:10px';
      wrap.appendChild(nav);
      trend.parentNode.insertBefore(wrap, trend);
    }
    lastDate = '';
    refresh(true);
  }

  function paint() {
    var d = dashDate(), nav = document.getElementById('trendNav');
    if (!d || !nav) return;
    var cur = d.value || today();
    var lbl = nav.querySelector('.tn-lbl'), next = nav.querySelector('.tn-next');
    var t = nice(cur);
    if (lbl.textContent !== t) lbl.textContent = t;

    var msg, off = true;
    if (shift(cur, 1) > today()) msg = 'Aaj ke baad ka din nahi dekh sakte';
    else if (taken === null) msg = 'Check ho raha hai...';
    else if (taken === false) msg = 'Is din ki attendance abhi nahi li gayi, is liye agla din nahi khul sakta';
    else { msg = 'Agla din'; off = false; }
    if (next.disabled !== off) next.disabled = off;
    if (next.title !== msg) { next.title = msg; next.setAttribute('aria-label', msg); }
  }

  async function refresh(force) {
    var d = dashDate();
    if (!d) return;
    var cur = d.value || today();
    if (!force && cur === lastDate) { paint(); return; }
    if (busy) return;
    busy = true;
    lastDate = cur;
    try {
      var r = await fetch('/api/dashboard?date=' + cur, { headers: { 'Authorization': 'Bearer ' + getToken() } });
      if (r.ok) { var j = await r.json(); taken = !!j.taken; }
    } catch (e) {}
    busy = false;
    paint();
  }

  function start() {
    var timer = null;
    new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () { timer = null; ensure(); refresh(false); paint(); }, 100);
    }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('change', function () { setTimeout(function () { refresh(false); }, 200); }, true);
    document.addEventListener('click', function () { setTimeout(function () { refresh(false); }, 400); }, true);
    setInterval(function () { refresh(true); }, 20000);
    ensure();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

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

/* ================= SAT/SUN CHHUTTI (self-contained) (paste at the very END of app.js) ================= */
(function () {
  if (window.__wk5b) return;
  window.__wk5b = true;

  var DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

  var css = document.createElement('style');
  css.textContent =
    '.banner.hol{background:#e0f2fe;color:#075985;border:1px solid #7dd3fc;}' +
    'html[data-theme="dark"] .banner.hol{background:rgba(14,165,233,.16);color:#7dd3fc;border-color:rgba(125,211,252,.4);}' +
    '#holidayNote{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:14px 18px;margin-bottom:18px;border-radius:14px;' +
    'background:#e0f2fe;color:#075985;border:1px solid #7dd3fc;font-weight:500;font-size:.92rem;}' +
    '#holidayNote button{border:0;border-radius:10px;padding:8px 14px;font-weight:700;font-size:.82rem;cursor:pointer;color:#fff;font-family:inherit;' +
    'background:linear-gradient(135deg,#0284c7,#0ea5e9);}' +
    'html[data-theme="dark"] #holidayNote{background:rgba(14,165,233,.16);color:#7dd3fc;border-color:rgba(125,211,252,.4);}' +
    '#view.is-off .att-row,#view.is-off .savebar{opacity:.35;pointer-events:none;filter:grayscale(.6);}' +
    '#attTimeCard .atc-days{font-size:12px;font-weight:600;color:#0369a1;margin-top:4px;}' +
    'html[data-theme="dark"] #attTimeCard .atc-days{color:#7dd3fc;}';
  document.head.appendChild(css);

  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return iso(new Date()); }
  function shift(s, n) { var p = s.split('-'); return iso(new Date(+p[0], +p[1] - 1, +p[2] + n)); }
  function dow(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).getDay(); }
  function isOff(s) { if (!s) return false; var w = dow(s); return w === 0 || w === 6; }
  function prevWork(s) { var x = shift(s, -1); while (isOff(x)) x = shift(x, -1); return x; }
  function nextWork(s) { var x = shift(s, 1); while (isOff(x)) x = shift(x, 1); return x; }
  function visible(el) { return el && el.offsetParent !== null; }
  function ours(el) { return el.closest && el.closest('#attTimeCard,#attRemPanel,#attRemBanner,#trendNav,#holidayNote'); }
  function setDate(input, v) { input.value = v; input.dispatchEvent(new Event('change', { bubbles: true })); }

  function dateInput() {
    var ins = document.querySelectorAll('input[type="date"]');
    for (var i = 0; i < ins.length; i++) if (visible(ins[i]) && !ours(ins[i])) return ins[i];
    return null;
  }
  function saveBtn() {
    var bs = document.querySelectorAll('button');
    for (var i = 0; i < bs.length; i++)
      if (/save/i.test(bs[i].textContent) && visible(bs[i]) && !ours(bs[i])) return bs[i];
    return null;
  }
  function monthVisible() {
    var ms = document.querySelectorAll('input[type="month"]');
    for (var m = 0; m < ms.length; m++) if (visible(ms[m])) return true;
    return false;
  }
  function pageKind() {
    var d = dateInput();
    if (!d || monthVisible()) return { kind: '' };
    var s = saveBtn();
    return s ? { kind: 'att', d: d, save: s } : { kind: 'dash', d: d };
  }

  /* Dashboard: "attendance nahi li gayi" wale banner ko Sat/Sun par "chhutti" bana do.
     Din ka naam banner ke apne text (Saturday, 5 December ...) se hi liya jata hai. */
  function fixDash() {
    var v = document.getElementById('view') || document.body;
    var bs = v.querySelectorAll('.banner');
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i];
      if (b.classList.contains('hol')) continue;
      var t = b.textContent || '';
      var m = t.match(/(Saturday|Sunday)/i);
      if (m && /nahi li gayi|abhi nahi/i.test(t)) {
        var name = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
        b.className = 'banner hol';
        b.dataset.hol = '1';
        b.innerHTML = '🏖️ <b>' + name + '</b> ko school ki chhutti hai. Is din attendance nahi li jati.';
      }
    }
  }

  /* Attendance page: Sat/Sun par band */
  function fixAtt(p) {
    var v = document.getElementById('view');
    var note = document.getElementById('holidayNote');
    var cur = p.d.value || today();
    if (!isOff(cur)) {
      if (note) note.remove();
      if (v) v.classList.remove('is-off');
      if (p.save.dataset.offlock === '1') { p.save.disabled = false; delete p.save.dataset.offlock; }
      return;
    }
    if (v) v.classList.add('is-off');
    if (!p.save.disabled) { p.save.disabled = true; p.save.dataset.offlock = '1'; }
    if (note && note.dataset.d === cur) return;
    if (note) note.remove();
    note = document.createElement('div');
    note.id = 'holidayNote';
    note.dataset.d = cur;
    note.innerHTML = '<span>🏖️ <b>' + DAYS[dow(cur)] + '</b> ko school ki chhutti hoti hai. Is din attendance nahi li jati.</span>' +
      '<button type="button">◀ Pichle kaam wale din par jayein</button>';
    note.querySelector('button').onclick = function () {
      var d = dateInput();
      if (d) setDate(d, prevWork(d.value || today()));
    };
    var head = v && v.querySelector('.page-head');
    if (head && head.parentNode) head.parentNode.insertBefore(note, head.nextSibling);
    else if (v) v.insertBefore(note, v.firstChild);
  }

  /* Time card mein "School ke din" */
  function fixCard() {
    var info = document.querySelector('#attTimeCard .atc-info');
    if (info && !info.querySelector('.atc-days')) {
      var x = document.createElement('div');
      x.className = 'atc-days';
      x.textContent = '📅 School ke din: Monday se Friday (Saturday aur Sunday chhutti)';
      info.appendChild(x);
    }
  }

  /* Pichle din ke arrows: Sat/Sun skip */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#trendNav .tn-btn');
    if (!b || b.disabled) return;
    var p = pageKind();
    if (p.kind !== 'dash') return;
    e.stopImmediatePropagation();
    e.preventDefault();
    var cur = p.d.value || today();
    if (b.classList.contains('tn-prev')) setDate(p.d, prevWork(cur));
    else { var n = nextWork(cur); if (n <= today()) setDate(p.d, n); }
  }, true);

  function run() {
    var p = pageKind();
    if (p.kind === 'att') fixAtt(p);
    else {
      var note = document.getElementById('holidayNote'); if (note) note.remove();
      var v = document.getElementById('view'); if (v) v.classList.remove('is-off');
      if (p.kind === 'dash') fixDash();
    }
    fixCard();
  }

  function start() {
    var timer = null;
    new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () { timer = null; run(); }, 80);
    }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('change', function () { setTimeout(run, 150); }, true);
    setInterval(run, 1000);
    run();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= STUDENT LIST: Sat/Sun CHHUTTI (paste at the very END of app.js) ================= */
(function () {
  if (window.__wk5c) return;
  window.__wk5c = true;

  var DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

  var css = document.createElement('style');
  css.textContent =
    '#holListNote{display:flex;align-items:flex-start;gap:10px;padding:12px 16px;margin-bottom:14px;border-radius:12px;' +
    'background:#e0f2fe;color:#075985;border:1px solid #7dd3fc;font-size:.88rem;font-weight:500;line-height:1.6;}' +
    'html[data-theme="dark"] #holListNote{background:rgba(14,165,233,.16);color:#7dd3fc;border-color:rgba(125,211,252,.4);}' +
    '.filters.wk-hol .chip:not(:first-child){display:none !important;}' +
    '.stu .tag[data-hol="1"]{background:#e0f2fe !important;color:#0369a1 !important;}' +
    'html[data-theme="dark"] .stu .tag[data-hol="1"]{background:rgba(14,165,233,.2) !important;color:#7dd3fc !important;}';
  document.head.appendChild(css);

  function pad(n) { return String(n).padStart(2, '0'); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dow(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).getDay(); }
  function isOff(s) { var w = dow(s); return w === 0 || w === 6; }
  function visible(el) { return el && el.offsetParent !== null; }
  function ours(el) { return el.closest && el.closest('#attTimeCard,#attRemPanel,#attRemBanner,#trendNav,#holidayNote'); }

  function dashDate() {
    var ins = document.querySelectorAll('input[type="date"]'), d = null;
    for (var i = 0; i < ins.length; i++) if (visible(ins[i]) && !ours(ins[i])) { d = ins[i]; break; }
    if (!d) return null;
    var ms = document.querySelectorAll('input[type="month"]');
    for (var m = 0; m < ms.length; m++) if (visible(ms[m])) return null;
    var bs = document.querySelectorAll('button');
    for (var b = 0; b < bs.length; b++)
      if (/save/i.test(bs[b].textContent) && visible(bs[b]) && !ours(bs[b])) return null;
    return d;
  }

  function undo() {
    var n = document.getElementById('holListNote'); if (n) n.remove();
    var f = document.querySelectorAll('.filters.wk-hol');
    for (var i = 0; i < f.length; i++) f[i].classList.remove('wk-hol');
    var t = document.querySelectorAll('.stu .tag[data-hol="1"]');
    for (var j = 0; j < t.length; j++) { t[j].textContent = 'Mark nahi'; t[j].removeAttribute('data-hol'); }
  }

  function run() {
    var d = dashDate();
    var grid = document.querySelector('.stu-grid');
    if (!d || !grid) { var n0 = document.getElementById('holListNote'); if (n0) n0.remove(); return; }
    var cur = d.value || today();
    if (!isOff(cur)) { undo(); return; }

    var card = grid.closest('.card') || grid.parentNode;
    var day = DAYS[dow(cur)];

    // 1) har student ka "Mark nahi" -> "Chhutti"
    var tags = grid.querySelectorAll('.stu .tag');
    for (var i = 0; i < tags.length; i++) {
      var tg = tags[i];
      if (tg.dataset.hol !== '1' && /mark\s*nahi/i.test(tg.textContent)) {
        tg.textContent = '🏖️ Chhutti';
        tg.dataset.hol = '1';
      }
    }

    // 2) Present/Absent/Leave/Baqi filters chhupa do (chhutti par in ka matlab nahi)
    var f = card.querySelector('.filters');
    if (f && !f.classList.contains('wk-hol')) f.classList.add('wk-hol');

    // 3) samjhane wala note
    var note = document.getElementById('holListNote');
    if (note && note.dataset.d === cur && card.contains(note)) return;
    if (note) note.remove();
    note = document.createElement('div');
    note.id = 'holListNote';
    note.dataset.d = cur;
    note.innerHTML = '<span style="font-size:1.2rem">🏖️</span><span><b>' + day + '</b> ko school ki chhutti hai, is liye is din kisi ki attendance nahi li gayi. ' +
      '<b>"Chhutti"</b> ka matlab hai ke bachay absent nahi hain, bas school band hai.</span>';
    var anchor = card.querySelector('.filters') || grid;
    anchor.parentNode.insertBefore(note, anchor);
  }

  function start() {
    var timer = null;
    new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () { timer = null; run(); }, 80);
    }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('change', function () { setTimeout(run, 200); }, true);
    setInterval(run, 1000);
    run();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= PICHLE DIN ARROWS: SAAF + EK EK DIN (paste at the very END of app.js) ================= */
(function () {
  if (window.__wk5f) return;
  window.__wk5f = true;

  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return iso(new Date()); }
  function shift(s, n) { var p = s.split('-'); return iso(new Date(+p[0], +p[1] - 1, +p[2] + n)); }
  function visible(el) { return el && el.offsetParent !== null; }
  function ours(el) { return el.closest && el.closest('#attTimeCard,#attRemPanel,#attRemBanner,#trendNav,#holidayNote'); }

  function dashDate() {
    var ins = document.querySelectorAll('input[type="date"]'), d = null;
    for (var i = 0; i < ins.length; i++) if (visible(ins[i]) && !ours(ins[i])) { d = ins[i]; break; }
    if (!d) return null;
    var ms = document.querySelectorAll('input[type="month"]');
    for (var m = 0; m < ms.length; m++) if (visible(ms[m])) return null;
    var bs = document.querySelectorAll('button');
    for (var b = 0; b < bs.length; b++)
      if (/save/i.test(bs[b].textContent) && visible(bs[b]) && !ours(bs[b])) return null;
    return d;
  }

  /* Click: sab purane handlers se pehle, sirf EK din aage ya peeche */
  window.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('#trendNav .tn-btn');
    if (!btn) return;
    var d = dashDate();
    if (!d) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (btn.disabled) return;
    var cur = d.value || today();
    var go = btn.classList.contains('tn-prev') ? shift(cur, -1) : shift(cur, 1);
    if (go > today()) return;
    d.value = go;
    d.dispatchEvent(new Event('change', { bubbles: true }));
  }, true);

  /* ▶ sirf tab band jab agla din aaj se aage ho. Purana code isay band kare to foran khol do */
  function fixNext() {
    var d = dashDate(), nav = document.getElementById('trendNav');
    if (!d || !nav) return;
    var next = nav.querySelector('.tn-next');
    if (!next) return;
    var cur = d.value || today();
    var shouldOff = shift(cur, 1) > today();
    if (next.disabled !== shouldOff) next.disabled = shouldOff;
    var t = shouldOff ? 'Aaj ke baad ka din nahi dekh sakte' : 'Agla din';
    if (next.title !== t) { next.title = t; next.setAttribute('aria-label', t); }
  }

  function start() {
    new MutationObserver(fixNext).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
    document.addEventListener('change', function () { setTimeout(fixNext, 0); setTimeout(fixNext, 300); }, true);
    setInterval(fixNext, 500);
    fixNext();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= SMOOTH DIN BADALNA v2 (paste at the very END of app.js) ================= */
(function () {
  if (window.__wk5g) return;
  window.__wk5g = true;

  var css = document.createElement('style');
  css.textContent =
    /* purane animation block (agar paste hua ho) ko band karo */
    '#view.dn-wait > *{opacity:1 !important;transition:none !important;}' +
    '#view.dn-in-next > *,#view.dn-in-prev > *{animation:none !important;}' +
    /* naya dim */
    '#view.dnx-wait > :not(.page-head):not(.datebar){opacity:.35;transition:opacity .25s ease;pointer-events:none;}';
  document.head.appendChild(css);

  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function visible(el) { return el && el.offsetParent !== null; }
  function ours(el) { return el.closest && el.closest('#attTimeCard,#attRemPanel,#attRemBanner,#trendNav,#holidayNote'); }

  function dashDate() {
    var ins = document.querySelectorAll('input[type="date"]'), d = null;
    for (var i = 0; i < ins.length; i++) if (visible(ins[i]) && !ours(ins[i])) { d = ins[i]; break; }
    if (!d) return null;
    var ms = document.querySelectorAll('input[type="month"]');
    for (var m = 0; m < ms.length; m++) if (visible(ms[m])) return null;
    var bs = document.querySelectorAll('button');
    for (var b = 0; b < bs.length; b++)
      if (/save/i.test(bs[b].textContent) && visible(bs[b]) && !ours(bs[b])) return null;
    return d;
  }

  var lastVal = '', dir = 'next', busy = false;
  var view = null, quiet = null, cap = null, minTimer = null, startedAt = 0, scrollY = 0;

  function finish() {
    clearTimeout(quiet); clearTimeout(cap);
    quiet = cap = null;
    if (!busy || !view) return;
    var wait = 260 - (Date.now() - startedAt);       // kam az kam thori der dim rahe
    if (wait > 0) { quiet = setTimeout(finish, wait); return; }
    busy = false;

    view.classList.remove('dnx-wait');
    window.scrollTo(0, scrollY);                     // scroll upar na kood jaye

    if (!reduce) {
      var x = dir === 'prev' ? -26 : 26;
      var kids = view.children, n = 0;
      for (var i = 0; i < kids.length; i++) {
        var k = kids[i];
        if (k.classList.contains('page-head') || k.classList.contains('datebar')) continue;
        if (!k.animate || k.offsetParent === null) continue;
        k.animate(
          [{ opacity: 0, transform: 'translateX(' + x + 'px)' }, { opacity: 1, transform: 'translateX(0)' }],
          { duration: 380, delay: Math.min(n, 6) * 45, easing: 'cubic-bezier(.22,.8,.3,1)', fill: 'backwards' }
        );
        n++;
      }
      view.style.overflowX = 'clip';
    }
    clearTimeout(minTimer);
    minTimer = setTimeout(function () {              // height wapas free
      if (!view) return;
      view.style.minHeight = '';
      view.style.overflowX = '';
    }, 900);
  }

  /* date badli (arrow se ya date picker se) */
  document.addEventListener('change', function (e) {
    var d = dashDate();
    if (!d || e.target !== d) return;
    var now = d.value || '';
    if (!now || now === lastVal) return;
    dir = (lastVal && now < lastVal) ? 'prev' : 'next';
    lastVal = now;

    view = document.getElementById('view');
    if (!view) return;
    busy = true;
    startedAt = Date.now();
    scrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
    view.style.minHeight = view.offsetHeight + 'px'; // height na ghate
    view.classList.add('dnx-wait');
    clearTimeout(quiet); clearTimeout(cap);
    cap = setTimeout(finish, 1500);                  // kuch bhi ho, dim zaroor hatega
    quiet = setTimeout(finish, 700);                 // agar content mein koi change na aaye
  }, true);

  function start() {
    new MutationObserver(function () {
      if (!busy) return;
      clearTimeout(quiet);
      quiet = setTimeout(finish, 180);               // content aa gaya, ab slide
    }).observe(document.body, { childList: true, subtree: true });

    setInterval(function () {
      if (busy) return;
      var d = dashDate();
      if (d && d.value) lastVal = d.value;
    }, 300);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= FADE + SLIDE ANIMATION v3 (paste at the very END of app.js) ================= */
(function () {
  if (window.__wk5h) return;
  window.__wk5h = true;

  /* purane animation blocks (agar paste hue hon) ka dim band */
  var css = document.createElement('style');
  css.textContent =
    '#view.dnx-wait > *,#view.dn-wait > *{opacity:1 !important;pointer-events:auto !important;transition:none !important;}';
  document.head.appendChild(css);

  var FADE_OUT = 220, FADE_IN = 480, LOW = 0.25;
  var busy = false, dir = 'next', outAnim = null, quiet = null, cap = null;
  var t0 = 0, scrollY = 0, hintDir = '', hintAt = 0, lastVals = {};

  function getView() { return document.getElementById('view'); }

  function begin(d) {
    var v = getView();
    if (!v || !v.animate) return;
    if (busy) { extend(); return; }
    busy = true;
    dir = d || 'next';
    t0 = Date.now();
    scrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
    v.style.minHeight = v.offsetHeight + 'px';
    document.body.style.overflowX = 'hidden';
    outAnim = v.animate([{ opacity: 1 }, { opacity: LOW }],
      { duration: FADE_OUT, easing: 'ease-out', fill: 'forwards' });
    extend();
    clearTimeout(cap);
    cap = setTimeout(finish, 1500);
  }

  function extend() {
    clearTimeout(quiet);
    quiet = setTimeout(finish, 450);
  }

  function finish() {
    if (!busy) return;
    var wait = FADE_OUT + 40 - (Date.now() - t0);
    if (wait > 0) { clearTimeout(quiet); quiet = setTimeout(finish, wait); return; }
    clearTimeout(quiet); clearTimeout(cap);
    busy = false;
    var v = getView();
    if (outAnim) { outAnim.cancel(); outAnim = null; }
    if (v) {
      var x = dir === 'prev' ? -28 : 28;
      v.animate(
        [{ opacity: LOW, transform: 'translateX(' + x + 'px)' }, { opacity: 1, transform: 'translateX(0)' }],
        { duration: FADE_IN, easing: 'cubic-bezier(.22,.8,.3,1)' }
      );
      window.scrollTo(0, scrollY);
      setTimeout(function () {
        v.style.minHeight = '';
        document.body.style.overflowX = '';
      }, FADE_IN + 60);
    } else {
      document.body.style.overflowX = '';
    }
  }

  /* 1) ◀ ▶ click */
  window.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#trendNav .tn-btn');
    if (!b || b.disabled) return;
    hintDir = b.classList.contains('tn-prev') ? 'prev' : 'next';
    hintAt = Date.now();
    begin(hintDir);
  }, true);

  /* 2) date badalna (picker ya arrow) */
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (!el || el.type !== 'date') return;
    if (el.closest && el.closest('#attTimeCard,#attRemPanel,#attRemBanner')) return;
    var key = el.id || 'date';
    var now = el.value || '';
    var before = lastVals[key] || '';
    lastVals[key] = now;
    var d = (Date.now() - hintAt < 800 && hintDir) ? hintDir : ((before && now < before) ? 'prev' : 'next');
    begin(d);
  }, true);

  function remember() {
    var ins = document.querySelectorAll('input[type="date"]');
    for (var i = 0; i < ins.length; i++) {
      var k = ins[i].id || 'date';
      if (!busy && ins[i].value) lastVals[k] = ins[i].value;
    }
  }

  function start() {
    new MutationObserver(function (list) {
      if (!busy) return;
      var v = getView();
      for (var i = 0; i < list.length; i++) {
        if (v && v.contains(list[i].target)) { extend(); return; }
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    setInterval(remember, 300);
    remember();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

/* ================= DIN BADALNA: ARROWS + FADE/SLIDE (FINAL) (paste at the very END of app.js) ================= */
(function () {
  if (window.__wkFinal) return;
  window.__wkFinal = true;

  var css = document.createElement('style');
  css.textContent = '#view.dnf > :not(.page-head):not(.datebar){opacity:.2;transition:opacity .25s ease;pointer-events:none;}';
  document.head.appendChild(css);

  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return iso(new Date()); }
  function shift(s, n) { var p = s.split('-'); return iso(new Date(+p[0], +p[1] - 1, +p[2] + n)); }
  function visible(el) { return el && el.offsetParent !== null; }
  function ours(el) { return el.closest && el.closest('#attTimeCard,#attRemPanel,#attRemBanner,#trendNav,#holidayNote'); }
  function getView() { return document.getElementById('view'); }

  function dashDate() {
    var ins = document.querySelectorAll('input[type="date"]'), d = null;
    for (var i = 0; i < ins.length; i++) if (visible(ins[i]) && !ours(ins[i])) { d = ins[i]; break; }
    if (!d) return null;
    var ms = document.querySelectorAll('input[type="month"]');
    for (var m = 0; m < ms.length; m++) if (visible(ms[m])) return null;
    var bs = document.querySelectorAll('button');
    for (var b = 0; b < bs.length; b++)
      if (/save/i.test(bs[b].textContent) && visible(bs[b]) && !ours(bs[b])) return null;
    return d;
  }

  var hint = '', hintAt = 0;

  /* ---- ◀ ▶ : sirf EK din aage/peeche ---- */
  window.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('#trendNav .tn-btn');
    if (!btn) return;
    var d = dashDate();
    if (!d) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (btn.disabled) return;
    var prev = btn.classList.contains('tn-prev');
    var go = shift(d.value || today(), prev ? -1 : 1);
    if (go > today()) return;
    hint = prev ? 'prev' : 'next'; hintAt = Date.now();
    d.value = go;
    d.dispatchEvent(new Event('change', { bubbles: true }));
  }, true);

  function fixNext() {
    var d = dashDate(), nav = document.getElementById('trendNav');
    if (!d || !nav) return;
    var next = nav.querySelector('.tn-next');
    if (!next) return;
    var off = shift(d.value || today(), 1) > today();
    if (next.disabled !== off) next.disabled = off;
  }

  /* ---- animation ---- */
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var busy = false, dir = 'next', t0 = 0, quiet = null, cap = null, scrollY = 0;

  function begin(d) {
    var v = getView();
    if (!v) return;
    dir = d;
    if (busy) { bump(); return; }
    busy = true;
    t0 = Date.now();
    scrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
    v.style.minHeight = v.offsetHeight + 'px';
    v.classList.add('dnf');
    bump();
    clearTimeout(cap);
    cap = setTimeout(finish, 1800);
  }
  function bump() { clearTimeout(quiet); quiet = setTimeout(finish, 250); }

  function finish() {
    if (!busy) return;
    var wait = 350 - (Date.now() - t0);
    if (wait > 0) { clearTimeout(quiet); quiet = setTimeout(finish, wait); return; }
    clearTimeout(quiet); clearTimeout(cap);
    busy = false;
    var v = getView();
    document.querySelectorAll('.dnf').forEach(function (x) { x.classList.remove('dnf'); });
    if (!v) return;
    window.scrollTo(0, scrollY);
    if (!reduce) {
      var x = dir === 'prev' ? -36 : 36, n = 0;
      document.body.style.overflowX = 'hidden';
      for (var i = 0; i < v.children.length; i++) {
        var k = v.children[i];
        if (k.classList.contains('page-head') || k.classList.contains('datebar')) continue;
        if (!k.animate || k.offsetParent === null) continue;
        k.animate(
          [{ opacity: 0, transform: 'translateX(' + x + 'px)' }, { opacity: 1, transform: 'translateX(0)' }],
          { duration: 500, delay: Math.min(n, 6) * 60, easing: 'cubic-bezier(.22,.8,.3,1)', fill: 'backwards' }
        );
        n++;
      }
      setTimeout(function () { document.body.style.overflowX = ''; }, 500 + 6 * 60 + 100);
    }
    setTimeout(function () { var vv = getView(); if (vv) vv.style.minHeight = ''; }, 800);
  }

  /* date badalne ki pehchan: date input ki value YA "Pichle din" wale label ka text */
  var lastKey = '', lastVal = '';
  function poll() {
    var nav = document.getElementById('trendNav');
    var lbl = nav && nav.querySelector('.tn-lbl');
    var d = dashDate();
    var val = d ? (d.value || '') : '';
    var key = (val || '') + '|' + (lbl ? lbl.textContent : '');
    if (!d && !lbl) { lastKey = ''; lastVal = ''; return; }
    if (lastKey && key !== lastKey) {
      var dr = (Date.now() - hintAt < 1500 && hint) ? hint : ((lastVal && val && val < lastVal) ? 'prev' : 'next');
      begin(dr);
    }
    lastKey = key;
    if (val) lastVal = val;
    fixNext();
  }

  /* test ke liye: Console mein  __dayAnim('prev')  ya  __dayAnim('next') */
  window.__dayAnim = function (dr) { begin(dr || 'next'); };

  function start() {
    new MutationObserver(function (list) {
      if (!busy) return;
      var v = getView();
      for (var i = 0; i < list.length; i++)
        if (v && v.contains(list[i].target)) { bump(); return; }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    setInterval(poll, 60);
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