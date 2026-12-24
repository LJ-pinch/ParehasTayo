// Parehas Tayo: isang endpoint para sa buong laro.
// Bawat room ay isang Redis hash:
//   meta            settings at kalagayan ng laro (host lang ang nagsusulat)
//   p:<id>          player
//   v:<round>:<id>  boto ng player sa isang round
import { randomBytes, randomInt } from "node:crypto";

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

const TTL = 60 * 60 * 12; // nabubura ang room pagkalipas ng 12 oras
const LEAD = 1500; // "Ready..." bago magsimula ang timer
const GRACE = 700; // palugit para sa mabagal na signal
const MAX_PLAYERS = 8;
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ";
// Practice mode: mga bot na kasali, para masubukan ng host ang laro nang mag-isa.
const BOTS = ["Mama bot", "Ate bot", "Kuya bot"]; // ang una ang judge

const QUESTIONS = [
  "Sino ang pinakakuripot?",
  "Sino ang laging “on the way” pero nasa bahay pa?",
  "Sino ang pinakamahirap gisingin?",
  "Sino ang hindi marunong magbalik ng hiniram?",
  "Sino ang pinakamatagal sa banyo?",
  "Sino ang pinakamabilis maubos ang 13th month?",
  "Sino ang may tinatagong pagkain sa kwarto?",
  "Sino ang laging naka-seen lang sa family GC?",
  "Sino ang paborito ni Mama?",
  "Sino ang pinaka-KJ ngayong gabi?",
];

class Oops extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

