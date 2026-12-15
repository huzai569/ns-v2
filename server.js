const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DB_FILE = process.env.DB_PATH || path.join(__dirname, 'data.json');

/* ================= Data (JSON file) ================= */
let db = { users: [], students: [], attendance: {}, nextId: 1, secret: '' };
if (fs.existsSync(DB_FILE)) {
  try { db = { ...db, ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) }; }
  catch (e) { console.error('❌ data.json kharab hai, server band kar diya taake data overwrite na ho.'); process.exit(1); }
}
function save() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, DB_FILE);
}
if (!db.secret) { db.secret = crypto.randomBytes(32).toString('hex'); save(); }
const SECRET = process.env.JWT_SECRET || db.secret;

/* ================= Helpers ================= */
const clean = (s, max = 60) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, max);
const isDate = s => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
};
const maxDate = () => new Date(Date.now() + 86400000).toISOString().slice(0, 10);
/* School ki chhutti: Saturday (6) aur Sunday (0) */
const isOff = s => { const w = new Date(s + 'T00:00:00Z').getUTCDay(); return w === 0 || w === 6; };
const validUsername = u => /^[a-z0-9_.]{3,20}$/.test(u);
const validPass = p => p.length >= 6 && p.length <= 100;
const sorted = () => [...db.students].sort((a, b) => a.roll - b.roll);
const nextRoll = () => db.students.reduce((m, s) => Math.max(m, s.roll), 0) + 1;

function overall() {
  const m = {};
  for (const rec of Object.values(db.attendance))
    for (const [id, st] of Object.entries(rec.marks)) {
      const o = m[id] || (m[id] = { P: 0, A: 0, L: 0 });
      o[st]++;
    }
  return m;
}
const percentOf = o => (o && (o.P + o.A + o.L)) ? Math.round(o.P * 100 / (o.P + o.A + o.L)) : null;

/* simple rate limiter */
const hits = new Map();
const limiter = (max, ms) => (req, res, next) => {
  const k = req.ip + req.path, now = Date.now();
  let h = hits.get(k);
  if (!h || h.reset < now) { h = { n: 0, reset: now + ms }; hits.set(k, h); }
  if (++h.n > max) return res.status(429).json({ error: 'Bohat zyada koshishein, thori der baad try karein' });
  next();
};
setInterval(() => { const n = Date.now(); for (const [k, h] of hits) if (h.reset < n) hits.delete(k); }, 600000).unref();

/* ================= App ================= */
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/index.html', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/app.html', (req, res) => res.sendFile(path.join(__dirname, 'app.html')));
app.get('/style.css', (req, res) => res.sendFile(path.join(__dirname, 'style.css')));
app.get('/login.js', (req, res) => res.sendFile(path.join(__dirname, 'login.js')));
app.get('/app.js', (req, res) => res.sendFile(path.join(__dirname, 'app.js')));

const sign = u => jwt.sign({ id: u.id, tv: u.tv || 0 }, SECRET, { expiresIn: '12h' });

function auth(role) {
  return (req, res, next) => {
    const h = req.headers.authorization || '';
    const t = h.startsWith('Bearer ') ? h.slice(7) : '';
    let u;
    try {
      const p = jwt.verify(t, SECRET);
      u = db.users.find(x => x.id === p.id);
      if (!u || (u.tv || 0) !== p.tv) u = null;
    } catch (e) { u = null; }
    if (!u) return res.status(401).json({ error: 'Pehle login karein' });
    if (role && u.role !== role) return res.status(403).json({ error: 'Aapko ijazat nahi hai' });
    req.user = u;
    next();
  };
}

/* ---------- Setup & Login ---------- */
app.get('/api/status', (req, res) => res.json({ setup: db.users.length === 0 }));

