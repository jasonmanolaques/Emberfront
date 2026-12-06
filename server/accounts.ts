/* ---------- accounts (since v146) ----------
   Players may log in with Discord; nobody has to. An account keeps the player's settings (kingdom name, flag, style, lettering) so they follow him
   to any browser, and lets him send feedback. Without DATABASE_URL, DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET the server runs with
   accounts off (/api/me says so and the page shows no login).

   - GET  /auth/discord            → Discord's consent page (scope `identify` only: his Discord id, name and avatar; never his email)
   - GET  /auth/discord/callback   → back from Discord: the account is made or updated, a session cookie set, and the page reloaded
   - GET  /api/me                  → { enabled, user: { name, avatar, settings } | null }
   - PUT  /api/settings            → saves the settings
   - POST /api/feedback            → { text }: stored, and posted to FEEDBACK_WEBHOOK (a Discord channel webhook) if set
   - POST /api/logout, /api/delete → ends the session; deletes the account and everything stored with it

   The session is a random token in an HttpOnly cookie; only its SHA-256 is stored. Discord's access token is used once, to read who he is,
   and never stored. Writes must come from the site itself (SameSite=Lax cookies, a JSON body, and a matching Origin when one is sent). */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import pg from 'pg';
import { levelOf, matchXp } from '../src/net/protocol.ts';

const CLIENT_ID = process.env.DISCORD_CLIENT_ID ?? '';
const CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET ?? '';
const DATABASE_URL = process.env.DATABASE_URL ?? '';
const PUBLIC_URL = (process.env.PUBLIC_URL ?? 'https://playducat.io').replace(/\/$/,'');
const DISCORD_API = process.env.DISCORD_API ?? 'https://discord.com/api';   // (tests point this at a stand-in)
const DISCORD_AUTH = process.env.DISCORD_AUTH ?? 'https://discord.com/oauth2/authorize';
const WEBHOOK = process.env.FEEDBACK_WEBHOOK ?? '';
const REDIRECT = `${PUBLIC_URL}/auth/discord/callback`;
const SECURE = PUBLIC_URL.startsWith('https:') ? '; Secure' : '';
const SESSION = 'ducat_session', STATE = 'ducat_state';
const SESSION_DAYS = 180, FEEDBACK_MAX = 2000, FEEDBACK_PER_HOUR = 5, MAX_BODY = 8192;

export const accountsOn = Boolean(CLIENT_ID && CLIENT_SECRET && DATABASE_URL);
const pool = accountsOn ? new pg.Pool({ connectionString: DATABASE_URL, max: 5 }) : null;
pool?.on('error',e => console.error('db:',e.message));

const SCHEMA = `
create table if not exists users (
  id bigserial primary key,
  discord_id text unique not null,
  discord_name text not null,
  avatar text,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
alter table users add column if not exists xp integer not null default 0;
alter table users add column if not exists matches integer not null default 0;
alter table users add column if not exists wins integer not null default 0;
create table if not exists sessions (
  token_hash text primary key,
  user_id bigint not null references users(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists sessions_user on sessions(user_id);
create table if not exists feedback (
  id bigserial primary key,
  user_id bigint not null references users(id) on delete cascade,
  text text not null,
  created_at timestamptz not null default now()
);`;

/** Makes the tables (once, at start); then drops expired sessions now and every day. */
export async function setupAccounts(){
  if (!pool){ console.log('accounts off (needs DATABASE_URL, DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET)'); return; }
  try {
    await pool.query(SCHEMA);
    const sweep=() => pool.query('delete from sessions where expires_at<now()').catch(e => console.error('db:',e.message));
    await sweep(); setInterval(sweep,24*3600e3).unref();
    console.log('accounts on');
  } catch (e){ console.error('accounts: no database:',(e as Error).message); }
}