async function redis(...commands) {
  if (!URL_ || !TOKEN) throw new Oops("Hindi pa nakakabit ang database. Tingnan ang README.", 503);
  const r = await fetch(`${URL_.replace(/\/$/, "")}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
  });
  if (!r.ok) throw new Error(`Redis ${r.status}`);
  const out = await r.json();
  for (const x of out) if (x.error) throw new Error(x.error);
  return out.map((x) => x.result);
}

const key = (code) => `parehas:${code}`;
const secret = () => randomBytes(12).toString("hex");
const text = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// Isang linya bawat tanong. Para sa "Ano" na tanong, ilagay ang choices pagkatapos ng "|":
//   Ano ang pinakamasarap na handa? | Lechon, Spaghetti, Leche flan
// Kung walang "|", ang mga pangalan (players at extras) ang pagpipilian.
// Hinahati sa comma, pero hindi ang comma na nasa loob ng "quotes" (hal. "Ano 'to, hotel?").
function splitChoices(str) {
  const out = [];
  let cur = "", quoted = false;
  for (const ch of str) {
    if (ch === '"' || ch === "“" || ch === "”") quoted = ch === "“" ? true : ch === "”" ? false : !quoted;
    if (ch === "," && !quoted) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

function parseQuestion(line) {
  const [q, rest] = String(line).split("|", 2);
  const choices = [];
  for (const x of splitChoices(rest || "")) {
    const c = text(x, 30);
    if (c && choices.length < 8 && !choices.some((y) => same(y, c))) choices.push(c);
  }
  return { text: text(q, 140), choices: choices.length >= 2 ? choices : null };
}

async function load(raw) {
  const code = text(raw, 4).toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) throw new Oops("4 letters ang room code.", 404);
  const [flat] = await redis(["HGETALL", key(code)]);
  const h = {};
  if (Array.isArray(flat)) for (let i = 0; i < flat.length; i += 2) h[flat[i]] = flat[i + 1];
  else Object.assign(h, flat || {});
  if (!h.meta) throw new Oops("Walang ganyang room. I-check ang code.", 404);
  const parse = (s) => (typeof s === "string" ? JSON.parse(s) : s);
  const room = { code, meta: parse(h.meta), players: [], votes: {} };
  const prefix = `v:${room.meta.round}:`;
  for (const f in h) {
    if (f.startsWith("p:")) room.players.push(parse(h[f]));
    if (f.startsWith(prefix)) room.votes[f.slice(prefix.length)] = parse(h[f]);
  }
  room.players.sort((a, b) => a.at - b.at);
  return room;
}

const saveMeta = (room) =>
  redis(["HSET", key(room.code), "meta", JSON.stringify(room.meta)], ["EXPIRE", key(room.code), TTL]);

const everyoneLocked = (room) => room.meta.voters.every((id) => room.votes[id]?.lock);

function view(room, who = {}) {
  const { meta: m, players, votes } = room;
  const isHost = !!who.host && who.host === m.host;
  const me = players.find((p) => p.id === who.id && p.key === who.key);
  const s = {
    now: Date.now(),
    code: room.code,
    phase: m.phase,
    round: m.round,
    players: players.map((p) => ({ id: p.id, name: p.name })),
    extras: m.extras,
    seconds: m.seconds,
    prize: m.prize,
    index: m.index,
    total: m.questions.length,
    question: m.phase === "lobby" ? null : parseQuestion(m.questions[m.index]).text,
    options: m.options,
    voters: m.voters,
    judge: m.judge,
    startsAt: m.startsAt,
    endsAt: m.endsAt,
    scores: m.scores,
    locked: m.voters.filter((id) => votes[id]?.lock),
    isHost,
    practice: !!m.practice,
    me: me ? { id: me.id, name: me.name, vote: votes[me.id] || null } : null,
  };
  // Hindi ipinapadala ang mga boto hangga't hindi pa tapos ang round.
  if (m.phase === "result") Object.assign(s, { votes: m.result, gains: m.gains, answer: m.answer });
  if (isHost) s.questions = m.questions;
  return s;
}

function startRound(room) {
  const m = room.meta;
  if (!room.players.some((p) => p.id === m.judge)) throw new Oops("Pumili muna ng judge, gaya ni Mama.");
  if (room.players.length < 2) throw new Oops("Kailangan ng judge at kahit 1 player.");
  // "read": binabasa pa ng host ang tanong; magsisimula ang timer pag pinindot niya ang "go"
  m.phase = "read";
  m.round += 1;
  m.voters = room.players.map((p) => p.id);
  const { choices } = parseQuestion(m.questions[m.index]);
  m.options = choices
    ? choices.map((name, i) => ({ id: `c${i}`, name }))
    : [
        ...room.players.map((p) => ({ id: p.id, name: p.name })),
        ...m.extras.map((name, i) => ({ id: `x${i}`, name })),
      ];
  m.startsAt = 0;
  m.endsAt = 0;
  m.result = {};
  m.gains = {};
  m.answer = null;
  room.votes = {};
}

function reveal(room) {
  const m = room.meta;
  if (m.phase !== "vote") return;
  if (Date.now() < m.endsAt + GRACE && !everyoneLocked(room)) throw new Oops("May oras pa.", 409);
  for (const id of m.voters) m.result[id] = room.votes[id]?.pick || null;
  // Walang naka-set na tamang sagot: ang sagot ng judge ang tama.
  m.answer = m.result[m.judge] || null;
  for (const id of m.voters) {
    if (id === m.judge || !m.answer || m.result[id] !== m.answer) continue;
    m.gains[id] = m.prize;
    m.scores[id] = { name: room.players.find((p) => p.id === id)?.name || "?", total: (m.scores[id]?.total || 0) + m.gains[id] };
  }
  m.phase = "result";
}

function undoGains(m) {
  for (const id in m.gains) m.scores[id].total -= m.gains[id];
  m.gains = {};
}

// Sumasagot agad ang mga bot (hindi naka-lock, kaya tatakbo pa rin ang buong timer).
// Kalahati ng oras, gagayahin nila ang judge para may manalo.
function botVotes(room) {
  const m = room.meta;
  const bots = room.players.filter((p) => p.bot && m.voters.includes(p.id));
  if (!bots.length) return;
  const any = () => m.options[randomInt(m.options.length)].id;
  const judgeBot = bots.find((p) => p.id === m.judge);
  const judgePick = judgeBot ? any() : null;
  room.newVotes = {};
  for (const p of bots) {
    const pick = p === judgeBot ? judgePick : judgePick && randomInt(2) ? judgePick : any();
    room.newVotes[p.id] = { pick, lock: false };
  }
}

const hostActions = {
  config(room, b) {
    const m = room.meta;
    if (m.phase !== "lobby") throw new Oops("Nagsimula na ang laro.", 409);
    if ([5, 10, 15, 20].includes(b.seconds)) m.seconds = b.seconds;
    if ([5, 10, 20].includes(b.prize)) m.prize = b.prize;
    if (Array.isArray(b.extras)) {
      m.extras = [];
      for (const x of b.extras) {
        const n = text(x, 14);
        if (n && m.extras.length < 4 && ![...m.extras, ...room.players.map((p) => p.name)].some((y) => same(y, n))) m.extras.push(n);
      }
    }
    if (Array.isArray(b.questions)) {
      const q = b.questions.map((x) => text(x, 400)).filter((x) => parseQuestion(x).text).slice(0, 40);
      if (q.length) m.questions = q;
    }
  },
  start(room) {
    if (room.meta.phase !== "lobby") return;
    Object.assign(room.meta, { index: 0, scores: {}, gains: {} });
    startRound(room);
  },
  go(room, b) {
    const m = room.meta;
    if (m.phase !== "read" || b.round !== m.round) return;
    m.phase = "vote";
    m.startsAt = Date.now() + LEAD;
    m.endsAt = m.startsAt + m.seconds * 1000;
    botVotes(room);
  },
  judge(room, b) {
    const m = room.meta;
    if (m.phase !== "lobby") throw new Oops("Nagsimula na ang laro.", 409);
    if (!room.players.some((p) => p.id === b.target)) throw new Oops("Wala na ang player na iyan.");
    m.judge = m.judge === b.target ? null : b.target;
  },
  reveal,
  next(room, b) {
    const m = room.meta;
    if (m.phase !== "result" || b.round !== m.round) return;
    if (m.index + 1 >= m.questions.length) m.phase = "end";
    else {
      m.index += 1;
      startRound(room);
    }
  },
  redo(room, b) {
    if (room.meta.phase !== "result" || b.round !== room.meta.round) return;
    undoGains(room.meta);
    startRound(room);
  },
  end(room) {
    if (room.meta.phase !== "lobby") room.meta.phase = "end";
  },
  lobby(room) {
    Object.assign(room.meta, { phase: "lobby", index: 0, scores: {}, gains: {}, voters: [], options: [] });
  },
};

async function act(b) {
  if (b.action === "create") {
    const practice = !!b.practice;
    const bots = practice ? BOTS.map((name, i) => ({ id: randomBytes(4).toString("hex"), key: secret(), name, at: Date.now() + i, bot: true })) : [];
    const meta = {
      practice, host: secret(), phase: "lobby", round: 0, index: 0, seconds: 5, prize: 10, judge: null, answer: null,
      extras: [], questions: QUESTIONS, options: [], voters: [], scores: {}, gains: {}, result: {}, startsAt: 0, endsAt: 0,
    };
    if (practice) meta.judge = bots[0].id;
    for (let i = 0; i < 8; i++) {
      const code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
      const [made] = await redis(["HSETNX", key(code), "meta", JSON.stringify(meta)], ["EXPIRE", key(code), TTL]);
      if (made === 1) {
        if (bots.length) await redis(["HSET", key(code), ...bots.flatMap((p) => [`p:${p.id}`, JSON.stringify(p)])]);
        return { code, host: meta.host };
      }
    }
    throw new Oops("Subukan ulit.", 503);
  }

  const room = await load(b.code);
  const m = room.meta;

  if (b.action === "state") return view(room, b);

  if (b.action === "join") {
    const name = text(b.name, 14);
    if (!name) throw new Oops("Ilagay ang pangalan mo.");
    if (room.players.length >= MAX_PLAYERS) throw new Oops("Puno na ang room.");
    if ([...room.players.map((p) => p.name), ...m.extras].some((x) => same(x, name))) throw new Oops("May gumagamit na ng pangalang iyan.");
    const p = { id: randomBytes(4).toString("hex"), key: secret(), name, at: Date.now() };
    await redis(["HSET", key(room.code), `p:${p.id}`, JSON.stringify(p)]);
    return { code: room.code, id: p.id, key: p.key };
  }

  if (b.action === "vote") {
    const me = room.players.find((p) => p.id === b.id && p.key === b.key);
    if (!me) throw new Oops("Sumali ulit sa room.", 403);
    if (m.phase !== "vote" || b.round !== m.round || !m.voters.includes(me.id) || Date.now() > m.endsAt + GRACE) throw new Oops("Tapos na ang oras.", 409);
    if (room.votes[me.id]?.lock) throw new Oops("Naka-lock na ang sagot mo.", 409);
    if (!m.options.some((o) => o.id === b.pick)) throw new Oops("Walang ganyang pagpipilian.");
    const vote = { pick: b.pick, lock: !!b.lock };
    await redis(["HSET", key(room.code), `v:${m.round}:${me.id}`, JSON.stringify(vote)]);
    room.votes[me.id] = vote;
    return view(room, b);
  }

  if (!b.host || b.host !== m.host) throw new Oops("Host lang ang pwede niyan.", 403);

  if (b.action === "kick") {
    if (m.phase === "vote" || m.phase === "read") throw new Oops("Hintayin munang matapos ang tanong.", 409);
    const target = text(b.target, 8);
    if (m.judge === target) {
      m.judge = null;
      await saveMeta(room);
    }
    await redis(["HDEL", key(room.code), `p:${target}`]);
    return view(await load(room.code), b);
  }

  if (!Object.hasOwn(hostActions, b.action)) throw new Oops("Hindi kilala ang action.");
  hostActions[b.action](room, b);
  await saveMeta(room);
  if (room.newVotes) await redis(["HSET", key(room.code), ...Object.entries(room.newVotes).flatMap(([id, v]) => [`v:${m.round}:${id}`, JSON.stringify(v)])]);
  return view(room, b);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST lang." });
  try {
    const b = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    if (!b || typeof b !== "object") throw new Oops("Walang laman.");
    return res.status(200).json(await act(b));
  } catch (e) {
    if (e instanceof Oops) return res.status(e.status).json({ error: e.message });
    console.error(e);
    return res.status(500).json({ error: "Nagka-problema sa server. Subukan ulit." });
  }
}