app.post('/api/setup', limiter(10, 15 * 60 * 1000), (req, res) => {
  if (db.users.length) return res.status(403).json({ error: 'Setup pehle hi ho chuka hai' });
  const name = clean(req.body.name);
  const username = clean(req.body.username, 30).toLowerCase();
  const password = String(req.body.password || '');
  if (name.length < 2) return res.status(400).json({ error: 'Naam likhein' });
  if (!validUsername(username)) return res.status(400).json({ error: 'Username 3-20 characters (a-z, 0-9, _ .)' });
  if (!validPass(password)) return res.status(400).json({ error: 'Password kam az kam 6 characters ka ho' });
  db.users.push({ id: db.nextId++, name, username, hash: bcrypt.hashSync(password, 10), role: 'teacher', tv: 0 });
  save();
  res.json({ ok: true });
});

app.post('/api/login', limiter(25, 15 * 60 * 1000), (req, res) => {
  const username = clean(req.body.username, 30).toLowerCase();
  const password = String(req.body.password || '');
  const u = db.users.find(x => x.username === username);
  if (!u || !bcrypt.compareSync(password, u.hash))
    return res.status(401).json({ error: 'Username ya password galat hai' });
  res.json({ token: sign(u), user: { name: u.name, role: u.role } });
});

app.post('/api/password', auth(), (req, res) => {
  const { old, pass } = req.body || {};
  if (!bcrypt.compareSync(String(old || ''), req.user.hash)) return res.status(400).json({ error: 'Purana password galat hai' });
  if (!validPass(String(pass || ''))) return res.status(400).json({ error: 'Naya password kam az kam 6 characters ka ho' });
  req.user.hash = bcrypt.hashSync(pass, 10);
  req.user.tv = (req.user.tv || 0) + 1;
  save();
  res.json({ ok: true });
});

/* ---------- Students ---------- */
app.get('/api/students', auth(), (req, res) => {
  const o = overall();
  res.json(sorted().map(s => ({
    ...s, p: o[s.id]?.P || 0, a: o[s.id]?.A || 0, l: o[s.id]?.L || 0, percent: percentOf(o[s.id])
  })));
});

app.post('/api/students', auth('teacher'), (req, res) => {
  const name = clean(req.body.name);
  const roll = req.body.roll ? parseInt(req.body.roll) : nextRoll();
  if (name.length < 2) return res.status(400).json({ error: 'Bachay ka naam likhein' });
  if (!(roll >= 1 && roll <= 999)) return res.status(400).json({ error: 'Roll number 1 se 999 ke beech ho' });
  if (db.students.some(s => s.roll === roll)) return res.status(400).json({ error: `Roll No ${roll} pehle se maujood hai` });
  db.students.push({ id: db.nextId++, name, roll });
  save();
  res.json({ ok: true });
});

app.post('/api/students/bulk', auth('teacher'), (req, res) => {
  const names = String(req.body.names || '').split(/\r?\n|,/)
    .map(n => clean(n.replace(/^\s*\d+\s*[.)\-]\s*/, ''))).filter(n => n.length >= 2);
  if (!names.length) return res.status(400).json({ error: 'Koi naam nahi mila' });
  if (names.length > 150) return res.status(400).json({ error: 'Ek dafa mein 150 se zyada naam add nahi ho sakte' });
  const have = new Set(db.students.map(s => s.name.toLowerCase()));
  let added = 0, skipped = 0, roll = nextRoll();
  for (const n of names) {
    if (have.has(n.toLowerCase())) { skipped++; continue; }
    have.add(n.toLowerCase());
    db.students.push({ id: db.nextId++, name: n, roll: roll++ });
    added++;
  }
  save();
  res.json({ ok: true, added, skipped });
});

