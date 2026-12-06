'use strict';

const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const botRuntime = require('./bots');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.NEXORA_DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PAGE_SIZE = 50;
const MAX_MESSAGE = 2000;
const MAX_FILE = 8 * 1024 * 1024;
const MAX_ATTACHMENTS = 5;
const MAX_POLL_OPTIONS = 10;
const MAX_BOTS_PER_USER = 5;
const MAX_BOTS_PER_HUB = 10;
const MAX_COMMANDS = 25;
const MAX_COMMAND_OPTIONS = 5;
const MAX_SCRIPT = 10000;
const GHOST_COOLDOWN = 10_000;
const MAX_SYNCED_GHOSTS = 500;
// The Geister-Laden: Halloween accessories bought with caught ghosts, kept forever. Price in ghosts.
const SHOP = {
  spinnennetz: 25,
  mumie: 50,
  hexenkessel: 99,
  vampir: 150,
  sensenmann: 250,
  geisterschwarm: 400,
  blutmond: 666,
};
// Sale in the Geister-Laden: 1 = everything free, 0.5 = 50 % off, 0 = regular prices.
const SHOP_DISCOUNT = 1;
const shopPrice = (item) => Math.ceil(SHOP[item] * (1 - SHOP_DISCOUNT));
// What the shop shows: the price now and, during a sale, the regular one.
const shopView = () => ({
  discount: SHOP_DISCOUNT,
  prices: Object.fromEntries(Object.keys(SHOP).map((item) => [item, { price: shopPrice(item), regular: SHOP[item] }])),
});
// Golden ghosts: normally one ghost in eight is golden. During the Goldene Geisternacht
// (V0.7.0, all of October 23rd in Germany) it is every second one. @nexora can start,
// extend or end the event with the helper's /event; that overrides this window.
const GOLDEN_CHANCE = 1 / 8;
// Since V0.9.0 the golden event is the Halloween-Finale: all of October 31st (German time).
const GOLDEN_EVENT = {
  name: 'Halloween-Finale',
  start: Date.parse('2026-10-31T00:00:00+01:00'),
  end: Date.parse('2026-11-01T00:00:00+01:00'),
  chance: 1 / 2,
};
const MAX_EVENT_HOURS = 72;
const MAX_GIFT_GHOSTS = 1000;
const LEADERBOARD_SIZE = 10;
// The Halloween Edition 2026 ends with the night of October 31st: the ghost hunt stops, the
// leaderboard is frozen, the top three keep a trophy for good and Nexora wears its normal look.
const HALLOWEEN_END = Date.parse('2026-11-01T00:00:00+01:00');
const SEASONS = ['halloween', 'winter', 'normal'];
// Winter Edition 2026 (V0.13.0): from December 1st until Epiphany (German time). Snowflakes
// drift by and can be caught, the Winter-Laden takes them, and the Adventskalender opens one
// door a day from December 1st to 24th. Missed doors can be opened later, until WINTER_END.
const WINTER_START = Date.parse('2026-12-01T00:00:00+01:00');
const WINTER_END = Date.parse('2027-01-07T00:00:00+01:00');
const ADVENT_YEAR = 2026;
const SNOW_COOLDOWN = 8_000;
const MAX_GIFT_FLAKES = 1000;
// The Winter-Laden: winter accessories bought with caught snowflakes, kept forever.
const WINTER_SHOP = {
  ohrenschuetzer: 30,
  schal: 60,
  lichterkette: 120,
  eiskrone: 200,
  polarlicht: 365,
};
// Sale in the Winter-Laden, like SHOP_DISCOUNT.
const WINTER_SHOP_DISCOUNT = 0;
const winterPrice = (item) => Math.ceil(WINTER_SHOP[item] * (1 - WINTER_SHOP_DISCOUNT));
const winterShopView = () => ({
  discount: WINTER_SHOP_DISCOUNT,
  prices: Object.fromEntries(Object.keys(WINTER_SHOP).map((item) => [item, { price: winterPrice(item), regular: WINTER_SHOP[item] }])),
});
// What each door of the Adventskalender holds: snowflakes and, on four days, an accessory
// that only comes from the calendar. The texts behind the doors live in the client (winter.js).
const ADVENT = [
  null,
  { flakes: 10 }, { flakes: 10 }, { flakes: 15 }, { flakes: 10 }, { flakes: 15 },
  { flakes: 20, item: 'zuckerstange' }, // 6: Nikolaus
  { flakes: 10 }, { flakes: 15 }, { flakes: 10 }, { flakes: 15 }, { flakes: 20 },
  { flakes: 20, item: 'lebkuchen' }, // 12
  { flakes: 10 }, { flakes: 15 }, { flakes: 10 }, { flakes: 15 }, { flakes: 20 },
  { flakes: 25, item: 'schneekugel' }, // 18
  { flakes: 15 }, { flakes: 15 }, { flakes: 20 }, { flakes: 20 }, { flakes: 25 },
  { flakes: 50, item: 'weihnachtsstern' }, // 24: Heiligabend
];
const ADVENT_ITEMS = new Set(ADVENT.filter((d) => d?.item).map((d) => d.item));
// Items kept in user.owned: bought in a shop or found in the calendar.
const OWNABLE = (item) => Object.hasOwn(SHOP, item) || Object.hasOwn(WINTER_SHOP, item) || ADVENT_ITEMS.has(item);
// Hub roles (V0.9.0): what members with a role may do. "admin" includes everything.
const PERMS = ['admin', 'manageHub', 'manageChannels', 'manageRoles', 'manageMessages', 'kick', 'ban'];
const MAX_ROLES = 20;
const MAX_PINS = 50;
const MAX_THREAD_FETCH = 200;
const MAX_FRIENDS = 200;
const MAX_FRIEND_REQUESTS = 50;
const MAX_REMINDERS = 25;
const MAX_REMINDER_DAYS = 30;
const SLOWMODE_STEPS = [0, 5, 10, 30, 60, 120, 300, 600]; // seconds
const SEARCH_RESULTS = 25;
// Done once when this version starts for the first time (db.release remembers it):
// end the maintenance and put up the announcement for the release.
const RELEASE = {
  version: 'V0.13.0 Beta',
  endMaintenance: false,
  announcement: '❄️ **Die Winter Edition 2026 ist da!** Öffne jeden Tag ein Türchen im Adventskalender (🎁 links in der Leiste), fang Schneeflocken und hol dir Winter-Accessoires im Winter-Laden. Frohe Adventszeit! 🎄',
  // The look is chosen by date again (an earlier /saison normal would otherwise hide the winter look).
  autoSeason: true,
};
const STARTED_AT = Date.now();
// The newest changelog entry is the running version; clients compare it to reload on updates.
const CHANGELOG = require('./changelog.json');
const VERSION = CHANGELOG[0].version;
// The desktop app (desktop/) is released on GitHub; its installers always keep the same file names.
const DESKTOP_VERSION = require('./desktop/package.json').version;
const DESKTOP_DOWNLOAD_BASE = (process.env.DESKTOP_DOWNLOAD_BASE || 'https://github.com/domkinglolz80-ui/Nexora/releases/latest/download').replace(/\/+$/, '');
const DESKTOP_FILES = { windows: 'Nexora-Setup.exe', mac: 'Nexora.dmg', linux: 'Nexora.AppImage' };
const ACCENTS = ['#ff7a18', '#ff9f1c', '#ff5e3a', '#ffb347', '#ff6b00', '#f9a03f', '#ff8c42', '#e85d04'];

// ---------------------------------------------------------------------------
// Persistence: MongoDB when MONGODB_URI is set, otherwise a local JSON file.
// The whole state lives in memory; writes are debounced.
// ---------------------------------------------------------------------------

// Remove whitespace and stray quotes that easily sneak in when pasting on a phone.
// A connection string never contains spaces, so dropping all of them is safe.
const MONGODB_URI = (process.env.MONGODB_URI || '').replace(/\s+/g, '').replace(/^["']|["']$/g, '');

// Explains a MongoDB problem in plain words for the hosting log (never prints the URI itself).
function mongoHint(err) {
  const msg = String(err && err.message);
  if (!/^mongodb(\+srv)?:\/\//.test(MONGODB_URI)) {
    return 'MONGODB_URI muss mit "mongodb+srv://" beginnen. Steht der Connection String wirklich unter Value (nicht unter Key)?';
  }
  if (/[<>]/.test(MONGODB_URI)) {
    return 'Im Connection String steht noch <db_password> oder spitze Klammern. Ersetze <db_password> komplett durch dein Passwort.';
  }
  if (/auth|authentication|bad auth/i.test(msg)) {
    return 'Benutzername oder Passwort falsch. In Atlas unter "Database Access" das Passwort neu setzen und in MONGODB_URI eintragen.';
  }
  if (/querySrv|ENOTFOUND|EBADNAME|Invalid scheme|URI|hostname/i.test(msg)) {
    return 'Der Connection String ist kaputt (Adresse ungültig). Kopiere ihn neu aus Atlas: Connect -> Drivers. Sonderzeichen im Passwort (@ : / # %) vermeiden.';
  }
  if (/Server selection timed out|ETIMEDOUT|ECONNREFUSED|timed out/i.test(msg)) {
    return 'Atlas lässt die Verbindung nicht zu. In Atlas unter "Network Access" -> "Add IP Address" -> "Allow Access from Anywhere" (0.0.0.0/0) eintragen.';
  }
  return 'Unbekannter Fehler – Logzeile oben prüfen.';
}

function emptyDb() {
  return { users: {}, sessions: {}, hubs: {}, dms: {}, messages: {}, bots: {}, announcement: null, team: [], audit: [], maintenance: null, retention: null, ghostEvent: null, release: null, season: null, halloweenFinal: null, winterFinal: null, reminders: [], ownerReset: null };
}

const db = emptyDb();
let saveTimer = null;

function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(flush, 400);
}

function flush() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (MONGODB_URI) return mongoStore.flush();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, DB_FILE);
}

function loadFile() {
  try {
    Object.assign(db, JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('[nexora] Konnte Datenbank nicht lesen:', err.message);
  }
}

// One "meta" document for users/sessions/hubs/dms and one document per channel's
// messages, so no single document approaches MongoDB's 16 MB limit.
const mongoStore = {
  col: null,
  saved: new Map(), // docId -> last written JSON, to only write what changed
  running: null,
  again: false,

  async load() {
    const { MongoClient } = require('mongodb');
    const client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
    await client.connect();
    const mongoDb = client.db(process.env.MONGODB_DB || 'nexora');
    this.col = mongoDb.collection('state');
    fileStore.col = mongoDb.collection('files');
    for (const doc of await this.col.find().toArray()) {
      if (doc._id === 'meta') Object.assign(db, doc.data);
      else if (doc._id.startsWith('ch:')) db.messages[doc._id.slice(3)] = doc.list;
      this.saved.set(doc._id, JSON.stringify(doc._id === 'meta' ? doc.data : doc.list));
    }
  },

  flush() {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.write()
      .catch((err) => {
        console.error('[nexora] Speichern in MongoDB fehlgeschlagen:', err.message);
        setTimeout(save, 5000);
      })
      .finally(() => {
        this.running = null;
        if (this.again) {
          this.again = false;
          save();
        }
      });
    return this.running;
  },

  async write() {
    const { users, sessions, hubs, dms, bots, announcement, team, audit, maintenance, retention, ghostEvent, release, season, halloweenFinal, winterFinal, reminders, ownerReset } = db;
    const docs = new Map([['meta', { data: { users, sessions, hubs, dms, bots, announcement, team, audit, maintenance, retention, ghostEvent, release, season, halloweenFinal, winterFinal, reminders, ownerReset } }]]);
    for (const [channelId, list] of Object.entries(db.messages)) docs.set('ch:' + channelId, { list });

    const ops = [];
    const written = [];
    for (const [docId, body] of docs) {
      const json = JSON.stringify(body.data || body.list);
      if (this.saved.get(docId) === json) continue;
      ops.push({ replaceOne: { filter: { _id: docId }, replacement: body, upsert: true } });
      written.push([docId, json]);
    }
    const removed = [...this.saved.keys()].filter((docId) => !docs.has(docId));
    for (const docId of removed) ops.push({ deleteOne: { filter: { _id: docId } } });
    if (!ops.length) return;

    await this.col.bulkWrite(ops, { ordered: false });
    for (const [docId, json] of written) this.saved.set(docId, json);
    for (const docId of removed) this.saved.delete(docId);
  },
};

// Uploaded files live outside the main state: in the "files" collection when
// MongoDB is used, otherwise as plain files in DATA_DIR/uploads.
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

const fileStore = {
  col: null,

  async put(fileId, meta, data) {
    if (this.col) return void (await this.col.insertOne({ _id: fileId, meta, data }));
    await fs.promises.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.promises.writeFile(path.join(UPLOAD_DIR, fileId), data);
    await fs.promises.writeFile(path.join(UPLOAD_DIR, fileId + '.json'), JSON.stringify(meta));
  },

  async get(fileId) {
    if (this.col) {
      const doc = await this.col.findOne({ _id: fileId });
      return doc && { meta: doc.meta, data: Buffer.from(doc.data.buffer) };
    }
    try {
      const meta = JSON.parse(await fs.promises.readFile(path.join(UPLOAD_DIR, fileId + '.json'), 'utf8'));
      return { meta, data: await fs.promises.readFile(path.join(UPLOAD_DIR, fileId)) };
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
  },

  async remove(fileId) {
    if (this.col) return void (await this.col.deleteOne({ _id: fileId }));
    await fs.promises.rm(path.join(UPLOAD_DIR, fileId), { force: true });
    await fs.promises.rm(path.join(UPLOAD_DIR, fileId + '.json'), { force: true });
  },

  async ids() {
    if (this.col) return (await this.col.find({}, { projection: { _id: 1 } }).toArray()).map((d) => d._id);
    try {
      return (await fs.promises.readdir(UPLOAD_DIR)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
  },
};

// Deletes the uploaded files of messages that are gone for good.
function discardFiles(messages) {
  for (const m of messages) {
    for (const a of m.attachments || []) {
      fileStore.remove(a.id).catch((err) => console.error('[nexora] Datei konnte nicht gelöscht werden:', err.message));
    }
  }
}

// ---------------------------------------------------------------------------
// Message cleanup: so the database does not grow forever, messages older than
// `days` are deleted (with their files) and every channel keeps at most `max`.
// @nexora can change both in the Owner-Zentrale; days = 0 keeps messages forever.
// ---------------------------------------------------------------------------

const RETENTION_DAYS = [0, 7, 14, 30, 60, 90, 180, 365];
const RETENTION_MAX = [500, 1000, 2000, 5000];
const RETENTION_DEFAULT = {
  days: RETENTION_DAYS.includes(Number(process.env.NEXORA_MESSAGE_DAYS)) ? Number(process.env.NEXORA_MESSAGE_DAYS) : 90,
  max: 2000,
};
const DAY = 24 * 60 * 60 * 1000;

function retention() {
  return { ...RETENTION_DEFAULT, ...(db.retention || {}) };
}

// Returns how many messages were deleted.
function pruneMessages() {
  const { days, max } = retention();
  const cutoff = days ? Date.now() - days * DAY : 0;
  let removed = 0;
  for (const [channelId, list] of Object.entries(db.messages)) {
    // Messages are stored oldest first, so everything to delete sits at the start.
    let cut = Math.max(0, list.length - max);
    while (cut < list.length && list[cut].createdAt < cutoff) cut += 1;
    if (cut) {
      discardFiles(list.splice(0, cut));
      removed += cut;
    }
    // Thread replies whose first message is gone can't be reached any more.
    const ids = new Set(list.map((m) => m.id));
    const orphans = list.filter((m) => m.threadId && !ids.has(m.threadId));
    if (orphans.length) {
      discardFiles(orphans);
      list.splice(0, list.length, ...list.filter((m) => !orphans.includes(m)));
      removed += orphans.length;
    }
    if (!list.length) delete db.messages[channelId];
  }
  if (removed) {
    save();
    console.log(`[nexora] Aufgeräumt: ${removed} alte Nachrichten gelöscht`);
  }
  return removed;
}

function messageStats() {
  let count = 0;
  let oldest = null;
  for (const list of Object.values(db.messages)) {
    count += list.length;
    if (list.length && (oldest === null || list[0].createdAt < oldest)) oldest = list[0].createdAt;
  }
  return { count, oldest };
}

// Files nobody sent (upload abandoned, or the server restarted in between) are removed.
async function sweepOrphanFiles() {
  const used = new Set();
  for (const list of Object.values(db.messages)) {
    for (const m of list) for (const a of m.attachments || []) used.add(a.id);
  }
  for (const u of Object.values(db.users)) {
    if (u.avatar) used.add(u.avatar);
    if (u.banner) used.add(u.banner);
  }
  const orphans = (await fileStore.ids()).filter((fileId) => !used.has(fileId));
  for (const fileId of orphans) await fileStore.remove(fileId);
  if (orphans.length) console.log(`[nexora] ${orphans.length} verwaiste Datei(en) entfernt`);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const id = () => crypto.randomBytes(9).toString('base64url');
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, user) {
  const { hash } = hashPassword(password, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.passHash, 'hex'));
}

function inviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from(crypto.randomBytes(6), (b) => chars[b % chars.length]).join('');
  } while (Object.values(db.hubs).some((h) => h.inviteCode === code));
  return code;
}

// Official accounts get a verified badge and run the Nexora Lounge.
// Usernames containing "nexora" are reserved for them.
const OFFICIAL = new Set(
  (process.env.NEXORA_OFFICIAL || 'nexora').split(',').map((n) => n.trim().toLowerCase()).filter(Boolean),
);

// The owner (@nexora) can also make others official from the admin panel (db.team).
function isOfficial(u) {
  if (!u) return false;
  const name = u.username.toLowerCase();
  return OFFICIAL.has(name) || (!u.bot && Boolean(db.team?.includes(name)));
}

// The founder of Nexora: only @nexora. Gets every admin power and doubled limits.
const OWNER_USERNAME = 'nexora';
function isOwner(u) {
  return Boolean(u) && !u.bot && u.username.toLowerCase() === OWNER_USERNAME;
}

// The owner's limits are doubled.
function limit(userId, base) {
  return isOwner(db.users[userId]) ? base * 2 : base;
}

// Who may manage a hub: its owner, official accounts in the Lounge, and the Nexora owner everywhere.
function canManage(hub, userId) {
  const user = db.users[userId];
  return hub.ownerId === userId || (hub.isLounge && isOfficial(user)) || isOwner(user);
}

// ---------------------------------------------------------------------------
// Hub roles: hub.roles is ordered from the highest role to the lowest,
// hub.memberRoles maps a member to the ids of their roles.
// ---------------------------------------------------------------------------

const hubRoles = (hub) => (Array.isArray(hub.roles) ? hub.roles : []);
const memberRoleIds = (hub, userId) => (hub.memberRoles && Object.hasOwn(hub.memberRoles, userId) ? hub.memberRoles[userId] : []);

// Position in the hub, lower is higher: whoever manages the hub stands above every role.
function hubRank(hub, userId) {
  if (canManage(hub, userId)) return -1;
  const ids = memberRoleIds(hub, userId);
  const index = hubRoles(hub).findIndex((r) => ids.includes(r.id));
  return index < 0 ? Infinity : index;
}

function can(hub, userId, perm) {
  if (canManage(hub, userId)) return true;
  if (!db.users[userId] || db.users[userId].bot) return false;
  const ids = memberRoleIds(hub, userId);
  return hubRoles(hub).some((r) => ids.includes(r.id) && (r.perms.includes('admin') || r.perms.includes(perm)));
}

// Members can only act on people below them; nobody acts on the hub owner.
const outranks = (hub, actorId, targetId) => hub.ownerId !== targetId && hubRank(hub, actorId) < hubRank(hub, targetId);

// The highest role with a color names someone's color in the hub.
function roleColor(hub, userId) {
  const ids = memberRoleIds(hub, userId);
  return hubRoles(hub).find((r) => ids.includes(r.id) && r.color)?.color || null;
}

// A hub timeout (/auszeit): the member can't write in this hub until it is over.
function hubTimeoutError(hub, userId) {
  const until = hub.timeouts?.[userId];
  if (!until) return null;
  if (until <= Date.now()) {
    delete hub.timeouts[userId];
    return null;
  }
  return `Du hast in diesem Hub eine Auszeit bis ${stampFmt.format(until)}.`;
}

// ---------------------------------------------------------------------------
// Seasons: the Halloween look until HALLOWEEN_END, the winter look from WINTER_START to
// WINTER_END, the normal one in between and afterwards. @nexora can force any with /saison.
// ---------------------------------------------------------------------------

function season() {
  if (SEASONS.includes(db.season)) return db.season;
  const now = Date.now();
  if (now < HALLOWEEN_END) return 'halloween';
  return now >= WINTER_START && now < WINTER_END ? 'winter' : 'normal';
}

const halloweenOver = () => Boolean(db.halloweenFinal) || Date.now() >= HALLOWEEN_END;
const winterOver = () => Date.now() >= WINTER_END;

// Today's date in Germany, where the calendar doors open at midnight.
const berlinDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
function adventToday(now = Date.now()) {
  const [y, m, d] = berlinDate.format(now).split('-').map(Number);
  if (y !== ADVENT_YEAR || m !== 12) return y > ADVENT_YEAR || (y === ADVENT_YEAR && m > 12) ? 24 : 0;
  return Math.min(d, 24);
}
// The doors that may be opened right now: up to today, and only while the winter lasts.
const adventUnlocked = () => (winterOver() ? 0 : adventToday());
const adventOpened = (u) => (Array.isArray(u.advent) ? u.advent.filter((d) => Number.isInteger(d) && d >= 1 && d <= 24) : []);
const adventView = (u) => ({ opened: adventOpened(u), unlocked: adventUnlocked(), year: ADVENT_YEAR, rewards: ADVENT.slice(1), end: WINTER_END });

// When the date moves the look (e.g. on December 1st or after Epiphany), every open tab follows.
let lastSeason = null;
function watchSeason() {
  const now = season();
  if (lastSeason && now !== lastSeason) io.emit('season', { season: now });
  lastSeason = now;
}

// What happened on Nexora and who did it; the owner reads it in the admin panel.
const MAX_AUDIT = 500;
function audit(byId, action, detail = '') {
  if (!Array.isArray(db.audit)) db.audit = [];
  db.audit.push({ id: id(), at: Date.now(), by: byId || null, action, detail: str(detail, 200) });
  if (db.audit.length > MAX_AUDIT) db.audit.splice(0, db.audit.length - MAX_AUDIT);
  save();
}

// Animated avatar accessories (basic ones for everyone + Halloween Edition). The look lives in the client.
const ACCESSORIES = new Set([
  'sonnenbrille', 'kopfhoerer', 'partyhut', 'heiligenschein', 'blumenkranz', 'herzen', // basic, all year
  'kuerbis', 'hexenhut', 'geist', 'fledermaus', 'hoerner', 'spinne', 'katze', // Halloween Edition 2026
  'weihnachtsmuetze', 'rentier', 'bommelmuetze', 'schneemann', // Winter Edition 2026
]);

// The one account that owns the legendary Höllenfürst.
const LEGEND_USERNAME = 'zorvecx';
const isLegend = (u) => Boolean(u) && !u.bot && u.username.toLowerCase() === LEGEND_USERNAME;

// Exclusive and legendary accessories: only these accounts may wear them.
const EXCLUSIVE_ACCESSORIES = {
  kuerbiskoenig: (u) => isOwner(u), // only @nexora
  irrlicht: (u) => Boolean(u.system), // the Nexora Helper (Halloween)
  schaltkern: (u) => Boolean(u.system), // official: the Nexora Helper
  hoellenfuerst: isLegend, // legendary: only @Zorvecx
  nexuskrone: (u) => isOwner(u), // founder: only @nexora
  firejason: (u) => isOwner(u), // brutal rare: only @nexora
};

// Put on once automatically (afterwards it can be changed like any accessory): [accessory, who, flag].
const AUTO_GRANTS = [
  ['kuerbiskoenig', isOwner, 'kingGranted'],
  ['hoellenfuerst', isLegend, 'legendGranted'],
  ['nexuskrone', isOwner, 'founderGranted'],
  ['firejason', isOwner, 'fireJasonGranted'],
];

function grantAccessories(u) {
  for (const [accessory, allowed, flag] of AUTO_GRANTS) {
    if (u[flag] || !allowed(u)) continue;
    u.accessory = accessory;
    u[flag] = true;
  }
}

// Shop accessories are worn only by accounts that bought them (bots never can).
const owns = (u, item) => Boolean(u && !u.bot && Array.isArray(u.owned) && u.owned.includes(item));

function accessoryOf(value, user) {
  if (value === '' || value === null) return '';
  if (ACCESSORIES.has(value)) return value;
  if (OWNABLE(value)) return owns(user, value) ? value : undefined;
  return EXCLUSIVE_ACCESSORIES[value]?.(user) ? value : undefined;
}

// @nexora gets the Kürbiskönig, the Nexus-Krone and then Fire Jason, @Zorvecx the Höllenfürst, each once;
// anyone else still holding an exclusive from an earlier version loses it.
function grantExclusives() {
  for (const u of Object.values(db.users)) {
    // Since V0.4.0 ghosts can be spent; the rank counts every ghost ever caught. Only accounts
    // without a counter take it over from the wallet – gifts (/geister) were never caught.
    if (u.ghostsCaught === undefined) u.ghostsCaught = u.ghosts || 0;
    if (u.accessory && !ACCESSORIES.has(u.accessory) && accessoryOf(u.accessory, u) === undefined) u.accessory = '';
    grantAccessories(u);
  }
  save();
}

function publicUser(u) {
  const view = {
    id: u.id,
    username: u.username,
    official: isOfficial(u),
    owner: isOwner(u) || undefined,
    displayName: u.displayName,
    color: u.color,
    status: u.status,
    bio: u.bio || '',
    avatar: u.avatar || undefined, // file id of the profile picture (GIF/WebP/APNG stay animated)
    banner: u.banner || undefined,
    accessory: (u.accessory && accessoryOf(u.accessory, u)) || '',
    ghosts: u.ghosts || 0,
    ghostsCaught: u.ghostsCaught || 0,
    owned: Array.isArray(u.owned) ? u.owned.filter(OWNABLE) : [],
    trophy: u.trophy2026 || undefined, // 1–3: place in the ghost hunt 2026
    snowflakes: u.snowflakes || 0,
    snowCaught: u.snowCaught || 0,
    createdAt: u.createdAt,
    banned: u.banned ? true : undefined,
  };
  if (u.system) {
    Object.assign(view, {
      bot: true,
      system: true,
      official: true,
      disabled: false,
      commands: [], // only @nexora gets them, in the bootstrap
    });
    return view;
  }
  const bot = u.bot && db.bots[u.id];
  if (bot) {
    // Everything a client needs for slash commands; the scripts stay on the server.
    Object.assign(view, {
      bot: true,
      ownerId: bot.ownerId,
      disabled: Boolean(bot.disabled),
      commands: bot.commands.map((c) => ({ name: c.name, description: c.description, options: c.options })),
    });
  }
  return view;
}

function findUserByName(name) {
  const lower = name.toLowerCase();
  return Object.values(db.users).find((u) => u.username.toLowerCase() === lower);
}

// Signs a user out everywhere: sessions are dropped and open tabs are told why.
function endSessions(userId, message) {
  for (const [token, session] of Object.entries(db.sessions)) {
    if (session.userId === userId) delete db.sessions[token];
  }
  save();
  io.to(`user:${userId}`).emit('account:ended', { message });
  io.in(`user:${userId}`).disconnectSockets(true);
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[token] = { userId, createdAt: Date.now() };
  save();
  return token;
}

function newChannel(name, topic = '', kind = 'text') {
  return { id: id(), name, topic, kind };
}

// Starter channels of a new hub, in the language of the person creating it.
const STARTER_CHANNELS = {
  de: [['willkommen', 'Sag hallo und stell dich vor 👋'], ['allgemein', 'Alles, was gerade los ist'], ['medien', 'Links, Clips & Screenshots'], ['Treffpunkt']],
  en: [['welcome', 'Say hi and introduce yourself 👋'], ['general', "Whatever's going on right now"], ['media', 'Links, clips & screenshots'], ['Hangout']],
};

function createHub({ name, icon, ownerId, inviteCode: code, lang }) {
  const hub = {
    id: id(),
    name,
    icon: icon || '',
    color: pick(ACCENTS),
    ownerId,
    inviteCode: code || inviteCode(),
    members: ownerId ? [ownerId] : [],
    channels: (lang === 'en' ? STARTER_CHANNELS.en : STARTER_CHANNELS.de).map(([channelName, topic]) => newChannel(channelName, topic || '', topic ? 'text' : 'voice')),
    createdAt: Date.now(),
  };
  db.hubs[hub.id] = hub;
  save();
  return hub;
}

// A public lounge everyone joins on sign-up so new users are never alone.
function ensureLounge() {
  let lounge = Object.values(db.hubs).find((h) => h.isLounge);
  if (!lounge) {
    lounge = createHub({ name: 'Nexora Lounge', icon: '🌐', ownerId: null, inviteCode: 'NEXORA' });
    lounge.isLounge = true;
    lounge.channels.push(newChannel('feedback', 'Wünsche & Ideen für Nexora'));
    save();
  }
  // Lounges created before voice channels existed get one too.
  if (!lounge.channels.some((c) => c.kind === 'voice')) {
    lounge.channels.push(newChannel('Treffpunkt', '', 'voice'), newChannel('Gaming', '', 'voice'));
    save();
  }
  // Halloween Edition 2026: a spooky channel, added once (owners may delete it later).
  if (!lounge.halloween2026) {
    lounge.halloween2026 = true;
    if (!lounge.channels.some((c) => c.name === 'halloween')) {
      lounge.channels.splice(2, 0, newChannel('halloween', '🎃 Gruselgeschichten, Kostüme & Süßigkeiten'));
    }
    save();
  }
  // Winter Edition 2026: a cosy channel, added once (owners may delete it later).
  if (!lounge.winter2026) {
    lounge.winter2026 = true;
    if (!lounge.channels.some((c) => c.name === 'winter')) {
      lounge.channels.splice(2, 0, newChannel('winter', '❄️ Adventskalender, Plätzchenrezepte & Schneeballschlachten'));
    }
    save();
  }
  return lounge;
}

function channelById(channelId) {
  const hub = hubForChannel(channelId);
  return hub && hub.channels.find((c) => c.id === channelId);
}

function isVoice(channelId) {
  return channelById(channelId)?.kind === 'voice';
}

function textChannelName(name) {
  return str(name, 32).toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9äöüß_-]/g, '');
}

