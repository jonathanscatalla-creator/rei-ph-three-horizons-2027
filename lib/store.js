'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_ORGS = [
  'Forum for the Future',
  'The CentRE',
  'Oxfam Pilipinas',
  'ICSC',
  'FES Philippines',
  'BHRRC',
  'Ocean Energy Pathway'
];

const DEFAULT_DURATIONS = {
  overview: 90 * 60,
  seg1: 10 * 60,
  seg2: 10 * 60,
  seg3: 30 * 60,
  seg4: 30 * 60,
  seg5: 10 * 60
};

const VALID_SEGMENTS = ['overview', 'seg1', 'seg2', 'seg3', 'seg4', 'seg5'];

function makeId(prefix) {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

function normalizeRoomCode(raw) {
  const clean = String(raw || 'REI2027').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20);
  return clean || 'REI2027';
}

function sanitizeText(val, maxLen = 500) {
  return String(val || '').trim().slice(0, maxLen);
}

function createEmptyRoom(code) {
  const orgRoles = {};
  for (const org of DEFAULT_ORGS) {
    orgRoles[org] = { horizon: 'H2', role: '', need: '', confirmed: false };
  }
  return {
    code,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isDemo: false,
    activeSegment: 'overview',
    preReadUrl: '',
    orgs: [...DEFAULT_ORGS],
    durations: { ...DEFAULT_DURATIONS },
    timer: {
      segment: 'seg1',
      durationSeconds: DEFAULT_DURATIONS.seg1,
      remainingSeconds: DEFAULT_DURATIONS.seg1,
      running: false,
      startedAt: null
    },
    participants: DEFAULT_ORGS.map((org, idx) => ({
      id: `seed_${idx}`,
      org,
      name: '',
      mode: idx % 2 === 0 ? 'Room' : 'Online',
      first: '',
      second: '',
      third: '',
      updatedAt: null
    })),
    voiceNotes: '',
    pairs: [],
    melItems: [],
    newsItems: [],
    orgRoles,
    orgLinks: [],
    parkingLot: [],
    closingReflections: [],
    handoff: {
      northStar: '',
      questions: ''
    }
  };
}

/**
 * Generic, non-confidential foresight dry-run sample (never uses private internal MEL metrics).
 */
