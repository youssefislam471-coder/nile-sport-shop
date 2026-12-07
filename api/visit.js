import { put, get } from '@vercel/blob';
import crypto from 'node:crypto';

// عدّاد زوار خفيف: تسجيل زيارة عند كل فتح للصفحة، وقراءة الإحصائيات من لوحة الإدارة فقط.
// مفيش تخزين لأي حاجة تعرّف الشخص: لا IP ولا اسم ولا رقم. بس الدولة والمدينة (من هيدرز Vercel)
// ونوع الجهاز والوقت.

const FILE = 'nile-visits.json';
const MAX_DAYS = 45;
const TOP = 10;
const RECENT = 20;
const CALL_MS = 3500;
const cutoff = (ms = CALL_MS) => ({ abortSignal: AbortSignal.timeout(ms) });

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}
function sign(exp, secret) {
  return crypto.createHmac('sha256', secret).update(String(exp)).digest('hex');
}
function tokenValid(token, secret) {
  if (!secret || typeof token !== 'string') return false;
  const [exp, sig] = token.split('.');
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  return safeEqual(sig, sign(exp, secret));
}

const emptyData = () => ({
  v: 1, total: 0, days: {}, countries: {}, cities: {},
  devices: { mobile: 0, desktop: 0, tablet: 0 }, recent: [], first: null, last: null,
});

function normalize(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const base = emptyData();
  return {
    ...base, ...d,
    days: d.days && typeof d.days === 'object' ? d.days : {},
    countries: d.countries && typeof d.countries === 'object' ? d.countries : {},
    cities: d.cities && typeof d.cities === 'object' ? d.cities : {},
    devices: { ...base.devices, ...(d.devices && typeof d.devices === 'object' ? d.devices : {}) },
    recent: Array.isArray(d.recent) ? d.recent.slice(0, RECENT) : [],
  };
}

// قراءة الملف مع الـ ETag بتاعه: الكتابة بتتم بشرط إن الملف لسه بنفس النسخة،
// عشان زيارتين في نفس اللحظة ما يضيعوا بعض. Blob ممكن يرجّع نسخة قديمة ثواني بعد الكتابة،
// فالمحاولة اللي بتفشل بتعيد القراءة من الأصل وتكتب تاني.
async function readSnapshot() {
  try {
    const r = await get(FILE, { access: 'public', useCache: false, ...cutoff() });
    if (!r || r.statusCode !== 200) return { data: emptyData(), etag: null };
    const text = await new Response(r.stream).text();
    return { data: normalize(JSON.parse(text)), etag: r.blob.etag };
  } catch (e) {
    return { data: emptyData(), etag: null };
  }
}

async function writeSnapshot(data, etag) {
  const opts = { access: 'public', addRandomSuffix: false, contentType: 'application/json' };
  if (etag) { opts.ifMatch = etag; opts.allowOverwrite = true; }
  const res = await put(FILE, JSON.stringify(data), { ...opts, ...cutoff() });
  return res && res.etag ? res.etag : null;
}

function isConflict(err) {
  return /precondition|already exists|conflict/i.test(String(err && err.message));
}

// آخر كتابة ناجحة على نفس نسخة السيرفر، عشان الزيارات المتتابعة تبدأ من أحدث رقم بدل نسخة قديمة.
const LAST_TTL_MS = 20000;
let lastErr = null;
let lastWrite = null;
function recentWrite() {
  if (!lastWrite || Date.now() - lastWrite.at > LAST_TTL_MS) { lastWrite = null; return null; }
  return { data: JSON.parse(JSON.stringify(lastWrite.data)), etag: lastWrite.etag };
}

const dayKey = (d) => d.toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function decodeCity(value) {
  const s = String(value || '');
  try { return decodeURIComponent(s).replace(/\s+/g, ' ').trim().slice(0, 40); }
  catch (e) { return s.trim().slice(0, 40); }
}

function isBot(ua) {
  return /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegrambot|preview|headless|lighthouse|pingdom|monitor|uptime/i.test(ua);
}

function deviceOf(req, body) {
  const d = body && body.d;
  if (d === 'mobile' || d === 'tablet' || d === 'desktop') return d;
  const ua = String(req.headers['user-agent'] || '');
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua)) return 'tablet';
  if (/Mobi|Android|iPhone|iPod/i.test(ua)) return 'mobile';
  return 'desktop';
}