function voiceChannelName(name) {
  return str(name, 32).replace(/\s+/g, ' ');
}

function hubForChannel(channelId) {
  return Object.values(db.hubs).find((h) => h.channels.some((c) => c.id === channelId));
}

// Returns { type: 'hub', hub } or { type: 'dm', dm } when the user may access the channel.
function channelAccess(userId, channelId) {
  const dm = db.dms[channelId];
  if (dm) return dm.members.includes(userId) ? { type: 'dm', dm } : null;
  const hub = hubForChannel(channelId);
  if (hub && hub.members.includes(userId)) return { type: 'hub', hub };
  return null;
}

function hubView(hub) {
  const members = hub.members.filter((m) => !db.users[m]?.banned);
  return {
    id: hub.id,
    name: hub.name,
    icon: hub.icon,
    color: hub.color,
    ownerId: hub.ownerId,
    admins: hub.members.filter((m) => canManage(hub, m) && !db.users[m]?.banned),
    inviteCode: hub.inviteCode,
    isLounge: !!hub.isLounge,
    members,
    channels: hub.channels,
    roles: hubRoles(hub),
    memberRoles: Object.fromEntries(members.filter((m) => memberRoleIds(hub, m).length).map((m) => [m, memberRoleIds(hub, m)])),
    createdAt: hub.createdAt,
  };
}

const emitHub = (hub) => io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));

function dmView(dm) {
  const msgs = db.messages[dm.id] || [];
  return { id: dm.id, members: dm.members, lastActivity: msgs.length ? msgs[msgs.length - 1].createdAt : dm.createdAt };
}

// Banned accounts vanish from Nexora: profile, messages, DMs. Only the owner still sees them
// (and can unban them). Their data stays, so an unban brings everything back.
function hiddenFrom(user, viewerId) {
  return Boolean(user?.banned) && user.id !== viewerId && !isOwner(db.users[viewerId]);
}

// Users that `userId` can see: everyone sharing a hub or DM.
function visibleUserIds(userId) {
  const ids = new Set([userId]);
  const add = (m) => { if (!hiddenFrom(db.users[m], userId)) ids.add(m); };
  for (const hub of Object.values(db.hubs)) {
    if (hub.members.includes(userId)) hub.members.forEach(add);
  }
  for (const dm of Object.values(db.dms)) {
    if (dm.members.includes(userId)) dm.members.forEach(add);
  }
  const me = db.users[userId];
  if (me) for (const key of FRIEND_KEYS) for (const f of friendIds(me, key)) if (db.users[f]) add(f);
  return ids;
}

// ---------------------------------------------------------------------------
// Friends: user.friends (both said yes), user.friendIn (asked me), user.friendOut (I asked).
// ---------------------------------------------------------------------------

const FRIEND_KEYS = ['friends', 'friendIn', 'friendOut'];
const friendIds = (u, key) => (Array.isArray(u[key]) ? u[key] : []);

function friendsView(userId) {
  const u = db.users[userId];
  const list = (key) => friendIds(u, key).filter((f) => db.users[f] && !hiddenFrom(db.users[f], userId));
  return { friends: list('friends'), incoming: list('friendIn'), outgoing: list('friendOut') };
}

const emitFriends = (...userIds) => userIds.forEach((uid) => io.to(`user:${uid}`).emit('friends:update', friendsView(uid)));

function unlinkFriends(a, b) {
  for (const [x, y] of [[a, b], [b, a]]) for (const key of FRIEND_KEYS) x[key] = friendIds(x, key).filter((f) => f !== y.id);
}

// Two people who weren't aware of each other get each other's profile and status.
function introduce(a, b) {
  for (const [x, y] of [[a, b], [b, a]]) {
    io.to(`user:${x.id}`).emit('user:update', publicUser(y));
    io.to(`user:${x.id}`).emit('presence', { userId: y.id, status: presenceOf(y) });
  }
}

// Sends a request; if the other person already asked, it is accepted instead.
function requestFriend(me, target) {
  if (!target || target.bot || target.id === me.id || hiddenFrom(target, me.id)) return { error: 'Benutzer nicht gefunden.' };
  if (friendIds(me, 'friends').includes(target.id)) return { error: `Ihr seid schon befreundet.` };
  if (friendIds(me, 'friendIn').includes(target.id)) return acceptFriend(me, target);
  if (friendIds(me, 'friendOut').includes(target.id)) return { error: 'Die Anfrage ist schon unterwegs.' };
  if (friendIds(me, 'friends').length >= MAX_FRIENDS) return { error: `Maximal ${MAX_FRIENDS} Freunde.` };
  if (friendIds(me, 'friendOut').length >= MAX_FRIEND_REQUESTS) return { error: `Maximal ${MAX_FRIEND_REQUESTS} offene Anfragen.` };
  me.friendOut = [...friendIds(me, 'friendOut'), target.id];
  target.friendIn = [...friendIds(target, 'friendIn'), me.id];
  save();
  introduce(me, target);
  emitFriends(me.id, target.id);
  io.to(`user:${target.id}`).emit('friend:incoming', { userId: me.id });
  return { status: 'sent', user: publicUser(target) };
}

function acceptFriend(me, other) {
  if (!other || !friendIds(me, 'friendIn').includes(other.id)) return { error: 'Keine Anfrage von dieser Person.' };
  if (friendIds(me, 'friends').length >= MAX_FRIENDS) return { error: `Maximal ${MAX_FRIENDS} Freunde.` };
  unlinkFriends(me, other);
  me.friends = [...friendIds(me, 'friends'), other.id];
  other.friends = [...friendIds(other, 'friends'), me.id];
  save();
  emitFriends(me.id, other.id);
  io.to(`user:${other.id}`).emit('friend:accepted', { userId: me.id });
  return { status: 'friends', user: publicUser(other) };
}

// A DM is gone for someone when the other person is banned.
const dmPartnerId = (dm, userId) => dm.members.find((m) => m !== userId) || userId;
const dmVisible = (dm, userId) => dm.members.includes(userId) && !hiddenFrom(db.users[dmPartnerId(dm, userId)], userId);

// Messages (and reactions) of banned accounts are left out for everyone but the owner.
function messagesFor(list, viewerId) {
  if (isOwner(db.users[viewerId])) return list;
  const out = [];
  for (const m of list) {
    if (hiddenFrom(db.users[m.authorId], viewerId)) continue;
    const reactions = {};
    let changed = false;
    for (const [emoji, users] of Object.entries(m.reactions || {})) {
      const shown = users.filter((u) => !hiddenFrom(db.users[u], viewerId));
      if (shown.length !== users.length) changed = true;
      if (shown.length) reactions[emoji] = shown;
    }
    out.push(changed ? { ...m, reactions } : m);
  }
  return out;
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

const app = express();
app.disable('x-powered-by');
// Hosting providers like Render sit behind a proxy; trust it so req.ip is the real client.
app.set('trust proxy', 1);
app.use(express.json({ limit: '32kb' }));
// The page names the version it belongs to, and its own scripts and styles carry that
// version in their URL. A device can then never run an old app.js under a new page
// (e.g. while Render briefly runs the old and the new server side by side), and the
// client compares exactly the code it runs with the server.
const INDEX_SOURCE = fs
  .readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8')
  .replace(/(src|href)="\/(i18n|app|social|bots|admin|halloween|winter)\.(js|css)"/g, `$1="/$2.$3?v=${encodeURIComponent(VERSION)}"`);
// The page also names its season. Outside Halloween the spooky files and decorations are left out.
const NORMAL_HTML = INDEX_SOURCE
    .replace(/^.*halloween\.(css|js).*\n/gm, '')
    .replace(/^.*class="hw-(moon|web|fog|bat|badge|countdown)[^"]*".*\n/gm, '')
    .replace(/<div class="hw-logo-wrap">(<div class="logo-mark big"><span>N<\/span><\/div>)<span id="hw-hero-pumpkin"><\/span><\/div>/, '$1')
    .replace(/<link rel="icon" href="data:[^"]*" \/>/, '<link rel="icon" href="/icons/nexora.svg" />')
    .replace('<title>Nexora · Halloween Edition 2026</title>', '<title>Nexora</title>')
    .replace('Deine Crew. Deine Hubs. Jetzt mit Gänsehaut.', 'Deine Crew. Deine Hubs. Dein Ort.')
    .replace('<li><span>🎃</span> Gruselige Accessoires für dein Profil</li>', '<li><span>✨</span> Animierte Accessoires für dein Profil</li>');
// Winter: the normal page plus the winter files and the winter sky (aurora, stars, snowy hills).
// A row of snowy pines along the bottom, in clusters, built once from a fixed pattern.
const PINES = (() => {
  const spots = [[30, 0.9], [70, 1.25], [112, 0.8], [250, 0.7], [290, 1.05], [520, 0.75], [560, 1.15], [600, 0.85],
    [860, 0.7], [900, 1.0], [1110, 0.8], [1150, 1.3], [1195, 0.95], [1330, 0.75], [1370, 1.1], [1410, 0.85]];
  return spots.map(([x, k]) => {
    const w = 26 * k;
    const r = (n) => Math.round(n * 10) / 10;
    const tier = (top, half, bottom) => `M${x} ${r(top)}L${r(x + half)} ${r(bottom)}H${r(x - half)}Z`;
    return [tier(200 - 150 * k, w * 0.55, 200 - 95 * k), tier(200 - 120 * k, w * 0.8, 200 - 55 * k), tier(200 - 85 * k, w, 200 - 14 * k),
      `M${r(x - 3 * k)} ${r(200 - 14 * k)}h${r(6 * k)}V200h${r(-6 * k)}Z`].join('');
  }).join('');
})();
const WINTER_SKY = `    <div class="wt-sky"></div>
    <div class="wt-aurora"><i class="a1"></i><i class="a2"></i><i class="a3"></i></div>
    <div class="wt-stars"></div>
    <div class="wt-moon"></div>
    <svg class="wt-hills" viewBox="0 0 1440 260" preserveAspectRatio="none"><path class="far" d="M0 150q180-70 380-30t420-20 360-10 280 30v140H0z"/><path class="near" d="M0 200q240-60 520-20t520-10 400 0v90H0z"/></svg>
    <svg class="wt-trees" viewBox="0 0 1440 200" preserveAspectRatio="xMidYMax slice"><path class="pines" d="${PINES}"/></svg>
    <canvas class="wt-snow" id="wt-snow"></canvas>
    <svg class="wt-lights" viewBox="0 0 1440 70" preserveAspectRatio="none"><path class="wire" d="M0 6q90 44 180 0t180 0 180 0 180 0 180 0 180 0 180 0 180 0"/></svg>
`;
const WINTER_HTML = NORMAL_HTML
  .replace(/(<link rel="stylesheet" href="\/app\.css[^>]*>)/, `$1\n  <link rel="stylesheet" href="/winter.css?v=${encodeURIComponent(VERSION)}" />`)
  .replace(/(<script src="\/admin\.js[^>]*><\/script>)/, `$1\n  <script src="/winter.js?v=${encodeURIComponent(VERSION)}"></script>`)
  .replace('<div class="grid"></div>\n', `<div class="grid"></div>\n${WINTER_SKY}`)
  .replace(/<div class="logo-mark big"><span>N<\/span><\/div>(\s*<h1 class="brand">)/, '<div class="wt-logo-wrap"><div class="logo-mark big"><span>N</span></div><span id="wt-hero-tree"></span></div>$1')
  .replace('Deine Crew. Deine Hubs. Dein Ort.', 'Deine Crew. Deine Hubs. Jetzt mit Schneegestöber.')
  .replace(/(<p class="tagline">[^<]*<\/p>)/, '$1\n      <span class="wt-badge">❄️ Winter Edition 2026</span>\n      <span class="wt-countdown" id="wt-countdown"></span>')
  .replace('<li><span>✨</span> Animierte Accessoires für dein Profil</li>', '<li><span>🎁</span> Adventskalender mit 24 Türchen</li>\n        <li><span>❄️</span> Winterliche Accessoires für dein Profil</li>')
  .replace('<link rel="icon" href="/icons/nexora.svg" />', `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><g stroke="#bfe9ff" stroke-width="3" stroke-linecap="round" fill="none"><path d="M20 3v34M5 11.5l30 17M5 28.5l30-17"/><path d="m15 6 5 4 5-4M15 34l5-4 5 4M5.5 17.5l6-2-1-6M34.5 22.5l-6 2 1 6M5.5 22.5l6 2-1 6M34.5 17.5l-6-2 1-6"/></g></svg>')}" />`)
  .replace('<title>Nexora</title>', '<title>Nexora · Winter Edition 2026</title>')
  .replace('content="#0a0610"', 'content="#050b1a"');
const INDEX_HTML = { halloween: INDEX_SOURCE, normal: NORMAL_HTML, winter: WINTER_HTML };
for (const key of SEASONS) {
  INDEX_HTML[key] = INDEX_HTML[key].replace('<head>', `<head>\n  <meta name="nexora-version" content="${VERSION}" />\n  <meta name="nexora-season" content="${key}" />`);
}
app.get(['/', '/index.html'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.type('html').send(INDEX_HTML[season()]);
});

// "no-cache" makes browsers revalidate on every visit, so everyone gets the latest patch.
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache'),
}));

app.get('/api/version', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ version: VERSION, season: season(), desktop: { version: DESKTOP_VERSION }, changelog: CHANGELOG, ghostEvent: ghostEvent(), winter: { start: WINTER_START, end: WINTER_END } });
});

// /download/windows, /download/mac, /download/linux → the newest installer on GitHub.
app.get('/download/:platform', (req, res) => {
  const file = Object.hasOwn(DESKTOP_FILES, req.params.platform) && DESKTOP_FILES[req.params.platform];
  if (!file) return res.status(404).json({ error: 'Unbekannte Plattform.' });
  res.redirect(302, `${DESKTOP_DOWNLOAD_BASE}/${file}`);
});