/* ---------- helpers ---------- */
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
function cookies(req: IncomingMessage){
  const out: Record<string, string>={};
  for (const part of (req.headers.cookie ?? '').split(';')){ const i=part.indexOf('='); if (i>0) out[part.slice(0,i).trim()]=decodeURIComponent(part.slice(i+1).trim()); }
  return out;
}
const cookie = (name: string, value: string, maxAge: number, path='/') => `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${SECURE}`;
function json(res: ServerResponse, code: number, body: unknown, headers: Record<string, string | string[]>={}){
  res.writeHead(code,{ 'content-type':'application/json', 'cache-control':'no-store', ...headers }); res.end(JSON.stringify(body));
}
function redirect(res: ServerResponse, to: string, setCookie: string[]=[]){
  res.writeHead(302,{ location: to, 'cache-control':'no-store', ...(setCookie.length ? { 'set-cookie': setCookie } : {}) }); res.end();
}
async function body(req: IncomingMessage): Promise<Record<string, unknown> | null>{
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return null;
  let size=0; const parts: Buffer[]=[];
  for await (const c of req){ size+=(c as Buffer).length; if (size>MAX_BODY) return null; parts.push(c as Buffer); }
  try { const v=JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); return v && typeof v==='object' && !Array.isArray(v) ? v : null; } catch { return null; }
}
/** A write from another site is refused: browsers send Origin on these, and it must be this host. */
function sameOrigin(req: IncomingMessage){
  const o=req.headers.origin; if (!o) return true;
  try { return new URL(o).host===req.headers.host; } catch { return false; }
}
const clean = (s: unknown, n: number) => String(s ?? '').replace(/[^\p{L}\p{N} _.'-]/gu,'').trim().slice(0,n);
/** The settings an account keeps: only these, cleaned as the game cleans them. */
function settingsOf(v: unknown){
  const s=(v && typeof v==='object' ? v : {}) as Record<string, unknown>;
  return { name: clean(s.name,16), flag: String(s.flag ?? '').replace(/[^A-Za-z]/g,'').slice(0,3).toUpperCase(), style: String(s.style ?? '').replace(/[^a-z]/g,'').slice(0,16),
    font: String(s.font ?? '').replace(/[^a-z]/g,'').slice(0,16) };
}
function avatarUrl(id: string, hash: string | null){
  if (hash && /^(a_)?[0-9a-f]{32}$/.test(hash)) return `https://cdn.discordapp.com/avatars/${id}/${hash}.png?size=64`;
  let k=0; try { k=Number((BigInt(id)>>22n)%6n); } catch { /* an odd id: the first default */ }
  return `https://cdn.discordapp.com/embed/avatars/${k}.png`;
}
interface User { id: string; discord_id: string; discord_name: string; avatar: string | null; settings: unknown; xp: number; matches: number; wins: number }
async function userOf(req: IncomingMessage): Promise<User | null>{
  const t=cookies(req)[SESSION]; if (!pool || !t || t.length>100) return null;
  const r=await pool.query<User>('select u.id,u.discord_id,u.discord_name,u.avatar,u.settings,u.xp,u.matches,u.wins from sessions s join users u on u.id=s.user_id where s.token_hash=$1 and s.expires_at>now()',[sha(t)]);
  return r.rows[0] ?? null;
}

/* ---------- Discord ---------- */
async function login(res: ServerResponse){
  const state=randomBytes(16).toString('hex');
  const q=new URLSearchParams({ client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT, scope: 'identify', state, prompt: 'none' });
  redirect(res,`${DISCORD_AUTH}?${q}`,[cookie(STATE,state,600,'/auth')]);
}
async function callback(req: IncomingMessage, res: ServerResponse, url: URL){
  const fail=(why: string) => { console.warn('login failed:',why); redirect(res,'/?login=failed',[cookie(STATE,'',0,'/auth')]); };
  const code=url.searchParams.get('code'), state=url.searchParams.get('state');
  if (url.searchParams.get('error')){ redirect(res,'/',[cookie(STATE,'',0,'/auth')]); return; }   // (he said no on Discord's page)
  if (!code || !state || state!==cookies(req)[STATE]) return fail('state');
  const tok=await fetch(`${DISCORD_API}/oauth2/token`,{ method:'POST',
    headers:{ 'content-type':'application/x-www-form-urlencoded', authorization:'Basic '+Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64') },
    body: new URLSearchParams({ grant_type:'authorization_code', code, redirect_uri: REDIRECT }), signal: AbortSignal.timeout(10000) });
  if (!tok.ok) return fail(`token ${tok.status}`);
  const access=((await tok.json()) as { access_token?: string }).access_token; if (!access) return fail('no token');
  const me=await fetch(`${DISCORD_API}/users/@me`,{ headers:{ authorization:`Bearer ${access}` }, signal: AbortSignal.timeout(10000) });
  if (!me.ok) return fail(`me ${me.status}`);
  const d=(await me.json()) as { id?: string; username?: string; global_name?: string | null; avatar?: string | null };
  if (!d.id || !/^\d{5,25}$/.test(d.id)) return fail('no id');
  const name=String(d.global_name || d.username || 'Player').slice(0,40);
  const u=await pool!.query<{ id: string }>(`insert into users (discord_id,discord_name,avatar) values ($1,$2,$3)
    on conflict (discord_id) do update set discord_name=excluded.discord_name, avatar=excluded.avatar, last_seen=now() returning id`,[d.id,name,d.avatar ?? null]);
  const token=randomBytes(32).toString('base64url');
  await pool!.query(`insert into sessions (token_hash,user_id,expires_at) values ($1,$2,now()+interval '${SESSION_DAYS} days')`,[sha(token),u.rows[0].id]);
  redirect(res,'/?login=ok',[cookie(SESSION,token,SESSION_DAYS*86400),cookie(STATE,'',0,'/auth')]);
}

async function feedback(u: User, text: string){
  const n=await pool!.query<{ n: string }>(`select count(*) as n from feedback where user_id=$1 and created_at>now()-interval '1 hour'`,[u.id]);
  if (Number(n.rows[0].n)>=FEEDBACK_PER_HOUR) return false;
  await pool!.query('insert into feedback (user_id,text) values ($1,$2)',[u.id,text]);
  console.log(`feedback from ${u.discord_name}: ${text.slice(0,200).replace(/\s+/g,' ')}`);
  if (WEBHOOK) fetch(WEBHOOK,{ method:'POST', headers:{ 'content-type':'application/json' }, signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ username:'Ducat feedback', content:`**${u.discord_name}** (<@${u.discord_id}>):\n${text}`.slice(0,1990), allowed_mentions:{ parse:[] } }) })
    .catch(e => console.error('webhook:',(e as Error).message));
  return true;
}

/** Who opened this WebSocket (its upgrade request carries the session cookie): his account's id and XP, or null for a guest. */
export async function accountOf(req: IncomingMessage): Promise<{ id: string; xp: number } | null>{
  if (!pool) return null;
  try { const u=await userOf(req); return u && { id: u.id, xp: u.xp }; } catch { return null; }
}
/** A logged-in player's match is over for him: his XP for it (protocol.ts matchXp), and his totals after it. */
export async function awardMatch(id: string, minutes: number, peak: number, won: boolean){
  if (!pool) return null;
  const gained=matchXp(minutes,peak,won), win=won && gained>0 ? 1 : 0;
  try {
    const r=await pool.query<{ xp: number }>('update users set xp=xp+$2, matches=matches+$3, wins=wins+$4, last_seen=now() where id=$1 returning xp',[id,gained,gained>0 ? 1 : 0,win]);
    if (!r.rows[0]) return null;
    return { gained, xp: r.rows[0].xp, level: levelOf(r.rows[0].xp) };
  } catch (e){ console.error('xp:',(e as Error).message); return null; }
}

/** The account routes; false when the request is not one of them. */
export async function accountRoute(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean>{
  const p=url.pathname, m=req.method ?? 'GET';
  if (!p.startsWith('/auth/') && !p.startsWith('/api/')) return false;
  if (!accountsOn || !pool){
    if (p==='/api/me') json(res,200,{ enabled:false, user:null }); else json(res,404,{ error:'accounts are off' });
    return true;
  }
  try {
    if (p==='/auth/discord' && m==='GET'){ await login(res); return true; }
    if (p==='/auth/discord/callback' && m==='GET'){ await callback(req,res,url); return true; }
    if (p==='/api/me' && m==='GET'){
      const u=await userOf(req);
      json(res,200,{ enabled:true, user: u && { name: u.discord_name, avatar: avatarUrl(u.discord_id,u.avatar), settings: settingsOf(u.settings),
        xp: u.xp, level: levelOf(u.xp), matches: u.matches, wins: u.wins } });
      return true;
    }
    if (m!=='POST' && m!=='PUT'){ json(res,404,{ error:'not found' }); return true; }
    if (!sameOrigin(req)){ json(res,403,{ error:'wrong origin' }); return true; }
    const b=await body(req); if (!b){ json(res,400,{ error:'send JSON' }); return true; }
    const u=await userOf(req); if (!u){ json(res,401,{ error:'not logged in' }); return true; }
    if (p==='/api/settings' && m==='PUT'){
      const s=settingsOf(b);
      await pool.query('update users set settings=$2, last_seen=now() where id=$1',[u.id,JSON.stringify(s)]);
      json(res,200,{ ok:true, settings:s }); return true;
    }
    if (p==='/api/feedback' && m==='POST'){
      const text=String(b.text ?? '').trim().slice(0,FEEDBACK_MAX);
      if (!text){ json(res,400,{ error:'empty' }); return true; }
      if (!(await feedback(u,text))){ json(res,429,{ error:'Too much feedback at once: try again in an hour' }); return true; }
      json(res,200,{ ok:true }); return true;
    }
    if (p==='/api/logout' && m==='POST'){
      await pool.query('delete from sessions where token_hash=$1',[sha(cookies(req)[SESSION] ?? '')]);
      json(res,200,{ ok:true },{ 'set-cookie': cookie(SESSION,'',0) }); return true;
    }
    if (p==='/api/delete' && m==='POST'){
      await pool.query('delete from users where id=$1',[u.id]);   // (its sessions and feedback go with it)
      console.log('an account was deleted');
      json(res,200,{ ok:true },{ 'set-cookie': cookie(SESSION,'',0) }); return true;
    }
    json(res,404,{ error:'not found' }); return true;
  } catch (e){
    console.error('accounts:',(e as Error).message);
    if (!res.headersSent) json(res,500,{ error:'server error' }); else res.end();
    return true;
  }
}
