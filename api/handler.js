const market = require('./market');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { analyze } = require('../public/audit.js');
const { review } = require("./analysis");

const random = () => crypto.randomBytes(24).toString('hex');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const fail = (status, message) => Object.assign(new Error(message), { status });
let sqlite;
function database() {
  if (sqlite) return sqlite;
  const path = process.env.BRIEFREADY_DB || './data/briefready.sqlite';
  fs.mkdirSync(require('node:path').dirname(path), { recursive: true });
  sqlite = new DatabaseSync(path);
  sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS records (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  return sqlite;
}
const get = key => JSON.parse(database().prepare('SELECT value FROM records WHERE key=?').get(key)?.value || 'null');
const put = (key, value) => database().prepare('INSERT INTO records VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value));
const remove = key => database().prepare('DELETE FROM records WHERE key=?').run(key);
const passwordOk = p => typeof p === 'string' && p.length >= 8 && p.length <= 128 && /[A-Z]/.test(p) && /[0-9]/.test(p) && /[^\w\s]/.test(p);
function hash(password, salt = random()) {
  return salt + ':' + crypto.scryptSync(password, salt, 64).toString('hex');
}
function matches(password, record) {
  if (typeof password !== 'string' || password.length > 128 || !record) return false;
  return crypto.timingSafeEqual(Buffer.from(hash(password, record.split(':')[0])), Buffer.from(record));
}
const validStatuses = new Set(['Confirmed', 'Unclear', 'Missing', 'Out of scope']);
const validItems = items => Array.isArray(items) && items.length <= 100 && items.every(item =>
  item && typeof item.id === 'string' && typeof item.title === 'string' && validStatuses.has(item.status) &&
  (item.quotes === undefined || Array.isArray(item.quotes) && item.quotes.every(quote => typeof quote === 'string')));
const validSnapshot = (snapshot, version) => snapshot?.version === version && validItems(snapshot.items) &&
  typeof snapshot.source === 'string' && snapshot.items.every(item =>
    (!item.contradiction || item.client_answer || item.status === 'Out of scope') &&
    (!(item.checked || item.status === 'Confirmed') || (typeof item.client_answer === 'string' && item.client_answer.trim()) ||
      (typeof item.quote === 'string' && item.quote.length && snapshot.source.includes(item.quote))));
const emailOK = email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
// In-memory attempt limits. They reset on restart and assume the single instance described in the README.
const hits = new Map();
function limit(key, max, windowMs) {
  const now = Date.now();
  let entry = hits.get(key);
  if (!entry || entry.until <= now) {
    if (hits.size >= 10000) for (const [k, v] of hits) if (v.until <= now) hits.delete(k);
    entry = { count: 0, until: now + windowMs };
    hits.set(key, entry);
  }
  if (++entry.count > max) throw fail(429, 'Too many attempts. Please wait and try again.');
}
// The last X-Forwarded-For entry is the one added by the hosting proxy.
const clientIp = req => String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket?.remoteAddress || '';
// What a non-owner may see: open items the freelancer has not published stay on the server.
const hidden = item => !item.published_to_client && !item.client_answer && !item.checked && !['Confirmed', 'Out of scope'].includes(item.status);
const clientView = bundle => ({ ...bundle, partial: true, versions: [],
  items: (bundle.items || []).filter(item => !hidden(item)),
  snapshots: (bundle.snapshots || []).map(s => ({ ...s, items: s.items.filter(item => !hidden(item)) })) });
function publicUser(user) {
  return { id: user.id, role: user.role, email: user.email, email_confirmed: user.googleSub ? true : undefined, user_metadata: { full_name: user.name } };
}
async function body(req) {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  let data = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    data += chunk;
    if (Buffer.byteLength(data) > 8000000) throw fail(413, 'Request too large.');
  }
  try { return JSON.parse(data || '{}'); } catch { throw fail(400, 'Invalid request.'); }
}
async function sendReset(email, token) {
  if (!process.env.RESEND_API_KEY || !process.env.RESET_FROM || !process.env.PUBLIC_URL) throw fail(503, 'Password reset email is unavailable.');
  const url = new URL('/?reset=' + token, process.env.PUBLIC_URL);
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(6500),
    headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.RESET_FROM, to: [email], subject: 'Reset your BriefReady password', text: 'This single-use link expires in 30 minutes: ' + url })
  });
  if (!response.ok) throw fail(503, 'Password reset email is unavailable.');
}