async function recordVisit(req, body) {
  const ua = String(req.headers['user-agent'] || '');
  if (isBot(ua)) return;

  const now = new Date();
  const day = dayKey(now);
  const country = String(req.headers['x-vercel-ip-country'] || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2) || '??';
  const city = decodeCity(req.headers['x-vercel-ip-city']);
  const device = deviceOf(req, body);

  // الزيارات قليلة، فقراءة ثم كتابة بشرط الـ ETag، ومع كل تعارض بنعيد القراءة ونكتب تاني.
  const delays = [0, 200, 500, 1000, 1800];
  for (let attempt = 0; attempt < delays.length; attempt++) {
    if (delays[attempt]) await sleep(delays[attempt]);
    const snap = (attempt === 0 && recentWrite()) || await readSnapshot();
    const data = snap.data;
    data.total = (Number(data.total) || 0) + 1;
    data.days[day] = (Number(data.days[day]) || 0) + 1;
    data.countries[country] = (Number(data.countries[country]) || 0) + 1;
    if (city) data.cities[city] = (Number(data.cities[city]) || 0) + 1;
    data.devices[device] = (Number(data.devices[device]) || 0) + 1;
    if (!data.first) data.first = now.toISOString();
    data.last = now.toISOString();
    data.recent.unshift({ t: now.toISOString(), c: country, ci: city, d: device });
    data.recent = data.recent.slice(0, RECENT);
    const keys = Object.keys(data.days).sort();
    while (keys.length > MAX_DAYS) delete data.days[keys.shift()];
    try {
      const etag = await writeSnapshot(data, snap.etag);
      lastWrite = { data: JSON.parse(JSON.stringify(data)), etag, at: Date.now() };
      return;
    } catch (e) {
      lastWrite = null;
      lastErr = String((e && e.message) || e);
      if (attempt === delays.length - 1) throw e;
      if (!isConflict(e)) {
        // لو الشرط (ifMatch) مش مدعوم، نكتب كتابة عادية بدل ما الزيارة تضيع
        try {
          const etag = await writeSnapshot(data, null);
          lastWrite = { data: JSON.parse(JSON.stringify(data)), etag, at: Date.now() };
          return;
        } catch (e2) {
          lastErr = String((e2 && e2.message) || e2);
          throw e2;
        }
      }
    }
  }
}

function buildView(data) {
  const now = new Date();
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const k = dayKey(new Date(now.getTime() - i * 86400000));
    days.push({ d: k, n: Number(data.days[k]) || 0 });
  }
  const top = (obj, n) => Object.entries(obj)
    .map(([k, v]) => [k, Number(v) || 0])
    .sort((a, b) => b[1] - a[1])
    .slice(0, n);
  return {
    v: 6,
    total: Number(data.total) || 0,
    today: Number(data.days[dayKey(now)]) || 0,
    last7: days.slice(-7).reduce((s, x) => s + x.n, 0),
    days,
    countries: top(data.countries, TOP),
    cities: top(data.cities, TOP),
    devices: data.devices,
    recent: data.recent.slice(0, 8),
    first: data.first,
    last: data.last,
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.ADMIN_PASSWORD;
  const isAdmin = tokenValid(req.headers['x-admin-token'], secret);

  if (req.method === 'POST') {
    // تصفير العدّاد من لوحة الإدارة - للأدمن بس (action: reset في الجسم أو ?reset=1)
    let bodyIn = req.body;
    if (typeof bodyIn === 'string') { try { bodyIn = JSON.parse(bodyIn); } catch (e) { bodyIn = null; } }
    const wantsReset = String(req.headers['x-admin-reset'] || '') === '1'
      || (bodyIn && bodyIn.action === 'reset')
      || (req.query && String(req.query.reset) === '1');
    if (isAdmin && wantsReset) {
      let okReset = false;
      try { await writeSnapshot(normalize(emptyData()), null); okReset = true; lastErr = null; } catch (e) { lastErr = 'reset: ' + String((e && e.message) || e); }
      res.status(200).json({ reset: okReset });
      return;
    }
    // صاحب المحل وهو داخل بحسابه مش بنعدّه زائر
    if (!isAdmin) {
      try { await recordVisit(req, req.body); } catch (e) { /* العدّاد مايوقفش الموقع أبداً */ }
    }
    res.status(204).end();
    return;
  }

  if (req.method === 'GET') {
    if (!isAdmin) {
      res.status(401).json({ error: 'سجّل الدخول من جديد' });
      return;
    }
    try {
      const snap = await readSnapshot();
      const view = buildView(snap.data);
      if (lastErr) view.lastError = lastErr;
      res.status(200).json(view);
    } catch (e) {
      res.status(500).json({ error: 'تعذر تحميل الإحصائيات' });
    }
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}