const USERNAME_RE = /^[a-zA-Z0-9_.]{3,20}$/;
// Since V0.11.0 every new account needs an e-mail address, and it is asked for at every login.
// Accounts from before keep working without one and can add it in the profile settings.
const EMAIL_RE = /^[^\s@"'<>()[\],;:\\]+@[^\s@"'<>()[\],;:\\]+\.[a-z]{2,}$/i;
const normEmail = (v) => (typeof v === 'string' ? v.trim().toLowerCase().slice(0, 255) : '');
const validEmail = (email) => email.length <= 254 && EMAIL_RE.test(email);

function findUserByEmail(email) {
  return email ? Object.values(db.users).find((u) => u.email === email) : undefined;
}
const authAttempts = new Map();

function authRateLimited(ip) {
  const now = Date.now();
  const list = (authAttempts.get(ip) || []).filter((t) => now - t < 60_000);
  list.push(now);
  authAttempts.set(ip, list);
  return list.length > 20;
}

// Emergency access for @nexora: set NEXORA_OWNER_RESET on the server (on Render under
// "Environment") to a new password. At the next start it becomes the password of @nexora and
// every device is signed out. It happens once per value (db.ownerReset keeps a salted hash of
// it), so a later password change survives restarts. Remove the variable afterwards.
// The password itself never shows up in the code, the data or the logs.
function applyOwnerReset() {
  const password = process.env.NEXORA_OWNER_RESET || '';
  if (!password) return;
  const owner = findUserByName(OWNER_USERNAME);
  if (!owner) return console.warn('[nexora] NEXORA_OWNER_RESET: Es gibt keinen Account @nexora.');
  if (password.length < 12 || password.length > 128) {
    return console.warn('[nexora] NEXORA_OWNER_RESET ignoriert: Das Passwort muss 12–128 Zeichen lang sein.');
  }
  if (db.ownerReset && verifyPassword(password, db.ownerReset)) {
    return console.warn('[nexora] NEXORA_OWNER_RESET wurde schon angewendet – lösche die Variable jetzt.');
  }
  const { salt, hash } = hashPassword(password);
  owner.salt = salt;
  owner.passHash = hash;
  // Its own salt, so the stored fingerprint never equals the account's hash.
  const marker = hashPassword(password);
  db.ownerReset = { salt: marker.salt, passHash: marker.hash };
  endSessions(owner.id, 'Das Passwort von @nexora wurde zurückgesetzt. Bitte melde dich neu an.');
  audit(owner.id, 'resetPassword', '@nexora (NEXORA_OWNER_RESET)');
  console.log('[nexora] Das Passwort von @nexora wurde über NEXORA_OWNER_RESET gesetzt. Lösche die Variable jetzt wieder.');
}

function maintenanceMessage() {
  return `Nexora wird gerade gewartet.${db.maintenance.text ? ` ${db.maintenance.text}` : ''} Schau gleich wieder vorbei!`;
}

// Maintenance: everyone outside the team is signed out and cannot sign in until it ends.
function setMaintenance(enabled, text, byId) {
  if (enabled) {
    db.maintenance = { text: str(text, 200), at: Date.now(), by: byId };
    const message = maintenanceMessage();
    for (const u of Object.values(db.users)) {
      if (!u.bot && !isOfficial(u)) endSessions(u.id, message);
    }
  } else {
    db.maintenance = null;
  }
  audit(byId, enabled ? 'maintenanceOn' : 'maintenanceOff', db.maintenance?.text || '');
}

app.post('/api/register', (req, res) => {
  if (authRateLimited(req.ip)) return res.status(429).json({ error: 'Zu viele Versuche. Warte kurz.' });
  if (db.maintenance) return res.status(503).json({ error: maintenanceMessage() });
  const username = str(req.body?.username, 32);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const displayName = str(req.body?.displayName, 32) || username;
  const email = normEmail(req.body?.email);

  if (!USERNAME_RE.test(username)) {
    return res.status(400).json({ error: 'Benutzername: 3–20 Zeichen, nur Buchstaben, Zahlen, _ und .' });
  }
  if (!validEmail(email)) return res.status(400).json({ error: 'Bitte gib eine gültige E-Mail-Adresse ein.' });
  if (password.length < 6 || password.length > 128) {
    return res.status(400).json({ error: 'Passwort muss 6–128 Zeichen lang sein.' });
  }
  if (/nexora/i.test(username) && !OFFICIAL.has(username.toLowerCase())) {
    return res.status(400).json({ error: 'Namen mit „Nexora“ sind für offizielle Accounts reserviert.' });
  }
  if (findUserByName(username)) return res.status(409).json({ error: 'Benutzername ist schon vergeben.' });
  if (findUserByEmail(email)) return res.status(409).json({ error: 'Diese E-Mail-Adresse wird schon verwendet.' });

  const { salt, hash } = hashPassword(password);
  const user = {
    id: id(),
    username,
    email,
    displayName,
    passHash: hash,
    salt,
    color: pick(ACCENTS),
    status: 'online',
    bio: '',
    createdAt: Date.now(),
  };
  grantAccessories(user);
  db.users[user.id] = user;

  const lounge = ensureLounge();
  lounge.members.push(user.id);
  io.to(`hub:${lounge.id}`).emit('user:update', publicUser(user));
  io.to(`hub:${lounge.id}`).emit('hub:update', hubView(lounge));
  audit(user.id, 'register', `@${user.username}`);

  res.json({ token: createSession(user.id), user: publicUser(user) });
});

app.post('/api/login', (req, res) => {
  if (authRateLimited(req.ip)) return res.status(429).json({ error: 'Zu viele Versuche. Warte kurz.' });
  const username = str(req.body?.username, 32);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const email = normEmail(req.body?.email);
  const user = findUserByName(username);
  // Bot accounts have no password and can never log in. An account with an e-mail address
  // (every account since V0.11.0) also needs it; the answer never tells which part was wrong.
  if (!user || user.bot || !verifyPassword(password, user) || (user.email && user.email !== email)) {
    return res.status(401).json({ error: 'Benutzername, E-Mail oder Passwort falsch.' });
  }
  if (user.banned) return res.status(403).json({ error: banMessage(user) });
  if (db.maintenance && !isOfficial(user)) return res.status(503).json({ error: maintenanceMessage() });
  res.json({ token: createSession(user.id), user: publicUser(user) });
});

function banMessage(user) {
  return `Dein Account wurde gesperrt.${user.banned.reason ? ` Grund: ${user.banned.reason}` : ''}`;
}

// Account recovery for @nexora (V0.10.2): typing find_nexora_Account into the password field
// opens a panel that asks for the recovery code and a new password. Only a salted scrypt hash of
// the code lives here – the code itself (28 random characters, 140 bit) is known only to the owner,
// so it can't be recovered from the public source. NEXORA_RECOVERY_HASH ("salt:hash") replaces it.
const RECOVERY = (() => {
  const [salt, passHash] = (process.env.NEXORA_RECOVERY_HASH || 'f62a1d0986af4ddceb0f7e18fbcb21db:859dd57be7f965bc96931397bbb044eddc0bd7d6b43c35fa89e733376ae01e8a019700d1da16e901d781b3b3739cd7bff9cf161e2e1e1ee66c34213f251f5e82').split(':');
  return { salt, passHash };
})();
const recoveryAttempts = new Map(); // ip -> times of the last attempts
let recoveryAttemptsAll = [];

function recoveryLimited(ip) {
  const now = Date.now();
  const list = (recoveryAttempts.get(ip) || []).filter((t) => now - t < 15 * 60_000);
  recoveryAttemptsAll = recoveryAttemptsAll.filter((t) => now - t < 60 * 60_000);
  if (list.length >= 5 || recoveryAttemptsAll.length >= 30) return true;
  list.push(now);
  recoveryAttempts.set(ip, list);
  recoveryAttemptsAll.push(now);
  return false;
}

app.post('/api/recover', (req, res) => {
  if (recoveryLimited(req.ip)) return res.status(429).json({ error: 'Zu viele Versuche. Warte 15 Minuten.' });
  const code = String(req.body?.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const owner = findUserByName(OWNER_USERNAME);
  const valid = code.length === 28 && Boolean(owner) && verifyPassword(code, RECOVERY);
  if (!valid) {
    audit(owner?.id || null, 'recoveryFailed', req.ip || '');
    return res.status(401).json({ error: 'Der Wiederherstellungs-Code stimmt nicht.' });
  }
  if (password.length < 8 || password.length > 128) return res.status(400).json({ error: 'Das neue Passwort muss 8–128 Zeichen lang sein.' });
  const { salt, hash } = hashPassword(password);
  owner.salt = salt;
  owner.passHash = hash;
  // Whoever might still be signed in as @nexora is signed out.
  endSessions(owner.id, 'Das Passwort von @nexora wurde zurückgesetzt. Bitte melde dich neu an.');
  audit(owner.id, 'recovery', req.ip || '');
  res.json({ token: createSession(owner.id), user: publicUser(owner) });
});

app.post('/api/logout', (req, res) => {
  const token = str(req.body?.token, 128);
  if (db.sessions[token]) {
    delete db.sessions[token];
    save();
  }
  res.json({ ok: true });
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));

// ---------------------------------------------------------------------------
// File uploads: the client uploads first and gets an attachment back, which it
// then sends along with a message. Unsent uploads expire after an hour.
// ---------------------------------------------------------------------------

const PENDING_TTL = 60 * 60 * 1000;
const pendingFiles = new Map(); // fileId -> { attachment, uploaderId, createdAt }
const uploadTimes = new Map(); // userId -> recent upload timestamps

setInterval(() => {
  const now = Date.now();
  for (const [fileId, p] of pendingFiles) {
    if (now - p.createdAt < PENDING_TTL) continue;
    pendingFiles.delete(fileId);
    fileStore.remove(fileId).catch(() => {});
  }
  for (const [uid, list] of uploadTimes) if (!list.some((t) => now - t < 60_000)) uploadTimes.delete(uid);
  for (const [uid, list] of scriptRuns) if (!list.some((t) => now - t < 10_000)) scriptRuns.delete(uid);
}, 10 * 60 * 1000).unref();

// Only these are shown inline; everything else is offered as a download.
function sniffImage(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.toString('latin1', 0, 4) === 'GIF8') return 'image/gif';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function fileName(name) {
  // eslint-disable-next-line no-control-regex
  return str(name, 120).replace(/[\u0000-\u001f\\/:*?"<>|]/g, '_') || 'datei';
}

function dimension(v) {
  const n = Math.round(Number(v));
  return n >= 1 && n <= 20000 ? n : null;
}

// Authenticates before the body is read, so strangers cannot make the server buffer 8 MB.
function uploadAuth(req, res, next) {
  const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const session = db.sessions[token];
  const user = session && db.users[session.userId];
  if (!user || user.banned) return res.status(401).json({ error: 'Nicht angemeldet.' });
  const now = Date.now();
  const list = (uploadTimes.get(session.userId) || []).filter((t) => now - t < 60_000);
  if (list.length >= 20) return res.status(429).json({ error: 'Zu viele Uploads. Warte kurz.' });
  list.push(now);
  uploadTimes.set(session.userId, list);
  req.userId = session.userId;
  next();
}

// The raw limit fits the owner's doubled size; everyone else is checked right after.
app.post('/api/upload', uploadAuth, express.raw({ type: () => true, limit: MAX_FILE * 2 }), async (req, res) => {
  const data = req.body;
  if (!Buffer.isBuffer(data) || !data.length) return res.status(400).json({ error: 'Die Datei ist leer.' });
  const maxFile = limit(req.userId, MAX_FILE);
  if (data.length > maxFile) return res.status(413).json({ error: `Die Datei ist zu groß (max. ${maxFile / 1024 / 1024} MB).` });
  const image = sniffImage(data);
  const declared = String(req.get('content-type') || '').toLowerCase().split(';')[0].trim();
  const attachment = {
    id: id(),
    name: fileName(req.query.name),
    size: data.length,
    type: image || (/^[\w.+-]+\/[\w.+-]+$/.test(declared) ? declared : 'application/octet-stream'),
    image: Boolean(image),
  };
  if (image) {
    const width = dimension(req.query.w);
    const height = dimension(req.query.h);
    if (width && height) Object.assign(attachment, { width, height });
  }
  try {
    await fileStore.put(attachment.id, { ...attachment, uploaderId: req.userId, createdAt: Date.now() }, data);
  } catch (err) {
    console.error('[nexora] Upload fehlgeschlagen:', err.message);
    return res.status(500).json({ error: 'Upload fehlgeschlagen. Versuch es nochmal.' });
  }
  pendingFiles.set(attachment.id, { attachment, uploaderId: req.userId, createdAt: Date.now() });
  res.json({ attachment });
});

app.get('/files/:fileId/:name?', async (req, res) => {
  const { fileId } = req.params;
  try {
    const file = /^[\w-]{12}$/.test(fileId) && (await fileStore.get(fileId));
    if (!file) return res.status(404).type('text').send('Datei nicht gefunden.');
    const { meta, data } = file;
    const inline = meta.image && req.query.download === undefined;
    res.set({
      'Content-Type': meta.image ? meta.type : 'application/octet-stream',
      'Content-Length': data.length,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(meta.name)}`,
      // File ids never change their content, so browsers may keep them forever.
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    });
    res.end(data);
  } catch (err) {
    console.error('[nexora] Datei konnte nicht gelesen werden:', err.message);
    res.status(500).type('text').send('Datei konnte nicht geladen werden.');
  }
});

// Errors from the body parsers (e.g. a file over the limit) as readable JSON.
app.use((err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const tooLarge = err.type === 'entity.too.large';
  res.status(err.status || 500).json({ error: tooLarge ? `Die Datei ist zu groß (max. ${limit(_req.userId, MAX_FILE) / 1024 / 1024} MB).` : 'Anfrage fehlgeschlagen.' });
});

// ---------------------------------------------------------------------------
// Realtime
// ---------------------------------------------------------------------------

const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 64 * 1024 });

const online = new Map(); // userId -> number of open sockets
const slowTimes = new Map(); // "channelId:userId" -> last message, for the Langsam-Modus

function presenceOf(user) {
  // The Nexora Helper shows the status @nexora gives it with /status.
  if (user.system) return user.status === 'invisible' ? 'offline' : user.status || 'online';
  if (user.bot) return db.bots[user.id]?.disabled ? 'offline' : 'online';
  if (!online.get(user.id)) return 'offline';
  return user.status === 'invisible' ? 'offline' : user.status;
}

function broadcastToVisible(userId, event, payload) {
  const subject = db.users[userId];
  for (const uid of visibleUserIds(userId)) {
    if (!hiddenFrom(subject, uid)) io.to(`user:${uid}`).emit(event, payload);
  }
}

function emitPresence(user) {
  broadcastToVisible(user.id, 'presence', { userId: user.id, status: presenceOf(user) });
}

// ---------------------------------------------------------------------------
// Voice: audio flows peer-to-peer over WebRTC; the server only tracks who is in
// which voice channel and relays the connection setup (offer/answer/ICE).
// ---------------------------------------------------------------------------

const VOICE_LIMIT = 10;
const voice = new Map(); // channelId -> Map(userId -> { socketId, muted, deafened })

const ICE_SERVERS = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
if (process.env.TURN_URL) {
  ICE_SERVERS.push({
    urls: process.env.TURN_URL.split(',').map((u) => u.trim()),
    username: process.env.TURN_USERNAME,
    credential: process.env.TURN_CREDENTIAL,
  });
}

function voiceMembers(channelId) {
  return [...(voice.get(channelId)?.entries() || [])].map(([userId, v]) => ({ userId, muted: v.muted, deafened: v.deafened }));
}

function emitVoiceState(channelId) {
  const payload = { channelId, members: voiceMembers(channelId) };
  const dm = db.dms[channelId];
  if (dm) {
    for (const uid of dm.members) io.to(`user:${uid}`).emit('voice:state', payload);
    return;
  }
  const hub = hubForChannel(channelId);
  if (hub) io.to(`hub:${hub.id}`).emit('voice:state', payload);
}

function voiceLeave(socket) {
  const channelId = socket.data.voice;
  if (!channelId) return;
  socket.data.voice = null;
  socket.leave(`voice:${channelId}`);
  const room = voice.get(channelId);
  const entry = room?.get(socket.data.userId);
  if (entry && entry.socketId === socket.id) room.delete(socket.data.userId);
  if (room && !room.size) voice.delete(channelId);
  socket.to(`voice:${channelId}`).emit('voice:peer-left', { socketId: socket.id });
  emitVoiceState(channelId);
}

function voiceKick(socketId, reason) {
  const target = io.sockets.sockets.get(socketId);
  if (!target) return;
  const channelId = target.data.voice;
  voiceLeave(target);
  target.emit('voice:kicked', { channelId, reason });
}

// Removes everyone (or one user) from the voice channels of a hub.
function voiceKickHub(hub, onlyUserId = null, reason = 'removed') {
  for (const c of hub.channels) {
    for (const [uid, v] of voice.get(c.id) || []) {
      if (!onlyUserId || uid === onlyUserId) voiceKick(v.socketId, reason);
    }
  }
}

function emitToChannel(access, event, payload) {
  if (access.type === 'hub') io.to(`hub:${access.hub.id}`).emit(event, payload);
  else for (const uid of access.dm.members) io.to(`user:${uid}`).emit(event, payload);
}

// Stores a new message in a channel and delivers it to everyone who can see it.
function postMessage(access, channelId, authorId, fields) {
  const list = (db.messages[channelId] ||= []);
  const message = {
    id: id(),
    channelId,
    authorId,
    content: '',
    createdAt: Date.now(),
    editedAt: null,
    replyTo: null,
    reactions: {},
    ...fields,
  };
  list.push(message);
  const { max } = retention();
  if (list.length > max) discardFiles(list.splice(0, list.length - max));
  save();
  emitToChannel(access, 'message:new', message);
  return message;
}

// Deletes messages of a channel for everyone. A thread's first message takes its replies
// along; a deleted reply makes its thread one shorter.
function removeMessages(access, channelId, doomed) {
  const list = db.messages[channelId] || [];
  const gone = new Set(doomed.map((m) => m.id));
  for (const m of list) if (m.threadId && gone.has(m.threadId)) gone.add(m.id);
  const removed = list.filter((m) => gone.has(m.id));
  db.messages[channelId] = list.filter((m) => !gone.has(m.id));
  const roots = new Set(removed.filter((m) => m.threadId && !gone.has(m.threadId)).map((m) => m.threadId));
  for (const rootId of roots) {
    const root = db.messages[channelId].find((m) => m.id === rootId);
    if (root) refreshThread(access, channelId, root, false);
  }
  discardFiles(removed);
  save();
  for (const m of removed) emitToChannel(access, 'message:remove', { channelId, messageId: m.id, threadId: m.threadId || undefined });
  return removed;
}

// Recounts a thread after a reply came or went and tells everyone.
function refreshThread(access, channelId, root, persist = true) {
  const replies = (db.messages[channelId] || []).filter((m) => m.threadId === root.id);
  root.thread = replies.length ? { count: replies.length, lastAt: replies[replies.length - 1].createdAt } : undefined;
  if (!root.thread) delete root.thread;
  emitToChannel(access, 'message:update', root);
  if (persist) save();
}

function deleteHub(hub) {
  voiceKickHub(hub);
  io.to(`hub:${hub.id}`).emit('hub:removed', { hubId: hub.id });
  io.in(`hub:${hub.id}`).socketsLeave(`hub:${hub.id}`);
  for (const c of hub.channels) {
    discardFiles(db.messages[c.id] || []);
    delete db.messages[c.id];
  }
  delete db.hubs[hub.id];
  save();
}

function removeFromHub(hub, memberId) {
  voiceKickHub(hub, memberId);
  hub.members = hub.members.filter((m) => m !== memberId);
  if (hub.memberRoles) delete hub.memberRoles[memberId];
  save();
  io.in(`user:${memberId}`).socketsLeave(`hub:${hub.id}`);
  io.to(`user:${memberId}`).emit('hub:removed', { hubId: hub.id });
  io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));
}

// ---------------------------------------------------------------------------
// Moderation, shared by the admin panel and the Nexora Helper.
// ---------------------------------------------------------------------------

// The target of a moderation action: a real (non-bot) user that is not official.
function moderatable(target) {
  if (!target || target.bot) return { error: 'Benutzer nicht gefunden.' };
  if (isOfficial(target)) return { error: 'Offizielle Accounts können nicht moderiert werden.' };
  return { target };
}

// Someone muted with /stumm can't post until the time is up.
function muteError(user) {
  if (!user?.mutedUntil) return null;
  if (user.mutedUntil <= Date.now()) {
    delete user.mutedUntil;
    delete user.muteReason;
    return null;
  }
  return `Du bist bis ${stampFmt.format(user.mutedUntil)} stumm geschaltet.${user.muteReason ? ` Grund: ${user.muteReason}` : ''}`;
}

function banUser(target, reason, byId) {
  target.banned = { reason: str(reason, 200), at: Date.now(), by: byId };
  endSessions(target.id, banMessage(target));
  // Gone for everyone at once; the owner keeps seeing the account, marked as banned.
  const owner = findUserByName(OWNER_USERNAME);
  const ownerRoom = owner ? `user:${owner.id}` : null;
  (ownerRoom ? io.except(ownerRoom) : io).emit('user:removed', { userId: target.id });
  if (ownerRoom) io.to(ownerRoom).emit('user:update', publicUser(target));
  for (const hub of Object.values(db.hubs)) {
    if (hub.members.includes(target.id)) io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));
  }
}

function unbanUser(target) {
  delete target.banned;
  save();
  const user = publicUser(target);
  broadcastToVisible(target.id, 'user:restored', { user, status: presenceOf(target) });
  for (const hub of Object.values(db.hubs)) {
    if (hub.members.includes(target.id)) io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));
  }
  for (const dm of Object.values(db.dms)) {
    if (dm.members.includes(target.id)) for (const uid of dm.members) io.to(`user:${uid}`).emit('dm:update', dmView(dm));
  }
}

// A banner on top of Nexora for everyone; an empty text removes it.
function setAnnouncement(text) {
  const content = str(text, 300);
  db.announcement = content ? { id: id(), text: content, createdAt: Date.now() } : null;
  save();
  io.emit('announcement', db.announcement);
  return db.announcement;
}

// The golden ghost event that is running or still to come; null once it is over.
// Clients start and end it themselves from start/end, so nothing has to be sent at the edges.
function ghostEvent() {
  // /event only changes the event it was used for, so a new event isn't hidden by an old change.
  const changed = db.ghostEvent?.for === GOLDEN_EVENT.name ? { start: db.ghostEvent.start, end: db.ghostEvent.end } : {};
  const event = { ...GOLDEN_EVENT, ...changed };
  return event.end > Date.now() && event.end > event.start ? event : null;
}

const ghostEventActive = () => {
  const event = ghostEvent();
  return Boolean(event) && event.start <= Date.now();
};

function setGhostEvent(start, end) {
  db.ghostEvent = { for: GOLDEN_EVENT.name, start, end };
  save();
  io.emit('ghostEvent', ghostEvent());
}

const huntersRanked = (filter = () => true) => Object.values(db.users)
  .filter((u) => !u.bot && (u.ghostsCaught || 0) > 0 && filter(u))
  .sort((a, b) => (b.ghostsCaught || 0) - (a.ghostsCaught || 0) || a.createdAt - b.createdAt);

// The best ghost hunters: every ghost ever caught counts, also the ones spent in the shop.
// After the Halloween-Finale the board is frozen: it shows the final standings.
function ghostLeaderboard(viewerId) {
  const hunters = huntersRanked((u) => !hiddenFrom(u, viewerId));
  const rank = hunters.findIndex((u) => u.id === viewerId);
  const final = db.halloweenFinal;
  const top = final
    ? final.top.filter((e) => db.users[e.userId] && !hiddenFrom(db.users[e.userId], viewerId)).map((e) => ({ user: publicUser(db.users[e.userId]), caught: e.caught }))
    : hunters.slice(0, LEADERBOARD_SIZE).map((u) => ({ user: publicUser(u), caught: u.ghostsCaught || 0 }));
  return { top, rank: rank < 0 ? null : rank + 1, final: final ? { at: final.at, hunters: final.hunters, total: final.total } : null };
}

const MEDALS = ['🥇', '🥈', '🥉'];

// Runs once, as soon as HALLOWEEN_END has passed: freezes the leaderboard, hands out the
// trophies, announces the winners and switches everyone to the normal look.
function finishHalloween() {
  if (db.halloweenFinal || Date.now() < HALLOWEEN_END) return;
  const hunters = huntersRanked((u) => !u.banned);
  db.halloweenFinal = {
    at: Date.now(),
    top: hunters.slice(0, LEADERBOARD_SIZE).map((u) => ({ userId: u.id, caught: u.ghostsCaught || 0 })),
    hunters: hunters.length,
    total: hunters.reduce((sum, u) => sum + (u.ghostsCaught || 0), 0),
  };
  hunters.slice(0, 3).forEach((u, i) => {
    u.trophy2026 = i + 1;
    broadcastToVisible(u.id, 'user:update', publicUser(u));
  });
  const podium = hunters.slice(0, 3).map((u, i) => `${MEDALS[i]} @${u.username}`).join(' · ');
  setAnnouncement(`🏆 **Die Geisterjagd 2026 ist vorbei!** ${podium ? `${podium} – ` : ''}danke fürs Mitgruseln! Deine Halloween-Dekoration bleibt dir für immer. 🎃`);
  // The full top 10 goes to #halloween in the Lounge (or its first text channel).
  const lounge = Object.values(db.hubs).find((h) => h.isLounge);
  const channel = lounge && (lounge.channels.find((c) => c.name === 'halloween') || lounge.channels.find((c) => c.kind !== 'voice'));
  if (channel) {
    const rows = db.halloweenFinal.top.map((e, i) => `${MEDALS[i] || `${i + 1}.`} **${db.users[e.userId].displayName}** @${db.users[e.userId].username} · 👻 ${numberFmt.format(e.caught)}`);
    postMessage({ type: 'hub', hub: lounge }, channel.id, HELPER_ID, {
      content: [
        '🎃 **Das war die Halloween Edition 2026!**',
        `${numberFmt.format(db.halloweenFinal.hunters)} Geisterjäger:innen haben 👻 ${numberFmt.format(db.halloweenFinal.total)} Geister gefangen. Der Endstand:`,
        ...(rows.length ? rows : ['Niemand hat einen Geist gefangen – vielleicht nächstes Jahr! 👻']),
        'Die ersten drei tragen ab jetzt ihren Pokal im Profil. Bis nächstes Jahr! 🦇',
      ].join('\n'),
    });
  }
  audit(null, 'halloweenFinal', podium || 'ohne Gewinner');
  console.log('[nexora] Halloween-Finale: Bestenliste eingefroren');
  io.emit('season', { season: season() });
}

// ---------------------------------------------------------------------------
// Winter Edition 2026: snowflake leaderboard, freezing it after Epiphany.
// ---------------------------------------------------------------------------

const snowRanked = (filter = () => true) => Object.values(db.users)
  .filter((u) => !u.bot && (u.snowCaught || 0) > 0 && filter(u))
  .sort((a, b) => (b.snowCaught || 0) - (a.snowCaught || 0) || a.createdAt - b.createdAt);

function snowLeaderboard(viewerId) {
  const catchers = snowRanked((u) => !hiddenFrom(u, viewerId));
  const rank = catchers.findIndex((u) => u.id === viewerId);
  const final = db.winterFinal;
  const top = final
    ? final.top.filter((e) => db.users[e.userId] && !hiddenFrom(db.users[e.userId], viewerId)).map((e) => ({ user: publicUser(db.users[e.userId]), caught: e.caught }))
    : catchers.slice(0, LEADERBOARD_SIZE).map((u) => ({ user: publicUser(u), caught: u.snowCaught || 0 }));
  return { top, rank: rank < 0 ? null : rank + 1, final: final ? { at: final.at, catchers: final.catchers, total: final.total } : null };
}

// Runs once after WINTER_END: freezes the snowflake leaderboard and says thank you.
function finishWinter() {
  if (db.winterFinal || !winterOver()) return;
  const catchers = snowRanked((u) => !u.banned);
  db.winterFinal = {
    at: Date.now(),
    top: catchers.slice(0, LEADERBOARD_SIZE).map((u) => ({ userId: u.id, caught: u.snowCaught || 0 })),
    catchers: catchers.length,
    total: catchers.reduce((sum, u) => sum + (u.snowCaught || 0), 0),
  };
  const podium = catchers.slice(0, 3).map((u, i) => `${MEDALS[i]} @${u.username}`).join(' · ');
  setAnnouncement(`❄️ **Die Winter Edition 2026 ist vorbei!** ${podium ? `${podium} – ` : ''}danke fürs Mitfeiern! Deine Winter-Accessoires bleiben dir für immer. ⛄`);
  audit(null, 'winterFinal', podium || 'ohne Gewinner');
  console.log('[nexora] Winter Edition beendet: Schneeflocken-Bestenliste eingefroren');
}

// Runs once per release, at the first start of RELEASE.version (see RELEASE).
function applyRelease() {
  if (RELEASE.version !== VERSION || db.release === VERSION) return;
  db.release = VERSION;
  const owner = findUserByName(OWNER_USERNAME);
  if (RELEASE.endMaintenance && db.maintenance) setMaintenance(false, '', owner?.id);
  if (RELEASE.autoSeason && db.season) {
    db.season = null;
    audit(owner?.id, 'season', `auto (${VERSION})`);
  }
  if (RELEASE.announcement) {
    setAnnouncement(RELEASE.announcement);
    audit(owner?.id, 'announce', `${RELEASE.announcement.slice(0, 120)} (${VERSION})`);
  }
  save();
  console.log(`[nexora] ${VERSION}: Release-Aktionen ausgeführt`);
}

function platformCounts() {
  const humans = Object.values(db.users).filter((u) => !u.bot);
  const dayAgo = Date.now() - 86400000;
  let messages = 0, messagesToday = 0;
  for (const list of Object.values(db.messages)) {
    messages += list.length;
    for (let i = list.length - 1; i >= 0 && list[i].createdAt > dayAgo; i--) messagesToday += 1;
  }
  let inVoice = 0;
  for (const room of voice.values()) inVoice += room.size;
  return {
    users: humans.length,
    online: humans.filter((u) => online.get(u.id)).length,
    newToday: humans.filter((u) => u.createdAt > dayAgo).length,
    banned: humans.filter((u) => u.banned).length,
    bots: Object.keys(db.bots).length,
    hubs: Object.keys(db.hubs).length,
    channels: Object.values(db.hubs).reduce((n, h) => n + h.channels.length, 0),
    dms: Object.keys(db.dms).length,
    messages,
    messagesToday,
    inVoice,
  };
}

// ---------------------------------------------------------------------------
// Bots: accounts without a password that answer slash commands in hubs. Each
// command replies with a text template or runs a sandboxed script (bots.js).
// ---------------------------------------------------------------------------

const COMMAND_NAME_RE = /^[a-z0-9äöüß_-]{1,32}$/;
const OPTION_NAME_RE = /^[a-z0-9äöüß_]{1,20}$/;
const SCRIPT_RUNS = 10; // script runs per person and 10 seconds, across all their tabs
const scriptRuns = new Map(); // userId -> recent run timestamps

// Looks up an id from a client without ever landing on inherited keys like "__proto__".
const own = (map, key) => (typeof key === 'string' && Object.hasOwn(map, key) ? map[key] : null);

function scriptLimited(userId) {
  const now = Date.now();
  const list = (scriptRuns.get(userId) || []).filter((t) => now - t < 10_000);
  if (list.length >= SCRIPT_RUNS) return true;
  list.push(now);
  scriptRuns.set(userId, list);
  return false;
}

function botHubs(botId) {
  return Object.values(db.hubs).filter((h) => h.members.includes(botId));
}

// Everything about a bot, scripts included – only for its owner.
function botView(bot) {
  return {
    ...publicUser(db.users[bot.id]),
    public: Boolean(bot.public),
    commands: bot.commands,
    hubs: botHubs(bot.id).map((h) => ({ id: h.id, name: h.name, icon: h.icon })),
    storeSize: Buffer.byteLength(JSON.stringify(bot.store || {})),
  };
}

function broadcastBot(bot) {
  const user = db.users[bot.id];
  broadcastToVisible(bot.id, 'user:update', publicUser(user));
  emitPresence(user);
}

function cleanCommand(input, bot, { checkDuplicate = true } = {}) {
  if (!input || typeof input !== 'object') return { error: 'Ungültiger Befehl.' };
  const name = str(input.name, 33).toLowerCase().replace(/^\//, '');
  if (!COMMAND_NAME_RE.test(name)) return { error: 'Befehlsname: 1–32 Zeichen, nur Kleinbuchstaben, Zahlen, _ und -.' };
  if (checkDuplicate && bot.commands.some((c) => c.name === name && c.id !== input.id)) {
    return { error: `/${name} gibt es bei diesem Bot schon.` };
  }
  const rawOptions = Array.isArray(input.options) ? input.options : [];
  if (rawOptions.length > MAX_COMMAND_OPTIONS) return { error: `Maximal ${MAX_COMMAND_OPTIONS} Optionen pro Befehl.` };
  const options = [];
  for (const o of rawOptions) {
    const optionName = str(o?.name, 20).toLowerCase();
    if (!OPTION_NAME_RE.test(optionName)) return { error: `Ungültiger Optionsname „${optionName}“ (Kleinbuchstaben, Zahlen, _).` };
    if (options.some((x) => x.name === optionName)) return { error: `Die Option „${optionName}“ gibt es doppelt.` };
    options.push({ name: optionName, description: str(o.description, 60), required: Boolean(o.required) });
  }
  // Options are filled by position, so a required one after an optional one could never be set alone.
  const firstOptional = options.findIndex((o) => !o.required);
  if (firstOptional >= 0 && options.slice(firstOptional).some((o) => o.required)) {
    return { error: 'Pflicht-Optionen müssen vor den optionalen stehen.' };
  }
  const type = input.type === 'script' ? 'script' : 'text';
  const response = typeof input.response === 'string' ? input.response.trim() : '';
  const script = typeof input.script === 'string' ? input.script : '';
  if (type === 'text' && !response) return { error: 'Die Antwort darf nicht leer sein.' };
  if (response.length > MAX_MESSAGE) return { error: `Die Antwort darf maximal ${MAX_MESSAGE} Zeichen haben.` };
  if (type === 'script' && !script.trim()) return { error: 'Das Skript darf nicht leer sein.' };
  if (script.length > MAX_SCRIPT) return { error: `Das Skript darf maximal ${MAX_SCRIPT} Zeichen haben.` };
  return {
    command: {
      id: typeof input.id === 'string' && bot.commands.some((c) => c.id === input.id) ? input.id : id(),
      name,
      description: str(input.description, 100),
      options,
      type,
      response,
      script,
      ephemeral: Boolean(input.ephemeral),
    },
  };
}

// "/wetter Berlin morgen" with options [stadt, tag] -> { stadt: 'Berlin', tag: 'morgen' }.
// The last option takes the rest of the text.
function parseArgs(command, text) {
  const args = text ? text.split(/\s+/) : [];
  const options = {};
  command.options.forEach((o, i) => {
    const value = i === command.options.length - 1 ? args.slice(i).join(' ') : args[i] || '';
    if (value) options[o.name] = value;
  });
  const missing = command.options.find((o) => o.required && !options[o.name]);
  return { args, options, missing };
}

// Runs a command and returns { replies: [{ text, ephemeral }], logs, error }.
function executeCommand(bot, command, ctx, { dryRun = false } = {}) {
  if (command.type === 'text') {
    const text = botRuntime.renderTemplate(command.response, ctx).trim().slice(0, MAX_MESSAGE);
    return { replies: text ? [{ text, ephemeral: command.ephemeral }] : [], logs: [], error: null };
  }
  if (scriptLimited(ctx.user.id)) return { replies: [], logs: [], error: 'Zu viele Skripte in kurzer Zeit. Warte ein paar Sekunden.' };
  const result = botRuntime.runScript(command.script, ctx, bot.store || {});
  if (result.store && !dryRun) {
    bot.store = result.store;
    save();
  }
  if (command.ephemeral) result.replies.forEach((r) => (r.ephemeral = true));
  return result;
}

function deleteBot(bot) {
  for (const hub of botHubs(bot.id)) {
    hub.members = hub.members.filter((m) => m !== bot.id);
    io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));
  }
  delete db.bots[bot.id];
  delete db.users[bot.id];
  save();
}

// ---------------------------------------------------------------------------
// Nexora Helper: the official system bot. Its commands are built in and only
// @nexora can use them – in every hub and DM, without inviting it. Nobody else
// even gets the list of commands.
// ---------------------------------------------------------------------------

const HELPER_ID = 'nexora-helper';
const MAX_PURGE = 100;
const HELPER_RATE = 15; // commands per minute
const CONFIRM_MS = 60_000; // time to answer /ja
const MAX_MUTE = 7 * 24 * 60; // minutes

// Bots and the Nexora Helper don't count as people in a hub.
const isBotMember = (memberId) => memberId === HELPER_ID || Boolean(db.bots[memberId]);

const helperTimes = new Map(); // userId -> times of the last helper commands
const helperPending = new Map(); // userId -> { name, options, channelId, expires } waiting for /ja
const helperDenied = new Map(); // userId -> last logged attempt

function helperLimited(userId) {
  const now = Date.now();
  const list = (helperTimes.get(userId) || []).filter((t) => now - t < 60_000);
  if (list.length >= HELPER_RATE) return true;
  list.push(now);
  helperTimes.set(userId, list);
  return false;
}

// Someone else tried to use the helper: written to the log, at most every 10 minutes per account.
function noteHelperDenied(user, command) {
  const last = helperDenied.get(user.id) || 0;
  if (Date.now() - last < 600_000) return;
  helperDenied.set(user.id, Date.now());
  audit(user.id, 'helperDenied', `/${command}`);
}

// @nexora can invite the helper into any hub; it then shows up in the member list for everyone.
function helperTargetHub(access, code) {
  const wanted = String(code || '').trim().replace(/^.*[/=]/, '').toUpperCase();
  if (wanted) return Object.values(db.hubs).find((h) => h.inviteCode === wanted) || null;
  return access.type === 'hub' ? access.hub : null;
}

function addHelperToHub(hub) {
  hub.members.push(HELPER_ID);
  save();
  io.to(`hub:${hub.id}`).emit('user:update', publicUser(db.users[HELPER_ID]));
  io.to(`hub:${hub.id}`).emit('presence', { userId: HELPER_ID, status: presenceOf(db.users[HELPER_ID]) });
  io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));
  const channel = hub.channels.find((c) => c.kind !== 'voice');
  if (channel) {
    postMessage({ type: 'hub', hub }, channel.id, HELPER_ID, {
      content: '👋 Hallo zusammen! Ich bin der **Nexora Helper**, der offizielle Helfer von Nexora. Ab jetzt bin ich hier – im Auftrag von @nexora.',
    });
  }
}

// /status accepts German and English words for the four statuses.
const HELPER_STATUS = {
  online: 'online', on: 'online',
  abwesend: 'idle', idle: 'idle', away: 'idle',
  nichtstoeren: 'dnd', nichtstören: 'dnd', dnd: 'dnd', donotdisturb: 'dnd',
  unsichtbar: 'invisible', invisible: 'invisible', offline: 'invisible',
};
const HELPER_STATUS_LABEL = { online: 'online', idle: 'abwesend', dnd: 'auf „Nicht stören“', invisible: 'unsichtbar' };
const HELPER_STATUS_ICON = { online: '🟢', idle: '🌙', dnd: '⛔', invisible: '👻' };

// Everyone knows the helper, so everyone gets its new status right away.
function setHelperStatus(status) {
  const helper = db.users[HELPER_ID];
  helper.status = status;
  save();
  io.emit('user:update', publicUser(helper));
  io.emit('presence', { userId: HELPER_ID, status: presenceOf(helper) });
}

function ensureHelper() {
  const taken = findUserByName('NexoraHelper');
  // The profile is fixed in code and refreshed on every start.
  db.users[HELPER_ID] = {
    id: HELPER_ID,
    username: taken && taken.id !== HELPER_ID ? 'Nexora.Helper' : 'NexoraHelper',
    displayName: 'Nexora Helper',
    color: '#ff7a18',
    status: db.users[HELPER_ID]?.status || 'online', // set by @nexora with /status, kept across restarts
    bio: 'Der offizielle Helfer von Nexora. Gesteuert per Slash-Befehl – nur von @nexora.',
    accessory: 'schaltkern',
    createdAt: db.users[HELPER_ID]?.createdAt || Date.now(),
    bot: true,
    system: true,
  };
  save();
}

const option = (name, description, required = false) => ({ name, description, required });
const userByMention = (name) => findUserByName(String(name || '').replace(/^@/, ''));
const dateFmt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' });
const stampFmt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Berlin' });
const numberFmt = new Intl.NumberFormat('de-DE');

function commandUsage(command) {
  return [`/${command.name}`, ...command.options.map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`))].join(' ');
}

// What the client needs for the slash menu (sent to @nexora only).
function helperCommandView(c) {
  return { name: c.name, description: c.description, options: c.options };
}

// "30", "30m", "2h", "1d" (also "std", "t") -> minutes; null when invalid or longer than a week.
function parseMinutes(text) {
  const m = /^(\d{1,5})\s*(m|min|h|std|d|t)?$/i.exec(String(text || '').trim());
  if (!m) return null;
  const minutes = Number(m[1]) * ({ h: 60, std: 60, d: 1440, t: 1440 }[(m[2] || '').toLowerCase()] || 1);
  return minutes >= 1 && minutes <= MAX_MUTE ? minutes : null;
}

function durationText(minutes) {
  if (minutes % 1440 === 0) return `${minutes / 1440} ${minutes === 1440 ? 'Tag' : 'Tage'}`;
  if (minutes % 60 === 0) return `${minutes / 60} Std.`;
  return `${minutes} Min.`;
}

function uptimeText(seconds) {
  const d = Math.floor(seconds / 86400), h = Math.floor((seconds % 86400) / 3600), m = Math.floor((seconds % 3600) / 60);
  return [d && `${d} T.`, (d || h) && `${h} Std.`, `${m} Min.`].filter(Boolean).join(' ');
}

const mb = (bytes) => `${numberFmt.format(Math.round(bytes / 1048576))} MB`;
// 🔒 commands only ask for /ja when they would actually run; otherwise the error comes right away.
const canModerate = (name) => !moderatable(userByMention(name)).error;
const validPurge = (value) => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= MAX_PURGE;
const isOff = (text) => /^(aus|off|ende|stop)$/i.test(String(text || '').trim());

const HELPER_GROUPS = ['Moderation', 'Hub', 'Kanal', 'Nexora', 'Werkzeuge', 'Spaß', 'Winter', 'Halloween', 'Helper'];

// "2 Std. 5 Min.": the time left until a timestamp.
const leftText = (until) => uptimeText(Math.max(0, (until - Date.now()) / 1000));
const chanceText = (chance) => `1 von ${Math.round(1 / chance)}`;

// Typos like "/hilfe stauts": the closest helper command, if it is only one or two letters off.
function closestHelperCommand(name, commands = HELPER_COMMANDS) {
  const distance = (a, b) => {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  };
  let best = null;
  for (const c of commands) {
    const d = distance(name, c.name);
    if (d <= 2 && (!best || d < best.d)) best = { d, command: c };
  }
  return best?.command || null;
}

// ---------------------------------------------------------------------------
// Hub moderation, shared by the hub menus and the helper's hub commands.
// ---------------------------------------------------------------------------

// A member someone may moderate in a hub: a person below them (see outranks).
function hubTarget(hub, actorId, target, { member = true } = {}) {
  if (!target || target.bot || hiddenFrom(target, actorId)) return { error: 'Benutzer nicht gefunden.' };
  if (member && !hub.members.includes(target.id)) return { error: `@${target.username} ist nicht in diesem Hub.` };
  if (target.id === actorId) return { error: 'Das geht nicht bei dir selbst.' };
  if (!outranks(hub, actorId, target.id)) return { error: 'Du kannst nur Mitglieder moderieren, die unter dir stehen.' };
  return { target };
}

function hubBan(hub, target, byId, reason) {
  hub.bans ||= {};
  hub.bans[target.id] = { reason: str(reason, 200), at: Date.now(), by: byId };
  if (hub.timeouts) delete hub.timeouts[target.id];
  if (hub.members.includes(target.id)) removeFromHub(hub, target.id);
  save();
}

function hubTimeout(hub, target, minutes) {
  hub.timeouts ||= {};
  if (minutes) hub.timeouts[target.id] = Date.now() + minutes * 60_000;
  else delete hub.timeouts[target.id];
  save();
}

// Gives or takes a role. Only roles below one's own can be handed out.
function setMemberRole(hub, actorId, target, role, on) {
  const index = hubRoles(hub).indexOf(role);
  if (index < 0) return { error: 'Rolle nicht gefunden.' };
  if (index <= hubRank(hub, actorId)) return { error: 'Du kannst nur Rollen vergeben, die unter deiner höchsten Rolle stehen.' };
  if (!target || target.bot || !hub.members.includes(target.id)) return { error: 'Benutzer nicht gefunden.' };
  if (target.id !== actorId && hubRank(hub, target.id) <= hubRank(hub, actorId)) return { error: 'Du kannst nur Mitglieder unter dir ändern.' };
  hub.memberRoles ||= {};
  const ids = new Set(memberRoleIds(hub, target.id));
  if (on) ids.add(role.id);
  else ids.delete(role.id);
  if (ids.size) hub.memberRoles[target.id] = hubRoles(hub).filter((r) => ids.has(r.id)).map((r) => r.id);
  else delete hub.memberRoles[target.id];
  save();
  emitHub(hub);
  return {};
}

const roleByName = (hub, name) => {
  const wanted = String(name || '').trim().replace(/^@/, '').toLowerCase();
  return hubRoles(hub).find((r) => r.name.toLowerCase() === wanted) || null;
};

// One line describing a message, also when it has no text (poll, files).
function previewOf(m, max = 80) {
  const text = m.content || (m.poll ? `📊 ${m.poll.question}` : m.attachments?.length ? `📎 ${m.attachments.map((a) => a.name).join(', ')}` : '');
  const line = text.replace(/\s+/g, ' ');
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

// Makes someone official (team) or takes it away; accounts from NEXORA_OFFICIAL stay.
function setOfficialFor(target, official, byId) {
  if (!target || target.bot) return { error: 'Benutzer nicht gefunden.' };
  const name = target.username.toLowerCase();
  if (OFFICIAL.has(name)) return { error: 'Dieser Account ist fest offiziell (NEXORA_OFFICIAL).' };
  if (official && target.banned) return { error: 'Gesperrte Accounts können nicht ins Team.' };
  if (!Array.isArray(db.team)) db.team = [];
  db.team = db.team.filter((n) => n !== name);
  if (official) db.team.push(name);
  audit(byId, official ? 'teamAdd' : 'teamRemove', `@${target.username}`);
  broadcastToVisible(target.id, 'user:update', publicUser(target));
  io.to(`user:${target.id}`).emit('user:update', publicUser(target));
  return { user: publicUser(target) };
}

function setSeason(value, byId) {
  db.season = SEASONS.includes(value) ? value : null;
  save();
  audit(byId, 'season', db.season || 'auto');
  io.emit('season', { season: season() });
}

// ---------------------------------------------------------------------------
// Reminders (/erinnern, for @nexora): kept in db.reminders, delivered by the helper as a
// note only @nexora sees – right away when online, otherwise on the next visit.
// ---------------------------------------------------------------------------

const berlinClock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Berlin' });

// "10m", "2h", "1d", "90" (minutes) or a time like "18:30" (the next time it is 18:30 in Germany).
function parseWhen(text) {
  const value = String(text || '').trim().toLowerCase();
  const clock = /^(\d{1,2})[:.](\d{2})(?:uhr)?$/.exec(value);
  if (clock) {
    const [hour, minute] = clock.slice(1).map(Number);
    if (hour > 23 || minute > 59) return null;
    const [nowHour, nowMinute] = berlinClock.format(Date.now()).split(':').map(Number);
    let minutes = hour * 60 + minute - (nowHour * 60 + nowMinute);
    if (minutes <= 0) minutes += 1440;
    const now = new Date();
    return now.getTime() - now.getSeconds() * 1000 - now.getMilliseconds() + minutes * 60_000;
  }
  const m = /^(\d{1,5})\s*(m|min|h|std|d|t)?$/.exec(value);
  if (!m) return null;
  const minutes = Number(m[1]) * ({ h: 60, std: 60, d: 1440, t: 1440 }[m[2] || ''] || 1);
  return minutes >= 1 && minutes <= MAX_REMINDER_DAYS * 1440 ? Date.now() + minutes * 60_000 : null;
}

const remindersOf = (userId) => (db.reminders || []).filter((r) => r.userId === userId).sort((a, b) => a.at - b.at);

// Hands out the reminders that are due; those of people who are offline wait for them.
function deliverReminders(onlyUserId = null) {
  if (!Array.isArray(db.reminders) || !db.reminders.length) return;
  const now = Date.now();
  const keep = [];
  for (const r of db.reminders) {
    const user = db.users[r.userId];
    if (!user || user.banned) continue;
    if (r.at > now || !online.get(r.userId) || (onlyUserId && r.userId !== onlyUserId)) {
      keep.push(r);
      continue;
    }
    const reachable = Boolean(channelAccess(r.userId, r.channelId));
    io.to(`user:${r.userId}`).emit('helper:notice', {
      channelId: reachable ? r.channelId : null,
      command: 'erinnern',
      text: `⏰ **Erinnerung:** ${r.text}`,
      reminder: true,
    });
  }
  if (keep.length !== db.reminders.length) {
    db.reminders = keep;
    save();
  }
}

// "2d6", "w20", "20", "" -> { count, sides }; null when out of range.
function parseDice(text) {
  const m = /^(?:(\d{1,2})?\s*[dw])?\s*(\d{1,4})?$/i.exec(String(text || '').trim());
  if (!m) return null;
  const count = Number(m[1] || 1);
  const sides = Number(m[2] || 6);
  return count >= 1 && count <= 20 && sides >= 2 && sides <= 1000 ? { count, sides } : null;
}

const ORACLE = ['Ja, ganz sicher. ✨', 'Sieht gut aus. 👍', 'Frag später nochmal. 🌫️', 'Die Geister schweigen. 👻', 'Eher nicht. 🤔', 'Auf keinen Fall. ❌', 'Ohne Zweifel! 🔮', 'Die Zeichen stehen auf Ja. 🌕', 'Konzentrier dich und frag nochmal. 🕯️', 'Meine Quellen sagen nein. 🦇'];

const PERM_LABEL = { admin: 'Admin', manageHub: 'Hub verwalten', manageChannels: 'Kanäle', manageRoles: 'Rollen', manageMessages: 'Nachrichten', kick: 'Rauswerfen', ban: 'Sperren' };

// Each run gets { invoker, access, channelId, options } and returns
// { public: [texts posted by the helper], ephemeral: [texts only the invoker sees] }.
// confirm(options) -> true: the command waits for /ja first.
const HELPER_COMMANDS = [
  {
    name: 'hilfe',
    group: 'Helper',
    description: 'Zeigt alle Befehle – oder alles zu einem Befehl',
    options: [option('befehl', 'z. B. stumm – ohne: alle Befehle')],
    run: ({ options }) => {
      if (options.befehl) {
        const name = options.befehl.toLowerCase().replace(/^\//, '');
        const command = HELPER_COMMANDS.find((c) => c.name === name);
        if (!command) {
          const guess = closestHelperCommand(name);
          return { ephemeral: [`Den Befehl /${name} gibt es nicht.${guess ? ` Meintest du \`/${guess.name}\`?` : ''} Alle Befehle: \`/hilfe\``] };
        }
        return {
          ephemeral: [[
            `📖 \`${commandUsage(command)}\` · ${command.group}`,
            command.description,
            ...command.options.map((o) => `• \`${o.name}\` ${o.required ? '(Pflicht)' : '(optional)'} – ${o.description}`),
            command.confirm ? '🔒 Wartet auf `/ja`, bevor etwas passiert.' : '',
          ].filter(Boolean).join('\n')],
        };
      }
      return {
        ephemeral: [[
          `🛡️ **Nexora Helper** · nur für @nexora · ${VERSION}`,
          ...HELPER_GROUPS.flatMap((group) => [
            `**${group}**`,
            ...HELPER_COMMANDS.filter((c) => c.group === group).map((c) => `\`${commandUsage(c)}\`${c.confirm ? ' 🔒' : ''} – ${c.description}`),
          ]),
          `🔒 = wartet auf \`/ja\` · \`/hilfe <befehl>\` erklärt einen Befehl · höchstens ${HELPER_RATE} Befehle pro Minute · jeder Eingriff landet im Protokoll`,
        ].join('\n')],
      };
    },
  },
  {
    name: 'ja',
    group: 'Helper',
    description: 'Bestätigt den letzten 🔒-Befehl',
    options: [],
    run: ({ invoker }) => {
      const pending = helperPending.get(invoker.id);
      helperPending.delete(invoker.id);
      if (!pending || pending.expires < Date.now()) return { ephemeral: ['Es wartet kein Befehl auf eine Bestätigung.'] };
      const access = channelAccess(invoker.id, pending.channelId);
      if (!access) return { ephemeral: ['Der Kanal ist nicht mehr erreichbar – abgebrochen.'] };
      const command = HELPER_COMMANDS.find((c) => c.name === pending.name);
      const result = command.run({ invoker, access, channelId: pending.channelId, options: pending.options, origin: pending.origin });
      return { ...result, access, channelId: pending.channelId, ran: command.name };
    },
  },
  {
    name: 'abbrechen',
    group: 'Helper',
    description: 'Verwirft den wartenden 🔒-Befehl',
    options: [],
    run: ({ invoker }) => ({
      ephemeral: [helperPending.delete(invoker.id) ? '❎ Abgebrochen – nichts ist passiert.' : 'Es wartet kein Befehl auf eine Bestätigung.'],
    }),
  },
  {
    name: 'einladen',
    group: 'Helper',
    description: 'Lädt den Nexora Helper in einen Hub ein – für alle sichtbar',
    options: [option('code', 'Einladungscode – ohne Code: dieser Hub')],
    run: ({ invoker, access, options }) => {
      const hub = helperTargetHub(access, options.code);
      if (!hub) return { ephemeral: [options.code ? 'Einladungscode ungültig.' : 'Gib den Einladungscode des Hubs an, z. B. `/einladen ABC123`.'] };
      if (hub.members.includes(HELPER_ID)) return { ephemeral: [`Der Nexora Helper ist schon in „${hub.name}“.`] };
      addHelperToHub(hub);
      audit(invoker.id, 'helperInvite', hub.name);
      return { ephemeral: [`✅ Der Nexora Helper ist jetzt in „${hub.name}“ – alle Mitglieder sehen ihn.`] };
    },
  },
  {
    name: 'ausladen',
    group: 'Helper',
    description: 'Holt den Nexora Helper wieder aus einem Hub',
    options: [option('code', 'Einladungscode – ohne Code: dieser Hub')],
    run: ({ invoker, access, options }) => {
      const hub = helperTargetHub(access, options.code);
      if (!hub) return { ephemeral: [options.code ? 'Einladungscode ungültig.' : 'Gib den Einladungscode des Hubs an, z. B. `/ausladen ABC123`.'] };
      if (!hub.members.includes(HELPER_ID)) return { ephemeral: [`Der Nexora Helper ist nicht in „${hub.name}“.`] };
      removeFromHub(hub, HELPER_ID);
      audit(invoker.id, 'helperRemove', hub.name);
      return { ephemeral: [`👋 Der Nexora Helper hat „${hub.name}“ verlassen.`] };
    },
  },
  {
    name: 'status',
    group: 'Helper',
    description: 'Setzt den Status des Nexora Helpers für alle',
    options: [option('status', 'online, abwesend, nichtstoeren oder unsichtbar', true)],
    run: ({ invoker, options }) => {
      const key = String(options.status).toLowerCase().replace(/[\s_.-]/g, '');
      const status = Object.hasOwn(HELPER_STATUS, key) ? HELPER_STATUS[key] : null;
      if (!status) return { ephemeral: ['Unbekannter Status. Möglich: `online`, `abwesend`, `nichtstoeren`, `unsichtbar`.'] };
      setHelperStatus(status);
      audit(invoker.id, 'helperStatus', HELPER_STATUS_LABEL[status]);
      return { ephemeral: [`${HELPER_STATUS_ICON[status]} Der Nexora Helper ist jetzt **${HELPER_STATUS_LABEL[status]}**.`] };
    },
  },
  {
    name: 'ban',
    group: 'Moderation',
    description: 'Sperrt einen Account auf ganz Nexora',
    confirm: (options) => canModerate(options.nutzer),
    options: [option('nutzer', 'Wer gesperrt wird', true), option('grund', 'Sieht die Person beim Login')],
    run: ({ invoker, options }) => {
      const { target, error } = moderatable(userByMention(options.nutzer));
      if (error) return { ephemeral: [error] };
      if (target.banned) return { ephemeral: [`@${target.username} ist schon gesperrt.`] };
      banUser(target, options.grund, invoker.id);
      audit(invoker.id, 'ban', `@${target.username}${options.grund ? ` – ${options.grund}` : ''} (Helper)`);
      return { public: [`🔨 **@${target.username}** wurde gesperrt.${options.grund ? ` Grund: ${options.grund}` : ''}`] };
    },
  },
  {
    name: 'unban',
    group: 'Moderation',
    description: 'Hebt eine Sperre wieder auf',
    options: [option('nutzer', 'Wer entsperrt wird', true)],
    run: ({ invoker, options }) => {
      const { target, error } = moderatable(userByMention(options.nutzer));
      if (error) return { ephemeral: [error] };
      if (!target.banned) return { ephemeral: [`@${target.username} ist nicht gesperrt.`] };
      unbanUser(target);
      audit(invoker.id, 'unban', `@${target.username} (Helper)`);
      return { ephemeral: [`✅ @${target.username} ist wieder entsperrt.`] };
    },
  },
  {
    name: 'stumm',
    group: 'Moderation',
    description: 'Schaltet jemanden auf ganz Nexora stumm (max. 7 Tage)',
    options: [option('nutzer', 'Wer stumm geschaltet wird', true), option('dauer', 'z. B. 30, 30m, 2h oder 1d', true), option('grund', 'Sieht die Person beim Schreiben')],
    run: ({ invoker, options }) => {
      const { target, error } = moderatable(userByMention(options.nutzer));
      if (error) return { ephemeral: [error] };
      const minutes = parseMinutes(options.dauer);
      if (!minutes) return { ephemeral: ['Dauer ungültig: 1 Minute bis 7 Tage, z. B. `30`, `30m`, `2h` oder `1d`.'] };
      target.mutedUntil = Date.now() + minutes * 60_000;
      target.muteReason = str(options.grund, 200);
      audit(invoker.id, 'mute', `@${target.username} – ${durationText(minutes)}${target.muteReason ? ` – ${target.muteReason}` : ''}`);
      return { public: [`🔇 **@${target.username}** ist für ${durationText(minutes)} stumm geschaltet.${target.muteReason ? ` Grund: ${target.muteReason}` : ''}`] };
    },
  },
  {
    name: 'entstummen',
    group: 'Moderation',
    description: 'Hebt eine Stummschaltung auf',
    options: [option('nutzer', 'Wer wieder schreiben darf', true)],
    run: ({ invoker, options }) => {
      const { target, error } = moderatable(userByMention(options.nutzer));
      if (error) return { ephemeral: [error] };
      if (!muteError(target)) return { ephemeral: [`@${target.username} ist nicht stumm geschaltet.`] };
      delete target.mutedUntil;
      delete target.muteReason;
      audit(invoker.id, 'unmute', `@${target.username}`);
      return { ephemeral: [`🔊 @${target.username} darf wieder schreiben.`] };
    },
  },
  {
    name: 'kick',
    group: 'Moderation',
    description: 'Wirft jemanden aus diesem Hub',
    options: [option('nutzer', 'Wer den Hub verlassen muss', true), option('grund', 'Wird im Kanal angezeigt')],
    run: ({ invoker, access, options }) => {
      if (access.type !== 'hub') return { ephemeral: ['/kick funktioniert nur in Hubs.'] };
      const { target, error } = moderatable(userByMention(options.nutzer));
      if (error) return { ephemeral: [error] };
      const { hub } = access;
      if (!hub.members.includes(target.id)) return { ephemeral: [`@${target.username} ist nicht in diesem Hub.`] };
      if (hub.ownerId === target.id) return { ephemeral: ['Den Besitzer kann man nicht aus seinem eigenen Hub werfen.'] };
      removeFromHub(hub, target.id);
      audit(invoker.id, 'kick', `@${target.username} – ${hub.name}`);
      return { public: [`👢 **@${target.username}** wurde aus dem Hub entfernt.${options.grund ? ` Grund: ${options.grund}` : ''}`] };
    },
  },
  {
    name: 'verwarnen',
    group: 'Moderation',
    description: 'Verwarnt jemanden öffentlich im Kanal',
    options: [option('nutzer', 'Wer verwarnt wird', true), option('grund', 'Worum es geht', true)],
    run: ({ invoker, options }) => {
      const { target, error } = moderatable(userByMention(options.nutzer));
      if (error) return { ephemeral: [error] };
      target.warnings = [...(Array.isArray(target.warnings) ? target.warnings : []), { at: Date.now(), reason: str(options.grund, 200) }].slice(-20);
      save();
      audit(invoker.id, 'warn', `@${target.username} – ${options.grund}`);
      return {
        public: [`⚠️ @${target.username}, das ist eine Verwarnung vom Nexora-Team: ${options.grund}`],
        ephemeral: [`Das ist Verwarnung Nr. ${target.warnings.length} für @${target.username}.`],
      };
    },
  },
  {
    name: 'umbenennen',
    group: 'Moderation',
    description: 'Ändert den Anzeigenamen eines Accounts',
    options: [option('nutzer', 'Wessen Name', true), option('name', 'Der neue Anzeigename', true)],
    run: ({ invoker, options }) => {
      const { target, error } = moderatable(userByMention(options.nutzer));
      if (error) return { ephemeral: [error] };
      const name = str(options.name, 32);
      const before = target.displayName;
      target.displayName = name;
      save();
      broadcastToVisible(target.id, 'user:update', publicUser(target));
      audit(invoker.id, 'rename', `@${target.username}: ${before} → ${name}`);
      return { ephemeral: [`✏️ @${target.username} heißt jetzt „${name}“ (vorher „${before}“).`] };
    },
  },
  {
    name: 'abmelden',
    group: 'Moderation',
    description: 'Meldet jemanden auf allen Geräten ab',
    confirm: (options) => canModerate(options.nutzer),
    options: [option('nutzer', 'Wer abgemeldet wird', true)],
    run: ({ invoker, options }) => {
      const { target, error } = moderatable(userByMention(options.nutzer));
      if (error) return { ephemeral: [error] };
      endSessions(target.id, 'Du wurdest vom Nexora-Team abgemeldet. Bitte melde dich neu an.');
      audit(invoker.id, 'logout', `@${target.username} (Helper)`);
      return { ephemeral: [`🚪 @${target.username} wurde überall abgemeldet.`] };
    },
  },
  {
    name: 'sagen',
    group: 'Kanal',
    description: 'Der Helper schreibt deinen Text in diesen Kanal',
    options: [option('text', 'Was der Helper schreibt', true)],
    run: ({ invoker, options }) => {
      audit(invoker.id, 'helperSay', options.text.slice(0, 120));
      return { public: [options.text] };
    },
  },
  {
    name: 'loeschen',
    group: 'Kanal',
    description: `Löscht die letzten Nachrichten in diesem Kanal (max. ${MAX_PURGE})`,
    confirm: (options) => validPurge(options.anzahl),
    options: [option('anzahl', `Wie viele (1–${MAX_PURGE})`, true)],
    run: ({ invoker, access, channelId, options }) => {
      if (!validPurge(options.anzahl)) return { ephemeral: [`Bitte eine Zahl von 1 bis ${MAX_PURGE}.`] };
      // The latest messages of the channel itself; their threads go with them.
      const main = (db.messages[channelId] || []).filter((m) => !m.threadId);
      const removed = removeMessages(access, channelId, main.slice(-Number(options.anzahl)));
      audit(invoker.id, 'purge', `${removed.length} Nachrichten`);
      return { ephemeral: [`🧹 ${removed.length} Nachricht${removed.length === 1 ? '' : 'en'} gelöscht.`] };
    },
  },
  {
    name: 'ankuendigung',
    group: 'Nexora',
    description: 'Setzt das Banner für alle – ohne Text wird es entfernt',
    options: [option('text', 'Was alle oben im Chat sehen')],
    run: ({ invoker, options }) => {
      const live = setAnnouncement(options.text);
      audit(invoker.id, live ? 'announce' : 'announceClear', live?.text || '');
      return { ephemeral: [live ? '📣 Die Ankündigung ist live.' : '📣 Die Ankündigung wurde entfernt.'] };
    },
  },
  {
    name: 'wartung',
    group: 'Nexora',
    description: 'Schaltet den Wartungsmodus ein – „aus“ beendet ihn',
    confirm: (options) => !isOff(options.text),
    options: [option('text', 'Hinweis für alle – oder „aus“')],
    run: ({ invoker, options }) => {
      if (isOff(options.text)) {
        if (!db.maintenance) return { ephemeral: ['Nexora ist gerade nicht in Wartung.'] };
        setMaintenance(false, '', invoker.id);
        return { ephemeral: ['🟢 Wartung beendet – alle können sich wieder anmelden.'] };
      }
      setMaintenance(true, options.text, invoker.id);
      return { ephemeral: ['🚧 Wartungsmodus an: Alle außer dem Team wurden abgemeldet. Beenden mit `/wartung aus`.'] };
    },
  },
  {
    name: 'info',
    group: 'Nexora',
    description: 'Zeigt Infos zu einem Account',
    options: [option('nutzer', 'Wessen Infos', true)],
    run: ({ options }) => {
      const u = userByMention(options.nutzer);
      if (!u || u.bot) return { ephemeral: ['Benutzer nicht gefunden.'] };
      let messages = 0;
      for (const list of Object.values(db.messages)) for (const m of list) if (m.authorId === u.id) messages += 1;
      const hubs = Object.values(db.hubs).filter((h) => h.members.includes(u.id)).length;
      const bots = Object.values(db.bots).filter((b) => b.ownerId === u.id).length;
      const sessions = Object.values(db.sessions).filter((s) => s.userId === u.id).length;
      return {
        ephemeral: [[
          `ℹ️ **${u.displayName}** (@${u.username})${isOfficial(u) ? ' · offiziell' : ''}`,
          `Dabei seit ${dateFmt.format(u.createdAt)} · ${online.get(u.id) ? 'gerade online' : 'offline'} · ${numberFmt.format(sessions)} angemeldete Geräte`,
          `${numberFmt.format(hubs)} Hubs · ${numberFmt.format(messages)} Nachrichten · ${numberFmt.format(bots)} Bots`,
          u.banned ? `🔨 Gesperrt seit ${dateFmt.format(u.banned.at)}${u.banned.reason ? ` – ${u.banned.reason}` : ''}` : 'Nicht gesperrt',
          muteError(u) ? `🔇 Stumm bis ${stampFmt.format(u.mutedUntil)}${u.muteReason ? ` – ${u.muteReason}` : ''}` : 'Nicht stumm',
          `👻 ${numberFmt.format(u.ghosts || 0)} Geister (${numberFmt.format(u.ghostsCaught || 0)} insgesamt gefangen) · Accessoire: ${u.accessory || 'keins'}${u.trophy2026 ? ` · ${MEDALS[u.trophy2026 - 1]} Platz ${u.trophy2026} der Geisterjagd 2026` : ''}`,
          `👥 ${numberFmt.format(friendIds(u, 'friends').length)} Freunde · ⚠️ ${numberFmt.format(Array.isArray(u.warnings) ? u.warnings.length : 0)} Verwarnungen${Array.isArray(u.warnings) && u.warnings.length ? ` (zuletzt ${dateFmt.format(u.warnings.at(-1).at)}: ${u.warnings.at(-1).reason})` : ''}`,
        ].join('\n')],
      };
    },
  },
  {
    name: 'suche',
    group: 'Nexora',
    description: 'Sucht Accounts nach Name',
    options: [option('name', 'Teil des Benutzer- oder Anzeigenamens', true)],
    run: ({ options }) => {
      const q = options.name.replace(/^@/, '').toLowerCase();
      const found = Object.values(db.users).filter((u) => !u.bot && (u.username.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q)));
      if (!found.length) return { ephemeral: [`Niemand gefunden für „${options.name}“.`] };
      const rows = found.slice(0, 10).map((u) => `• **${u.displayName}** @${u.username}${online.get(u.id) ? ' 🟢' : ''}${isOfficial(u) ? ' ✓' : ''}${u.banned ? ' 🔨' : ''}${muteError(u) ? ' 🔇' : ''}`);
      return { ephemeral: [[`🔎 ${numberFmt.format(found.length)} Treffer${found.length > 10 ? ' (die ersten 10)' : ''}`, ...rows].join('\n')] };
    },
  },
  {
    name: 'online',
    group: 'Nexora',
    description: 'Zeigt, wer gerade online ist',
    options: [],
    run: () => {
      const people = Object.values(db.users).filter((u) => !u.bot && online.get(u.id));
      if (!people.length) return { ephemeral: ['Gerade ist niemand online.'] };
      const names = people.slice(0, 40).map((u) => `@${u.username}${u.status === 'invisible' ? ' (unsichtbar)' : ''}`);
      return { ephemeral: [`🟢 **${numberFmt.format(people.length)} online:** ${names.join(', ')}${people.length > 40 ? ' …' : ''}`] };
    },
  },
  {
    name: 'hubs',
    group: 'Nexora',
    description: 'Die größten Hubs mit Einladungscode',
    options: [],
    run: () => {
      const people = (h) => h.members.filter((m) => !isBotMember(m)).length;
      const hubs = Object.values(db.hubs).sort((a, b) => people(b) - people(a)).slice(0, 10);
      if (!hubs.length) return { ephemeral: ['Es gibt noch keine Hubs.'] };
      const rows = hubs.map((h) => `• **${h.name}** · ${numberFmt.format(people(h))} Mitglieder · \`${h.inviteCode}\`${h.members.includes(HELPER_ID) ? ' · 🛡️ Helper' : ''}`);
      return { ephemeral: [[`🏠 **Hubs** (${numberFmt.format(Object.keys(db.hubs).length)} insgesamt)`, ...rows].join('\n')] };
    },
  },
  {
    name: 'stats',
    group: 'Nexora',
    description: 'Zeigt Nexora in Zahlen',
    options: [],
    run: () => {
      const c = platformCounts();
      const n = numberFmt.format;
      return {
        ephemeral: [[
          `📊 **Nexora in Zahlen** · ${VERSION}`,
          `Nutzer: ${n(c.users)} (${n(c.online)} online, +${n(c.newToday)} heute) · gesperrt: ${n(c.banned)}`,
          `Hubs: ${n(c.hubs)} · Kanäle: ${n(c.channels)} · Bots: ${n(c.bots)} · im Sprachkanal: ${n(c.inVoice)}`,
          `Nachrichten: ${n(c.messages)} (${n(c.messagesToday)} in 24 Std.)`,
          `Geister: ${n(Object.values(db.users).reduce((sum, u) => sum + (u.ghostsCaught || 0), 0))} gefangen · ${ghostEventActive() ? `✨ ${ghostEvent().name} läuft` : 'kein Event'}`,
        ].join('\n')],
      };
    },
  },
  {
    name: 'system',
    group: 'Nexora',
    description: 'Technik-Check: Laufzeit, Speicher, Verbindungen',
    options: [],
    run: () => {
      const mem = process.memoryUsage();
      return {
        ephemeral: [[
          `⚙️ **Nexora-System** · ${VERSION}`,
          `Laufzeit: ${uptimeText(process.uptime())} · Node ${process.version}`,
          `Speicher: ${mb(mem.rss)} (Heap ${mb(mem.heapUsed)} von ${mb(mem.heapTotal)})`,
          `Datenbank: ${MONGODB_URI ? 'MongoDB' : 'Datei (db.json)'} · Verbindungen: ${numberFmt.format(io.engine.clientsCount)} · Sessions: ${numberFmt.format(Object.keys(db.sessions).length)}`,
          `Wartung: ${db.maintenance ? 'an' : 'aus'} · Helper in ${numberFmt.format(Object.values(db.hubs).filter((h) => h.members.includes(HELPER_ID)).length)} Hubs`,
        ].join('\n')],
      };
    },
  },
  {
    name: 'event',
    group: 'Halloween',
    description: 'Goldene Geisternacht: Status, starten/verlängern oder beenden',
    options: [option('aktion', 'an oder aus – ohne: Status'), option('stunden', `Wie lange ab jetzt (1–${MAX_EVENT_HOURS}), Standard 3`)],
    run: ({ invoker, options }) => {
      const action = String(options.aktion || '').toLowerCase();
      const event = ghostEvent();
      const now = Date.now();
      if (!action || action === 'status') {
        if (!event) return { ephemeral: [`Gerade läuft kein Event. Goldene Geister: ${chanceText(GOLDEN_CHANCE)}. Starten mit \`/event an 3\`.`] };
        if (event.start > now) return { ephemeral: [`🕯️ **${event.name}** startet ${stampFmt.format(event.start)} und läuft bis ${stampFmt.format(event.end)}.`] };
        return { ephemeral: [`✨ **${event.name}** läuft – noch ${leftText(event.end)} (bis ${stampFmt.format(event.end)}). Goldene Geister: ${chanceText(event.chance)} statt ${chanceText(GOLDEN_CHANCE)}.`] };
      }
      if (/^(an|on|start)$/.test(action)) {
        const hours = options.stunden ? Number(String(options.stunden).replace(',', '.')) : 3;
        if (!Number.isFinite(hours) || hours <= 0 || hours > MAX_EVENT_HOURS) return { ephemeral: [`Bitte eine Dauer von 1 bis ${MAX_EVENT_HOURS} Stunden, z. B. \`/event an 3\`.`] };
        const running = ghostEventActive();
        const end = now + Math.round(hours * 3600_000);
        setGhostEvent(running ? event.start : now, end);
        audit(invoker.id, 'ghostEvent', `an bis ${stampFmt.format(end)}`);
        return { ephemeral: [`✨ **${GOLDEN_EVENT.name}** ${running ? 'läuft jetzt' : 'gestartet –'} bis ${stampFmt.format(end)}. Alle sehen das Banner, goldene Geister: ${chanceText(GOLDEN_EVENT.chance)}.`] };
      }
      if (isOff(action)) {
        if (!ghostEventActive()) return { ephemeral: ['Gerade läuft kein Event.'] };
        setGhostEvent(event.start, now);
        audit(invoker.id, 'ghostEvent', 'aus');
        return { ephemeral: [`🌙 **${event.name}** beendet – goldene Geister sind wieder selten (${chanceText(GOLDEN_CHANCE)}).`] };
      }
      return { ephemeral: ['Unbekannte Aktion. Möglich: `/event`, `/event an [stunden]`, `/event aus`.'] };
    },
  },
  {
    name: 'geister',
    group: 'Halloween',
    description: `Schenkt jemandem Geister für den Geister-Laden (max. ${MAX_GIFT_GHOSTS})`,
    options: [option('nutzer', 'Wer die Geister bekommt', true), option('anzahl', `Wie viele (1–${MAX_GIFT_GHOSTS})`, true)],
    run: ({ invoker, options }) => {
      const target = userByMention(options.nutzer);
      if (!target || target.bot) return { ephemeral: ['Benutzer nicht gefunden.'] };
      const count = Number(options.anzahl);
      if (!Number.isInteger(count) || count < 1 || count > MAX_GIFT_GHOSTS) return { ephemeral: [`Bitte eine Zahl von 1 bis ${MAX_GIFT_GHOSTS}.`] };
      target.ghosts = (target.ghosts || 0) + count;
      save();
      broadcastToVisible(target.id, 'user:update', publicUser(target));
      audit(invoker.id, 'ghostGift', `@${target.username} +${count}`);
      return { public: [`🎁 **@${target.username}** bekommt 👻 ${numberFmt.format(count)} Geister vom Nexora-Team – viel Spaß im Geister-Laden!`] };
    },
  },
  {
    name: 'schneeflocken',
    group: 'Winter',
    description: `Schenkt jemandem Schneeflocken für den Winter-Laden (max. ${MAX_GIFT_FLAKES})`,
    options: [option('nutzer', 'Wer die Schneeflocken bekommt', true), option('anzahl', `Wie viele (1–${MAX_GIFT_FLAKES})`, true)],
    run: ({ invoker, options }) => {
      const target = userByMention(options.nutzer);
      if (!target || target.bot) return { ephemeral: ['Benutzer nicht gefunden.'] };
      const count = Number(options.anzahl);
      if (!Number.isInteger(count) || count < 1 || count > MAX_GIFT_FLAKES) return { ephemeral: [`Bitte eine Zahl von 1 bis ${MAX_GIFT_FLAKES}.`] };
      target.snowflakes = (target.snowflakes || 0) + count;
      save();
      broadcastToVisible(target.id, 'user:update', publicUser(target));
      audit(invoker.id, 'snowGift', `@${target.username} +${count}`);
      return { public: [`🎁 **@${target.username}** bekommt ❄️ ${numberFmt.format(count)} Schneeflocken vom Nexora-Team – viel Spaß im Winter-Laden!`] };
    },
  },
  {
    name: 'advent',
    group: 'Winter',
    description: 'Adventskalender: welches Türchen heute dran ist und wie viele schon offen sind',
    options: [],
    run: () => {
      const today = adventUnlocked();
      const humans = Object.values(db.users).filter((u) => !u.bot && !u.system);
      const opened = humans.reduce((sum, u) => sum + adventOpened(u).length, 0);
      const todays = today ? humans.filter((u) => adventOpened(u).includes(today)).length : 0;
      return {
        ephemeral: [[
          today ? `🎁 Heute ist **Türchen ${today}** dran – ${numberFmt.format(todays)} ${todays === 1 ? 'Person hat' : 'Leute haben'} es schon geöffnet.` : winterOver() ? '🎁 Der Adventskalender ist vorbei.' : '🎁 Der Adventskalender startet am 1. Dezember.',
          `Insgesamt ${numberFmt.format(opened)} Türchen geöffnet · ❄️ ${numberFmt.format(humans.reduce((sum, u) => sum + (u.snowCaught || 0), 0))} Schneeflocken gefangen.`,
        ].join('\n')],
      };
    },
  },
  {
    name: 'schneebestenliste',
    group: 'Winter',
    description: `Die ${LEADERBOARD_SIZE} besten Schneeflocken-Fänger:innen`,
    options: [],
    run: ({ invoker }) => {
      const { top } = snowLeaderboard(invoker.id);
      if (!top.length) return { ephemeral: ['Noch hat niemand eine Schneeflocke gefangen.'] };
      const rows = top.map((e, i) => `${MEDALS[i] || `${i + 1}.`} **${e.user.displayName}** @${e.user.username} · ❄️ ${numberFmt.format(e.caught)}`);
      return { ephemeral: [['🏆 **Schneeflocken-Bestenliste**', ...rows].join('\n')] };
    },
  },
  {
    name: 'bestenliste',
    group: 'Halloween',
    description: `Die ${LEADERBOARD_SIZE} besten Geisterjäger:innen`,
    options: [],
    run: ({ invoker }) => {
      const { top } = ghostLeaderboard(invoker.id);
      if (!top.length) return { ephemeral: ['Noch hat niemand einen Geist gefangen.'] };
      const medals = ['🥇', '🥈', '🥉'];
      const rows = top.map((e, i) => `${medals[i] || `${i + 1}.`} **${e.user.displayName}** @${e.user.username} · 👻 ${numberFmt.format(e.caught)}`);
      return { ephemeral: [['🏆 **Geister-Bestenliste**', ...rows].join('\n')] };
    },
  },
  {
    name: 'protokoll',
    group: 'Nexora',
    description: 'Zeigt die letzten Einträge im Protokoll',
    options: [option('anzahl', 'Wie viele (1–25), Standard 10')],
    run: ({ options }) => {
      const count = options.anzahl ? Number(options.anzahl) : 10;
      if (!Number.isInteger(count) || count < 1 || count > 25) return { ephemeral: ['Bitte eine Zahl von 1 bis 25.'] };
      const entries = (db.audit || []).slice(-count).reverse();
      if (!entries.length) return { ephemeral: ['Das Protokoll ist leer.'] };
      const rows = entries.map((e) => `• ${stampFmt.format(e.at)} · ${e.by && db.users[e.by] ? `@${db.users[e.by].username}` : '–'} · \`${e.action}\`${e.detail ? ` ${e.detail}` : ''}`);
      return { ephemeral: [[`📜 **Protokoll** · die letzten ${entries.length}`, ...rows].join('\n')] };
    },
  },
  // ----- V0.9.0: hub tools (in the hub where you type them) -----
  {
    name: 'hubinfo',
    group: 'Hub',
    description: 'Zeigt alles über diesen Hub',
    options: [],
    run: ({ access }) => {
      if (access.type !== 'hub') return { ephemeral: ['/hubinfo funktioniert nur in Hubs.'] };
      const { hub } = access;
      const people = hub.members.filter((m) => !isBotMember(m) && db.users[m]);
      const text = hub.channels.filter((c) => c.kind !== 'voice');
      const pins = text.reduce((n, c) => n + (db.messages[c.id] || []).filter((m) => m.pinned).length, 0);
      const messages = text.reduce((n, c) => n + (db.messages[c.id] || []).length, 0);
      return {
        ephemeral: [[
          `🏠 **${hub.name}**${hub.isLounge ? ' · offizielle Lounge' : ''} · Code \`${hub.inviteCode}\``,
          `Besitzer: ${hub.ownerId && db.users[hub.ownerId] ? `@${db.users[hub.ownerId].username}` : 'Nexora'} · erstellt ${hub.createdAt ? dateFmt.format(hub.createdAt) : '–'}`,
          `Mitglieder: ${numberFmt.format(people.length)} (${numberFmt.format(people.filter((m) => online.get(m)).length)} online) · Bots: ${numberFmt.format(hub.members.filter(isBotMember).length)}`,
          `Kanäle: ${numberFmt.format(text.length)} Text, ${numberFmt.format(hub.channels.length - text.length)} Sprache · Nachrichten: ${numberFmt.format(messages)} · angepinnt: ${numberFmt.format(pins)}`,
          `Rollen: ${hubRoles(hub).length ? hubRoles(hub).map((r) => r.name).join(', ') : 'keine'} · Gesperrt: ${numberFmt.format(Object.keys(hub.bans || {}).length)}`,
        ].join('\n')],
      };
    },
  },
  {
    name: 'rollen',
    group: 'Hub',
    description: 'Listet die Rollen dieses Hubs mit Rechten und Mitgliedern',
    options: [],
    run: ({ access }) => {
      if (access.type !== 'hub') return { ephemeral: ['/rollen funktioniert nur in Hubs.'] };
      const roles = hubRoles(access.hub);
      if (!roles.length) return { ephemeral: ['Dieser Hub hat noch keine Rollen. Anlegen in den Hub-Einstellungen unter „Rollen“.'] };
      const rows = roles.map((r, i) => {
        const count = access.hub.members.filter((m) => memberRoleIds(access.hub, m).includes(r.id)).length;
        return `${i + 1}. **${r.name}** · ${numberFmt.format(count)} Mitglieder · ${r.perms.length ? r.perms.map((p) => PERM_LABEL[p]).join(', ') : 'keine Rechte'}`;
      });
      return { ephemeral: [[`🎭 **Rollen in ${access.hub.name}** (von oben nach unten)`, ...rows].join('\n')] };
    },
  },
  {
    name: 'rolle',
    group: 'Hub',
    description: 'Gibt jemandem eine Rolle dieses Hubs oder nimmt sie weg',
    options: [option('aktion', 'geben oder nehmen', true), option('nutzer', 'Wer', true), option('rolle', 'Name der Rolle', true)],
    run: ({ invoker, access, options }) => {
      if (access.type !== 'hub') return { ephemeral: ['/rolle funktioniert nur in Hubs.'] };
      const on = /^(geben|give|add|\+)$/i.test(options.aktion);
      if (!on && !/^(nehmen|take|remove|-)$/i.test(options.aktion)) return { ephemeral: ['Aktion: `geben` oder `nehmen`, z. B. `/rolle geben @lena Moderator`.'] };
      const role = roleByName(access.hub, options.rolle);
      if (!role) return { ephemeral: [`Die Rolle „${options.rolle}“ gibt es hier nicht. Alle Rollen: \`/rollen\``] };
      const target = userByMention(options.nutzer);
      const res = setMemberRole(access.hub, invoker.id, target, role, on);
      if (res.error) return { ephemeral: [res.error] };
      return { ephemeral: [on ? `🎭 @${target.username} hat jetzt die Rolle **${role.name}**.` : `🎭 @${target.username} hat die Rolle **${role.name}** nicht mehr.`] };
    },
  },
  {
    name: 'auszeit',
    group: 'Hub',
    description: 'Lässt jemanden in diesem Hub eine Weile nicht schreiben (max. 7 Tage)',
    options: [option('nutzer', 'Wer', true), option('dauer', 'z. B. 10m, 2h, 1d – oder „aus“', true), option('grund', 'Wird im Kanal angezeigt')],
    run: ({ invoker, access, options }) => {
      if (access.type !== 'hub') return { ephemeral: ['/auszeit funktioniert nur in Hubs.'] };
      const { target, error } = hubTarget(access.hub, invoker.id, userByMention(options.nutzer));
      if (error) return { ephemeral: [error] };
      if (isOff(options.dauer)) {
        if (!hubTimeoutError(access.hub, target.id)) return { ephemeral: [`@${target.username} hat hier keine Auszeit.`] };
        hubTimeout(access.hub, target, 0);
        return { ephemeral: [`✅ Die Auszeit von @${target.username} ist vorbei.`] };
      }
      const minutes = parseMinutes(options.dauer);
      if (!minutes) return { ephemeral: ['Dauer ungültig: 1 Minute bis 7 Tage, z. B. `10m`, `2h` oder `1d`.'] };
      hubTimeout(access.hub, target, minutes);
      return { public: [`⏳ **@${target.username}** hat in diesem Hub ${durationText(minutes)} Auszeit.${options.grund ? ` Grund: ${options.grund}` : ''}`] };
    },
  },
  {
    name: 'hubsperre',
    group: 'Hub',
    description: 'Wirft jemanden aus diesem Hub und sperrt den Wiedereintritt',
    confirm: (options, { access, invoker }) => access.type === 'hub' && !hubTarget(access.hub, invoker.id, userByMention(options.nutzer), { member: false }).error,
    options: [option('nutzer', 'Wer gesperrt wird', true), option('grund', 'Wird im Kanal angezeigt')],
    run: ({ invoker, access, options }) => {
      if (access.type !== 'hub') return { ephemeral: ['/hubsperre funktioniert nur in Hubs.'] };
      const { target, error } = hubTarget(access.hub, invoker.id, userByMention(options.nutzer), { member: false });
      if (error) return { ephemeral: [error] };
      if (access.hub.bans?.[target.id]) return { ephemeral: [`@${target.username} ist hier schon gesperrt.`] };
      hubBan(access.hub, target, invoker.id, options.grund);
      return { public: [`🚫 **@${target.username}** ist aus diesem Hub gesperrt.${options.grund ? ` Grund: ${options.grund}` : ''}`] };
    },
  },
  {
    name: 'hubentsperren',
    group: 'Hub',
    description: 'Hebt eine Hub-Sperre wieder auf',
    options: [option('nutzer', 'Wer wieder beitreten darf', true)],
    run: ({ access, options }) => {
      if (access.type !== 'hub') return { ephemeral: ['/hubentsperren funktioniert nur in Hubs.'] };
      const target = userByMention(options.nutzer);
      if (!target || !access.hub.bans?.[target.id]) return { ephemeral: [`${options.nutzer} ist hier nicht gesperrt.`] };
      delete access.hub.bans[target.id];
      save();
      return { ephemeral: [`✅ @${target.username} kann „${access.hub.name}“ wieder beitreten.`] };
    },
  },
  {
    name: 'slowmode',
    group: 'Kanal',
    description: 'Langsam-Modus: wie lange jeder zwischen zwei Nachrichten warten muss',
    options: [option('sekunden', `${SLOWMODE_STEPS.filter(Boolean).join(', ')} – oder „aus“`, true)],
    run: ({ access, channelId, options }) => {
      if (access.type !== 'hub') return { ephemeral: ['/slowmode funktioniert nur in Hubs.'] };
      const seconds = isOff(options.sekunden) ? 0 : Number(String(options.sekunden).replace(/s$/i, ''));
      if (!SLOWMODE_STEPS.includes(seconds)) return { ephemeral: [`Möglich: ${SLOWMODE_STEPS.filter(Boolean).join(', ')} Sekunden oder \`aus\`.`] };
      const channel = access.hub.channels.find((c) => c.id === channelId);
      channel.slowmode = seconds || undefined;
      if (!seconds) delete channel.slowmode;
      save();
      emitHub(access.hub);
      return { public: [seconds ? `🐢 Langsam-Modus an: Hier kann jeder alle ${seconds} Sekunden eine Nachricht schreiben.` : '🐇 Langsam-Modus aus.'] };
    },
  },
  {
    name: 'thema',
    group: 'Kanal',
    description: 'Setzt das Thema dieses Kanals – ohne Text wird es entfernt',
    options: [option('text', 'Das neue Thema')],
    run: ({ access, channelId, options }) => {
      if (access.type !== 'hub') return { ephemeral: ['/thema funktioniert nur in Hubs.'] };
      const channel = access.hub.channels.find((c) => c.id === channelId);
      channel.topic = str(options.text || '', 120);
      save();
      emitHub(access.hub);
      return { ephemeral: [channel.topic ? `📝 Neues Thema für #${channel.name}: ${channel.topic}` : `📝 Das Thema von #${channel.name} ist entfernt.`] };
    },
  },
  {
    name: 'pins',
    group: 'Kanal',
    description: 'Zeigt die angepinnten Nachrichten dieses Kanals',
    options: [],
    run: ({ channelId }) => {
      const pinned = (db.messages[channelId] || []).filter((m) => m.pinned).sort((a, b) => b.pinned.at - a.pinned.at);
      if (!pinned.length) return { ephemeral: ['📌 Hier ist noch nichts angepinnt.'] };
      const rows = pinned.slice(0, 10).map((m) => `• **${db.users[m.authorId]?.displayName || '?'}** (${dateFmt.format(m.createdAt)}): ${previewOf(m)}`);
      return { ephemeral: [[`📌 **${numberFmt.format(pinned.length)} angepinnt**${pinned.length > 10 ? ' (die neuesten 10)' : ''}`, ...rows].join('\n')] };
    },
  },
  {
    name: 'einladung',
    group: 'Hub',
    description: 'Zeigt den Einladungslink dieses Hubs',
    options: [],
    run: ({ access, origin }) => {
      if (access.type !== 'hub') return { ephemeral: ['/einladung funktioniert nur in Hubs.'] };
      return { ephemeral: [`🔗 Einladung in „${access.hub.name}“: ${origin}/?invite=${access.hub.inviteCode} · Code \`${access.hub.inviteCode}\``] };
    },
  },
  // ----- V0.9.0: Nexora -----
  {
    name: 'rundruf',
    group: 'Nexora',
    description: 'Ein Fenster, das jetzt bei allen aufgeht, die online sind',
    confirm: (options) => Boolean(str(options.text, 300)),
    options: [option('text', 'Was alle sehen', true)],
    run: ({ invoker, options }) => {
      const content = str(options.text, 300);
      io.emit('owner:broadcast', { text: content, from: publicUser(invoker), at: Date.now() });
      audit(invoker.id, 'broadcast', content);
      return { ephemeral: [`📢 Rundruf an ${numberFmt.format(online.size)} Personen online verschickt.`] };
    },
  },
  {
    name: 'team',
    group: 'Nexora',
    description: 'Zeigt das Nexora-Team – oder nimmt jemanden auf (an) bzw. raus (aus)',
    options: [option('nutzer', 'Wer – ohne: das ganze Team'), option('aktion', 'an oder aus')],
    run: ({ invoker, options }) => {
      if (!options.nutzer) {
        const team = Object.values(db.users).filter((u) => !u.bot && isOfficial(u));
        return { ephemeral: [[`✓ **Nexora-Team** · ${numberFmt.format(team.length)}`, ...team.map((u) => `• **${u.displayName}** @${u.username}${OFFICIAL.has(u.username.toLowerCase()) ? ' · fest' : ''}${online.get(u.id) ? ' 🟢' : ''}`)].join('\n')] };
      }
      const on = /^(an|on|rein|add|\+)$/i.test(options.aktion || '');
      if (!on && !isOff(options.aktion) && !/^(raus|remove|-)$/i.test(options.aktion || '')) return { ephemeral: ['So geht\'s: `/team @name an` oder `/team @name aus`.'] };
      const target = userByMention(options.nutzer);
      const res = setOfficialFor(target, on, invoker.id);
      if (res.error) return { ephemeral: [res.error] };
      return { ephemeral: [on ? `✓ @${target.username} ist jetzt im Nexora-Team.` : `@${target.username} ist nicht mehr im Nexora-Team.`] };
    },
  },
  {
    name: 'saison',
    group: 'Nexora',
    description: 'Zeigt oder wechselt den Look: winter, halloween, normal oder auto',
    options: [option('modus', 'winter, halloween, normal oder auto – ohne: Status')],
    run: ({ invoker, options }) => {
      const mode = String(options.modus || '').toLowerCase();
      const LOOKS = { winter: '❄️ Winter', halloween: '🎃 Halloween', normal: '✨ normal' };
      const now = LOOKS[season()];
      if (!mode) {
        return {
          ephemeral: [[
            `🗓️ Gerade: **${now}** (${SEASONS.includes(db.season) ? 'fest eingestellt' : 'automatisch'})`,
            winterOver() ? `Die Winter Edition endete ${stampFmt.format(WINTER_END)}.` : `Die Winter Edition läuft automatisch von ${stampFmt.format(WINTER_START)} bis ${stampFmt.format(WINTER_END)}${Date.now() >= WINTER_START ? ` (noch ${leftText(WINTER_END)})` : ''}; danach wechselt Nexora von selbst zum normalen Look.`,
            'Wechseln mit `/saison winter`, `/saison halloween`, `/saison normal` oder zurück mit `/saison auto`.',
          ].join('\n')],
        };
      }
      if (!['winter', 'halloween', 'normal', 'auto'].includes(mode)) return { ephemeral: ['Möglich: `winter`, `halloween`, `normal` oder `auto`.'] };
      setSeason(mode === 'auto' ? null : mode, invoker.id);
      lastSeason = season();
      return { ephemeral: [`🗓️ Look ist jetzt **${LOOKS[season()]}**${mode === 'auto' ? ' (automatisch)' : ''}. Alle Geräte laden gleich neu.`] };
    },
  },
  // ----- V0.9.0: tools -----
  {
    name: 'erinnern',
    group: 'Werkzeuge',
    description: `Der Helper erinnert dich später an etwas (max. ${MAX_REMINDER_DAYS} Tage)`,
    options: [option('wann', 'z. B. 10m, 2h, 1d oder 18:30', true), option('text', 'Woran', true)],
    run: ({ invoker, channelId, options }) => {
      const at = parseWhen(options.wann);
      if (!at) return { ephemeral: [`Zeit ungültig: z. B. \`10m\`, \`2h\`, \`1d\` oder \`18:30\` (höchstens ${MAX_REMINDER_DAYS} Tage).`] };
      if (remindersOf(invoker.id).length >= MAX_REMINDERS) return { ephemeral: [`Du hast schon ${MAX_REMINDERS} Erinnerungen. Lösch eine mit \`/erinnerungen <nummer>\`.`] };
      if (!Array.isArray(db.reminders)) db.reminders = [];
      db.reminders.push({ id: id(), userId: invoker.id, channelId, text: str(options.text, 500), at, createdAt: Date.now() });
      save();
      return { ephemeral: [`⏰ Alles klar – ich erinnere dich ${stampFmt.format(at)} (in ${leftText(at + 30_000)}).`] };
    },
  },
  {
    name: 'erinnerungen',
    group: 'Werkzeuge',
    description: 'Zeigt deine Erinnerungen – mit Nummer wird eine gelöscht',
    options: [option('nummer', 'Welche gelöscht wird – ohne: alle zeigen')],
    run: ({ invoker, options }) => {
      const list = remindersOf(invoker.id);
      if (options.nummer) {
        const index = Number(options.nummer) - 1;
        const r = list[index];
        if (!r) return { ephemeral: [`Es gibt keine Erinnerung Nr. ${options.nummer}.`] };
        db.reminders = db.reminders.filter((x) => x.id !== r.id);
        save();
        return { ephemeral: [`🗑️ Erinnerung gelöscht: ${r.text}`] };
      }
      if (!list.length) return { ephemeral: ['Du hast keine Erinnerungen. Neue mit `/erinnern 10m Pizza holen`.'] };
      return { ephemeral: [[`⏰ **Deine Erinnerungen** · ${list.length}`, ...list.map((r, i) => `${i + 1}. ${stampFmt.format(r.at)} – ${r.text}`)].join('\n')] };
    },
  },
  // ----- V0.9.0: fun (posted for everyone in the channel) -----
  {
    name: 'wuerfel',
    group: 'Spaß',
    description: 'Würfelt für alle sichtbar – z. B. 20 oder 2d6',
    options: [option('wurf', 'Seiten oder z. B. 2d6, Standard 6')],
    run: ({ invoker, options }) => {
      const dice = parseDice(options.wurf);
      if (!dice) return { ephemeral: ['So geht\'s: `/wuerfel`, `/wuerfel 20` oder `/wuerfel 2d6` (1–20 Würfel, 2–1000 Seiten).'] };
      const rolls = Array.from({ length: dice.count }, () => crypto.randomInt(1, dice.sides + 1));
      const sum = rolls.reduce((a, b) => a + b, 0);
      return { public: [`🎲 **@${invoker.username}** würfelt ${dice.count > 1 ? `${dice.count}×W${dice.sides}: ${rolls.join(' + ')} = **${sum}**` : `W${dice.sides}: **${sum}**`}`] };
    },
  },
  {
    name: 'muenze',
    group: 'Spaß',
    description: 'Wirft eine Münze für alle sichtbar',
    options: [],
    run: ({ invoker }) => ({ public: [`🪙 **@${invoker.username}** wirft eine Münze: **${crypto.randomInt(2) ? 'Kopf' : 'Zahl'}**!`] }),
  },
  {
    name: 'wahl',
    group: 'Spaß',
    description: 'Der Helper entscheidet – Möglichkeiten mit | oder Komma trennen',
    options: [option('optionen', 'z. B. Pizza | Burger | Sushi', true)],
    run: ({ options }) => {
      const choices = options.optionen.split(options.optionen.includes('|') ? '|' : ',').map((x) => x.trim()).filter(Boolean);
      if (choices.length < 2) return { ephemeral: ['Gib mindestens zwei Möglichkeiten an, z. B. `/wahl Pizza | Burger`.'] };
      return { public: [`🎯 Aus ${choices.map((c) => `„${c}“`).join(', ')} wähle ich: **${choices[crypto.randomInt(choices.length)]}**`] };
    },
  },
  {
    name: 'orakel',
    group: 'Spaß',
    description: 'Stell dem Orakel eine Ja-Nein-Frage',
    options: [option('frage', 'Deine Frage', true)],
    run: ({ options }) => ({ public: [`🔮 „${options.frage}“\n**${ORACLE[crypto.randomInt(ORACLE.length)]}**`] }),
  },
  {
    name: 'umfrage',
    group: 'Spaß',
    description: 'Startet schnell eine Umfrage: Frage | Antwort | Antwort …',
    options: [option('frage', 'z. B. Wann zocken wir? | Freitag | Samstag', true)],
    run: ({ options }) => {
      const [question, ...answers] = options.frage.split('|').map((x) => x.trim());
      const unique = [...new Set(answers.filter(Boolean).map((a) => str(a, 80)))];
      if (!question || unique.length < 2) return { ephemeral: ['So geht\'s: `/umfrage Wann zocken wir? | Freitag | Samstag` (mindestens 2 Antworten).'] };
      if (unique.length > MAX_POLL_OPTIONS * 2) return { ephemeral: [`Maximal ${MAX_POLL_OPTIONS * 2} Antworten.`] };
      return { own: [{ poll: { question: str(question, 200), multi: false, closed: false, options: unique.map((text) => ({ id: id(), text, votes: [] })) } }] };
    },
  },
];

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  const session = typeof token === 'string' && db.sessions[token];
  const user = session && db.users[session.userId];
  if (!user || user.bot || user.banned) return next(new Error('unauthorized'));
  if (db.maintenance && !isOfficial(user)) return next(new Error('unauthorized'));
  socket.data.userId = user.id;
  next();
});

io.on('connection', (socket) => {
  const userId = socket.data.userId;
  const me = () => db.users[userId];
  const sendTimes = [];
  // The address this person uses Nexora under, for links the helper hands out.
  const headers = socket.handshake.headers;
  const origin = `${String(headers['x-forwarded-proto'] || '').split(',')[0].trim() || (socket.handshake.secure ? 'https' : 'http')}://${headers['x-forwarded-host'] || headers.host || 'localhost'}`;

  socket.join(`user:${userId}`);
  for (const hub of Object.values(db.hubs)) {
    if (hub.members.includes(userId)) socket.join(`hub:${hub.id}`);
  }
  online.set(userId, (online.get(userId) || 0) + 1);
  emitPresence(me());
  // Reminders that came due while @nexora was away (after the bootstrap has arrived).
  if (isOwner(me())) setTimeout(() => deliverReminders(userId), 3000);

  // Wrap handlers so a thrown error becomes an ack error instead of crashing.
  const on = (event, handler) => {
    socket.on(event, (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const result = handler(payload || {});
        reply(result && result.error ? result : { ok: true, ...result });
      } catch (err) {
        console.error(`[nexora] Fehler in ${event}:`, err);
        reply({ error: 'Interner Fehler.' });
      }
    });
  };

  on('bootstrap', () => {
    const users = {};
    const presence = {};
    for (const uid of visibleUserIds(userId)) {
      const u = db.users[uid];
      if (!u) continue;
      users[uid] = publicUser(u);
      presence[uid] = presenceOf(u);
    }
    // Everyone can see the helper's messages, so everyone knows its profile.
    users[HELPER_ID] = publicUser(db.users[HELPER_ID]);
    presence[HELPER_ID] = presenceOf(db.users[HELPER_ID]);
    return {
      version: VERSION,
      helperCommands: isOwner(me()) ? HELPER_COMMANDS.map(helperCommandView) : undefined,
      announcement: db.announcement,
      season: season(),
      halloweenOver: halloweenOver(),
      friends: friendsView(userId),
      ghostEvent: ghostEvent(),
      shop: shopView(),
      winterShop: winterShopView(),
      advent: adventView(me()),
      winterOver: winterOver(),
      me: publicUser(me()),
      email: me().email || '', // only for the account itself, never in publicUser
      hubs: Object.values(db.hubs).filter((h) => h.members.includes(userId)).map(hubView),
      dms: Object.values(db.dms).filter((d) => dmVisible(d, userId)).map(dmView),
      users,
      presence,
      voice: Object.fromEntries([
        ...Object.values(db.hubs)
          .filter((h) => h.members.includes(userId))
          .flatMap((h) => h.channels.filter((c) => voice.has(c.id)).map((c) => [c.id, voiceMembers(c.id)])),
        ...Object.values(db.dms)
          .filter((d) => voice.has(d.id) && dmVisible(d, userId))
          .map((d) => [d.id, voiceMembers(d.id)]),
      ]),
    };
  });

  on('hub:create', ({ name, icon, lang }) => {
    const hubName = str(name, 40);
    if (hubName.length < 2) return { error: 'Der Hub-Name braucht mindestens 2 Zeichen.' };
    const hub = createHub({ name: hubName, icon: str(icon, 8), ownerId: userId, lang });
    io.in(`user:${userId}`).socketsJoin(`hub:${hub.id}`);
    io.to(`user:${userId}`).emit('hub:update', hubView(hub));
    return { hub: hubView(hub) };
  });

  on('hub:join', ({ code }) => {
    const wanted = str(code, 64).replace(/^.*[/=]/, '').toUpperCase();
    const hub = Object.values(db.hubs).find((h) => h.inviteCode === wanted);
    if (!hub) return { error: 'Einladungscode ungültig.' };
    if (hub.bans?.[userId] && !hub.members.includes(userId)) return { error: 'Du bist aus diesem Hub gesperrt.' };
    if (!hub.members.includes(userId)) {
      hub.members.push(userId);
      save();
      io.in(`user:${userId}`).socketsJoin(`hub:${hub.id}`);
      // Make the newcomer and the existing members aware of each other.
      for (const uid of hub.members) {
        const u = db.users[uid];
        if (!u || hiddenFrom(u, userId)) continue;
        io.to(`user:${userId}`).emit('user:update', publicUser(u));
        io.to(`user:${userId}`).emit('presence', { userId: uid, status: presenceOf(u) });
      }
      io.to(`hub:${hub.id}`).emit('user:update', publicUser(me()));
      io.to(`hub:${hub.id}`).emit('presence', { userId, status: presenceOf(me()) });
      io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));
    }
    return { hub: hubView(hub) };
  });

  on('hub:update', ({ hubId, name, icon }) => {
    const hub = db.hubs[hubId];
    if (!hub || !can(hub, userId, 'manageHub')) return { error: 'Dafür brauchst du das Recht „Hub verwalten“.' };
    const hubName = str(name, 40);
    if (hubName.length < 2) return { error: 'Der Hub-Name braucht mindestens 2 Zeichen.' };
    hub.name = hubName;
    hub.icon = str(icon, 8);
    save();
    io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));
    return {};
  });

  on('hub:regenerateInvite', ({ hubId }) => {
    const hub = db.hubs[hubId];
    if (!hub || !can(hub, userId, 'manageHub')) return { error: 'Dafür brauchst du das Recht „Hub verwalten“.' };
    hub.inviteCode = inviteCode();
    save();
    io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));
    return { inviteCode: hub.inviteCode };
  });

  on('hub:leave', ({ hubId }) => {
    const hub = db.hubs[hubId];
    if (!hub || !hub.members.includes(userId)) return { error: 'Hub nicht gefunden.' };
    if (hub.ownerId === userId) return { error: 'Als Besitzer kannst du den Hub nur löschen.' };
    removeFromHub(hub, userId);
    return {};
  });

  on('hub:delete', ({ hubId }) => {
    const hub = db.hubs[hubId];
    if (!hub || hub.ownerId !== userId) return { error: 'Nur der Besitzer kann den Hub löschen.' };
    deleteHub(hub);
    return {};
  });

  on('channel:create', ({ hubId, name, topic, kind }) => {
    const hub = db.hubs[hubId];
    if (!hub || !can(hub, userId, 'manageChannels')) return { error: 'Dafür brauchst du das Recht „Kanäle verwalten“.' };
    const channelKind = kind === 'voice' ? 'voice' : 'text';
    const channelName = channelKind === 'voice' ? voiceChannelName(name) : textChannelName(name);
    if (!channelName) return { error: 'Ungültiger Kanalname.' };
    if (hub.channels.length >= 50) return { error: 'Maximal 50 Kanäle pro Hub.' };
    const channel = newChannel(channelName, str(topic, 120), channelKind);
    hub.channels.push(channel);
    save();
    io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));
    return { channel };
  });

  on('channel:update', ({ channelId, name, topic, slowmode }) => {
    const hub = hubForChannel(channelId);
    if (!hub || !can(hub, userId, 'manageChannels')) return { error: 'Dafür brauchst du das Recht „Kanäle verwalten“.' };
    const channel = hub.channels.find((c) => c.id === channelId);
    const channelName = channel.kind === 'voice' ? voiceChannelName(name) : textChannelName(name);
    if (!channelName) return { error: 'Ungültiger Kanalname.' };
    if (slowmode !== undefined && !SLOWMODE_STEPS.includes(slowmode)) return { error: 'Ungültiger Langsam-Modus.' };
    channel.name = channelName;
    channel.topic = str(topic, 120);
    if (slowmode !== undefined && channel.kind !== 'voice') {
      if (slowmode) channel.slowmode = slowmode;
      else delete channel.slowmode;
    }
    save();
    io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));
    return {};
  });

  on('channel:delete', ({ channelId }) => {
    const hub = hubForChannel(channelId);
    if (!hub || !can(hub, userId, 'manageChannels')) return { error: 'Dafür brauchst du das Recht „Kanäle verwalten“.' };
    const channel = hub.channels.find((c) => c.id === channelId);
    if (channel.kind !== 'voice' && hub.channels.filter((c) => c.kind !== 'voice').length <= 1) {
      return { error: 'Ein Hub braucht mindestens einen Textkanal.' };
    }
    for (const [, v] of voice.get(channelId) || []) voiceKick(v.socketId, 'deleted');
    hub.channels = hub.channels.filter((c) => c.id !== channelId);
    discardFiles(db.messages[channelId] || []);
    delete db.messages[channelId];
    save();
    io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));
    return {};
  });

  on('messages:fetch', ({ channelId, before }) => {
    if (!channelAccess(userId, channelId) || isVoice(channelId)) return { error: 'Kein Zugriff.' };
    // Thread replies live in their thread, not in the channel.
    const all = (db.messages[channelId] || []).filter((m) => !m.threadId);
    let end = all.length;
    if (before) {
      const idx = all.findIndex((m) => m.id === before);
      if (idx >= 0) end = idx;
    }
    const start = Math.max(0, end - PAGE_SIZE);
    return { messages: messagesFor(all.slice(start, end), userId), hasMore: start > 0 };
  });

  function rateLimited() {
    const now = Date.now();
    while (sendTimes.length && now - sendTimes[0] > 5000) sendTimes.shift();
    if (sendTimes.length >= limit(userId, 8)) return true;
    sendTimes.push(now);
    return false;
  }

  // Hub rules that stop someone from writing: a timeout and the slow mode of the channel.
  function hubWriteError(access, channelId) {
    if (access.type !== 'hub') return null;
    const timeout = hubTimeoutError(access.hub, userId);
    if (timeout) return timeout;
    const slow = access.hub.channels.find((c) => c.id === channelId)?.slowmode;
    if (!slow || can(access.hub, userId, 'manageMessages')) return null;
    const key = `${channelId}:${userId}`;
    const wait = ((slowTimes.get(key) || 0) + slow * 1000 - Date.now()) / 1000;
    if (wait > 0) return `Langsam-Modus: Du kannst in ${Math.ceil(wait)} Sekunden wieder schreiben.`;
    slowTimes.set(key, Date.now());
    return null;
  }

  on('message:send', ({ channelId, content, replyTo, attachments, threadId }) => {
    const access = channelAccess(userId, channelId);
    if (!access || isVoice(channelId)) return { error: 'Kein Zugriff.' };
    const text = typeof content === 'string' ? content.trim() : '';
    if (text.length > limit(userId, MAX_MESSAGE)) return { error: `Maximal ${limit(userId, MAX_MESSAGE)} Zeichen.` };

    const fileIds = [...new Set(Array.isArray(attachments) ? attachments : [])];
    if (fileIds.length > limit(userId, MAX_ATTACHMENTS)) return { error: `Maximal ${limit(userId, MAX_ATTACHMENTS)} Anhänge pro Nachricht.` };
    const pending = fileIds.map((fileId) => pendingFiles.get(fileId));
    if (pending.some((p) => !p || p.uploaderId !== userId)) {
      return { error: 'Ein Anhang ist abgelaufen. Entferne ihn und lade ihn neu hoch.' };
    }
    if (!text && !pending.length) return { error: 'Leere Nachricht.' };
    const muted = muteError(me());
    if (muted) return { error: muted };
    const root = threadId ? (db.messages[channelId] || []).find((m) => m.id === threadId && !m.threadId) : null;
    if (threadId && !root) return { error: 'Der Thread existiert nicht mehr.' };
    if (rateLimited()) return { error: 'Langsam! Du sendest zu schnell.' };
    const blocked = hubWriteError(access, channelId);
    if (blocked) return { error: blocked };

    for (const fileId of fileIds) pendingFiles.delete(fileId);
    const reply = replyTo && (db.messages[channelId] || []).find((m) => m.id === replyTo);
    const fields = { content: text, replyTo: reply ? reply.id : null };
    if (pending.length) fields.attachments = pending.map((p) => p.attachment);
    if (root) fields.threadId = root.id;
    const message = postMessage(access, channelId, userId, fields);
    if (root) refreshThread(access, channelId, root);
    return { message };
  });

  on('poll:create', ({ channelId, question, options, multi }) => {
    const access = channelAccess(userId, channelId);
    if (!access || isVoice(channelId)) return { error: 'Kein Zugriff.' };
    const q = str(question, 200);
    if (!q) return { error: 'Die Umfrage braucht eine Frage.' };
    const answers = [...new Set((Array.isArray(options) ? options : []).map((o) => str(o, 80)).filter(Boolean))];
    if (answers.length < 2) return { error: 'Eine Umfrage braucht mindestens 2 verschiedene Antworten.' };
    if (answers.length > limit(userId, MAX_POLL_OPTIONS)) return { error: `Maximal ${limit(userId, MAX_POLL_OPTIONS)} Antworten.` };
    const muted = muteError(me());
    if (muted) return { error: muted };
    if (rateLimited()) return { error: 'Langsam! Du sendest zu schnell.' };
    const blocked = hubWriteError(access, channelId);
    if (blocked) return { error: blocked };
    const poll = {
      question: q,
      multi: Boolean(multi),
      closed: false,
      options: answers.map((text) => ({ id: id(), text, votes: [] })),
    };
    return { message: postMessage(access, channelId, userId, { poll }) };
  });

  function findMessage(channelId, messageId) {
    const access = channelAccess(userId, channelId);
    if (!access) return {};
    const message = (db.messages[channelId] || []).find((m) => m.id === messageId);
    return { access, message };
  }

  on('message:edit', ({ channelId, messageId, content }) => {
    const { access, message } = findMessage(channelId, messageId);
    if (!message || message.authorId !== userId) return { error: 'Nicht erlaubt.' };
    if (message.poll) return { error: 'Umfragen können nicht bearbeitet werden.' };
    const text = typeof content === 'string' ? content.trim() : '';
    if ((!text && !message.attachments?.length) || text.length > limit(userId, MAX_MESSAGE)) return { error: 'Ungültiger Inhalt.' };
    message.content = text;
    message.editedAt = Date.now();
    save();
    emitToChannel(access, 'message:update', message);
    return {};
  });

  on('message:delete', ({ channelId, messageId }) => {
    const { access, message } = findMessage(channelId, messageId);
    if (!message) return { error: 'Nachricht nicht gefunden.' };
    const moderator = access.type === 'hub' && can(access.hub, userId, 'manageMessages');
    if (message.authorId !== userId && !moderator) return { error: 'Nicht erlaubt.' };
    removeMessages(access, channelId, [message]);
    return {};
  });

  on('message:react', ({ channelId, messageId, emoji }) => {
    const { access, message } = findMessage(channelId, messageId);
    if (!message) return { error: 'Nachricht nicht gefunden.' };
    const e = str(emoji, 16);
    if (!e) return { error: 'Ungültiges Emoji.' };
    const users = (message.reactions[e] ||= []);
    const idx = users.indexOf(userId);
    if (idx >= 0) users.splice(idx, 1);
    else {
      if (Object.keys(message.reactions).length >= 20 && users.length === 0) return { error: 'Zu viele Reaktionen.' };
      users.push(userId);
    }
    if (!users.length) delete message.reactions[e];
    save();
    emitToChannel(access, 'message:update', message);
    return {};
  });

  on('poll:vote', ({ channelId, messageId, optionId }) => {
    const { access, message } = findMessage(channelId, messageId);
    if (!message?.poll) return { error: 'Umfrage nicht gefunden.' };
    const { poll } = message;
    if (poll.closed) return { error: 'Die Umfrage ist schon beendet.' };
    const option = poll.options.find((o) => o.id === optionId);
    if (!option) return { error: 'Antwort nicht gefunden.' };
    const hadVote = option.votes.includes(userId);
    // Single choice: a new vote replaces the old one.
    if (!poll.multi) for (const o of poll.options) o.votes = o.votes.filter((v) => v !== userId);
    if (hadVote) option.votes = option.votes.filter((v) => v !== userId);
    else option.votes.push(userId);
    save();
    emitToChannel(access, 'message:update', message);
    return {};
  });

  on('poll:close', ({ channelId, messageId }) => {
    const { access, message } = findMessage(channelId, messageId);
    if (!message?.poll) return { error: 'Umfrage nicht gefunden.' };
    const moderator = access.type === 'hub' && can(access.hub, userId, 'manageMessages');
    if (message.authorId !== userId && !moderator) return { error: 'Nur wer die Umfrage gestartet hat, kann sie beenden.' };
    message.poll.closed = true;
    save();
    emitToChannel(access, 'message:update', message);
    return {};
  });

  on('typing', ({ channelId }) => {
    const access = channelAccess(userId, channelId);
    if (!access) return { error: 'Kein Zugriff.' };
    const payload = { channelId, userId };
    if (access.type === 'hub') socket.to(`hub:${access.hub.id}`).emit('typing', payload);
    else for (const uid of access.dm.members) if (uid !== userId) io.to(`user:${uid}`).emit('typing', payload);
    return {};
  });

  on('dm:open', ({ userId: otherId }) => {
    const other = own(db.users, otherId);
    if (!other || otherId === userId || hiddenFrom(other, userId)) return { error: 'Benutzer nicht gefunden.' };
    if (other.bot) return { error: 'Bots antworten nur auf Slash-Befehle in Hubs.' };
    let dm = Object.values(db.dms).find((d) => d.members.includes(userId) && d.members.includes(otherId));
    if (!dm) {
      dm = { id: id(), members: [userId, otherId], createdAt: Date.now() };
      db.dms[dm.id] = dm;
      save();
      for (const [a, b] of [[userId, other], [otherId, me()]]) {
        io.to(`user:${a}`).emit('user:update', publicUser(b));
        io.to(`user:${a}`).emit('presence', { userId: b.id, status: presenceOf(b) });
        io.to(`user:${a}`).emit('dm:update', dmView(dm));
      }
    }
    return { dm: dmView(dm) };
  });

  on('user:search', ({ query }) => {
    const q = str(query, 32).toLowerCase();
    if (q.length < 2) return { users: [] };
    const users = Object.values(db.users)
      .filter((u) => u.id !== userId && !hiddenFrom(u, userId) && (u.username.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q)))
      .slice(0, 10)
      .map(publicUser);
    return { users };
  });

  // A new password needs the current one. This device stays signed in, all others are signed out.
  on('account:password', ({ current, next }) => {
    if (authRateLimited(socket.handshake.address)) return { error: 'Zu viele Versuche. Warte kurz.' };
    const user = me();
    if (typeof current !== 'string' || !verifyPassword(current, user)) return { error: 'Das aktuelle Passwort stimmt nicht.' };
    if (typeof next !== 'string' || next.length < 8 || next.length > 128) return { error: 'Das neue Passwort muss 8–128 Zeichen lang sein.' };
    if (next === current) return { error: 'Das neue Passwort ist dasselbe wie das alte.' };
    const { salt, hash } = hashPassword(next);
    user.salt = salt;
    user.passHash = hash;
    const own = socket.handshake.auth?.token;
    for (const [token, session] of Object.entries(db.sessions)) {
      if (session.userId === userId && token !== own) delete db.sessions[token];
    }
    save();
    io.in(`user:${userId}`).fetchSockets().then((sockets) => {
      for (const s of sockets) {
        if (s.handshake.auth?.token === own) continue;
        s.emit('account:ended', { message: 'Dein Passwort wurde geändert. Melde dich mit dem neuen Passwort an.' });
        s.disconnect(true);
      }
    });
    audit(userId, 'passwordChange', `@${user.username}`);
    return {};
  });

  // Adding or changing the e-mail address needs the current password. Accounts from before
  // V0.11.0 may stay without one; once set it is asked for at every login and can't be removed.
  on('account:email', ({ current, email }) => {
    if (authRateLimited(socket.handshake.address)) return { error: 'Zu viele Versuche. Warte kurz.' };
    const user = me();
    if (typeof current !== 'string' || !verifyPassword(current, user)) return { error: 'Das aktuelle Passwort stimmt nicht.' };
    const next = normEmail(email);
    if (!validEmail(next)) return { error: 'Bitte gib eine gültige E-Mail-Adresse ein.' };
    if (next === user.email) return { email: next };
    const taken = findUserByEmail(next);
    if (taken && taken.id !== userId) return { error: 'Diese E-Mail-Adresse wird schon verwendet.' };
    const had = Boolean(user.email);
    user.email = next;
    save();
    audit(userId, had ? 'emailChange' : 'emailAdd', `@${user.username}`);
    return { email: next };
  });

  on('profile:update', ({ displayName, status, color, bio, accessory, avatar, banner }) => {
    const user = me();
    const images = { avatar, banner };
    for (const [field, value] of Object.entries(images)) {
      if (value === undefined || value === '' || value === user[field]) continue;
      const pending = typeof value === 'string' && pendingFiles.get(value);
      if (!pending || pending.uploaderId !== userId) return { error: 'Das Bild ist abgelaufen. Lade es nochmal hoch.' };
      if (!pending.attachment.image) return { error: 'Als Profilbild und Banner gehen nur Bilder (PNG, JPG, GIF, WebP).' };
    }
    if (avatar && avatar === banner) return { error: 'Profilbild und Banner brauchen jeweils ein eigenes Bild.' };
    if (displayName !== undefined) {
      const name = str(displayName, 32);
      if (name.length < 1) return { error: 'Anzeigename darf nicht leer sein.' };
      user.displayName = name;
    }
    if (status !== undefined) {
      if (!['online', 'idle', 'dnd', 'invisible'].includes(status)) return { error: 'Ungültiger Status.' };
      user.status = status;
    }
    if (color !== undefined) {
      if (!/^#[0-9a-fA-F]{6}$/.test(color)) return { error: 'Ungültige Farbe.' };
      user.color = color;
    }
    if (bio !== undefined) user.bio = str(bio, 190);
    if (accessory !== undefined) {
      const acc = accessoryOf(accessory, user);
      if (acc === undefined) return { error: 'Dieses Accessoire kannst du nicht tragen.' };
      user.accessory = acc;
    }
    for (const [field, value] of Object.entries(images)) {
      if (value === undefined || value === user[field]) continue;
      const old = user[field];
      if (value) {
        pendingFiles.delete(value);
        user[field] = value;
      } else delete user[field];
      if (old) fileStore.remove(old).catch((err) => console.error('[nexora] Altes Profilbild konnte nicht gelöscht werden:', err.message));
    }
    save();
    broadcastToVisible(userId, 'user:update', publicUser(user));
    emitPresence(user);
    return { user: publicUser(user) };
  });

  on('voice:join', ({ channelId, muted, deafened }) => {
    const access = channelAccess(userId, channelId);
    // A call in a DM uses the DM itself as its voice room.
    const call = access?.type === 'dm';
    if (call) {
      const partner = db.users[dmPartnerId(access.dm, userId)];
      if (!dmVisible(access.dm, userId) || !partner || partner.bot || partner.id === userId) return { error: 'Anruf nicht möglich.' };
    } else if (!access || !isVoice(channelId)) return { error: 'Sprachkanal nicht gefunden.' };
    if (socket.data.voice === channelId) return { error: 'Du bist schon in diesem Sprachkanal.' };
    const room = voice.get(channelId) || new Map();
    if (room.size >= VOICE_LIMIT && !room.has(userId)) return { error: `Der Sprachkanal ist voll (max. ${VOICE_LIMIT}).` };

    voiceLeave(socket);
    // One voice connection per user: a session on another device is disconnected.
    for (const r of [...voice.values()]) {
      const existing = r.get(userId);
      if (existing && existing.socketId !== socket.id) voiceKick(existing.socketId, 'elsewhere');
    }

    const peers = [...room.entries()].map(([uid, v]) => ({ socketId: v.socketId, userId: uid }));
    room.set(userId, { socketId: socket.id, muted: Boolean(muted), deafened: Boolean(deafened) });
    voice.set(channelId, room);
    socket.data.voice = channelId;
    socket.join(`voice:${channelId}`);
    emitVoiceState(channelId);
    // Nobody else on the line yet: let the other person's devices ring.
    if (call && !peers.length) {
      io.to(`user:${dmPartnerId(access.dm, userId)}`).emit('call:incoming', { dmId: channelId, from: userId });
    }
    return { peers, iceServers: ICE_SERVERS };
  });

  on('call:decline', ({ dmId }) => {
    const access = channelAccess(userId, dmId);
    if (access?.type !== 'dm') return { error: 'Anruf nicht gefunden.' };
    for (const uid of access.dm.members) io.to(`user:${uid}`).emit('call:declined', { dmId, by: userId });
    return {};
  });

  on('voice:leave', () => {
    voiceLeave(socket);
    return {};
  });

  on('voice:signal', ({ to, data }) => {
    const target = typeof to === 'string' && io.sockets.sockets.get(to);
    if (!socket.data.voice || !target || target.data.voice !== socket.data.voice) return { error: 'Peer nicht gefunden.' };
    if (!data || typeof data !== 'object') return { error: 'Ungültig.' };
    target.emit('voice:signal', { from: socket.id, userId, data });
    return {};
  });

  on('voice:update', ({ muted, deafened }) => {
    const entry = socket.data.voice && voice.get(socket.data.voice)?.get(userId);
    if (!entry || entry.socketId !== socket.id) return { error: 'Nicht im Sprachkanal.' };
    entry.muted = Boolean(muted);
    entry.deafened = Boolean(deafened);
    emitVoiceState(socket.data.voice);
    return {};
  });

  // ----- Pins, threads & search (V0.9.0) -----

  // In hubs pinning needs "Nachrichten verwalten"; in a DM both people may pin.
  on('message:pin', ({ channelId, messageId, pinned }) => {
    const { access, message } = findMessage(channelId, messageId);
    if (!message || message.threadId) return { error: 'Nachricht nicht gefunden.' };
    if (access.type === 'hub' && !can(access.hub, userId, 'manageMessages')) return { error: 'Dafür brauchst du das Recht „Nachrichten verwalten“.' };
    if (pinned) {
      if (message.pinned) return {};
      const count = (db.messages[channelId] || []).filter((m) => m.pinned).length;
      if (count >= MAX_PINS) return { error: `Maximal ${MAX_PINS} angepinnte Nachrichten pro Kanal.` };
      message.pinned = { by: userId, at: Date.now() };
    } else delete message.pinned;
    save();
    emitToChannel(access, 'message:update', message);
    return {};
  });

  on('pins:list', ({ channelId }) => {
    if (!channelAccess(userId, channelId) || isVoice(channelId)) return { error: 'Kein Zugriff.' };
    const pinned = (db.messages[channelId] || []).filter((m) => m.pinned).sort((a, b) => b.pinned.at - a.pinned.at);
    return { messages: messagesFor(pinned, userId) };
  });

  on('thread:fetch', ({ channelId, rootId }) => {
    if (!channelAccess(userId, channelId) || isVoice(channelId)) return { error: 'Kein Zugriff.' };
    const list = db.messages[channelId] || [];
    const root = list.find((m) => m.id === rootId && !m.threadId);
    if (!root) return { error: 'Der Thread existiert nicht mehr.' };
    const replies = list.filter((m) => m.threadId === root.id).slice(-MAX_THREAD_FETCH);
    return { root: messagesFor([root], userId)[0] || null, messages: messagesFor(replies, userId) };
  });

  // Search in a hub (all its text channels) or a DM. Filters: von:@name, in:#kanal,
  // hat:bild|datei|link|umfrage, angepinnt – also in English (from:, has:, pinned).
  on('messages:search', ({ scopeId, query }) => {
    const raw = str(query, 200);
    const filters = { from: null, in: null, has: null, pinned: false };
    const words = [];
    for (const word of raw.split(/\s+/).filter(Boolean)) {
      const m = /^(von|from|in|hat|has):(.+)$/i.exec(word);
      if (m) {
        const key = { von: 'from', from: 'from', in: 'in', hat: 'has', has: 'has' }[m[1].toLowerCase()];
        filters[key] = m[2].replace(/^[@#]/, '').toLowerCase();
      } else if (/^(angepinnt|pinned)$/i.test(word)) filters.pinned = true;
      else words.push(word.toLowerCase());
    }
    const text = words.join(' ');
    if (!text && !filters.from && !filters.has && !filters.pinned && !filters.in) return { results: [], total: 0 };
    let channels;
    const hub = own(db.hubs, scopeId);
    if (hub) {
      if (!hub.members.includes(userId)) return { error: 'Kein Zugriff.' };
      channels = hub.channels.filter((c) => c.kind !== 'voice' && (!filters.in || c.name.toLowerCase() === filters.in));
    } else {
      const dm = own(db.dms, scopeId);
      if (!dm || !dmVisible(dm, userId)) return { error: 'Kein Zugriff.' };
      channels = [{ id: dm.id, name: '' }];
    }
    const author = filters.from && Object.values(db.users).find((u) => u.username.toLowerCase() === filters.from);
    if (filters.from && !author) return { results: [], total: 0 };
    const HAS = {
      bild: (m) => m.attachments?.some((a) => a.image), image: (m) => m.attachments?.some((a) => a.image),
      datei: (m) => m.attachments?.some((a) => !a.image), file: (m) => m.attachments?.some((a) => !a.image),
      link: (m) => /https?:\/\//.test(m.content || ''),
      umfrage: (m) => Boolean(m.poll), poll: (m) => Boolean(m.poll),
    };
    if (filters.has && !HAS[filters.has]) return { error: 'Unbekannter Filter: hat:bild, hat:datei, hat:link oder hat:umfrage.' };
    const found = [];
    for (const c of channels) {
      for (const m of messagesFor(db.messages[c.id] || [], userId)) {
        if (author && m.authorId !== author.id) continue;
        if (filters.pinned && !m.pinned) continue;
        if (filters.has && !HAS[filters.has](m)) continue;
        if (text) {
          const hay = [m.content, m.poll?.question, ...(m.poll?.options || []).map((o) => o.text), ...(m.attachments || []).map((a) => a.name)].join('\n').toLowerCase();
          if (!hay.includes(text)) continue;
        }
        found.push(m);
      }
    }
    found.sort((a, b) => b.createdAt - a.createdAt);
    return { results: found.slice(0, SEARCH_RESULTS), total: found.length };
  });

  // ----- Friends (V0.9.0) -----

  on('friend:request', ({ username, userId: targetId }) => {
    const target = targetId ? own(db.users, targetId) : findUserByName(str(username, 32).replace(/^@/, ''));
    return requestFriend(me(), target);
  });

  on('friend:accept', ({ userId: otherId }) => acceptFriend(me(), own(db.users, otherId)));

  // Declines a request, takes one back or ends a friendship.
  on('friend:remove', ({ userId: otherId }) => {
    const other = own(db.users, otherId);
    if (!other) return { error: 'Benutzer nicht gefunden.' };
    unlinkFriends(me(), other);
    save();
    emitFriends(userId, other.id);
    return {};
  });

  // ----- Roles & hub moderation (V0.9.0) -----

  const hubOf = (hubId) => {
    const hub = own(db.hubs, hubId);
    return hub && hub.members.includes(userId) ? hub : null;
  };

  function cleanRole(input, hub, existing) {
    const name = str(input?.name, 32);
    if (!name) return { error: 'Die Rolle braucht einen Namen.' };
    if (hubRoles(hub).some((r) => r.name.toLowerCase() === name.toLowerCase() && r.id !== existing?.id)) return { error: `Die Rolle „${name}“ gibt es schon.` };
    const color = input?.color ? String(input.color) : '';
    if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) return { error: 'Ungültige Farbe.' };
    const perms = [...new Set(Array.isArray(input?.perms) ? input.perms : [])].filter((p) => PERMS.includes(p));
    // Nobody hands out rights they don't have themselves.
    const missing = perms.find((p) => !can(hub, userId, p) && !existing?.perms.includes(p));
    if (missing) return { error: `Das Recht „${PERM_LABEL[missing]}“ hast du selbst nicht.` };
    return { role: { id: existing?.id || id(), name, color: color || '', perms, hoist: Boolean(input?.hoist) } };
  }

  on('role:save', ({ hubId, role }) => {
    const hub = hubOf(hubId);
    if (!hub || !can(hub, userId, 'manageRoles')) return { error: 'Dafür brauchst du das Recht „Rollen verwalten“.' };
    hub.roles = hubRoles(hub);
    const index = role?.id ? hub.roles.findIndex((r) => r.id === role.id) : -1;
    if (role?.id && index < 0) return { error: 'Rolle nicht gefunden.' };
    if (index >= 0 && index <= hubRank(hub, userId)) return { error: 'Du kannst nur Rollen unter deiner höchsten Rolle bearbeiten.' };
    if (index < 0 && hub.roles.length >= MAX_ROLES) return { error: `Maximal ${MAX_ROLES} Rollen pro Hub.` };
    const res = cleanRole(role, hub, index >= 0 ? hub.roles[index] : null);
    if (res.error) return res;
    if (index >= 0) hub.roles[index] = res.role;
    else hub.roles.push(res.role);
    save();
    emitHub(hub);
    return { role: res.role };
  });

  on('role:delete', ({ hubId, roleId }) => {
    const hub = hubOf(hubId);
    if (!hub || !can(hub, userId, 'manageRoles')) return { error: 'Dafür brauchst du das Recht „Rollen verwalten“.' };
    const index = hubRoles(hub).findIndex((r) => r.id === roleId);
    if (index < 0) return { error: 'Rolle nicht gefunden.' };
    if (index <= hubRank(hub, userId)) return { error: 'Du kannst nur Rollen unter deiner höchsten Rolle löschen.' };
    hub.roles.splice(index, 1);
    for (const [member, ids] of Object.entries(hub.memberRoles || {})) {
      const left = ids.filter((r) => r !== roleId);
      if (left.length) hub.memberRoles[member] = left;
      else delete hub.memberRoles[member];
    }
    save();
    emitHub(hub);
    return {};
  });

  // Moves a role one place up (-1) or down (+1); both places must be below one's own.
  on('role:move', ({ hubId, roleId, dir }) => {
    const hub = hubOf(hubId);
    if (!hub || !can(hub, userId, 'manageRoles')) return { error: 'Dafür brauchst du das Recht „Rollen verwalten“.' };
    const roles = hubRoles(hub);
    const index = roles.findIndex((r) => r.id === roleId);
    const to = index + (dir < 0 ? -1 : 1);
    if (index < 0 || to < 0 || to >= roles.length) return {};
    if (Math.min(index, to) <= hubRank(hub, userId)) return { error: 'Du kannst Rollen nicht über deine eigene schieben.' };
    [roles[index], roles[to]] = [roles[to], roles[index]];
    for (const [member, ids] of Object.entries(hub.memberRoles || {})) hub.memberRoles[member] = roles.filter((r) => ids.includes(r.id)).map((r) => r.id);
    save();
    emitHub(hub);
    return {};
  });

  on('role:assign', ({ hubId, userId: targetId, roleId, on: give }) => {
    const hub = hubOf(hubId);
    if (!hub || !can(hub, userId, 'manageRoles')) return { error: 'Dafür brauchst du das Recht „Rollen verwalten“.' };
    const role = hubRoles(hub).find((r) => r.id === roleId);
    return setMemberRole(hub, userId, own(db.users, targetId), role, Boolean(give));
  });

  on('hub:kick', ({ hubId, userId: targetId }) => {
    const hub = hubOf(hubId);
    if (!hub || !can(hub, userId, 'kick')) return { error: 'Dafür brauchst du das Recht „Mitglieder rauswerfen“.' };
    const { target, error } = hubTarget(hub, userId, own(db.users, targetId));
    if (error) return { error };
    removeFromHub(hub, target.id);
    return {};
  });

  on('hub:ban', ({ hubId, userId: targetId, reason }) => {
    const hub = hubOf(hubId);
    if (!hub || !can(hub, userId, 'ban')) return { error: 'Dafür brauchst du das Recht „Mitglieder sperren“.' };
    const { target, error } = hubTarget(hub, userId, own(db.users, targetId), { member: false });
    if (error) return { error };
    hubBan(hub, target, userId, reason);
    return {};
  });

  on('hub:unban', ({ hubId, userId: targetId }) => {
    const hub = hubOf(hubId);
    if (!hub || !can(hub, userId, 'ban')) return { error: 'Dafür brauchst du das Recht „Mitglieder sperren“.' };
    if (!hub.bans?.[targetId]) return { error: 'Diese Person ist hier nicht gesperrt.' };
    delete hub.bans[targetId];
    save();
    return {};
  });

  on('hub:bans', ({ hubId }) => {
    const hub = hubOf(hubId);
    if (!hub || !can(hub, userId, 'ban')) return { error: 'Dafür brauchst du das Recht „Mitglieder sperren“.' };
    return {
      bans: Object.entries(hub.bans || {})
        .filter(([uid]) => db.users[uid])
        .map(([uid, b]) => ({ user: publicUser(db.users[uid]), reason: b.reason, at: b.at, by: b.by && db.users[b.by] ? db.users[b.by].username : null })),
    };
  });

  on('hub:timeout', ({ hubId, userId: targetId, minutes }) => {
    const hub = hubOf(hubId);
    if (!hub || !can(hub, userId, 'kick')) return { error: 'Dafür brauchst du das Recht „Mitglieder rauswerfen“.' };
    const { target, error } = hubTarget(hub, userId, own(db.users, targetId));
    if (error) return { error };
    const value = Number(minutes);
    if (!Number.isInteger(value) || value < 0 || value > MAX_MUTE) return { error: 'Ungültige Dauer.' };
    hubTimeout(hub, target, value);
    return {};
  });

  // ----- Bots -----

  const ownBot = (botId) => {
    const bot = own(db.bots, botId);
    return bot && bot.ownerId === userId ? bot : null;
  };

  on('bot:list', () => ({
    bots: Object.values(db.bots).filter((b) => b.ownerId === userId).map(botView),
  }));

  on('bot:create', ({ username, displayName, lang }) => {
    if (Object.values(db.bots).filter((b) => b.ownerId === userId).length >= limit(userId, MAX_BOTS_PER_USER)) {
      return { error: `Du kannst maximal ${limit(userId, MAX_BOTS_PER_USER)} Bots haben.` };
    }
    const name = str(username, 32);
    if (!USERNAME_RE.test(name)) return { error: 'Bot-Name: 3–20 Zeichen, nur Buchstaben, Zahlen, _ und .' };
    if (/nexora/i.test(name) && !isOfficial(me())) return { error: 'Namen mit „Nexora“ sind für offizielle Accounts reserviert.' };
    if (findUserByName(name)) return { error: 'Der Name ist schon vergeben.' };
    const user = {
      id: id(),
      username: name,
      displayName: str(displayName, 32) || name,
      color: pick(ACCENTS),
      status: 'online',
      bio: '',
      createdAt: Date.now(),
      bot: true,
    };
    db.users[user.id] = user;
    db.bots[user.id] = {
      id: user.id,
      ownerId: userId,
      public: false,
      disabled: false,
      // A first command, so the bot answers something right away.
      commands: [lang === 'en'
        ? { id: id(), name: 'hello', description: 'Says hello', options: [], type: 'text', response: 'Hey {user}! 👋', script: '', ephemeral: false }
        : { id: id(), name: 'hallo', description: 'Sagt hallo', options: [], type: 'text', response: 'Hey {user}! 👋', script: '', ephemeral: false }],
      store: {},
      createdAt: Date.now(),
    };
    save();
    return { bot: botView(db.bots[user.id]) };
  });

  on('bot:update', ({ botId, displayName, bio, color, accessory, public: isPublic, clearStore }) => {
    const bot = ownBot(botId);
    if (!bot) return { error: 'Bot nicht gefunden.' };
    const user = db.users[bot.id];
    if (displayName !== undefined) {
      const name = str(displayName, 32);
      if (!name) return { error: 'Anzeigename darf nicht leer sein.' };
      user.displayName = name;
    }
    if (bio !== undefined) user.bio = str(bio, 190);
    if (color !== undefined) {
      if (!/^#[0-9a-fA-F]{6}$/.test(color)) return { error: 'Ungültige Farbe.' };
      user.color = color;
    }
    if (accessory !== undefined) {
      const acc = accessoryOf(accessory, user);
      if (acc === undefined) return { error: 'Dieses Accessoire kann dein Bot nicht tragen.' };
      user.accessory = acc;
    }
    if (isPublic !== undefined) bot.public = Boolean(isPublic);
    if (clearStore) bot.store = {};
    save();
    broadcastBot(bot);
    return { bot: botView(bot) };
  });

  on('bot:delete', ({ botId }) => {
    const bot = ownBot(botId);
    if (!bot) return { error: 'Bot nicht gefunden.' };
    deleteBot(bot);
    return {};
  });

  on('bot:command:save', ({ botId, command }) => {
    const bot = ownBot(botId);
    if (!bot) return { error: 'Bot nicht gefunden.' };
    const res = cleanCommand(command, bot);
    if (res.error) return res;
    const idx = bot.commands.findIndex((c) => c.id === res.command.id);
    if (idx >= 0) bot.commands[idx] = res.command;
    else if (bot.commands.length >= MAX_COMMANDS) return { error: `Maximal ${MAX_COMMANDS} Befehle pro Bot.` };
    else bot.commands.push(res.command);
    save();
    broadcastBot(bot);
    return { bot: botView(bot), command: res.command };
  });

  on('bot:command:delete', ({ botId, commandId }) => {
    const bot = ownBot(botId);
    if (!bot) return { error: 'Bot nicht gefunden.' };
    bot.commands = bot.commands.filter((c) => c.id !== commandId);
    save();
    broadcastBot(bot);
    return { bot: botView(bot) };
  });

  // Runs an (unsaved) command without posting anything and without changing the bot's store.
  on('bot:test', ({ botId, command, text }) => {
    const bot = ownBot(botId);
    if (!bot) return { error: 'Bot nicht gefunden.' };
    const res = cleanCommand(command, bot, { checkDuplicate: false });
    if (res.error) return res;
    if (rateLimited()) return { error: 'Langsam! Warte kurz.' };
    const input = str(text, MAX_MESSAGE);
    const { args, options, missing } = parseArgs(res.command, input);
    if (missing) return { replies: [], logs: [], scriptError: `Pflicht-Option „${missing.name}“ fehlt.` };
    const u = me();
    const botUser = db.users[bot.id];
    const ctx = {
      user: { id: u.id, username: u.username, displayName: u.displayName, mention: '@' + u.username },
      channel: { id: 'test', name: 'testkanal' },
      hub: { id: 'test', name: 'Testlauf', memberCount: 1 },
      bot: { id: bot.id, username: botUser.username, displayName: botUser.displayName },
      command: res.command.name,
      text: input,
      args,
      options,
    };
    // Not "error": that would mark the whole request as failed and drop the logs.
    const { replies, logs, error } = executeCommand(bot, res.command, ctx, { dryRun: true });
    return { replies, logs, scriptError: error };
  });

  on('bot:hub:add', ({ hubId, bot: wanted }) => {
    const hub = own(db.hubs, hubId);
    if (!hub || !can(hub, userId, 'manageHub')) return { error: 'Nur wer den Hub verwaltet, kann Bots hinzufügen.' };
    const key = str(wanted, 32).replace(/^@/, '');
    const bot = own(db.bots, key) || own(db.bots, findUserByName(key)?.id);
    if (!bot || (bot.ownerId !== userId && !bot.public)) return { error: 'Bot nicht gefunden (oder er ist nicht öffentlich).' };
    if (bot.disabled) return { error: 'Dieser Bot wurde gesperrt.' };
    if (hub.members.includes(bot.id)) return { error: 'Der Bot ist schon in diesem Hub.' };
    if (hub.members.filter((m) => db.bots[m]).length >= MAX_BOTS_PER_HUB) return { error: `Maximal ${MAX_BOTS_PER_HUB} Bots pro Hub.` };
    hub.members.push(bot.id);
    save();
    const botUser = db.users[bot.id];
    io.to(`hub:${hub.id}`).emit('user:update', publicUser(botUser));
    io.to(`hub:${hub.id}`).emit('presence', { userId: bot.id, status: presenceOf(botUser) });
    io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));
    return { bot: publicUser(botUser) };
  });

  on('bot:hub:remove', ({ hubId, botId }) => {
    const hub = own(db.hubs, hubId);
    const bot = own(db.bots, botId);
    if (!hub || !bot || !hub.members.includes(bot.id)) return { error: 'Bot nicht gefunden.' };
    if (!can(hub, userId, 'manageHub') && bot.ownerId !== userId) return { error: 'Nicht erlaubt.' };
    hub.members = hub.members.filter((m) => m !== bot.id);
    save();
    io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));
    return {};
  });

  // Built-in command of the Nexora Helper, for @nexora only. Commands that can't be undone
  // easily wait for /ja; the confirmed run (result.access/channelId) posts where it was typed.
  function runHelper(access, channelId, command, text) {
    if (helperLimited(userId)) return { error: `Langsam! Höchstens ${HELPER_RATE} Helper-Befehle pro Minute.` };
    const input = typeof text === 'string' ? text.trim().slice(0, MAX_MESSAGE) : '';
    const { options, missing } = parseArgs(command, input);
    const reply = (ephemeral) => ({ botId: HELPER_ID, command: command.name, ephemeral });
    if (missing) return reply([`Es fehlt „${missing.name}“. So geht's: \`${commandUsage(command)}\``]);
    if (command.confirm?.(options, { access, invoker: me() })) {
      helperPending.set(userId, { name: command.name, options, channelId, origin, expires: Date.now() + CONFIRM_MS });
      return reply([`⚠️ **Bestätigung nötig:** \`/${command.name}${input ? ` ${input}` : ''}\` lässt sich nicht einfach rückgängig machen. Tippe \`/ja\` innerhalb von ${CONFIRM_MS / 1000} Sekunden oder \`/abbrechen\`.`]);
    }
    const result = command.run({ invoker: me(), access, channelId, options, origin });
    const target = result.access || access;
    const targetChannel = result.channelId || channelId;
    const interaction = { userId, command: result.ran || command.name };
    (result.public || []).forEach((content, i) => postMessage(target, targetChannel, HELPER_ID, { content, interaction: i ? null : interaction }));
    // Messages written as @nexora (e.g. a poll from /umfrage).
    (result.own || []).forEach((fields) => postMessage(target, targetChannel, userId, fields));
    return reply(result.ephemeral || []);
  }

  on('command:run', ({ channelId, botId, name, text }) => {
    const access = channelAccess(userId, channelId);
    if (!access || isVoice(channelId)) return { error: 'Befehle funktionieren nur in Textkanälen.' };
    const commandName = str(name, 33).toLowerCase().replace(/^\//, '');
    const inHub = access.type === 'hub' ? access.hub.members.map((m) => db.bots[m]).filter((b) => b && !b.disabled) : [];
    const has = (b) => b.commands.some((c) => c.name === commandName);
    const bot = inHub.find((b) => b.id === botId && has(b)) || inHub.find(has);
    const helperCommand = HELPER_COMMANDS.find((c) => c.name === commandName);
    if (helperCommand && isOwner(me()) && (botId === HELPER_ID || !bot)) return runHelper(access, channelId, helperCommand, text);
    // Nobody else sees the helper's commands; asking for it directly means a modified client.
    if (botId === HELPER_ID) {
      noteHelperDenied(me(), commandName);
      return { error: 'Der Nexora Helper gehört nur @nexora.' };
    }
    if (access.type !== 'hub') return { error: 'Befehle von Bots funktionieren nur in Hubs.' };
    const { hub } = access;
    if (!bot) return { error: `Unbekannter Befehl /${commandName}.` };
    const muted = muteError(me());
    if (muted) return { error: muted };
    if (rateLimited()) return { error: 'Langsam! Du sendest zu schnell.' };

    const command = bot.commands.find((c) => c.name === commandName);
    const input = typeof text === 'string' ? text.trim().slice(0, MAX_MESSAGE) : '';
    const { args, options, missing } = parseArgs(command, input);
    const botUser = db.users[bot.id];
    if (missing) return { botId: bot.id, ephemeral: [`Es fehlt „${missing.name}“. So geht's: \`${commandUsage(command)}\``] };
    const u = me();
    const ctx = {
      user: { id: u.id, username: u.username, displayName: u.displayName, mention: '@' + u.username },
      channel: { id: channelId, name: channelById(channelId).name },
      hub: { id: hub.id, name: hub.name, memberCount: hub.members.filter((m) => !isBotMember(m)).length },
      bot: { id: bot.id, username: botUser.username, displayName: botUser.displayName },
      command: command.name,
      text: input,
      args,
      options,
    };
    const { replies, error } = executeCommand(bot, command, ctx);
    const interaction = { userId, command: command.name };
    const ephemeral = [];
    let first = true;
    for (const r of replies) {
      if (r.ephemeral) ephemeral.push(r.text);
      else {
        postMessage(access, channelId, bot.id, { content: r.text, interaction: first ? interaction : null });
        first = false;
      }
    }
    if (error) ephemeral.push(`⚠️ Fehler im Befehl /${command.name}: ${error}`);
    else if (!replies.length) ephemeral.push(`/${command.name} hat nichts geantwortet.`);
    return { botId: bot.id, command: command.name, ephemeral };
  });

  // ----- Admin panel (official Nexora accounts only) -----

  const onAdmin = (event, handler) => on(event, (payload) => (isOfficial(me()) ? handler(payload) : { error: 'Nur für offizielle Nexora-Accounts.' }));

  onAdmin('admin:overview', () => ({
    version: VERSION,
    storage: MONGODB_URI ? 'MongoDB' : 'Datei (db.json)',
    startedAt: STARTED_AT,
    memory: process.memoryUsage().rss,
    dataSize: Buffer.byteLength(JSON.stringify(db)),
    counts: platformCounts(),
    announcement: db.announcement,
  }));

  onAdmin('admin:users', ({ query }) => {
    const q = str(query, 32).toLowerCase();
    const counts = new Map();
    for (const list of Object.values(db.messages)) for (const m of list) counts.set(m.authorId, (counts.get(m.authorId) || 0) + 1);
    const sessions = new Map();
    for (const s of Object.values(db.sessions)) sessions.set(s.userId, (sessions.get(s.userId) || 0) + 1);
    const hubs = Object.values(db.hubs);
    const users = Object.values(db.users)
      .filter((u) => !u.bot && !hiddenFrom(u, userId) && (!q || u.username.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q)))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 100)
      .map((u) => ({
        ...publicUser(u),
        online: Boolean(online.get(u.id)),
        banned: u.banned || null,
        hubs: hubs.filter((h) => h.members.includes(u.id)).length,
        messages: counts.get(u.id) || 0,
        sessions: sessions.get(u.id) || 0,
        bots: Object.values(db.bots).filter((b) => b.ownerId === u.id).length,
      }));
    return { users, total: Object.values(db.users).filter((u) => !u.bot && !hiddenFrom(u, userId)).length };
  });

  onAdmin('admin:ban', ({ userId: targetId, reason }) => {
    const { target, error } = moderatable(own(db.users, targetId));
    if (error) return { error };
    banUser(target, reason, userId);
    audit(userId, 'ban', `@${target.username}${target.banned.reason ? ` – ${target.banned.reason}` : ''}`);
    return {};
  });

  onAdmin('admin:unban', ({ userId: targetId }) => {
    const { target, error } = moderatable(own(db.users, targetId));
    if (error) return { error };
    if (!isOwner(me())) return { error: 'Nur der Nexora-Owner kann Sperren aufheben.' };
    unbanUser(target);
    audit(userId, 'unban', `@${target.username}`);
    return {};
  });

  onAdmin('admin:logout', ({ userId: targetId }) => {
    const { target, error } = moderatable(own(db.users, targetId));
    if (error) return { error };
    endSessions(target.id, 'Du wurdest von einem Admin abgemeldet. Bitte melde dich neu an.');
    audit(userId, 'logout', `@${target.username}`);
    return {};
  });

  onAdmin('admin:resetPassword', ({ userId: targetId }) => {
    const { target, error } = moderatable(own(db.users, targetId));
    if (error) return { error };
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    const password = Array.from(crypto.randomBytes(10), (b) => chars[b % chars.length]).join('');
    const { salt, hash } = hashPassword(password);
    target.salt = salt;
    target.passHash = hash;
    endSessions(target.id, 'Dein Passwort wurde von einem Admin zurückgesetzt. Melde dich mit dem neuen Passwort an.');
    audit(userId, 'resetPassword', `@${target.username}`);
    return { password };
  });

  onAdmin('admin:hubs', () => {
    const hubs = Object.values(db.hubs)
      .map((h) => ({
        id: h.id,
        name: h.name,
        icon: h.icon,
        color: h.color,
        isLounge: Boolean(h.isLounge),
        inviteCode: h.inviteCode,
        owner: h.ownerId && db.users[h.ownerId] ? publicUser(db.users[h.ownerId]) : null,
        members: h.members.filter((m) => !isBotMember(m)).length,
        bots: h.members.filter(isBotMember).length,
        channels: h.channels.length,
        messages: h.channels.reduce((n, c) => n + (db.messages[c.id]?.length || 0), 0),
        createdAt: h.createdAt,
      }))
      .sort((a, b) => b.members - a.members);
    return { hubs };
  });

  onAdmin('admin:deleteHub', ({ hubId }) => {
    const hub = own(db.hubs, hubId);
    if (!hub) return { error: 'Hub nicht gefunden.' };
    if (hub.isLounge) return { error: 'Die Nexora Lounge kann nicht gelöscht werden.' };
    deleteHub(hub);
    audit(userId, 'deleteHub', hub.name);
    return {};
  });

  onAdmin('admin:bots', () => {
    const list = Object.values(db.bots)
      .map((b) => ({
        ...publicUser(db.users[b.id]),
        public: Boolean(b.public),
        owner: db.users[b.ownerId] ? publicUser(db.users[b.ownerId]) : null,
        scripts: b.commands.filter((c) => c.type === 'script').length,
        hubs: botHubs(b.id).length,
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
    return { bots: list };
  });

  onAdmin('admin:botDisable', ({ botId, disabled }) => {
    const bot = own(db.bots, botId);
    if (!bot) return { error: 'Bot nicht gefunden.' };
    bot.disabled = Boolean(disabled);
    broadcastBot(bot);
    audit(userId, bot.disabled ? 'botDisable' : 'botEnable', `@${db.users[bot.id].username}`);
    return {};
  });

  onAdmin('admin:deleteBot', ({ botId }) => {
    const bot = own(db.bots, botId);
    if (!bot) return { error: 'Bot nicht gefunden.' };
    const name = db.users[bot.id].username;
    deleteBot(bot);
    audit(userId, 'deleteBot', `@${name}`);
    return {};
  });

  onAdmin('admin:announce', ({ text }) => {
    const announcement = setAnnouncement(text);
    audit(userId, announcement ? 'announce' : 'announceClear', announcement?.text || '');
    return { announcement };
  });

  // ----- Owner tools (@nexora only) -----

  const onOwner = (event, handler) => on(event, (payload) => (isOwner(me()) ? handler(payload) : { error: 'Nur für den Nexora-Owner.' }));

  // Everything the owner controls in one place: team, maintenance and the log.
  onOwner('owner:state', () => {
    const humans = Object.values(db.users).filter((u) => !u.bot);
    return {
      team: humans
        .filter((u) => isOfficial(u))
        .map((u) => ({ ...publicUser(u), fixed: OFFICIAL.has(u.username.toLowerCase()), online: Boolean(online.get(u.id)) })),
      maintenance: db.maintenance,
      retention: { ...retention(), ...messageStats(), dayOptions: RETENTION_DAYS, maxOptions: RETENTION_MAX },
      audit: (db.audit || []).slice(-150).reverse().map((e) => ({ ...e, user: e.by && db.users[e.by] ? publicUser(db.users[e.by]) : null })),
    };
  });

  // Makes someone official (team) or takes it away. Accounts from NEXORA_OFFICIAL stay.
  onOwner('owner:setOfficial', ({ username, official }) => setOfficialFor(findUserByName(str(username, 32).replace(/^@/, '')), official, userId));

  onOwner('owner:maintenance', ({ enabled, text }) => {
    setMaintenance(enabled, text, userId);
    return { maintenance: db.maintenance };
  });

  // How long messages are kept; cleans up right away with the new values.
  onOwner('owner:retention', ({ days, max }) => {
    if (!RETENTION_DAYS.includes(days) || !RETENTION_MAX.includes(max)) return { error: 'Ungültige Einstellung.' };
    db.retention = { days, max };
    save();
    const removed = pruneMessages();
    audit(userId, 'retention', `${days ? `${days} Tage` : 'für immer'} · max. ${max} pro Kanal${removed ? ` · ${removed} gelöscht` : ''}`);
    return { removed, retention: { ...retention(), ...messageStats() } };
  });

  // A message that pops up right now for everyone who is online.
  onOwner('owner:broadcast', ({ text }) => {
    const content = str(text, 300);
    if (!content) return { error: 'Schreib zuerst einen Text.' };
    io.emit('owner:broadcast', { text: content, from: publicUser(me()), at: Date.now() });
    audit(userId, 'broadcast', content);
    return { reached: online.size };
  });

  // Hands a hub to someone else (also to the owner). They join it if they are not a member yet.
  onOwner('owner:hubOwner', ({ hubId, username }) => {
    const hub = own(db.hubs, hubId);
    if (!hub) return { error: 'Hub nicht gefunden.' };
    if (hub.isLounge) return { error: 'Die Nexora Lounge gehört Nexora.' };
    const target = findUserByName(str(username, 32).replace(/^@/, ''));
    if (!target || target.bot) return { error: 'Benutzer nicht gefunden.' };
    if (target.banned) return { error: 'Gesperrte Accounts können keinen Hub besitzen.' };
    if (!hub.members.includes(target.id)) {
      hub.members.push(target.id);
      io.in(`user:${target.id}`).socketsJoin(`hub:${hub.id}`);
      io.to(`hub:${hub.id}`).emit('user:update', publicUser(target));
    }
    hub.ownerId = target.id;
    io.to(`hub:${hub.id}`).emit('hub:update', hubView(hub));
    audit(userId, 'hubOwner', `${hub.name} → @${target.username}`);
    return {};
  });

  // Halloween Edition: the ghost hunt counter belongs to the account. Ghosts appear at
  // most every 15 seconds, so faster catches are ignored.
  let lastGhost = 0;
  on('halloween:ghost', ({ golden }) => {
    const user = me();
    const now = Date.now();
    // After the Halloween-Finale nothing counts any more.
    if (halloweenOver()) return { ghosts: user.ghosts || 0, ghostsCaught: user.ghostsCaught || 0, over: true };
    if (now - lastGhost >= GHOST_COOLDOWN) {
      lastGhost = now;
      const value = golden ? 3 : 1;
      user.ghosts = (user.ghosts || 0) + value;
      user.ghostsCaught = (user.ghostsCaught || 0) + value;
      save();
    }
    return { ghosts: user.ghosts || 0, ghostsCaught: user.ghostsCaught || 0 };
  });

  // Counters from before V0.1.5.5 lived on the device; they are taken over once.
  on('halloween:sync', ({ count }) => {
    const user = me();
    if (!user.ghostsSynced) {
      user.ghostsSynced = true;
      const local = Number.isInteger(count) ? Math.min(Math.max(count, 0), MAX_SYNCED_GHOSTS) : 0;
      user.ghosts = Math.max(user.ghosts || 0, local);
      user.ghostsCaught = Math.max(user.ghostsCaught || 0, user.ghosts);
      save();
    }
    return { ghosts: user.ghosts || 0, ghostsCaught: user.ghostsCaught || 0 };
  });

  on('shop:leaderboard', () => ghostLeaderboard(userId));

  // Geister-Laden: the price is taken from the ghosts, the accessory stays forever and is put on.
  on('shop:buy', ({ item }) => {
    const user = me();
    if (user.bot || typeof item !== 'string' || !Object.hasOwn(SHOP, item)) return { error: 'Diese Dekoration gibt es im Laden nicht.' };
    if (owns(user, item)) return { error: 'Diese Dekoration gehört dir schon.' };
    const price = shopPrice(item);
    if ((user.ghosts || 0) < price) return { error: 'Dafür hast du nicht genug Geister.' };
    user.ghosts -= price;
    user.owned = [...(Array.isArray(user.owned) ? user.owned : []), item];
    user.accessory = item;
    save();
    broadcastToVisible(userId, 'user:update', publicUser(user));
    return { user: publicUser(user) };
  });

  // ----- Winter Edition 2026 -----
  // Snowflakes drift by every 20–60 seconds; faster catches are ignored, like the ghosts.
  let lastFlake = 0;
  const snowState = (user) => ({ snowflakes: user.snowflakes || 0, snowCaught: user.snowCaught || 0 });
  on('winter:flake', ({ star }) => {
    const user = me();
    if (user.bot || winterOver() || season() !== 'winter') return { ...snowState(user), over: winterOver() };
    const now = Date.now();
    if (now - lastFlake >= SNOW_COOLDOWN) {
      lastFlake = now;
      const value = star ? 3 : 1;
      user.snowflakes = (user.snowflakes || 0) + value;
      user.snowCaught = (user.snowCaught || 0) + value;
      save();
    }
    return snowState(user);
  });

  on('winter:leaderboard', () => snowLeaderboard(userId));

  // Winter-Laden: like the Geister-Laden, paid with snowflakes.
  on('winter:buy', ({ item }) => {
    const user = me();
    if (user.bot || typeof item !== 'string' || !Object.hasOwn(WINTER_SHOP, item)) return { error: 'Dieses Accessoire gibt es im Winter-Laden nicht.' };
    if (owns(user, item)) return { error: 'Dieses Accessoire gehört dir schon.' };
    const price = winterPrice(item);
    if ((user.snowflakes || 0) < price) return { error: 'Dafür hast du nicht genug Schneeflocken.' };
    user.snowflakes = (user.snowflakes || 0) - price;
    user.owned = [...(Array.isArray(user.owned) ? user.owned : []), item];
    user.accessory = item;
    save();
    broadcastToVisible(userId, 'user:update', publicUser(user));
    return { user: publicUser(user) };
  });

  // Adventskalender: one door a day from December 1st; missed ones can be opened later.
  on('advent:open', ({ day }) => {
    const user = me();
    if (user.bot) return { error: 'Bots haben keinen Adventskalender.' };
    if (!Number.isInteger(day) || day < 1 || day > 24) return { error: 'Dieses Türchen gibt es nicht.' };
    if (winterOver()) return { error: 'Der Adventskalender ist vorbei.' };
    if (day > adventToday()) return { error: 'Dieses Türchen ist noch zu – nicht schummeln! 🎄' };
    const opened = adventOpened(user);
    if (opened.includes(day)) return { error: 'Dieses Türchen hast du schon geöffnet.' };
    const reward = ADVENT[day];
    user.advent = [...opened, day];
    user.snowflakes = (user.snowflakes || 0) + reward.flakes;
    if (reward.item && !owns(user, reward.item)) user.owned = [...(Array.isArray(user.owned) ? user.owned : []), reward.item];
    save();
    broadcastToVisible(userId, 'user:update', publicUser(user));
    return { day, flakes: reward.flakes, item: reward.item || null, user: publicUser(user), advent: adventView(user) };
  });

  on('advent:state', () => adventView(me()));

  socket.on('disconnect', () => {
    voiceLeave(socket);
    const count = (online.get(userId) || 1) - 1;
    if (count <= 0) online.delete(userId);
    else online.set(userId, count);
    if (db.users[userId]) emitPresence(me());
  });
});

// ---------------------------------------------------------------------------

async function shutdown() {
  try {
    if (saveTimer) await flush();
    if (mongoStore.running) await mongoStore.running;
  } finally {
    process.exit(0);
  }
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

async function main() {
  if (MONGODB_URI) {
    // Refuse to start on an empty state: the next save would overwrite the real data.
    await mongoStore.load();
    console.log('[nexora] Daten werden in MongoDB gespeichert');
  } else {
    loadFile();
    console.log(`[nexora] Daten werden in ${DB_FILE} gespeichert`);
  }
  ensureLounge();
  ensureHelper();
  grantExclusives();
  applyRelease();
  applyOwnerReset();
  finishHalloween();
  setInterval(finishHalloween, 30_000);
  finishWinter();
  watchSeason();
  setInterval(() => {
    finishWinter();
    watchSeason();
  }, 30_000);
  setInterval(deliverReminders, 15_000);
  pruneMessages();
  setInterval(pruneMessages, 60 * 60 * 1000);
  await botRuntime.ready;
  await sweepOrphanFiles().catch((err) => console.error('[nexora] Aufräumen der Dateien fehlgeschlagen:', err.message));
  server.listen(PORT, () => {
    console.log(`[nexora] läuft auf http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  console.error('[nexora] Start fehlgeschlagen:', String(err && err.message).replace(MONGODB_URI || '\0', '<MONGODB_URI>'));
  if (MONGODB_URI) console.error('[nexora] TIPP: ' + mongoHint(err));
  process.exit(1);
});