module.exports = async function handler(req, res) {
  const send = (code, value) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(value));
  };
  try {
    const url = new URL(req.url, 'http://localhost');
    const route = url.pathname;
    const method = req.method;
    if (method !== 'GET' && (req.headers['sec-fetch-site'] === 'cross-site' ||
      (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host))) throw fail(403, 'Unexpected website origin.');
    if (route === '/api/health') return send(200, { ok: true });
    const token = req.headers.cookie?.match(/(?:^|;\s*)br_session=([a-f0-9]{48})(?:;|$)/)?.[1];
    const session = token && get('session:' + digest(token));
    const user = session && session.until > Date.now() && get('user:' + session.email);
    const signedIn = user && user.id === session.id && user.epoch === session.epoch ? user : null;
    const writeSession = account => {
      const next = random();
      if (token) remove('session:' + digest(token));
      put('session:' + digest(next), { id: account.id, email: account.email, epoch: account.epoch, until: Date.now() + 604800000 });
      const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
      res.setHeader('Set-Cookie', 'br_session=' + next + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800' + (secure ? '; Secure' : ''));
    };
    const oauthConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.PUBLIC_URL);
    if (route === '/api/auth/google' && method === 'POST') {
      if (!oauthConfigured) throw fail(503, 'Google sign-in is unavailable.');
      const input = await body(req);
      const state = random(), verifier = random();
      const callback = new URL('/api/auth/google/callback', process.env.PUBLIC_URL).href;
      put('oauth:' + digest(state), { verifier, role: input.role === 'client' ? 'client' : 'freelancer', until: Date.now() + 600000 });
      res.setHeader('Set-Cookie', 'br_oauth=' + state + '; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=600' + (callback.startsWith('https:') ? '; Secure' : ''));
      const authorize = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authorize.search = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID,
        redirect_uri: callback, response_type: 'code', scope: 'openid email profile', state,
        code_challenge_method: 'S256', code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url') });
      return send(200, { redirect: authorize.href });
    }
    if (route === '/api/auth/google/callback' && method === 'GET') {
      const state = url.searchParams.get('state');
      const cookieState = req.headers.cookie?.match(/(?:^|;\s*)br_oauth=([a-f0-9]{48})(?:;|$)/)?.[1];
      if (!oauthConfigured || !state || state !== cookieState) throw fail(400, 'Start Google sign-in again.');
      const recordKey = 'oauth:' + digest(state);
      const flow = get(recordKey);
      if (!flow || flow.until < Date.now() || !url.searchParams.get('code')) throw fail(400, 'Start Google sign-in again.');
      remove(recordKey);
      const exchange = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', signal: AbortSignal.timeout(6500),
        body: new URLSearchParams({ code: url.searchParams.get('code'), code_verifier: flow.verifier,
          grant_type: 'authorization_code', client_id: process.env.GOOGLE_CLIENT_ID,
          client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: new URL('/api/auth/google/callback', process.env.PUBLIC_URL).href })
      });
      if (!exchange.ok) throw fail(401, 'Google sign-in could not finish.');
      const credentials = await exchange.json();
      const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        signal: AbortSignal.timeout(6500), headers: { Authorization: 'Bearer ' + credentials.access_token }
      });
      if (!info.ok) throw fail(401, 'Google sign-in could not finish.');
      const profile = await info.json();
      const email = String(profile.email || '').toLowerCase();
      if (!profile.email_verified || !emailOK(email) || typeof profile.sub !== 'string') throw fail(401, 'Use a verified Google account.');
      let account = get('user:' + email);
      if (account && account.googleSub !== profile.sub) throw fail(409, 'Use the original sign-in method for this account.');
      if (!account) {
        account = { id: random(), name: String(profile.name || email).slice(0,100), email, role: flow.role,
          epoch: 0, googleSub: profile.sub };
        put('user:' + email, account);
      }
      writeSession(account);
      res.writeHead(303, { Location: '/', 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (route === '/api/auth/me') return send(200, { authenticated: Boolean(signedIn), user: signedIn ? publicUser(signedIn) : null });
    if (route === '/api/analyze' && method === 'POST') {
      limit('analyze:' + clientIp(req), 30, 60000);
      const { message, referenceDate } = await body(req);
      if (typeof message !== 'string' || !message.trim() || message.length > 8000) throw fail(400, 'Enter a client message of up to 8,000 characters.');
      const start = performance.now();
      const result = await review(message, { referenceDate });
      return send(200, { ...result, elapsedMs: performance.now() - start });
    }
    if (route === '/api/merge-reply' && method === 'POST') {
      const { reply, fields } = await body(req);
      if (typeof reply !== 'string' || !Array.isArray(fields)) throw fail(400, 'Enter a valid reply.');
      const extracted = analyze(reply);
      const updates = fields.flatMap(field => {
        const hit = extracted.find(row => row.title === field.title && row.status === 'Confirmed');
        return hit ? [{ id: field.id, answer: hit.quote }] : [];
      });
      return send(200, { updates });
    }
    if (route.startsWith('/api/auth/') && method === 'POST') {
      const input = await body(req);
      const email = String(input.email || '').trim().toLowerCase();
      if (route === '/api/auth/signup' || route === '/api/auth/login') {
        if (!emailOK(email)) throw fail(400, 'Enter a valid email address.');
        let account = get('user:' + email);
        if (route.endsWith('/login')) {
          limit('login:' + clientIp(req) + ':' + email, 10, 900000);
          limit('login-ip:' + clientIp(req), 50, 900000);
        }
        if (route.endsWith('/signup')) {
          if (account) throw fail(409, 'Unable to create account with these details.');
          const name = String(input.fullName || '').trim();
          if (!passwordOk(input.password) || !name || name.length > 100) throw fail(400, 'Enter a valid name and password.');
          account = { id: random(), name, email, role: input.role === 'client' ? 'client' : 'freelancer', password: hash(input.password), epoch: 0 };
          put('user:' + email, account);
        } else if (!matches(input.password, account?.password)) throw fail(401, 'Email or password is incorrect.');
        writeSession(account);
        return send(200, { user: publicUser(account) });
      }
      if (route.endsWith('/logout')) {
        if (token) remove('session:' + digest(token));
        res.setHeader('Set-Cookie', 'br_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
        return send(200, { ok: true });
      }
      if (route.endsWith('/forgot-password')) {
        if (!emailOK(email)) throw fail(400, 'Enter a valid email address.');
        if (!process.env.RESEND_API_KEY || !process.env.RESET_FROM || !process.env.PUBLIC_URL) throw fail(503, 'Password reset email is unavailable.');
        limit('forgot-ip:' + clientIp(req), 10, 3600000);
        limit('forgot:' + email, 3, 3600000);
        const account = get('user:' + email);
        if (account) {
          const reset = random();
          await sendReset(email, reset);
          put('reset:' + digest(reset), { id: account.id, email, epoch: account.epoch, until: Date.now() + 1800000 });
        }
        return send(200, { ok: true });
      }
      if (route.endsWith('/reset-password')) {
        const key = 'reset:' + digest(String(input.token || ''));
        const reset = get(key);
        const account = reset && get('user:' + reset.email);
        if (!account || reset.id !== account.id || reset.until < Date.now() || reset.epoch !== account.epoch) throw fail(400, 'This reset link has expired.');
        if (!passwordOk(input.password)) throw fail(400, 'Use 8+ characters, uppercase, a number and a special character.');
        put('user:' + reset.email, { ...account, password: hash(input.password), epoch: account.epoch + 1 });
        remove(key);
        return send(200, { ok: true });
      }
      if (route.endsWith('/guest')) return send(200, { demo: true });
      if (route.endsWith('/google') || route.endsWith('/resend-verification')) throw fail(503, 'This sign-in option is unavailable.');
      if (!signedIn) throw fail(401, 'Sign in to continue.');
      if (route.endsWith('/logout-all')) {
        put('user:' + signedIn.email, { ...signedIn, epoch: signedIn.epoch + 1 });
        return send(200, { ok: true });
      }
      if (route.endsWith('/change-password')) {
        if (!matches(input.currentPassword, signedIn.password) || !passwordOk(input.newPassword)) throw fail(400, 'Check your current and new passwords.');
        const account = { ...signedIn, epoch: signedIn.epoch + 1, password: hash(input.newPassword) };
        put('user:' + account.email, account);
        writeSession(account);
        return send(200, { ok: true });
      }
      if (route.endsWith('/delete-account')) {
        if (!matches(input.password, signedIn.password)) throw fail(400, 'Check your password.');
        remove('user:' + signedIn.email);
        // Briefs a client has approved, or is working on through the marketplace, outlive the freelancer's account.
        const jobs = new Set((get('market:v1')?.projects || []).map(p => p.id));
        const kept = new Set();
        for (const row of database().prepare("SELECT key,value FROM records WHERE key LIKE 'brief:%'").all()) {
          const record = JSON.parse(row.value), id = row.key.slice(6);
          if (record.owner !== signedIn.id) continue;
          if (jobs.has(id) || record.bundle?.project?.approved_version > 0) kept.add(id); else remove(row.key);
        }
        for (const row of database().prepare("SELECT key,value FROM records WHERE key LIKE 'upload:%'").all()) {
          const upload = JSON.parse(row.value);
          if (upload.owner === signedIn.id && !kept.has(upload.projectId)) remove(row.key);
        }
        remove('profile:' + signedIn.id);
        remove('latest:' + signedIn.id);
        return send(200, { ok: true });
      }
      if (route.endsWith('/change-email')) {
        if (!matches(input.password, signedIn.password)) throw fail(400, 'Check your password.');
        const next = String(input.newEmail || '').trim().toLowerCase();
        if (!emailOK(next) || get('user:' + next)) throw fail(400, 'Enter a different valid email.');
        const account = { ...signedIn, email: next, epoch: signedIn.epoch + 1 };
        put('user:' + next, account);
        remove('user:' + signedIn.email);
        writeSession(account);
        return send(200, { user: publicUser(account) });
      }
    }
    if (route === '/api/events' || route.startsWith('/api/marketplace/')) {
      if (!signedIn) throw fail(401,'Sign in to continue.');
      if (route === '/api/events' && method === 'GET') {
        return market.subscribe(signedIn.id,res,()=>session.until>Date.now() &&
          get('session:'+digest(token)) && get('user:'+session.email)?.id===session.id && get('user:'+session.email)?.epoch===session.epoch);
      }
      const input = method==='GET' ? {} : await body(req);
      if (!input || typeof input !== 'object') throw fail(400,'Invalid request.');
      const db=database();
      db.exec(method==='GET'?'BEGIN':'BEGIN IMMEDIATE');
      let result;
      try {
        result=market.handle({route,method,input,user:signedIn,get,put,db,fail,analyze});
        db.exec('COMMIT');
      } catch(error) { db.exec('ROLLBACK'); throw error; }
      for(const recipient of result.touched||[]) market.emit(recipient);
      delete result.touched;
      return send(200,result);
    }
    if (route === '/api/uploads' && method === 'POST') {
      const input = await body(req);
      const projectId=String(input.projectId||'').toUpperCase();
      const project=/^[A-F0-9]{48}$/.test(projectId)&&get('brief:'+projectId);
      if (!signedIn && !project) throw fail(401,'Open a shared brief or sign in to upload.');
      const type = input.mimeType;
      const signatures = {
        'image/png': bytes => bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
        'image/jpeg': bytes => bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')),
        'image/webp': bytes => bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
        'application/pdf': bytes => bytes.toString('ascii', 0, 5) === '%PDF-'
      };
      const encoded = String(input.dataBase64 || '');
      const prefix = 'data:' + type + ';base64,';
      if (!Object.hasOwn(signatures, type) || !encoded.startsWith(prefix)) throw fail(400, 'Unsupported file.');
      const data = encoded.slice(prefix.length);
      const bytes = Buffer.from(data, 'base64');
      if (bytes.length > 5 * 1024 * 1024 || !signatures[type](bytes)) throw fail(400, 'Upload a valid file up to 5 MB.');
      const id = random();
      const label = String(input.filename || 'attachment').slice(0, 160);
      put('upload:' + id, { owner: signedIn?.id || project.owner, projectId, type, label, bytes: bytes.toString('base64') });
      return send(200, { label, url: '/api/uploads/' + id });
    }
    const attachment = route.match(/^\/api\/uploads\/([a-f0-9]{48})$/);
    if (attachment && method === 'GET') {
      const upload = get('upload:' + attachment[1]);
      if (!upload) throw fail(404, 'File not found.');
      res.writeHead(200, { 'Content-Type': upload.type, 'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(upload.label), 'Cache-Control': 'no-store' });
      return res.end(Buffer.from(upload.bytes, 'base64'));
    }

    if (route === '/api/brief-projects' && method === 'GET') {
      if (!signedIn) throw fail(401, 'Sign in to open your brief.');
      const lastId = get('latest:' + signedIn.id);
      return send(200, { bundle: lastId ? get('brief:' + lastId)?.bundle : null });
    }
    if (route === '/api/brief-projects' && method === 'POST') {
      const bundle = await body(req);
      const id = bundle.project?.id;
      if (!/^[A-F0-9]{48}$/i.test(id || '') || !validItems(bundle.items) || !Array.isArray(bundle.snapshots) || !Array.isArray(bundle.changeRequests)) throw fail(400, 'Invalid brief.');
      const key = 'brief:' + id.toUpperCase();
      const revision = get(key);
      if (revision && revision.number !== bundle.revision) throw fail(409, 'The brief changed. Open the latest version before saving.');
      if (!revision && !signedIn) throw fail(401, 'Sign in as a freelancer to share a brief.');
      if (!revision && signedIn.role !== 'freelancer') throw fail(403, 'Only a freelancer can create a shared brief.');
      const previous = revision?.bundle;
      let stored = bundle;
      if (revision && revision.owner !== signedIn?.id) {
        const published = previous.snapshots.at(-1);
        const drafts = new Map(bundle.items.map(item => [item.id, item]));
        stored = { ...previous, project: { ...previous.project }, items: previous.items.map(item =>
          item.published_to_client && !item.client_answer && !item.checked && item.status!=='Out of scope' && typeof drafts.get(item.id)?.client_answer === 'string' && drafts.get(item.id).client_answer.trim()
            ? { ...item, checked:true, status:'Confirmed', client_answer: drafts.get(item.id).client_answer.trim().slice(0, 4000) } : item),
        changeRequests: [...previous.changeRequests] };
        stored.attachments=[...(previous.attachments||[])];
        for (const file of bundle.attachments||[]) {
          if(stored.attachments.some(a=>a.url===file.url))continue;
          const code=/^\/api\/uploads\/([a-f0-9]{48})$/.exec(file.url)?.[1];
          const saved=code&&get('upload:'+code);
          if(!saved||saved.projectId!==id.toUpperCase())throw fail(400,'Upload the file to this project.');
          stored.attachments.push({label:saved.label,url:file.url});
        }
        if (bundle.project.approved_version !== previous.project.approved_version) {
          if (!published || bundle.project.approved_version !== published.version || previous.project.approved_version >= published.version) throw fail(409, 'Select a published version to approve.');
          if (published.items.some(item => item.contradiction && !item.client_answer)) throw fail(409, 'Resolve conflicting details before approval.');
          stored.project.approved_version = published.version;
          stored.approvalNote = String(bundle.approvalNote || '').slice(0, 2000);
          stored.approval = { version: published.version, at: new Date().toISOString(), by: signedIn?.name || 'Client reviewer' };
        }
        for (const change of bundle.changeRequests || []) {
          const proposal=stored.changeRequests.find(old=>old.id===change.id&&old.by==='freelancer'&&old.status==='Pending');
          if(proposal&&['Accepted','Rejected'].includes(change.status)){
            proposal.status=change.status;
            if(change.status==='Accepted'){
              if(stored.items.length>=100)throw fail(409,'This brief already contains 100 items.');
              stored.items.push({id:'sc-'+random(),title:'Accepted scope change',status:'Confirmed',checked:true,
                detail:proposal.addition,client_answer:proposal.addition,rationale:proposal.reason,question:'',quote:''});
            }
          }
          if (change.by === 'client' && change.status === 'Pending' && !stored.changeRequests.some(old => old.id === change.id)) {
            stored.changeRequests.push({ id: String(change.id).slice(0, 100), by: 'client', status: 'Pending',
              addition: String(change.addition).slice(0, 4000), reason: String(change.reason).slice(0, 4000) });
          }
        }
      } else if (previous) {
        // A filtered copy must never overwrite the owner's full brief.
        if (bundle.partial) throw fail(409, 'Reload to open the full brief before saving.');
        stored.project.approved_version = previous.project.approved_version;
        stored.approvalNote = previous.approvalNote;
        stored.approval = previous.approval;
        const published = bundle.snapshots?.slice(previous.snapshots.length, previous.snapshots.length + 1) || [];
        if (published.some(snapshot => !validSnapshot(snapshot, previous.snapshots.length + 1))) throw fail(400, 'Invalid version snapshot.');
        stored.snapshots = [...previous.snapshots, ...published.map(snapshot => ({ ...snapshot, at: new Date().toISOString() }))];
      } else {
        stored.project.approved_version = 0;
        delete stored.approval;
        delete stored.approvalNote;
        if (bundle.snapshots.length > 1 || (bundle.snapshots[0] && !validSnapshot(bundle.snapshots[0], 1))) throw fail(400, 'Invalid version snapshot.');
        stored.snapshots = bundle.snapshots.map(snapshot => ({ ...snapshot, at: new Date().toISOString() }));
      }
      delete stored.partial;
      stored.revision = (revision?.number || 0) + 1;
      const owner = revision?.owner || signedIn.id;
      put(key, { owner, number: stored.revision, bundle: stored });
      if (signedIn?.id === owner) put('latest:' + owner, id.toUpperCase());
      if(owner!==signedIn?.id)market.emit(owner,'brief_updated',{projectId:id.toUpperCase(),revision:stored.revision});
      const marketplace=get('market:v1');
      const job=marketplace?.projects.find(p=>p.id===id.toUpperCase());
      if(job && stored.project.title && stored.project.title!==job.title){
        job.title=String(stored.project.title).slice(0,200);
        const chat=marketplace.threads.find(t=>t.projectId===job.id);
        if(chat)chat.title=job.title;
        put('market:v1',marketplace);
        market.emit(job.clientId);market.emit(job.freelancerId);
      }
      if(job&&job.clientId!==signedIn?.id)market.emit(job.clientId,'brief_updated',{projectId:job.id,revision:stored.revision});
      return send(200, { bundle: signedIn?.id === owner ? stored : clientView(stored) });
    }
    const match = route.match(/^\/api\/brief-projects\/([A-Fa-f0-9]{48})$/);
    if (match && method === 'GET') {
      const record = get('brief:' + match[1].toUpperCase());
      if (!record) throw fail(404, 'Shared brief not found.');
      return send(200, { bundle: signedIn?.id === record.owner ? record.bundle : clientView(record.bundle) });
    }
    throw fail(404, 'This action is unavailable.');
  } catch (error) {
    if (!error.status) console.error(error.message);
    send(error.status || 500, { error: error.status ? error.message : 'Please try again.' });
  }
};