app.put('/api/students/:id', auth('teacher'), (req, res) => {
  const s = db.students.find(x => x.id === +req.params.id);
  if (!s) return res.status(404).json({ error: 'Student nahi mila' });
  const name = clean(req.body.name), roll = parseInt(req.body.roll);
  if (name.length < 2) return res.status(400).json({ error: 'Naam likhein' });
  if (!(roll >= 1 && roll <= 999)) return res.status(400).json({ error: 'Roll number sahi likhein' });
  if (db.students.some(x => x.roll === roll && x.id !== s.id)) return res.status(400).json({ error: `Roll No ${roll} pehle se maujood hai` });
  s.name = name; s.roll = roll;
  save();
  res.json({ ok: true });
});

app.delete('/api/students/:id', auth('teacher'), (req, res) => {
  const id = +req.params.id;
  if (!db.students.some(s => s.id === id)) return res.status(404).json({ error: 'Student nahi mila' });
  db.students = db.students.filter(s => s.id !== id);
  for (const d of Object.keys(db.attendance)) {
    delete db.attendance[d].marks[id];
    if (!Object.keys(db.attendance[d].marks).length) delete db.attendance[d];
  }
  save();
  res.json({ ok: true });
});

/* ---------- Attendance ---------- */
app.get('/api/attendance', auth(), (req, res) => {
  const date = req.query.date;
  if (!isDate(date)) return res.status(400).json({ error: 'Date galat hai' });
  const rec = db.attendance[date];
  res.json({
    date, taken: !!rec, by: rec?.by || null, at: rec?.at || null, holiday: isOff(date),
    students: sorted().map(s => ({ id: s.id, roll: s.roll, name: s.name, status: rec?.marks[s.id] || null }))
  });
});

app.post('/api/attendance', auth('teacher'), (req, res) => {
  const { date, marks } = req.body || {};
  if (!isDate(date) || date > maxDate()) return res.status(400).json({ error: 'Date galat hai (aane wali date nahi ho sakti)' });
  if (isOff(date)) return res.status(400).json({ error: 'Saturday aur Sunday ko school band hota hai, is din attendance nahi li ja sakti' });
  if (!marks || typeof marks !== 'object') return res.status(400).json({ error: 'Data galat hai' });
  const ids = new Set(db.students.map(s => String(s.id)));
  const out = {};
  for (const [k, v] of Object.entries(marks)) if (ids.has(k) && ['P', 'A', 'L'].includes(v)) out[k] = v;
  if (!Object.keys(out).length) return res.status(400).json({ error: 'Kam az kam ek bachay ki attendance mark karein' });
  db.attendance[date] = { marks: out, by: req.user.name, at: new Date().toISOString() };
  save();
  res.json({ ok: true, saved: Object.keys(out).length });
});

/* ---------- Dashboard ---------- */
app.get('/api/dashboard', auth(), (req, res) => {
  const date = req.query.date;
  if (!isDate(date)) return res.status(400).json({ error: 'Date galat hai' });
  const rec = db.attendance[date];
  const marks = rec ? rec.marks : {};
  const students = sorted();
  const list = students.map(s => ({ id: s.id, roll: s.roll, name: s.name, status: marks[s.id] || null }));
  const counts = { P: 0, A: 0, L: 0, U: 0 };
  list.forEach(s => counts[s.status || 'U']++);

  const trend = Object.keys(db.attendance).filter(d => d <= date).sort().slice(-7).map(d => {
    const m = db.attendance[d].marks;
    let p = 0, a = 0, l = 0;
    for (const s of students) { const x = m[s.id]; if (x === 'P') p++; else if (x === 'A') a++; else if (x === 'L') l++; }
    return { date: d, p, a, l };
  });

  const o = overall();
  const low = students.map(s => ({ id: s.id, roll: s.roll, name: s.name, percent: percentOf(o[s.id]) }))
    .filter(s => s.percent !== null && s.percent < 75)
    .sort((a, b) => a.percent - b.percent);

  res.json({ date, total: students.length, taken: !!rec, holiday: isOff(date), by: rec?.by || null, at: rec?.at || null, counts, list, trend, low });
});