function buildDryRunPayload(orgs) {
  const list = orgs && orgs.length ? orgs : [...DEFAULT_ORGS];
  const o = (i) => list[i % list.length];
  const orgRoles = {};
  const sampleRoles = [
    { horizon: 'H3', role: 'Foresight stewardship, coalition convening, and shared ambition synthesis.', need: 'Policy grounding and community realities from partners.', confirmed: true },
    { horizon: 'H2', role: 'Technical bridge translating spatial evidence and practical transition pathways.', need: 'Shared safeguards criteria and local validation.', confirmed: true },
    { horizon: 'H3', role: 'Community agency, equity safeguards, and inclusive benefit-sharing advocacy.', need: 'Early project intelligence and coalition alignment.', confirmed: true },
    { horizon: 'H2', role: 'Energy transition policy architecture and national-to-local governance dialogue.', need: 'Demonstrable models proving responsible RE works at scale.', confirmed: false },
    { horizon: 'H1', role: 'Just transition social dialogue and durable multi-stakeholder coalition building.', need: 'Clear 2030 narrative connecting clean energy to livelihoods.', confirmed: false },
    { horizon: 'H1', role: 'Corporate accountability, rights benchmarking, and transparent safeguard norms.', need: 'Shared signals on emerging project and supply-chain risks.', confirmed: false },
    { horizon: 'H2', role: 'Offshore and marine renewable energy pathways and coastal coexistence learning.', need: 'Community safeguard protocols and domestic policy alignment.', confirmed: false }
  ];
  list.forEach((name, idx) => {
    orgRoles[name] = { ...sampleRoles[idx % sampleRoles.length] };
  });

  return {
    isDemo: true,
    participants: list.map((org, idx) => {
      const patterns = [
        ['H3', 'H2', 'H1'],
        ['H2', 'H1', 'H3'],
        ['H3', 'H1', 'H2'],
        ['H2', 'H3', 'H1'],
        ['H1', 'H2', 'H3'],
        ['H1', 'H3', 'H2'],
        ['H2', 'H3', 'H1']
      ];
      const [first, second, third] = patterns[idx % patterns.length];
      return {
        id: `demo_p_${idx}`,
        org,
        name: `Sample Lead ${idx + 1}`,
        mode: idx % 2 === 0 ? 'Room' : 'Online',
        first,
        second,
        third,
        updatedAt: new Date().toISOString()
      };
    }),
    voiceNotes: 'Dry-run sample: balanced spread across H1, H2, and H3 voices across In-Room and Online participants.',
    pairs: [
      { id: 'demo_pair_1', label: 'Table Pair A (In-Room)', mode: 'Room', members: [`${o(0)} (1st: H3 / 2nd: H2)`, `${o(4)} (1st: H1 / 2nd: H2)`] },
      { id: 'demo_pair_2', label: 'Table Pair B (In-Room)', mode: 'Room', members: [`${o(2)} (1st: H3 / 2nd: H1)`, `${o(6)} (1st: H2 / 2nd: H3)`] },
      { id: 'demo_pair_3', label: 'Breakout 1 (Online)', mode: 'Online', members: [`${o(1)} (1st: H2 / 2nd: H1)`, `${o(3)} (1st: H2 / 2nd: H3)`, `${o(5)} (1st: H1 / 2nd: H3)`] }
    ],
    melItems: [
      { id: 'demo_m1', category: 'keep', promptKey: 'more_of', org: o(0), author: 'Sample Lead 1', mode: 'Room', voicePrimary: 'H3', voiceSecondary: 'H2', text: 'Strong cross-organisation trust and willingness to align around a shared 2030 ambition.', votes: 3 },
      { id: 'demo_m2', category: 'friction', promptKey: 'differently', org: o(1), author: 'Sample Lead 2', mode: 'Online', voicePrimary: 'H2', voiceSecondary: 'H1', text: 'Permitting timelines and fragmented spatial data create avoidable tension around project siting.', votes: 4 },
      { id: 'demo_m3', category: 'seed', promptKey: 'changing', org: o(2), author: 'Sample Lead 3', mode: 'Room', voicePrimary: 'H3', voiceSecondary: 'H1', text: 'Growing local appetite for community-informed siting and nature-positive renewable energy pilots.', votes: 4 }
    ],
    newsItems: [
      {
        id: 'demo_n1',
        pair: `Table Pair A (In-Room): ${o(0)} + ${o(4)}`,
        horizon: 'H3',
        headline: 'Philippines Sets Regional Benchmark for Rights-Respecting, Nature-Positive Clean Energy Siting',
        subhead: 'Communities, civil society, and agencies co-developed open spatial norms that halved project delays while protecting local livelihoods.',
        reiPhRole2030: 'REI PH acted as the trusted neutral bridge — convening developers, LGUs, and community coalitions to adopt shared responsible-siting standards.',
        quote: '"Doing siting right from day one became the fastest way to build clean power."',
        votes: 5
      },
      {
        id: 'demo_n2',
        pair: `Breakout 1 (Online): ${o(1)} + ${o(3)} + ${o(5)}`,
        horizon: 'H2',
        headline: 'Host Provinces & Coastal Communities Co-Design Shared-Benefit Renewable Energy Hubs',
        subhead: 'Transparent benefit-sharing covenants and shared ecological data turned host municipalities into long-term clean energy stewards.',
        reiPhRole2030: 'REI PH anchored the coalition learning hub, linking community-led research with national grid and offshore policy dialogues.',
        quote: '"Communities moved from being consulted last to shaping the map first."',
        votes: 4
      }
    ],
    orgRoles,
    orgLinks: [
      { id: 'demo_l1', from: o(0), to: o(1), label: 'Foresight framing & spatial prototypes' },
      { id: 'demo_l2', from: o(2), to: o(1), label: 'Community safeguard & equity validation' },
      { id: 'demo_l3', from: o(5), to: o(3), label: 'Rights benchmarks → Policy briefs' },
      { id: 'demo_l4', from: o(3), to: o(6), label: 'National grid & offshore policy alignment' },
      { id: 'demo_l5', from: o(4), to: o(2), label: 'Just transition social dialogue' }
    ],
    parkingLot: [
      { id: 'demo_pk1', org: o(0), author: 'Facilitator', text: 'Confirm Q1 2027 operational milestones and budget allocation during the January 2027 strategy meeting.' }
    ],
    closingReflections: [
      { id: 'demo_cr1', org: o(2), author: 'Sample Lead 3', mode: 'Room', voicePrimary: 'H3', voiceSecondary: 'H1', text: 'Energized by how our H1 safeguards and H3 co-ownership visions reinforce each other rather than compete.' },
      { id: 'demo_cr2', org: o(3), author: 'Sample Lead 4', mode: 'Online', voicePrimary: 'H2', voiceSecondary: 'H3', text: 'In January, let us map which two 2030 headlines become our shared flagship bridges for 2027–2028.' }
    ],
    handoff: {
      northStar: 'By 2030, the Philippines accelerates clean energy that is visibly fair, community-trusted, and nature-positive.',
      questions: '1. Which two 2030 breakthroughs require pooled SteerComm energy in 2027? 2. Where do H1 safeguards and H3 innovation need tighter bridges?'
    }
  };
}

class RoomStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, 'rooms.json');
    this.rooms = new Map();
    this.subscribers = new Map(); // roomCode -> Set<res>
    this.loadFromDisk();
  }

  loadFromDisk() {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        for (const [code, room] of Object.entries(parsed)) {
          this.rooms.set(code, room);
        }
      }
    } catch (err) {
      console.error('[store] Failed to load rooms.json, starting fresh:', err.message);
    }
  }

  saveToDisk() {
    try {
      fs.mkdirSync(this.dataDir, { recursive: true });
      const obj = Object.fromEntries(this.rooms.entries());
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.error('[store] Failed to persist rooms.json:', err.message);
    }
  }

  getOrCreateRoom(rawCode) {
    const code = normalizeRoomCode(rawCode);
    if (!this.rooms.has(code)) {
      this.rooms.set(code, createEmptyRoom(code));
      this.saveToDisk();
    }
    return this.rooms.get(code);
  }

  getClientCount(rawCode) {
    const code = normalizeRoomCode(rawCode);
    const set = this.subscribers.get(code);
    return set ? set.size : 0;
  }

  getSnapshot(rawCode) {
    const room = this.getOrCreateRoom(rawCode);
    return {
      ...room,
      connectedClients: this.getClientCount(room.code),
      serverNow: Date.now()
    };
  }

  subscribe(rawCode, res) {
    const code = normalizeRoomCode(rawCode);
    this.getOrCreateRoom(code);
    if (!this.subscribers.has(code)) this.subscribers.set(code, new Set());
    this.subscribers.get(code).add(res);
    this.broadcast(code);
    return () => {
      const set = this.subscribers.get(code);
      if (set) {
        set.delete(res);
        if (set.size === 0) this.subscribers.delete(code);
      }
      this.broadcast(code);
    };
  }

  broadcast(rawCode) {
    const code = normalizeRoomCode(rawCode);
    const set = this.subscribers.get(code);
    if (!set || set.size === 0) return;
    const payload = `event: state\ndata: ${JSON.stringify(this.getSnapshot(code))}\n\n`;
    for (const res of set) {
      try {
        res.write(payload);
      } catch (_) {}
    }
  }

  computeRemainingSeconds(timer) {
    if (!timer.running || !timer.startedAt) return Math.max(0, Math.round(timer.remainingSeconds));
    const elapsed = Math.floor((Date.now() - timer.startedAt) / 1000);
    return Math.max(0, timer.remainingSeconds - elapsed);
  }

  applyAction(rawCode, action, isFacilitator) {
    const room = this.getOrCreateRoom(rawCode);
    const type = action && action.type;
    if (!type) throw new Error('Missing action type');

    const requireFacilitator = () => {
      if (!isFacilitator) {
        const err = new Error('Facilitator access required for this action');
        err.statusCode = 403;
        throw err;
      }
    };

    switch (type) {
      case 'SET_SEGMENT': {
        requireFacilitator();
        const seg = action.segment;
        if (!VALID_SEGMENTS.includes(seg)) throw new Error('Invalid segment');
        room.activeSegment = seg;
        if (!room.timer.running) {
          const dur = room.durations[seg] || DEFAULT_DURATIONS[seg];
          room.timer = {
            segment: seg,
            durationSeconds: dur,
            remainingSeconds: dur,
            running: false,
            startedAt: null
          };
        }
        break;
      }

      case 'TIMER_START': {
        requireFacilitator();
        const rem = this.computeRemainingSeconds(room.timer);
        room.timer.remainingSeconds = rem > 0 ? rem : (room.durations[room.timer.segment] || 600);
        room.timer.running = true;
        room.timer.startedAt = Date.now();
        break;
      }

      case 'TIMER_PAUSE': {
        requireFacilitator();
        room.timer.remainingSeconds = this.computeRemainingSeconds(room.timer);
        room.timer.running = false;
        room.timer.startedAt = null;
        break;
      }

      case 'TIMER_RESET': {
        requireFacilitator();
        const seg = VALID_SEGMENTS.includes(action.segment) ? action.segment : room.activeSegment;
        const dur = room.durations[seg] || DEFAULT_DURATIONS[seg] || 600;
        room.timer = {
          segment: seg,
          durationSeconds: dur,
          remainingSeconds: dur,
          running: false,
          startedAt: null
        };
        break;
      }

      case 'TIMER_ADJUST': {
        requireFacilitator();
        const delta = Number(action.deltaSeconds) || 0;
        const cur = this.computeRemainingSeconds(room.timer);
        const next = Math.max(0, Math.min(3600 * 3, cur + delta));
        room.timer.remainingSeconds = next;
        room.timer.startedAt = room.timer.running ? Date.now() : null;
        break;
      }

      case 'UPDATE_SETTINGS': {
        requireFacilitator();
        if (typeof action.preReadUrl === 'string') {
          const rawUrl = sanitizeText(action.preReadUrl, 400);
          room.preReadUrl = (/^https?:\/\//i.test(rawUrl) || rawUrl === '') ? rawUrl : `https://${rawUrl}`;
        }
        if (action.durations && typeof action.durations === 'object') {
          for (const seg of VALID_SEGMENTS) {
            const mins = Number(action.durations[seg]);
            if (Number.isFinite(mins) && mins >= 1 && mins <= 180) {
              room.durations[seg] = Math.round(mins * 60);
            }
          }
          if (!room.timer.running) {
            const dur = room.durations[room.timer.segment] || 600;
            room.timer.durationSeconds = dur;
            room.timer.remainingSeconds = dur;
          }
        }
        if (Array.isArray(action.orgs)) {
          const cleaned = [...new Set(action.orgs.map(o => sanitizeText(o, 80)).filter(Boolean))].slice(0, 14);
          if (cleaned.length >= 2) {
            room.orgs = cleaned;
            for (const org of cleaned) {
              if (!room.orgRoles[org]) room.orgRoles[org] = { horizon: 'H2', role: '', need: '', confirmed: false };
              if (!room.participants.some(p => p.org === org)) {
                room.participants.push({
                  id: makeId('p'),
                  org,
                  name: '',
                  mode: 'Online',
                  first: '',
                  second: '',
                  third: '',
                  updatedAt: null
                });
              }
            }
          }
        }
        break;
      }

      case 'SUBMIT_VOICE': {
        const org = sanitizeText(action.org, 80);
        const name = sanitizeText(action.name, 80);
        const mode = action.mode === 'Online' ? 'Online' : 'Room';
        const validH = (v) => (['H1', 'H2', 'H3'].includes(v) ? v : '');
        let first = validH(action.first);
        let second = validH(action.second);
        let third = validH(action.third);

        // Enforce unique rankings if 2+ chosen
        const chosen = [first, second, third].filter(Boolean);
        if (new Set(chosen).size === 2 && chosen.length === 2) {
          const rem = ['H1', 'H2', 'H3'].find(h => !chosen.includes(h));
          if (!first) first = rem;
          else if (!second) second = rem;
          else if (!third) third = rem;
        }

        if (!org) throw new Error('Organisation is required');

        // Match by explicit participant ID, or by exact org+name, or fill blank placeholder row for that org
        let target = action.id ? room.participants.find(p => p.id === action.id) : null;
        if (!target && name) {
          target = room.participants.find(p => p.org === org && p.name.toLowerCase() === name.toLowerCase());
        }
        if (!target) {
          target = room.participants.find(p => p.org === org && !p.name);
        }

        if (target) {
          target.org = org;
          target.name = name;
          target.mode = mode;
          target.first = first;
          target.second = second;
          target.third = third;
          target.updatedAt = new Date().toISOString();
        } else {
          room.participants.push({
            id: makeId('p'),
            org,
            name,
            mode,
            first,
            second,
            third,
            updatedAt: new Date().toISOString()
          });
        }
        break;
      }

      case 'ADD_PARTICIPANT_ROW': {
        room.participants.push({
          id: makeId('p'),
          org: sanitizeText(action.org || 'Guest / Partner', 80),
          name: sanitizeText(action.name || '', 80),
          mode: action.mode === 'Room' ? 'Room' : 'Online',
          first: '',
          second: '',
          third: '',
          updatedAt: new Date().toISOString()
        });
        break;
      }

      case 'REMOVE_PARTICIPANT_ROW': {
        requireFacilitator();
        if (room.participants.length > 1) {
          room.participants = room.participants.filter(p => p.id !== action.id);
        }
        break;
      }

      case 'SET_VOICE_NOTES': {
        room.voiceNotes = sanitizeText(action.notes, 1000);
        break;
      }

      case 'GENERATE_PAIRS': {
        requireFacilitator();
        const active = room.participants.filter(p => p.org && (p.name || p.first || room.participants.length <= 10));
        const byMode = {
          Room: active.filter(p => p.mode === 'Room'),
          Online: active.filter(p => p.mode === 'Online')
        };
        const pairs = [];
        let tableIdx = 0;
        let breakoutIdx = 0;

        for (const mode of ['Room', 'Online']) {
          const list = [...byMode[mode]].sort((a, b) => (a.first || 'Z').localeCompare(b.first || 'Z'));
          const groups = [];
          while (list.length >= 2) {
            const first = list.shift();
            let idx = list.findIndex(x => x.org !== first.org && x.first !== first.first);
            if (idx === -1) idx = list.findIndex(x => x.org !== first.org);
            if (idx === -1) idx = list.length - 1;
            const second = list.splice(idx, 1)[0];
            groups.push([first, second]);
          }
          if (list.length === 1) {
            if (groups.length > 0) groups[groups.length - 1].push(list[0]);
            else groups.push([list[0]]);
          }
          for (const g of groups) {
            const label = mode === 'Room'
              ? `Table Pair ${String.fromCharCode(65 + tableIdx++)} (In-Room)`
              : `Breakout ${++breakoutIdx} (Online)`;
            pairs.push({
              id: makeId('pair'),
              label,
              mode,
              members: g.map(m => {
                const voiceTag = m.first ? (m.second ? ` (1st: ${m.first} / 2nd: ${m.second})` : ` (${m.first})`) : '';
                return `${m.org}${m.name ? ` · ${m.name}` : ''}${voiceTag}`;
              })
            });
          }
        }
        room.pairs = pairs;
        break;
      }

      case 'ADD_MEL': {
        const text = sanitizeText(action.text, 400);
        const category = ['keep', 'friction', 'seed'].includes(action.category) ? action.category : 'keep';
        const promptKey = ['changing', 'more_of', 'differently', 'missing'].includes(action.promptKey) ? action.promptKey : '';
        const validH = (v) => (['H1', 'H2', 'H3'].includes(v) ? v : '');
        if (!text) throw new Error('Observation text is required');
        room.melItems.unshift({
          id: makeId('mel'),
          category,
          promptKey,
          org: sanitizeText(action.org || 'SteerComm', 80),
          author: sanitizeText(action.author || '', 60),
          mode: action.mode === 'Online' ? 'Online' : 'Room',
          voicePrimary: validH(action.voicePrimary),
          voiceSecondary: validH(action.voiceSecondary),
          text,
          votes: 1,
          createdAt: new Date().toISOString()
        });
        break;
      }

      case 'VOTE_MEL': {
        const item = room.melItems.find(m => m.id === action.id);
        if (item) item.votes += 1;
        break;
      }

      case 'PARK_MEL': {
        const idx = room.melItems.findIndex(m => m.id === action.id);
        if (idx !== -1) {
          const [item] = room.melItems.splice(idx, 1);
          room.parkingLot.unshift({
            id: makeId('pk'),
            org: item.org,
            author: item.author || 'Facilitator',
            text: item.text,
            createdAt: new Date().toISOString()
          });
        }
        break;
      }

      case 'DELETE_MEL': {
        requireFacilitator();
        room.melItems = room.melItems.filter(m => m.id !== action.id);
        break;
      }

      case 'ADD_NEWS': {
        const headline = sanitizeText(action.headline, 240);
        const subhead = sanitizeText(action.subhead, 500);
        if (!headline || !subhead) throw new Error('Headline and what had to happen are required');
        const horizon = ['H1', 'H2', 'H3'].includes(action.horizon) ? action.horizon : 'H3';
        room.newsItems.unshift({
          id: makeId('news'),
          pair: sanitizeText(action.pair || 'Cross-Org Pair', 160),
          horizon,
          headline,
          subhead,
          reiPhRole2030: sanitizeText(action.reiPhRole2030 || '', 500),
          quote: sanitizeText(action.quote || '', 260),
          author: sanitizeText(action.author || '', 60),
          votes: 1,
          createdAt: new Date().toISOString()
        });
        break;
      }

      case 'VOTE_NEWS': {
        const item = room.newsItems.find(n => n.id === action.id);
        if (item) item.votes += 1;
        break;
      }

      case 'DELETE_NEWS': {
        requireFacilitator();
        room.newsItems = room.newsItems.filter(n => n.id !== action.id);
        break;
      }

      case 'SAVE_ORG_ROLE': {
        const org = sanitizeText(action.org, 80);
        if (!org) throw new Error('Organisation is required');
        const horizon = ['H1', 'H2', 'H3'].includes(action.horizon) ? action.horizon : 'H2';
        const prev = room.orgRoles[org] || {};
        room.orgRoles[org] = {
          horizon,
          role: sanitizeText(action.role, 500),
          need: sanitizeText(action.need, 300),
          confirmed: typeof action.confirmed === 'boolean' ? action.confirmed : Boolean(prev.confirmed)
        };
        break;
      }

      case 'TOGGLE_ORG_CONFIRMED': {
        const org = sanitizeText(action.org, 80);
        if (!org) throw new Error('Organisation is required');
        if (!room.orgRoles[org]) room.orgRoles[org] = { horizon: 'H2', role: '', need: '', confirmed: false };
        room.orgRoles[org].confirmed = typeof action.confirmed === 'boolean' ? action.confirmed : !room.orgRoles[org].confirmed;
        break;
      }

      case 'ADD_ORG_LINK': {
        const from = sanitizeText(action.from, 80);
        const to = sanitizeText(action.to, 80);
        const label = sanitizeText(action.label, 140);
        if (!from || !to || from === to || !label) {
          throw new Error('Provide two distinct organisations and a link label');
        }
        room.orgLinks.push({ id: makeId('lk'), from, to, label });
        break;
      }

      case 'DELETE_ORG_LINK': {
        room.orgLinks = room.orgLinks.filter(l => l.id !== action.id);
        break;
      }

      case 'ADD_PARKING': {
        const text = sanitizeText(action.text, 400);
        if (!text) throw new Error('Tactic text is required');
        room.parkingLot.unshift({
          id: makeId('pk'),
          org: sanitizeText(action.org || 'SteerComm', 80),
          author: sanitizeText(action.author || '', 60),
          text,
          createdAt: new Date().toISOString()
        });
        break;
      }

      case 'DELETE_PARKING': {
        requireFacilitator();
        room.parkingLot = room.parkingLot.filter(p => p.id !== action.id);
        break;
      }

      case 'ADD_CLOSING_REFLECTION': {
        const text = sanitizeText(action.text, 500);
        if (!text) throw new Error('Reflection text is required');
        const validH = (v) => (['H1', 'H2', 'H3'].includes(v) ? v : '');
        if (!Array.isArray(room.closingReflections)) room.closingReflections = [];
        room.closingReflections.unshift({
          id: makeId('cr'),
          org: sanitizeText(action.org || 'SteerComm', 80),
          author: sanitizeText(action.author || '', 60),
          mode: action.mode === 'Online' ? 'Online' : 'Room',
          voicePrimary: validH(action.voicePrimary),
          voiceSecondary: validH(action.voiceSecondary),
          text,
          createdAt: new Date().toISOString()
        });
        break;
      }

      case 'DELETE_CLOSING_REFLECTION': {
        requireFacilitator();
        room.closingReflections = (room.closingReflections || []).filter(c => c.id !== action.id);
        break;
      }

      case 'UPDATE_HANDOFF': {
        room.handoff = {
          northStar: sanitizeText(action.northStar, 1000),
          questions: sanitizeText(action.questions, 1500)
        };
        break;
      }

      case 'LOAD_DRY_RUN': {
        requireFacilitator();
        const dry = buildDryRunPayload(room.orgs);
        Object.assign(room, dry);
        break;
      }

      case 'RESET_ROOM': {
        requireFacilitator();
        const fresh = createEmptyRoom(room.code);
        fresh.orgs = [...room.orgs];
        fresh.durations = { ...room.durations };
        fresh.preReadUrl = room.preReadUrl || '';
        fresh.orgRoles = {};
        for (const o of fresh.orgs) fresh.orgRoles[o] = { horizon: 'H2', role: '', need: '', confirmed: false };
        fresh.participants = fresh.orgs.map((org, idx) => ({
          id: `seed_${idx}`,
          org,
          name: '',
          mode: idx % 2 === 0 ? 'Room' : 'Online',
          first: '',
          second: '',
          third: '',
          updatedAt: null
        }));
        this.rooms.set(room.code, fresh);
        this.saveToDisk();
        this.broadcast(room.code);
        return this.getSnapshot(room.code);
      }

      default:
        throw new Error(`Unknown action type: ${type}`);
    }

    room.updatedAt = new Date().toISOString();
    this.saveToDisk();
    this.broadcast(room.code);
    return this.getSnapshot(room.code);
  }
}

module.exports = {
  RoomStore,
  DEFAULT_ORGS,
  DEFAULT_DURATIONS,
  VALID_SEGMENTS,
  normalizeRoomCode
};