/* ---------- Monthly report ---------- */
app.get('/api/report', auth(), (req, res) => {
  const month = String(req.query.month || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return res.status(400).json({ error: 'Month galat hai' });
  const dates = Object.keys(db.attendance).filter(d => d.startsWith(month)).sort();
  const rows = sorted().map(s => {
    let p = 0, a = 0, l = 0;
    const days = {};
    for (const d of dates) {
      const x = db.attendance[d].marks[s.id];
      if (!x) continue;
      days[d] = x;
      if (x === 'P') p++; else if (x === 'A') a++; else l++;
    }
    const t = p + a + l;
    return { id: s.id, roll: s.roll, name: s.name, p, a, l, percent: t ? Math.round(p * 100 / t) : null, days };
  });
  res.json({ month, dates, rows });
});

/* ---------- Mam / Staff (view-only accounts) ---------- */
app.get('/api/mams', auth('teacher'), (req, res) => {
  res.json(db.users.filter(u => u.role === 'mam').map(u => ({ id: u.id, name: u.name, username: u.username })));
});

app.post('/api/mams', auth('teacher'), (req, res) => {
  const name = clean(req.body.name);
  const username = clean(req.body.username, 30).toLowerCase();
  const password = String(req.body.password || '');
  if (name.length < 2) return res.status(400).json({ error: 'Mam ka naam likhein' });
  if (!validUsername(username)) return res.status(400).json({ error: 'Username 3-20 characters (a-z, 0-9, _ .)' });
  if (!validPass(password)) return res.status(400).json({ error: 'Password kam az kam 6 characters ka ho' });
  if (db.users.some(u => u.username === username)) return res.status(400).json({ error: 'Ye username pehle se maujood hai' });
  db.users.push({ id: db.nextId++, name, username, hash: bcrypt.hashSync(password, 10), role: 'mam', tv: 0 });
  save();
  res.json({ ok: true });
});

app.put('/api/mams/:id/password', auth('teacher'), (req, res) => {
  const u = db.users.find(x => x.id === +req.params.id && x.role === 'mam');
  if (!u) return res.status(404).json({ error: 'Mam nahi mili' });
  const password = String(req.body.password || '');
  if (!validPass(password)) return res.status(400).json({ error: 'Password kam az kam 6 characters ka ho' });
  u.hash = bcrypt.hashSync(password, 10);
  u.tv = (u.tv || 0) + 1;
  save();
  res.json({ ok: true });
});

app.delete('/api/mams/:id', auth('teacher'), (req, res) => {
  const i = db.users.findIndex(x => x.id === +req.params.id && x.role === 'mam');
  if (i < 0) return res.status(404).json({ error: 'Mam nahi mili' });
  db.users.splice(i, 1);
  save();
  res.json({ ok: true });
});

/* ---------- Clear attendance (date ki attendance delete) ---------- */
app.post('/clear-attendance', auth('teacher'), (req, res) => {
  const date = req.body && req.body.date;
  if (!isDate(date)) return res.status(400).json({ error: 'Date galat hai' });
  if (!db.attendance[date]) return res.json({ ok: true, deleted: false });
  delete db.attendance[date];
  save();
  res.json({ ok: true, deleted: true });
});

/* ---------- Attendance time + reminder ---------- */
app.get('/att-settings', auth(), (req, res) => {
  const date = req.query.date;
  res.json({
    time: db.attTime || '08:25',
    role: req.user.role,
    // chhutti (Sat/Sun) ko "taken" bataya jata hai, taake reminder na aaye
    taken: isDate(date) ? (isOff(date) || !!db.attendance[date]) : false
  });
});

app.post('/att-settings', auth('teacher'), (req, res) => {
  const t = String((req.body && req.body.time) || '');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return res.status(400).json({ error: 'Time galat hai' });
  db.attTime = t;
  save();
  res.json({ ok: true, time: t });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.listen(PORT, () => console.log(`🚀 Portal chal gaya: http://localhost:${PORT}`));