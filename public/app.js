'use strict';

(() => {
  const DEFAULT_ORGS = [
    'Forum for the Future',
    'The CentRE',
    'Oxfam Pilipinas',
    'ICSC',
    'FES Philippines',
    'BHRRC',
    'Ocean Energy Pathway'
  ];

  const HORIZON_META = {
    H1: {
      name: 'H1 · Voice of Stability',
      subtitle: 'Keep Lights On',
      phase: 'Horizon 1: Now — Business as usual & elements to keep',
      desc: 'Protects core operations, reliability, existing coalition trust, and present commitments.',
      color: '#E11D48',
      pillClass: 'h1-pill'
    },
    H2: {
      name: 'H2 · Voice of Transition',
      subtitle: 'Build Bridges',
      phase: 'Horizon 2: Near Future — Emerging innovations & transition space',
      desc: 'Asks how we practically make bold goals happen across institutions, pilots, and policy.',
      color: '#D97706',
      pillClass: 'h2-pill'
    },
    H3: {
      name: 'H3 · Voice of Transformation',
      subtitle: 'Imagine Futures',
      phase: 'Horizon 3: Far Future — Seeds of change & new paradigms',
      desc: 'Champions bold ideas, regenerative models, and systemic paradigm shifts for 2030.',
      color: '#0284C7',
      pillClass: 'h3-pill'
    }
  };

  const SEGMENT_META = {
    overview: {
      title: 'Framework & Brief',
      short: 'Brief',
      cue: 'Open with the Shared 2030 Ambition aim and Stay Out of Tactics guardrail. Click "Share / QR" in the top bar so In-Room participants can scan in and Online participants get the link in Zoom chat.'
    },
    seg1: {
      title: '1. Check-In Voices',
      short: 'Seg 1',
      cue: 'Give everyone 2 minutes to submit their 1st/2nd/3rd Horizon Voice from their device (or type into the log for anyone sharing aloud). Review the Voice Balance Check for blind spots, then click "Auto-Pair Now" to generate Room & Online cross-voice pairs.'
    },
    seg2: {
      title: '2. H1 Context',
      short: 'Seg 2',
      cue: 'Ground the room in 2026 reality: invite 1–2 observations per org across H1 Keep, H1 Friction, and H3 Seeds. Call on Online voices first or alternate Room/Online in plenary. Park anything operational straight into the Tactics Lot.'
    },
    seg3: {
      title: '3. 2030 News',
      short: 'Seg 3',
      cue: 'Send In-Room table pairs and Online breakouts off for 15 minutes to draft bold 2030 headlines, then spend 15 minutes in plenary spotlighting stories and upvoting ("★ Resonates"). Remind pairs: describe 2030 outcomes, not 2027 project plans.'
    },
    seg4: {
      title: '4. Org Puzzle',
      short: 'Seg 4',
      cue: 'Invite each of the 7 SteerComm organisations to claim their unique 2030 role on the Constellation, then draw 5–8 high-value Partner Links showing how our work interlocks without stepping on toes.'
    },
    seg5: {
      title: '5. Jan 2027 Handoff',
      short: 'Seg 5',
      cue: 'Draft the one-sentence Shared 2030 North Star and top open questions for January 2027 together in plenary, review the Tactics Parking Lot so nothing feels dropped, and export the Markdown Brief before closing.'
    }
  };

  const SESSION_STORAGE_KEY = 'rei_ph_3h_session_identity';
  const THEME_STORAGE_KEY = 'rei_ph_3h_theme';

  // Local client state
  let identity = null; // { role: 'participant' | 'facilitator', roomCode, pin?, name?, org?, mode? }
  let roomState = null;
  let eventSource = null;
  let clockOffsetMs = 0;
  let localTab = 'overview';
  let followFacilitator = true;
  let focusedHorizon = 'all';
  let newsFilter = 'all';
  let selectedPuzzleOrg = DEFAULT_ORGS[0];
  let cueCollapsed = false;

  // Local participant voice draft
  let myVoiceDraft = { first: 'H3', second: 'H2', third: 'H1' };

  // ==================== HELPERS ====================
  function $(id) { return document.getElementById(id); }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  function normalizeCode(raw) {
    return String(raw || 'REI2027').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20) || 'REI2027';
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem(THEME_STORAGE_KEY, theme); } catch (_) {}
    const btn = $('btn-toggle-theme');
    if (btn) btn.innerHTML = theme === 'dark' ? '&#9790;' : '&#9788;';
  }

  function initTheme() {
    let saved = 'light';
    try { saved = localStorage.getItem(THEME_STORAGE_KEY) || 'light'; } catch (_) {}
    applyTheme(saved);
  }

  const BASE_URL = (() => {
    try {
      const src = document.currentScript && document.currentScript.src;
      if (src) return new URL('./', src).toString();
    } catch (_) {}
    return new URL('./', window.location.href).toString();
  })();

  function apiUrl(relPath) {
    return new URL(String(relPath).replace(/^\/+/, ''), BASE_URL).toString();
  }

  function localId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function buildDryRunLocal(orgs) {
    const list = orgs && orgs.length ? orgs : [...DEFAULT_ORGS];
    const o = (i) => list[i % list.length];
    const sampleRoles = [
      { horizon: 'H3', role: 'Foresight stewardship, coalition convening, and shared ambition synthesis.', need: 'Policy grounding and community realities from partners.' },
      { horizon: 'H2', role: 'Technical bridge translating spatial evidence and practical transition pathways.', need: 'Shared safeguards criteria and local validation.' },
      { horizon: 'H3', role: 'Community agency, equity safeguards, and inclusive benefit-sharing advocacy.', need: 'Early project intelligence and coalition alignment.' },
      { horizon: 'H2', role: 'Energy transition policy architecture and national-to-local governance dialogue.', need: 'Demonstrable models proving responsible RE works at scale.' },
      { horizon: 'H1', role: 'Just transition social dialogue and durable multi-stakeholder coalition building.', need: 'Clear 2030 narrative connecting clean energy to livelihoods.' },
      { horizon: 'H1', role: 'Corporate accountability, rights benchmarking, and transparent safeguard norms.', need: 'Shared signals on emerging project and supply-chain risks.' },
      { horizon: 'H2', role: 'Offshore and marine renewable energy pathways and coastal coexistence learning.', need: 'Community safeguard protocols and domestic policy alignment.' }
    ];
    const orgRoles = {};
    list.forEach((name, idx) => { orgRoles[name] = { ...sampleRoles[idx % sampleRoles.length] }; });
    const patterns = [['H3', 'H2', 'H1'], ['H2', 'H1', 'H3'], ['H3', 'H1', 'H2'], ['H2', 'H3', 'H1'], ['H1', 'H2', 'H3'], ['H1', 'H3', 'H2'], ['H2', 'H3', 'H1']];
    return {
      isDemo: true,
      participants: list.map((org, idx) => ({
        id: `demo_p_${idx}`, org, name: `Sample Lead ${idx + 1}`, mode: idx % 2 === 0 ? 'Room' : 'Online',
        first: patterns[idx % patterns.length][0], second: patterns[idx % patterns.length][1], third: patterns[idx % patterns.length][2]
      })),
      voiceNotes: 'Dry-run sample: balanced spread across H1, H2, and H3 voices across In-Room and Online participants.',
      pairs: [
        { id: 'dp1', label: 'Table Pair A (In-Room)', mode: 'Room', members: [`${o(0)} (H3)`, `${o(4)} (H1)`] },
        { id: 'dp2', label: 'Table Pair B (In-Room)', mode: 'Room', members: [`${o(2)} (H3)`, `${o(6)} (H2)`] },
        { id: 'dp3', label: 'Breakout 1 (Online)', mode: 'Online', members: [`${o(1)} (H2)`, `${o(3)} (H2)`, `${o(5)} (H1)`] }
      ],
      melItems: [
        { id: 'dm1', category: 'keep', org: o(0), author: 'Sample Lead 1', mode: 'Room', text: 'Strong cross-organisation trust and willingness to align around a shared 2030 ambition.', votes: 3 },
        { id: 'dm2', category: 'friction', org: o(1), author: 'Sample Lead 2', mode: 'Online', text: 'Permitting timelines and fragmented spatial data create avoidable tension around project siting.', votes: 4 },
        { id: 'dm3', category: 'seed', org: o(2), author: 'Sample Lead 3', mode: 'Room', text: 'Growing local appetite for community-informed siting and nature-positive renewable energy pilots.', votes: 4 }
      ],
      newsItems: [
        { id: 'dn1', pair: `Table Pair A (In-Room): ${o(0)} + ${o(4)}`, horizon: 'H3', headline: 'Philippines Sets Regional Benchmark for Rights-Respecting, Nature-Positive Clean Energy Siting', subhead: 'Open spatial norms co-developed by communities, civil society, and agencies halve project delays while protecting livelihoods.', quote: '"Doing siting right from day one became the fastest way to build clean power."', votes: 5 },
        { id: 'dn2', pair: `Breakout 1 (Online): ${o(1)} + ${o(3)} + ${o(5)}`, horizon: 'H2', headline: 'Host Provinces & Coastal Communities Co-Design Shared-Benefit Renewable Energy Hubs', subhead: 'Transparent benefit-sharing covenants turn host municipalities into long-term clean energy stewards.', quote: '"Communities moved from being consulted last to shaping the map first."', votes: 4 }
      ],
      orgRoles,
      orgLinks: [
        { id: 'dl1', from: o(0), to: o(1), label: 'Foresight framing & spatial prototypes' },
        { id: 'dl2', from: o(2), to: o(1), label: 'Community safeguard & equity validation' },
        { id: 'dl3', from: o(5), to: o(3), label: 'Rights benchmarks → Policy briefs' },
        { id: 'dl4', from: o(3), to: o(6), label: 'National grid & offshore policy alignment' },
        { id: 'dl5', from: o(4), to: o(2), label: 'Just transition social dialogue' }
      ],
      parkingLot: [
        { id: 'dpk1', org: o(0), author: 'Facilitator', text: 'Confirm Q1 2027 operational milestones and budget allocation during the January 2027 strategy meeting.' }
      ],
      handoff: {
        northStar: 'By 2030, the Philippines accelerates clean energy that is visibly fair, community-trusted, and nature-positive.',
        questions: '1. Which two 2030 breakthroughs require pooled SteerComm energy in 2027? 2. Where do H1 safeguards and H3 innovation need tighter bridges?'
      }
    };
  }

  function applyLocalAction(room, action) {
    if (!room || !action) return;
    const remNow = () => computeLiveRemainingSeconds();
    switch (action.type) {
      case 'SET_SEGMENT': {
        room.activeSegment = action.segment;
        if (!room.timer.running) {
          const dur = (room.durations && room.durations[action.segment]) || 600;
          room.timer = { segment: action.segment, durationSeconds: dur, remainingSeconds: dur, running: false, startedAt: null };
        }
        break;
      }
      case 'TIMER_START': {
        const rem = remNow();
        room.timer.remainingSeconds = rem > 0 ? rem : ((room.durations && room.durations[room.timer.segment]) || 600);
        room.timer.running = true;
        room.timer.startedAt = Date.now() + clockOffsetMs;
        break;
      }
      case 'TIMER_PAUSE': {
        room.timer.remainingSeconds = remNow();
        room.timer.running = false;
        room.timer.startedAt = null;
        break;
      }
      case 'TIMER_RESET': {
        const seg = action.segment || room.activeSegment || 'seg1';
        const dur = (room.durations && room.durations[seg]) || 600;
        room.timer = { segment: seg, durationSeconds: dur, remainingSeconds: dur, running: false, startedAt: null };
        break;
      }
      case 'TIMER_ADJUST': {
        const next = Math.max(0, Math.min(10800, remNow() + (Number(action.deltaSeconds) || 0)));
        room.timer.remainingSeconds = next;
        room.timer.startedAt = room.timer.running ? (Date.now() + clockOffsetMs) : null;
        break;
      }
      case 'UPDATE_SETTINGS': {
        if (action.durations) {
          Object.keys(action.durations).forEach(k => {
            const mins = Number(action.durations[k]);
            if (Number.isFinite(mins) && mins >= 1) room.durations[k] = Math.round(mins * 60);
          });
          if (!room.timer.running) {
            const dur = room.durations[room.timer.segment] || 600;
            room.timer.durationSeconds = dur;
            room.timer.remainingSeconds = dur;
          }
        }
        if (Array.isArray(action.orgs) && action.orgs.length >= 2) {
          room.orgs = [...new Set(action.orgs)];
          room.orgs.forEach(org => {
            if (!room.orgRoles[org]) room.orgRoles[org] = { horizon: 'H2', role: '', need: '' };
            if (!room.participants.some(p => p.org === org)) {
              room.participants.push({ id: localId('p'), org, name: '', mode: 'Online', first: '', second: '', third: '' });
            }
          });
        }
        break;
      }
      case 'SUBMIT_VOICE': {
        let target = action.id ? room.participants.find(p => p.id === action.id) : null;
        if (!target && action.name) target = room.participants.find(p => p.org === action.org && p.name.toLowerCase() === action.name.toLowerCase());
        if (!target) target = room.participants.find(p => p.org === action.org && !p.name);
        const rec = {
          org: action.org, name: action.name || '', mode: action.mode === 'Online' ? 'Online' : 'Room',
          first: action.first || '', second: action.second || '', third: action.third || ''
        };
        if (target) Object.assign(target, rec);
        else room.participants.push({ id: localId('p'), ...rec });
        break;
      }
      case 'ADD_PARTICIPANT_ROW':
        room.participants.push({ id: localId('p'), org: action.org || 'Guest / Partner', name: action.name || '', mode: action.mode === 'Room' ? 'Room' : 'Online', first: '', second: '', third: '' });
        break;
      case 'REMOVE_PARTICIPANT_ROW':
        if (room.participants.length > 1) room.participants = room.participants.filter(p => p.id !== action.id);
        break;
      case 'SET_VOICE_NOTES':
        room.voiceNotes = action.notes || '';
        break;
      case 'GENERATE_PAIRS': {
        const active = room.participants.filter(p => p.org);
        const pairs = [];
        let tIdx = 0; let bIdx = 0;
        ['Room', 'Online'].forEach(mode => {
          const list = active.filter(p => p.mode === mode).sort((a, b) => (a.first || 'Z').localeCompare(b.first || 'Z'));
          const groups = [];
          while (list.length >= 2) {
            const first = list.shift();
            let idx = list.findIndex(x => x.org !== first.org && x.first !== first.first);
            if (idx === -1) idx = list.findIndex(x => x.org !== first.org);
            if (idx === -1) idx = list.length - 1;
            groups.push([first, list.splice(idx, 1)[0]]);
          }
          if (list.length === 1) { if (groups.length) groups[groups.length - 1].push(list[0]); else groups.push([list[0]]); }
          groups.forEach(g => {
            pairs.push({
              id: localId('pair'),
              label: mode === 'Room' ? `Table Pair ${String.fromCharCode(65 + tIdx++)} (In-Room)` : `Breakout ${++bIdx} (Online)`,
              mode,
              members: g.map(m => `${m.org}${m.name ? ` · ${m.name}` : ''}${m.first ? ` (${m.first})` : ''}`)
            });
          });
        });
        room.pairs = pairs;
        break;
      }
      case 'ADD_MEL':
        room.melItems.unshift({ id: localId('mel'), category: action.category || 'keep', org: action.org || 'SteerComm', author: action.author || '', mode: action.mode || 'Room', text: action.text, votes: 1 });
        break;
      case 'VOTE_MEL': {
        const m = room.melItems.find(x => x.id === action.id);
        if (m) m.votes += 1;
        break;
      }
      case 'PARK_MEL': {
        const idx = room.melItems.findIndex(x => x.id === action.id);
        if (idx !== -1) {
          const [it] = room.melItems.splice(idx, 1);
          room.parkingLot.unshift({ id: localId('pk'), org: it.org, author: it.author || 'Facilitator', text: it.text });
        }
        break;
      }
      case 'DELETE_MEL':
        room.melItems = room.melItems.filter(x => x.id !== action.id);
        break;
      case 'ADD_NEWS':
        room.newsItems.unshift({ id: localId('news'), pair: action.pair || 'Cross-Org Pair', horizon: action.horizon || 'H3', headline: action.headline, subhead: action.subhead, quote: action.quote || '', votes: 1 });
        break;
      case 'VOTE_NEWS': {
        const n = room.newsItems.find(x => x.id === action.id);
        if (n) n.votes += 1;
        break;
      }
      case 'DELETE_NEWS':
        room.newsItems = room.newsItems.filter(x => x.id !== action.id);
        break;
      case 'SAVE_ORG_ROLE':
        room.orgRoles[action.org] = { horizon: action.horizon || 'H2', role: action.role || '', need: action.need || '' };
        break;
      case 'ADD_ORG_LINK':
        room.orgLinks.push({ id: localId('lk'), from: action.from, to: action.to, label: action.label });
        break;
      case 'DELETE_ORG_LINK':
        room.orgLinks = room.orgLinks.filter(l => l.id !== action.id);
        break;
      case 'ADD_PARKING':
        room.parkingLot.unshift({ id: localId('pk'), org: action.org || 'SteerComm', author: action.author || '', text: action.text });
        break;
      case 'DELETE_PARKING':
        room.parkingLot = room.parkingLot.filter(p => p.id !== action.id);
        break;
      case 'UPDATE_HANDOFF':
        room.handoff = { northStar: action.northStar || '', questions: action.questions || '' };
        break;
      case 'LOAD_DRY_RUN':
        Object.assign(room, buildDryRunLocal(room.orgs));
        break;
      case 'RESET_ROOM':
        Object.assign(room, buildInitialLocalState(room.code));
        break;
      default:
        break;
    }
  }

  async function postAction(action) {
    if (!identity) return null;
    if (!roomState) roomState = buildInitialLocalState(identity.roomCode);

    // Optimistic local execution so UI responds immediately even if network/proxy blocks POST
    applyLocalAction(roomState, action);
    renderAll();

    const headers = { 'Content-Type': 'application/json' };
    if (identity.role === 'facilitator' && identity.pin) {
      headers['x-facilitator-pin'] = identity.pin;
    }
    try {
      const res = await fetch(apiUrl(`api/rooms/${encodeURIComponent(identity.roomCode)}/actions`), {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify(action)
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data && Array.isArray(data.participants)) {
        handleIncomingState(data);
        return data;
      }
      if (!res.ok && data && data.error) {
        showToast(data.error);
      }
    } catch (_) {
      // Offline / proxy fallback: optimistic local state already rendered cleanly
    }
    return roomState;
  }

  // ==================== LOBBY LOGIC ====================
  function populateLobbyOrgs(orgs = DEFAULT_ORGS) {
    const sel = $('join-org');
    sel.innerHTML = orgs.map(o => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join('') +
      '<option value="__custom__">Other / Guest Organisation...</option>';
  }

  function setupLobby() {
    populateLobbyOrgs();

    // Check URL query ?room=...
    const params = new URLSearchParams(window.location.search);
    const urlRoom = params.get('room');
    if (urlRoom) {
      const code = normalizeCode(urlRoom);
      $('join-room').value = code;
      $('fac-room').value = code;
      // Fetch custom org list if room already exists
      fetch(apiUrl(`api/rooms/${encodeURIComponent(code)}`))
        .then(r => r.ok ? r.json() : null)
        .then(data => { if (data && Array.isArray(data.orgs)) populateLobbyOrgs(data.orgs); })
        .catch(() => {});
    }

    $('lobby-tab-participant').addEventListener('click', () => {
      $('lobby-tab-participant').classList.add('active');
      $('lobby-tab-facilitator').classList.remove('active');
      $('form-join-participant').classList.remove('hidden');
      $('form-join-facilitator').classList.add('hidden');
    });

    $('lobby-tab-facilitator').addEventListener('click', () => {
      $('lobby-tab-facilitator').classList.add('active');
      $('lobby-tab-participant').classList.remove('active');
      $('form-join-facilitator').classList.remove('hidden');
      $('form-join-participant').classList.add('hidden');
    });

    $('join-org').addEventListener('change', (e) => {
      $('join-custom-org-wrap').classList.toggle('hidden', e.target.value !== '__custom__');
    });

    let selectedJoinMode = 'Room';
    [$('join-mode-room'), $('join-mode-online')].forEach(btn => {
      btn.addEventListener('click', () => {
        selectedJoinMode = btn.dataset.mode;
        $('join-mode-room').classList.toggle('active', selectedJoinMode === 'Room');
        $('join-mode-online').classList.toggle('active', selectedJoinMode === 'Online');
      });
    });

    const handleParticipantJoin = (e) => {
      if (e) e.preventDefault();
      const errEl = $('join-error');
      if (errEl) errEl.classList.add('hidden');
      const roomCode = normalizeCode($('join-room').value);
      const name = $('join-name').value.trim();
      let org = $('join-org').value;
      if (org === '__custom__') org = $('join-custom-org').value.trim() || 'Guest / Partner';
      if (!name) {
        if (errEl) {
          errEl.textContent = 'Please enter your name to join.';
          errEl.classList.remove('hidden');
        }
        $('join-name').focus();
        return;
      }
      enterSession({ role: 'participant', roomCode, name, org, mode: selectedJoinMode });
    };

    const handleFacilitatorJoin = async (e) => {
      if (e) e.preventDefault();
      const roomCode = normalizeCode($('fac-room').value);
      const pin = $('fac-pin').value.trim();
      const errEl = $('fac-error');
      const btn = $('btn-submit-facilitator');
      errEl.classList.add('hidden');
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Connecting...';
      }

      try {
        const res = await fetch(apiUrl('api/auth/facilitator'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          errEl.textContent = data.error || 'Invalid facilitator passcode';
          errEl.classList.remove('hidden');
          return;
        }
        enterSession({ role: 'facilitator', roomCode, pin, name: 'Facilitator', org: DEFAULT_ORGS[0], mode: 'Room' });
      } catch (err) {
        errEl.textContent = `Could not reach server (${err && err.message ? err.message : 'network error'}). Please retry.`;
        errEl.classList.remove('hidden');
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Launch Facilitator & Plenary Board';
        }
      }
    };

    $('form-join-participant').addEventListener('submit', handleParticipantJoin);
    $('form-join-facilitator').addEventListener('submit', handleFacilitatorJoin);

    // Auto-enter directly into the live session without a blocking sign-in wall!
    const urlRole = params.get('role');
    const targetRoom = normalizeCode(urlRoom || 'REI2027');
    let restored = null;
    try {
      const saved = JSON.parse(sessionStorage.getItem(SESSION_STORAGE_KEY) || 'null');
      if (saved && saved.roomCode && (!urlRoom || normalizeCode(urlRoom) === saved.roomCode)) {
        restored = saved;
      }
    } catch (_) {}

    if (urlRole === 'participant') {
      enterSession({
        role: 'participant',
        roomCode: targetRoom,
        name: (restored && restored.name && restored.name !== 'Facilitator') ? restored.name : '',
        org: (restored && restored.org) || DEFAULT_ORGS[0],
        mode: (restored && restored.mode) || 'Online'
      });
    } else if (restored) {
      enterSession(restored);
    } else {
      enterSession({
        role: 'facilitator',
        roomCode: targetRoom,
        pin: '2027',
        name: 'Facilitator',
        org: DEFAULT_ORGS[0],
        mode: 'Room'
      });
    }
  }

  function buildInitialLocalState(code) {
    const orgRoles = {};
    DEFAULT_ORGS.forEach(o => { orgRoles[o] = { horizon: 'H2', role: '', need: '' }; });
    return {
      code,
      isDemo: false,
      activeSegment: 'overview',
      orgs: [...DEFAULT_ORGS],
      durations: { overview: 5400, seg1: 600, seg2: 600, seg3: 1800, seg4: 1800, seg5: 600 },
      timer: { segment: 'seg1', durationSeconds: 600, remainingSeconds: 600, running: false, startedAt: null },
      participants: DEFAULT_ORGS.map((org, idx) => ({
        id: `seed_${idx}`, org, name: '', mode: idx % 2 === 0 ? 'Room' : 'Online', first: '', second: '', third: ''
      })),
      voiceNotes: '',
      pairs: [],
      melItems: [],
      newsItems: [],
      orgRoles,
      orgLinks: [],
      parkingLot: [],
      handoff: { northStar: '', questions: '' },
      connectedClients: 1
    };
  }

  // ==================== ENTERING & SYNCING ROOM ====================
  function enterSession(idObj) {
    identity = idObj;
    try { sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity)); } catch (_) {}

    $('lobby-screen').classList.add('hidden');
    $('app-shell').classList.remove('hidden');

    const isFac = identity.role === 'facilitator';
    $('hdr-room-code').textContent = identity.roomCode;
    const quickLbl = $('quick-role-label');
    if (quickLbl) quickLbl.textContent = isFac ? 'View: Facilitator' : 'View: Participant';
    $('role-badge-text').textContent = isFac
      ? 'Room / Join'
      : (identity.name ? `${identity.name} · ${identity.mode}` : 'Set Profile');

    $('fac-timer-controls').classList.toggle('hidden', !isFac);
    $('btn-open-share').classList.toggle('hidden', !isFac);
    $('btn-open-settings').classList.toggle('hidden', !isFac);
    $('btn-generate-pairs').classList.toggle('hidden', !isFac);
    $('facilitator-cue-box').classList.toggle('hidden', !isFac);

    // Pre-fill participant personal voice card
    $('mv-name').value = isFac ? '' : (identity.name || '');
    $('mv-mode').value = identity.mode || 'Room';

    // Render immediately with local defaults before network completes
    if (!roomState || roomState.code !== identity.roomCode) {
      roomState = buildInitialLocalState(identity.roomCode);
    }
    renderAll();
    connectSSE();
  }

  function leaveToLobby() {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    $('app-shell').classList.add('hidden');
    $('lobby-screen').classList.remove('hidden');
  }

  function connectSSE() {
    if (eventSource) {
      try { eventSource.close(); } catch (_) {}
      eventSource = null;
    }
    const code = encodeURIComponent(identity.roomCode);

    // Fetch immediate initial snapshot
    fetch(apiUrl(`api/rooms/${code}`), { credentials: 'same-origin' })
      .then(r => (r.ok ? r.json() : null))
      .then(handleIncomingState)
      .catch(() => {});

    try {
      eventSource = new EventSource(apiUrl(`api/rooms/${code}/events`));
      eventSource.addEventListener('state', (ev) => {
        try {
          const snapshot = JSON.parse(ev.data);
          $('live-dot').classList.remove('offline');
          handleIncomingState(snapshot);
        } catch (_) {}
      });
      eventSource.onopen = () => {
        $('live-dot').classList.remove('offline');
      };
      eventSource.onerror = () => {
        $('live-dot').classList.add('offline');
      };
    } catch (_) {
      $('live-dot').classList.add('offline');
    }
  }

  function handleIncomingState(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.participants) || !Array.isArray(snapshot.orgs)) return;
    if (snapshot.serverNow) {
      clockOffsetMs = snapshot.serverNow - Date.now();
    }
    const prevActiveSeg = roomState ? roomState.activeSegment : null;
    roomState = snapshot;

    // Auto-follow facilitator segment pacing
    if (identity.role === 'facilitator') {
      localTab = roomState.activeSegment || 'overview';
    } else if (followFacilitator || !prevActiveSeg) {
      localTab = roomState.activeSegment || 'overview';
    }

    if (!roomState.orgs.includes(selectedPuzzleOrg)) {
      selectedPuzzleOrg = roomState.orgs[0] || DEFAULT_ORGS[0];
    }

    renderAll();
  }

  // ==================== NAVIGATION & PACING ====================
  window.navigateSegment = function navigateSegment(seg) {
    if (identity && identity.role === 'facilitator') {
      localTab = seg;
      postAction({ type: 'SET_SEGMENT', segment: seg });
      showToast(`Paced all devices to: ${SEGMENT_META[seg]?.title || seg}`);
    } else {
      localTab = seg;
      followFacilitator = (roomState && seg === roomState.activeSegment);
      renderAll();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  function renderNavigation() {
    const activeFacSeg = roomState.activeSegment || 'overview';
    const durs = roomState.durations || {};
    const mins = (k, fallback) => Math.max(1, Math.round((durs[k] || fallback * 60) / 60));

    ['seg1', 'seg2', 'seg3', 'seg4', 'seg5'].forEach((k, i) => {
      const m = mins(k, [10, 10, 30, 30, 10][i]);
      const navDur = $(`nav-dur-${k}`);
      if (navDur) navDur.textContent = `${m}m`;
      const headerDur = $(`${k}-dur-text`);
      if (headerDur) headerDur.textContent = String(m);
    });

    const totalMins = mins('seg1', 10) + mins('seg2', 10) + mins('seg3', 30) + mins('seg4', 30) + mins('seg5', 10);
    $('hero-total-mins').textContent = String(totalMins);

    document.querySelectorAll('.nav-tab').forEach(btn => {
      const t = btn.dataset.tab;
      btn.classList.toggle('active', t === localTab);
      const existingDot = btn.querySelector('.live-tag');
      if (existingDot) existingDot.remove();
      if (identity.role === 'participant' && t === activeFacSeg) {
        const dot = document.createElement('span');
        dot.className = 'live-tag';
        dot.title = 'Live plenary segment';
        btn.prepend(dot);
      }
    });

    document.querySelectorAll('.tab-panel').forEach(p => {
      p.classList.toggle('hidden', p.id !== `panel-${localTab}`);
    });

    // Participant sync banner when browsing a different tab than facilitator
    const banner = $('participant-sync-banner');
    if (identity.role === 'participant' && localTab !== activeFacSeg) {
      banner.classList.remove('hidden');
      $('participant-sync-text').innerHTML = `Plenary is currently on <strong>${escapeHtml(SEGMENT_META[activeFacSeg]?.title || activeFacSeg)}</strong>. You are browsing another segment.`;
    } else {
      banner.classList.add('hidden');
    }

    // Facilitator cue box
    if (identity.role === 'facilitator') {
      const cueBody = $('facilitator-cue-body');
      cueBody.classList.toggle('hidden', cueCollapsed);
      $('btn-toggle-cue').textContent = cueCollapsed ? 'Show' : 'Hide';
      cueBody.textContent = SEGMENT_META[localTab]?.cue || '';
    }
  }

  // ==================== SYNCED TIMER TICK ====================
  function computeLiveRemainingSeconds() {
    if (!roomState || !roomState.timer) return 0;
    const t = roomState.timer;
    if (!t.running || !t.startedAt) return Math.max(0, Math.round(t.remainingSeconds || 0));
    const serverEstNow = Date.now() + clockOffsetMs;
    const elapsed = Math.floor((serverEstNow - t.startedAt) / 1000);
    return Math.max(0, Math.round(t.remainingSeconds - elapsed));
  }

  function renderTimer() {
    if (!roomState || !roomState.timer) return;
    const rem = computeLiveRemainingSeconds();
    const mm = String(Math.floor(rem / 60)).padStart(2, '0');
    const ss = String(rem % 60).padStart(2, '0');
    $('timer-display').textContent = `${mm}:${ss}`;
    $('timer-display').style.color = rem === 0 ? 'var(--h1)' : 'var(--ink)';
    $('timer-seg-label').textContent = SEGMENT_META[roomState.timer.segment]?.short || 'Live';
    const toggleBtn = $('btn-timer-toggle');
    if (toggleBtn) toggleBtn.textContent = roomState.timer.running ? 'Pause' : 'Start';
  }
  setInterval(renderTimer, 500);

  // ==================== SHARED ORG DROPDOWNS ====================
  function syncOrgSelects() {
    const orgs = roomState.orgs || DEFAULT_ORGS;
    document.querySelectorAll('.org-select').forEach(sel => {
      if (document.activeElement === sel) return;
      const prev = sel.value;
      const wanted = prev && orgs.includes(prev) ? prev : (identity && orgs.includes(identity.org) ? identity.org : orgs[0]);
      sel.innerHTML = orgs.map(o => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join('');
      if (wanted && orgs.includes(wanted)) sel.value = wanted;
    });
    const lf = $('link-from');
    const lt = $('link-to');
    if (lf && lt && lf.value === lt.value && orgs.length > 1) {
      lt.value = orgs.find(o => o !== lf.value) || orgs[1];
    }
  }

  // ==================== OVERVIEW RENDERING ====================
  window.focusHorizon = function focusHorizon(h) {
    focusedHorizon = h;
    ['all', 'H1', 'H2', 'H3'].forEach(k => {
      const btn = $(`hf-btn-${k}`);
      if (!btn) return;
      if (k === 'all') {
        btn.className = h === 'all' ? 'btn btn-primary btn-sm' : 'btn btn-sm';
      } else {
        btn.style.opacity = (h === 'all' || h === k) ? '1' : '0.45';
      }
    });
    ['H1', 'H2', 'H3'].forEach(k => {
      const curve = $(`curve-${k}`);
      if (!curve) return;
      curve.style.opacity = (h === 'all' || h === k) ? '1' : '0.18';
      curve.setAttribute('stroke-width', h === k ? '7' : '5.5');
    });
    if (roomState) renderOverview();
  };

  function renderOverview() {
    const counts = { H1: 0, H2: 0, H3: 0 };
    (roomState.participants || []).forEach(p => { if (counts[p.first] !== undefined) counts[p.first]++; });

    $('svg-stat-H1').textContent = `H1: ${counts.H1} primary`;
    $('svg-stat-H2').textContent = `H2: ${counts.H2} primary`;
    $('svg-stat-H3').textContent = `H3: ${counts.H3} primary`;

    const box = $('horizon-detail-box');
    if (focusedHorizon === 'all') {
      box.innerHTML = `
        <div class="grid-3">
          ${['H1', 'H2', 'H3'].map(h => {
            const m = HORIZON_META[h];
            const orgs = roomState.participants.filter(p => p.first === h).map(p => p.org);
            return `
              <div>
                <div style="font-size:12px; font-weight:700; color:${m.color}; text-transform:uppercase;">${m.name} &mdash; ${m.subtitle}</div>
                <p style="font-size:12px; color:var(--ink-muted); margin-top:4px;">${m.desc}</p>
                <div style="font-size:12px; margin-top:6px;"><strong>Primary (${counts[h]}):</strong> <span style="color:var(--ink-muted);">${orgs.length ? escapeHtml(orgs.join(', ')) : 'Waiting for check-in'}</span></div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else {
      const m = HORIZON_META[focusedHorizon];
      const newsCount = roomState.newsItems.filter(n => n.horizon === focusedHorizon).length;
      const roleCount = Object.values(roomState.orgRoles || {}).filter(r => r.horizon === focusedHorizon && r.role && r.role.trim()).length;
      box.innerHTML = `
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px;">
          <div style="max-width:640px;">
            <div style="font-size:12px; font-weight:700; color:${m.color}; text-transform:uppercase;">${m.phase}</div>
            <div class="serif" style="font-size:18px; font-weight:700; margin-top:2px;">${m.name} &middot; ${m.subtitle}</div>
            <p style="font-size:13px; color:var(--ink-muted); margin-top:4px;">${m.desc}</p>
          </div>
          <div style="display:flex; gap:10px;">
            <div class="card-subtle" style="text-align:center; min-width:86px; background:var(--surface);">
              <div style="font-size:11px; color:var(--ink-muted);">Voices</div>
              <div class="badge-mono" style="font-size:18px; font-weight:800;">${counts[focusedHorizon]}</div>
            </div>
            <div class="card-subtle" style="text-align:center; min-width:86px; background:var(--surface);">
              <div style="font-size:11px; color:var(--ink-muted);">2030 Stories</div>
              <div class="badge-mono" style="font-size:18px; font-weight:800;">${newsCount}</div>
            </div>
            <div class="card-subtle" style="text-align:center; min-width:86px; background:var(--surface);">
              <div style="font-size:11px; color:var(--ink-muted);">Org Roles</div>
              <div class="badge-mono" style="font-size:18px; font-weight:800;">${roleCount}</div>
            </div>
          </div>
        </div>
      `;
    }

    // Run of Show 5 cards
    const durs = roomState.durations || {};
    const segCards = [
      { id: 'seg1', min: Math.round((durs.seg1 || 600) / 60), title: '1. Check-In', desc: 'Three Horizon Voices poll.' },
      { id: 'seg2', min: Math.round((durs.seg2 || 600) / 60), title: '2. H1 Context', desc: '2026 MEL baseline scan.' },
      { id: 'seg3', min: Math.round((durs.seg3 || 1800) / 60), title: '3. 2030 News', desc: 'Cross-org pair headlines.' },
      { id: 'seg4', min: Math.round((durs.seg4 || 1800) / 60), title: '4. Org Puzzle', desc: '2030 roles and links.' },
      { id: 'seg5', min: Math.round((durs.seg5 || 600) / 60), title: '5. Handoff', desc: 'Synthesis for Jan 2027.' }
    ];
    $('run-of-show-grid').innerHTML = segCards.map(s => `
      <button type="button" onclick="navigateSegment('${s.id}')" class="card-subtle" style="text-align:left; width:100%; border-color:${roomState.activeSegment === s.id ? 'var(--blue)' : 'var(--border)'};">
        <div class="badge-mono" style="font-size:12px; font-weight:700; color:var(--blue);">${s.min} MIN</div>
        <div class="serif" style="font-size:16px; font-weight:700; margin-top:4px; color:var(--ink);">${s.title}</div>
        <div style="font-size:12px; color:var(--ink-muted); margin-top:3px;">${s.desc}</div>
      </button>
    `).join('');
  }

  // ==================== SEGMENT 1: VOICES ====================
  function renderMyVoiceButtons() {
    document.querySelectorAll('.rank-choice').forEach(btn => {
      const rank = btn.dataset.rank;
      const h = btn.dataset.h;
      btn.className = 'rank-choice';
      if (myVoiceDraft[rank] === h) {
        btn.classList.add(`selected-${h}`);
      }
    });
    $('my-voice-preview').textContent = `"Primarily ${myVoiceDraft.first}, Second ${myVoiceDraft.second}, Least ${myVoiceDraft.third}"`;
  }

  function selectMyVoiceRank(rank, h) {
    const prev = myVoiceDraft[rank];
    myVoiceDraft[rank] = h;
    ['first', 'second', 'third'].forEach(other => {
      if (other !== rank && myVoiceDraft[other] === h) {
        myVoiceDraft[other] = prev;
      }
    });
    // Guarantee all 3 unique
    const remaining = ['H1', 'H2', 'H3'].find(x => ![myVoiceDraft.first, myVoiceDraft.second, myVoiceDraft.third].includes(x));
    if (remaining) {
      if (!myVoiceDraft.first) myVoiceDraft.first = remaining;
      else if (!myVoiceDraft.second) myVoiceDraft.second = remaining;
      else if (!myVoiceDraft.third) myVoiceDraft.third = remaining;
    }
    renderMyVoiceButtons();
  }

  function rankBadgeHtml(val) {
    if (!val) return '<span style="color:var(--ink-muted); font-size:12px;">[H1 / H2 / H3]</span>';
    const m = HORIZON_META[val];
    return `<span class="pill ${m.pillClass}">${val}</span>`;
  }

  function renderSeg1() {
    renderMyVoiceButtons();
    const isFac = identity.role === 'facilitator';
    const tbody = $('voice-log-tbody');

    // Avoid destroying table inputs if facilitator is mid-edit on a cell
    if (!tbody.contains(document.activeElement)) {
      tbody.innerHTML = (roomState.participants || []).map(p => {
        if (isFac) {
          const selectH = (field, val) => `
            <select onchange="facUpdateVoiceRow('${p.id}','${field}',this.value)" class="select" style="padding:4px 8px; width:auto; font-weight:700;">
              <option value="" ${val === '' ? 'selected' : ''}>—</option>
              <option value="H1" ${val === 'H1' ? 'selected' : ''}>H1</option>
              <option value="H2" ${val === 'H2' ? 'selected' : ''}>H2</option>
              <option value="H3" ${val === 'H3' ? 'selected' : ''}>H3</option>
            </select>
          `;
          return `
            <tr>
              <td style="font-weight:700;">${escapeHtml(p.org)}</td>
              <td><input type="text" value="${escapeHtml(p.name)}" placeholder="[Name]" onchange="facUpdateVoiceRow('${p.id}','name',this.value)" class="input" style="padding:5px 8px; min-width:110px;" /></td>
              <td>
                <button type="button" onclick="facToggleVoiceMode('${p.id}')" class="btn btn-sm ${p.mode === 'Online' ? 'h3-pill' : ''}">
                  ${p.mode === 'Room' ? 'In-Room' : 'Online'}
                </button>
              </td>
              <td>${selectH('first', p.first)}</td>
              <td>${selectH('second', p.second)}</td>
              <td>${selectH('third', p.third)}</td>
              <td>
                <button type="button" onclick="facRemoveVoiceRow('${p.id}')" class="btn btn-sm" style="padding:3px 7px;" title="Remove row">&times;</button>
              </td>
            </tr>
          `;
        }
        return `
          <tr>
            <td style="font-weight:700;">${escapeHtml(p.org)}</td>
            <td>${p.name ? escapeHtml(p.name) : '<span style="color:var(--ink-muted);">[Waiting...]</span>'}</td>
            <td><span class="pill ${p.mode === 'Online' ? 'h3-pill' : ''}" style="${p.mode === 'Room' ? 'border:1px solid var(--border);' : ''}">${p.mode === 'Room' ? 'In-Room' : 'Online'}</span></td>
            <td>${rankBadgeHtml(p.first)}</td>
            <td>${rankBadgeHtml(p.second)}</td>
            <td>${rankBadgeHtml(p.third)}</td>
            <td></td>
          </tr>
        `;
      }).join('');
    }

    // Voice Balance Analytics
    const counts = { H1: 0, H2: 0, H3: 0 };
    let roomCount = 0;
    let onlineCount = 0;
    let logged = 0;
    (roomState.participants || []).forEach(p => {
      if (p.name || p.first) {
        if (p.mode === 'Room') roomCount++; else onlineCount++;
      }
      if (counts[p.first] !== undefined) { counts[p.first]++; logged++; }
    });
    $('hybrid-split-badge').textContent = `${roomCount} In-Room · ${onlineCount} Online`;

    $('voice-balance-bars').innerHTML = ['H1', 'H2', 'H3'].map(h => {
      const m = HORIZON_META[h];
      const pct = logged ? Math.round((counts[h] / logged) * 100) : 0;
      return `
        <div>
          <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px;">
            <span style="font-weight:700; color:${m.color};">${m.name}</span>
            <span class="badge-mono" style="color:var(--ink-muted);">${counts[h]} (${pct}%)</span>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%; background:${m.color};"></div></div>
        </div>
      `;
    }).join('');

    const alertEl = $('voice-blindspot-alert');
    if (logged === 0) {
      alertEl.textContent = 'Waiting for participants to submit their Horizon Voice rankings above.';
    } else {
      const missing = ['H1', 'H2', 'H3'].filter(h => counts[h] === 0);
      if (missing.length) {
        alertEl.innerHTML = `<strong style="color:var(--h2);">Blind Spot Alert:</strong> No primary <strong>${missing.join(' / ')}</strong> voices yet. Ask someone with ${missing.join(' or ')} as their 2nd voice to deliberately hold that lens.`;
      } else {
        alertEl.innerHTML = `<strong style="color:var(--lime-ink);">Balanced Voices:</strong> All three Horizon Voices are active (${counts.H1} H1, ${counts.H2} H2, ${counts.H3} H3).`;
      }
    }

    const notesEl = $('voice-balance-notes');
    if (document.activeElement !== notesEl) {
      notesEl.value = roomState.voiceNotes || '';
    }

    // Pairs list
    const pairsEl = $('pairs-list');
    if (!roomState.pairs || !roomState.pairs.length) {
      pairsEl.innerHTML = `<div class="card-subtle" style="text-align:center; font-size:12px; color:var(--ink-muted); border-style:dashed;">${isFac ? 'Click <strong>Auto-Pair Now</strong> once check-ins arrive to create In-Room Table Pairs &amp; Online Breakouts.' : 'Your facilitator will generate Cross-Org / Cross-Voice pairs here before Segment 3.'}</div>`;
    } else {
      pairsEl.innerHTML = roomState.pairs.map(pr => `
        <div class="card-subtle" style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px;">
          <div>
            <div style="font-size:13px; font-weight:700;">${escapeHtml(pr.label)}</div>
            <div style="font-size:12px; color:var(--ink-muted); margin-top:2px;">${escapeHtml(pr.members.join('  +  '))}</div>
          </div>
          <span class="pill ${pr.mode === 'Online' ? 'h3-pill' : ''}" style="${pr.mode === 'Room' ? 'border:1px solid var(--border);' : ''}">${pr.mode === 'Room' ? 'In-Room' : 'Online'}</span>
        </div>
      `).join('');
    }
  }

  window.facUpdateVoiceRow = function facUpdateVoiceRow(id, field, val) {
    const row = (roomState.participants || []).find(p => p.id === id);
    if (!row) return;
    const updated = { ...row, [field]: val };
    if (['first', 'second', 'third'].includes(field) && val) {
      ['first', 'second', 'third'].forEach(other => {
        if (other !== field && updated[other] === val) updated[other] = row[field] || '';
      });
    }
    postAction({
      type: 'SUBMIT_VOICE',
      id: updated.id,
      org: updated.org,
      name: updated.name,
      mode: updated.mode,
      first: updated.first,
      second: updated.second,
      third: updated.third
    });
  };

  window.facToggleVoiceMode = function facToggleVoiceMode(id) {
    const row = (roomState.participants || []).find(p => p.id === id);
    if (!row) return;
    facUpdateVoiceRow(id, 'mode', row.mode === 'Room' ? 'Online' : 'Room');
  };

  window.facRemoveVoiceRow = function facRemoveVoiceRow(id) {
    postAction({ type: 'REMOVE_PARTICIPANT_ROW', id });
  };

  // ==================== SEGMENT 2: H1 MEL SCAN ====================
  function renderSeg2() {
    const isFac = identity.role === 'facilitator';
    ['keep', 'friction', 'seed'].forEach(cat => {
      const items = (roomState.melItems || [])
        .filter(i => i.category === cat)
        .sort((a, b) => b.votes - a.votes);
      $(`count-mel-${cat}`).textContent = String(items.length);
      const col = $(`mel-col-${cat}`);
      if (!items.length) {
        col.innerHTML = `<div class="card-subtle" style="text-align:center; font-size:12px; color:var(--ink-muted); border-style:dashed;">No observations yet. Submit one above!</div>`;
        return;
      }
      col.innerHTML = items.map(item => `
        <div class="card-subtle stack-sm">
          <p style="font-size:13px;">${escapeHtml(item.text)}</p>
          <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:6px; padding-top:6px; border-top:1px solid var(--border); font-size:12px;">
            <span style="color:var(--ink-muted); font-weight:600;">${escapeHtml(item.org)}${item.author ? ` · ${escapeHtml(item.author)}` : ''}</span>
            <div style="display:flex; gap:5px; align-items:center;">
              <button type="button" onclick="voteMel('${item.id}')" class="btn btn-sm badge-mono">&#9650; ${item.votes}</button>
              <button type="button" onclick="parkMel('${item.id}')" class="btn btn-sm" title="Park operational item for January 2027">Park</button>
              ${isFac ? `<button type="button" onclick="deleteMel('${item.id}')" class="btn btn-sm" aria-label="Delete">&times;</button>` : ''}
            </div>
          </div>
        </div>
      `).join('');
    });
  }

  window.voteMel = (id) => postAction({ type: 'VOTE_MEL', id });
  window.parkMel = (id) => {
    postAction({ type: 'PARK_MEL', id });
    showToast('Moved item to January 2027 Tactics Parking Lot.');
  };
  window.deleteMel = (id) => postAction({ type: 'DELETE_MEL', id });

  // ==================== SEGMENT 3: 2030 NEWS ====================
  window.setNewsFilter = function setNewsFilter(f) {
    newsFilter = f;
    ['all', 'H3', 'H2', 'H1'].forEach(k => {
      const btn = $(`nf-${k}`);
      if (!btn) return;
      if (k === 'all') btn.className = f === 'all' ? 'btn btn-primary btn-sm' : 'btn btn-sm';
      else btn.style.opacity = (f === 'all' || f === k) ? '1' : '0.45';
    });
    if (roomState) renderSeg3();
  };

  function renderSeg3() {
    const isFac = identity.role === 'facilitator';
    const pairSel = $('news-pair');
    if (document.activeElement !== pairSel) {
      const prev = pairSel.value;
      const opts = (roomState.pairs && roomState.pairs.length)
        ? roomState.pairs.map(p => `${p.label}: ${p.members.join(' + ')}`)
        : ['Table Pair A (In-Room)', 'Table Pair B (In-Room)', 'Breakout 1 (Online)', 'Plenary Submission'];
      pairSel.innerHTML = opts.map(o => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join('') +
        '<option value="Plenary Submission">Plenary Submission</option>';
      if (prev && opts.includes(prev)) pairSel.value = prev;
    }

    const filtered = (roomState.newsItems || [])
      .filter(n => newsFilter === 'all' || n.horizon === newsFilter)
      .sort((a, b) => b.votes - a.votes);
    $('news-count-label').textContent = `(${filtered.length})`;

    const grid = $('news-grid');
    if (!filtered.length) {
      grid.innerHTML = `<div class="card-subtle" style="grid-column:1 / -1; text-align:center; padding:28px; color:var(--ink-muted); border-style:dashed;">No 2030 headlines published yet. Draft your pair's breakthrough front-page story above!</div>`;
      return;
    }

    grid.innerHTML = filtered.map(n => {
      const m = HORIZON_META[n.horizon] || HORIZON_META.H3;
      return `
        <article class="news-card">
          <div class="stack-sm">
            <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:6px; font-size:12px;">
              <span class="pill ${m.pillClass}">${n.horizon} &middot; 2030 EDITION</span>
              <span style="color:var(--ink-muted);">${escapeHtml(n.pair)}</span>
            </div>
            <h4 style="font-size:20px; line-height:1.25;">${escapeHtml(n.headline)}</h4>
            <p style="font-size:13px; color:var(--ink-muted);">${escapeHtml(n.subhead)}</p>
            ${n.quote ? `<blockquote class="news-quote">${escapeHtml(n.quote)}</blockquote>` : ''}
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; padding-top:10px; border-top:1px solid var(--border);">
            <button type="button" onclick="voteNews('${n.id}')" class="btn btn-sm badge-mono">&#9733; Resonates (${n.votes})</button>
            ${isFac ? `<button type="button" onclick="deleteNews('${n.id}')" class="btn btn-sm">Remove</button>` : ''}
          </div>
        </article>
      `;
    }).join('');
  }

  window.voteNews = (id) => postAction({ type: 'VOTE_NEWS', id });
  window.deleteNews = (id) => postAction({ type: 'DELETE_NEWS', id });

  // ==================== SEGMENT 4: ORG PUZZLE ====================
  function shortOrgLabel(name) {
    const map = {
      'Forum for the Future': 'Forum',
      'Oxfam Pilipinas': 'Oxfam PH',
      'FES Philippines': 'FES PH',
      'Ocean Energy Pathway': 'Ocean Energy'
    };
    return map[name] || (name.length > 14 ? `${name.slice(0, 13)}…` : name);
  }

  window.selectPuzzleOrg = function selectPuzzleOrg(orgName) {
    selectedPuzzleOrg = orgName;
    renderSeg4(true);
  };

  function renderSeg4(forceFormSync = false) {
    const orgs = roomState.orgs || DEFAULT_ORGS;
    const cx = 320, cy = 230, rx = 215, ry = 158;
    const coords = orgs.map((name, i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / orgs.length;
      return {
        name,
        short: shortOrgLabel(name),
        x: Math.round(cx + rx * Math.cos(angle)),
        y: Math.round(cy + ry * Math.sin(angle))
      };
    });
    const byName = Object.fromEntries(coords.map(c => [c.name, c]));

    const linksSvg = (roomState.orgLinks || []).map(lk => {
      const a = byName[lk.from];
      const b = byName[lk.to];
      if (!a || !b) return '';
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const active = lk.from === selectedPuzzleOrg || lk.to === selectedPuzzleOrg;
      return `
        <g>
          <line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"
            stroke="${active ? 'var(--blue)' : 'var(--border-strong)'}"
            stroke-width="${active ? '2.5' : '1.4'}"
            stroke-dasharray="${active ? '' : '4 3'}"
            opacity="${active ? '0.95' : '0.75'}"/>
          ${active ? `
            <rect x="${mx - 66}" y="${my - 11}" width="132" height="22" rx="11" fill="var(--surface)" stroke="var(--blue)" stroke-width="1"/>
            <text x="${mx}" y="${my + 4}" text-anchor="middle" fill="var(--ink)" font-size="11">${escapeHtml(lk.label.slice(0, 19))}${lk.label.length > 19 ? '…' : ''}</text>
          ` : ''}
        </g>
      `;
    }).join('');

    const centerSvg = `
      <g>
        <circle cx="320" cy="230" r="46" fill="var(--bg)" stroke="var(--border-strong)" stroke-width="1.5" stroke-dasharray="4 4"/>
        <text x="320" y="226" text-anchor="middle" fill="var(--ink)" font-size="13" font-weight="700" font-family="Georgia, serif">REI PH</text>
        <text x="320" y="244" text-anchor="middle" fill="var(--ink-muted)" font-size="12">2030 Vision</text>
      </g>
    `;

    const nodesSvg = coords.map(c => {
      const info = (roomState.orgRoles && roomState.orgRoles[c.name]) || { horizon: 'H2', role: '' };
      const color = (HORIZON_META[info.horizon] || HORIZON_META.H2).color;
      const isSelected = c.name === selectedPuzzleOrg;
      const hasRole = Boolean(info.role && info.role.trim());
      const safeName = c.name.replace(/'/g, "\\'");
      return `
        <g class="org-node" onclick="selectPuzzleOrg('${safeName}')">
          ${isSelected ? `<circle cx="${c.x}" cy="${c.y}" r="36" fill="${color}" opacity="0.16"/>` : ''}
          <circle class="node-ring" cx="${c.x}" cy="${c.y}" r="27" fill="var(--surface)" stroke="${color}" stroke-width="${isSelected ? '3.5' : '2.2'}"/>
          <text x="${c.x}" y="${c.y + 4}" text-anchor="middle" fill="${color}" font-size="12" font-weight="700">${info.horizon}</text>
          <rect x="${c.x - 62}" y="${c.y + 33}" width="124" height="22" rx="6" fill="var(--surface)" stroke="${isSelected ? color : 'var(--border)'}" stroke-width="1"/>
          <text x="${c.x}" y="${c.y + 48}" text-anchor="middle" fill="var(--ink)" font-size="12" font-weight="${isSelected ? '700' : '600'}">${escapeHtml(c.short)}</text>
          ${hasRole ? `<circle cx="${c.x + 19}" cy="${c.y - 19}" r="6" fill="#72D600" stroke="var(--surface)" stroke-width="1.5"/>` : ''}
        </g>
      `;
    }).join('');

    $('org-puzzle-svg').innerHTML = centerSvg + linksSvg + nodesSvg;

    // Right-hand editor (do not clobber while typing)
    $('puzzle-org-title').textContent = selectedPuzzleOrg;
    const roleObj = (roomState.orgRoles && roomState.orgRoles[selectedPuzzleOrg]) || { horizon: 'H2', role: '', need: '' };
    const roleEl = $('puzzle-org-role');
    const needEl = $('puzzle-org-need');
    const horEl = $('puzzle-org-horizon');
    if (forceFormSync || (document.activeElement !== roleEl && document.activeElement !== needEl && document.activeElement !== horEl)) {
      horEl.value = roleObj.horizon || 'H2';
      roleEl.value = roleObj.role || '';
      needEl.value = roleObj.need || '';
    }

    $('links-count-badge').textContent = `${roomState.orgLinks.length} ${roomState.orgLinks.length === 1 ? 'link' : 'links'}`;
    const listEl = $('puzzle-links-list');
    if (!roomState.orgLinks.length) {
      listEl.innerHTML = `<div class="card-subtle" style="grid-column:1 / -1; text-align:center; font-size:12px; color:var(--ink-muted); border-style:dashed;">No coalition links drawn yet. Connect two organisations above!</div>`;
    } else {
      listEl.innerHTML = roomState.orgLinks.map(lk => `
        <div class="card-subtle" style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <div style="min-width:0;">
            <div style="font-size:13px; font-weight:700;">${escapeHtml(lk.from)} &rarr; ${escapeHtml(lk.to)}</div>
            <div style="font-size:12px; color:var(--ink-muted);">${escapeHtml(lk.label)}</div>
          </div>
          <button type="button" onclick="deleteOrgLink('${lk.id}')" class="btn btn-sm" aria-label="Remove link">&times;</button>
        </div>
      `).join('');
    }
  }

  window.deleteOrgLink = (id) => postAction({ type: 'DELETE_ORG_LINK', id });

  // ==================== SEGMENT 5: JAN 2027 HANDOFF ====================
  function renderSeg5() {
    const nsEl = $('handoff-northstar');
    const qEl = $('handoff-questions');
    if (document.activeElement !== nsEl) nsEl.value = (roomState.handoff && roomState.handoff.northStar) || '';
    if (document.activeElement !== qEl) qEl.value = (roomState.handoff && roomState.handoff.questions) || '';

    const counts = { H1: 0, H2: 0, H3: 0 };
    (roomState.participants || []).forEach(p => { if (counts[p.first] !== undefined) counts[p.first]++; });
    const topMel = [...(roomState.melItems || [])].sort((a, b) => b.votes - a.votes).slice(0, 5);
    const topNews = [...(roomState.newsItems || [])].sort((a, b) => b.votes - a.votes).slice(0, 4);
    const orgs = roomState.orgs || DEFAULT_ORGS;
    const mappedRoles = orgs.filter(o => roomState.orgRoles && roomState.orgRoles[o] && roomState.orgRoles[o].role && roomState.orgRoles[o].role.trim());

    $('handoff-summary-grid').innerHTML = `
      <div class="card stack-sm">
        <div class="seg-eyebrow">1. SteerComm Voice Profile</div>
        <div class="grid-3">
          <div class="card-subtle h1-pill" style="text-align:center;"><div class="badge-mono" style="font-size:20px; font-weight:800;">${counts.H1}</div><div style="font-size:12px;">H1 Stability</div></div>
          <div class="card-subtle h2-pill" style="text-align:center;"><div class="badge-mono" style="font-size:20px; font-weight:800;">${counts.H2}</div><div style="font-size:12px;">H2 Transition</div></div>
          <div class="card-subtle h3-pill" style="text-align:center;"><div class="badge-mono" style="font-size:20px; font-weight:800;">${counts.H3}</div><div style="font-size:12px;">H3 Transform</div></div>
        </div>
        <p style="font-size:12px; color:var(--ink-muted);">${roomState.voiceNotes ? escapeHtml(roomState.voiceNotes) : 'No voice balance notes recorded.'}</p>
      </div>

      <div class="card stack-sm">
        <div class="seg-eyebrow">2. 2026 MEL Baseline Signals (${roomState.melItems.length})</div>
        ${topMel.length ? topMel.map(m => `
          <div class="card-subtle" style="display:flex; justify-content:space-between; gap:8px; font-size:12px;">
            <span><strong>[${escapeHtml(m.category.toUpperCase())}]</strong> ${escapeHtml(m.text)} <em style="color:var(--ink-muted);">(${escapeHtml(m.org)})</em></span>
            <span class="badge-mono" style="color:var(--ink-muted);">&#9650;${m.votes}</span>
          </div>
        `).join('') : `<p style="font-size:12px; color:var(--ink-muted);">No baseline signals captured yet.</p>`}
      </div>

      <div class="card stack-sm">
        <div class="seg-eyebrow">3. Shared 2030 Ambition Headlines (${roomState.newsItems.length})</div>
        ${topNews.length ? topNews.map(n => `
          <div class="card-subtle stack-sm">
            <div style="display:flex; justify-content:space-between; font-size:12px;">
              <strong style="color:${(HORIZON_META[n.horizon] || HORIZON_META.H3).color};">${n.horizon}</strong>
              <span class="badge-mono" style="color:var(--ink-muted);">&#9733; ${n.votes}</span>
            </div>
            <div class="serif" style="font-size:15px; font-weight:700;">${escapeHtml(n.headline)}</div>
            <div style="font-size:12px; color:var(--ink-muted);">${escapeHtml(n.subhead)}</div>
          </div>
        `).join('') : `<p style="font-size:12px; color:var(--ink-muted);">No 2030 headlines published yet.</p>`}
      </div>

      <div class="card stack-md">
        <div class="stack-sm">
          <div class="seg-eyebrow">4. 2030 Coalition Roles (${mappedRoles.length}/${orgs.length}) &amp; Links (${roomState.orgLinks.length})</div>
          ${mappedRoles.length ? mappedRoles.map(o => {
            const r = roomState.orgRoles[o];
            return `<div class="card-subtle" style="font-size:12px;"><strong>${escapeHtml(o)} (${r.horizon}):</strong> <span style="color:var(--ink-muted);">${escapeHtml(r.role)}</span></div>`;
          }).join('') : `<p style="font-size:12px; color:var(--ink-muted);">No organisation roles saved yet.</p>`}
        </div>
        <div class="stack-sm" style="padding-top:12px; border-top:1px solid var(--border);">
          <div style="font-size:12px; font-weight:700; text-transform:uppercase; color:var(--lime-ink);">January 2027 Tactics Parking Lot (${roomState.parkingLot.length})</div>
          ${roomState.parkingLot.length ? roomState.parkingLot.map(pk => `
            <div class="card-subtle" style="font-size:12px;"><strong>${escapeHtml(pk.org)}:</strong> ${escapeHtml(pk.text)}</div>
          `).join('') : `<p style="font-size:12px; color:var(--ink-muted);">No operational tactics parked.</p>`}
        </div>
      </div>
    `;
  }

  function buildMarkdownBrief() {
    const orgs = roomState.orgs || DEFAULT_ORGS;
    const lines = [
      `# Three Horizons Visioning: REI PH SteerComm 2027 — Session Handoff (Room ${roomState.code})`,
      '',
      '**Primary Aim:** Shared 2030 Ambition (preparing January 2027 strategy)',
      '**Core Guardrail:** Stay Out of Tactics — define destination first; save operations for January',
      '',
      '## Plenary Closing Synthesis',
      `- **Shared 2030 North Star:** ${(roomState.handoff && roomState.handoff.northStar) || '_Not yet finalized_'}`,
      `- **Open Questions for January 2027:** ${(roomState.handoff && roomState.handoff.questions) || '_None recorded_'}`,
      '',
      '## 1. Live SteerComm Horizon Voice Log',
      '| Organisation | Participant | Mode | 1st (Primarily) | 2nd Voice | 3rd (Least) |',
      '|---|---|---|---|---|---|',
      ...(roomState.participants || []).map(p => `| ${p.org} | ${p.name || '—'} | ${p.mode} | ${p.first || '—'} | ${p.second || '—'} | ${p.third || '—'} |`),
      '',
      `**Voice Balance Check:** ${roomState.voiceNotes || '—'}`,
      '',
      '## 2. H1 Context — 2026 MEL Baseline Scan',
      ...(roomState.melItems.length
        ? roomState.melItems.map(m => `- **[${m.category.toUpperCase()}]** (${m.org}, ▲${m.votes}): ${m.text}`)
        : ['- _No observations recorded_']),
      '',
      '## 3. 2030 News — Cross-Org Pair Headlines',
      ...(roomState.newsItems.length
        ? roomState.newsItems.map(n => `### ${n.headline} (${n.horizon}, ★${n.votes})\n- *Pair:* ${n.pair}\n- *What changed:* ${n.subhead}${n.quote ? `\n- *Quote:* ${n.quote}` : ''}`)
        : ['- _No headlines published_']),
      '',
      '## 4. Org Puzzle — 2030 Roles & Coalition Links',
      ...orgs.map(o => {
        const r = (roomState.orgRoles && roomState.orgRoles[o]) || {};
        return `- **${o}** (${r.horizon || 'H2'}): ${r.role || '_Not yet defined_'}${r.need ? ` _Needs from partners: ${r.need}_` : ''}`;
      }),
      '',
      '### Mapped Coalition Links',
      ...(roomState.orgLinks.length
        ? roomState.orgLinks.map(l => `- ${l.from} → ${l.to}: ${l.label}`)
        : ['- _No links mapped_']),
      '',
      '## 5. January 2027 Tactics Parking Lot',
      ...(roomState.parkingLot.length
        ? roomState.parkingLot.map(p => `- **${p.org}:** ${p.text}`)
        : ['- _No tactical items parked_'])
    ];
    return lines.join('\n');
  }

  // ==================== OVERLAYS: PARKING, SHARE QR, SETTINGS ====================
  function renderParkingLot() {
    const isFac = identity && identity.role === 'facilitator';
    $('parking-badge').textContent = String((roomState.parkingLot || []).length);
    const list = $('parking-list');
    if (!roomState.parkingLot || !roomState.parkingLot.length) {
      list.innerHTML = `<div class="card-subtle" style="text-align:center; font-size:12px; color:var(--ink-muted); border-style:dashed;">Parking lot is empty. Park operational or budget items here to keep the room in 2030 foresight mode.</div>`;
      return;
    }
    list.innerHTML = roomState.parkingLot.map(pk => `
      <div class="card-subtle" style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; font-size:12px;">
        <div>
          <div style="font-weight:700;">${escapeHtml(pk.org)}${pk.author ? ` · ${escapeHtml(pk.author)}` : ''}</div>
          <p style="color:var(--ink-muted); margin-top:2px;">${escapeHtml(pk.text)}</p>
        </div>
        ${isFac ? `<button type="button" onclick="deleteParking('${pk.id}')" class="btn btn-sm">&times;</button>` : ''}
      </div>
    `).join('');
  }

  window.deleteParking = (id) => postAction({ type: 'DELETE_PARKING', id });

  window.openParkingDrawer = function openParkingDrawer() {
    closeAllOverlays();
    $('modal-backdrop').classList.remove('hidden');
    $('parking-drawer').classList.remove('hidden');
    if (roomState) renderParkingLot();
  };

  function openShareModal() {
    closeAllOverlays();
    const joinUrl = `${BASE_URL}?room=${encodeURIComponent(identity.roomCode)}&role=participant`;
    $('share-room-code').textContent = identity.roomCode;
    $('share-join-url').value = joinUrl;
    $('qr-container').innerHTML = `<img src="${apiUrl(`api/qr?text=${encodeURIComponent(joinUrl)}`)}" alt="QR code to join room ${escapeHtml(identity.roomCode)}" />`;
    $('modal-backdrop').classList.remove('hidden');
    $('share-modal').classList.remove('hidden');
  }

  function openSettingsModal() {
    closeAllOverlays();
    const durs = roomState.durations || {};
    $('set-dur-seg1').value = Math.round((durs.seg1 || 600) / 60);
    $('set-dur-seg2').value = Math.round((durs.seg2 || 600) / 60);
    $('set-dur-seg3').value = Math.round((durs.seg3 || 1800) / 60);
    $('set-dur-seg4').value = Math.round((durs.seg4 || 1800) / 60);
    $('set-dur-seg5').value = Math.round((durs.seg5 || 600) / 60);
    $('set-orgs-textarea').value = (roomState.orgs || DEFAULT_ORGS).join('\n');
    $('modal-backdrop').classList.remove('hidden');
    $('settings-modal').classList.remove('hidden');
  }

  window.closeAllOverlays = function closeAllOverlays() {
    $('modal-backdrop').classList.add('hidden');
    $('parking-drawer').classList.add('hidden');
    $('share-modal').classList.add('hidden');
    $('settings-modal').classList.add('hidden');
  };

  // ==================== MASTER RENDER ====================
  function renderAll() {
    if (!roomState || !identity) return;
    $('live-clients-label').textContent = `${roomState.connectedClients || 1} live`;
    syncOrgSelects();
    renderNavigation();
    renderTimer();
    renderOverview();
    renderSeg1();
    renderSeg2();
    renderSeg3();
    renderSeg4();
    renderSeg5();
    renderParkingLot();
  }

  // ==================== EVENT LISTENERS ====================
  function wireAppEvents() {
    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.addEventListener('click', () => navigateSegment(btn.dataset.tab));
    });

    $('btn-snap-facilitator').addEventListener('click', () => {
      followFacilitator = true;
      if (roomState) localTab = roomState.activeSegment || 'overview';
      renderAll();
    });

    $('btn-toggle-cue').addEventListener('click', () => {
      cueCollapsed = !cueCollapsed;
      renderNavigation();
    });

    $('btn-toggle-theme').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(cur === 'dark' ? 'light' : 'dark');
    });

    $('btn-quick-role-toggle').addEventListener('click', () => {
      if (!identity) return;
      const nextRole = identity.role === 'facilitator' ? 'participant' : 'facilitator';
      enterSession({
        ...identity,
        role: nextRole,
        pin: nextRole === 'facilitator' ? (identity.pin || '2027') : undefined
      });
      showToast(nextRole === 'facilitator' ? 'Switched to Facilitator / Plenary View' : 'Switched to Participant View');
    });

    $('btn-switch-role').addEventListener('click', leaveToLobby);
    $('btn-open-parking').addEventListener('click', openParkingDrawer);
    $('btn-open-share').addEventListener('click', openShareModal);
    $('btn-open-settings').addEventListener('click', openSettingsModal);

    // Facilitator Timer Controls
    $('btn-timer-toggle').addEventListener('click', () => {
      if (!roomState) return;
      postAction({ type: roomState.timer.running ? 'TIMER_PAUSE' : 'TIMER_START' });
    });
    $('btn-timer-plus2').addEventListener('click', () => postAction({ type: 'TIMER_ADJUST', deltaSeconds: 120 }));
    $('btn-timer-reset').addEventListener('click', () => postAction({ type: 'TIMER_RESET', segment: localTab }));

    // Segment 1: My Voice buttons & submit
    document.querySelectorAll('.rank-choice').forEach(btn => {
      btn.addEventListener('click', () => selectMyVoiceRank(btn.dataset.rank, btn.dataset.h));
    });

    $('btn-copy-chat-line').addEventListener('click', () => {
      const txt = $('my-voice-preview').textContent.trim();
      navigator.clipboard?.writeText(txt).then(() => showToast('Copied check-in line!')).catch(() => showToast(txt));
    });

    $('btn-submit-my-voice').addEventListener('click', async () => {
      const org = $('mv-org').value;
      const name = $('mv-name').value.trim();
      const mode = $('mv-mode').value;
      if (!name) {
        showToast('Please enter your name first.');
        $('mv-name').focus();
        return;
      }
      const res = await postAction({
        type: 'SUBMIT_VOICE',
        org,
        name,
        mode,
        first: myVoiceDraft.first,
        second: myVoiceDraft.second,
        third: myVoiceDraft.third
      });
      if (res) showToast('Saved your Horizon Voice to the live board!');
    });

    $('btn-add-voice-row').addEventListener('click', () => {
      postAction({ type: 'ADD_PARTICIPANT_ROW', org: 'Guest / Partner', mode: 'Online' });
    });

    let notesTimeout = null;
    $('voice-balance-notes').addEventListener('input', (e) => {
      clearTimeout(notesTimeout);
      const val = e.target.value;
      notesTimeout = setTimeout(() => postAction({ type: 'SET_VOICE_NOTES', notes: val }), 500);
    });

    $('btn-generate-pairs').addEventListener('click', async () => {
      const res = await postAction({ type: 'GENERATE_PAIRS' });
      if (res) showToast(`Generated ${res.pairs.length} cross-voice pairs!`);
    });

    // Segment 2: MEL submit
    $('form-add-mel').addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = $('mel-text').value.trim();
      if (!text) return;
      const res = await postAction({
        type: 'ADD_MEL',
        category: $('mel-category').value,
        org: $('mel-org').value,
        author: identity.role === 'facilitator' ? 'Facilitator' : identity.name,
        mode: identity.mode || 'Room',
        text
      });
      if (res) {
        $('mel-text').value = '';
        showToast('Posted 2026 observation to live board.');
      }
    });

    // Segment 3: 2030 News submit
    $('form-add-news').addEventListener('submit', async (e) => {
      e.preventDefault();
      const headline = $('news-headline').value.trim();
      const subhead = $('news-subhead').value.trim();
      if (!headline || !subhead) return;
      const res = await postAction({
        type: 'ADD_NEWS',
        pair: $('news-pair').value,
        horizon: $('news-horizon').value,
        headline,
        subhead,
        quote: $('news-quote').value.trim(),
        author: identity.name || ''
      });
      if (res) {
        $('news-headline').value = '';
        $('news-subhead').value = '';
        $('news-quote').value = '';
        showToast('Published 2030 headline!');
      }
    });

    // Segment 4: Org Puzzle save role & add link
    $('btn-save-org-role').addEventListener('click', async () => {
      const res = await postAction({
        type: 'SAVE_ORG_ROLE',
        org: selectedPuzzleOrg,
        horizon: $('puzzle-org-horizon').value,
        role: $('puzzle-org-role').value.trim(),
        need: $('puzzle-org-need').value.trim()
      });
      if (res) showToast(`Saved 2030 role for ${selectedPuzzleOrg}.`);
    });

    $('form-add-link').addEventListener('submit', async (e) => {
      e.preventDefault();
      const from = $('link-from').value;
      const to = $('link-to').value;
      const label = $('link-label').value.trim();
      if (from === to) {
        showToast('Choose two different organisations.');
        return;
      }
      const res = await postAction({ type: 'ADD_ORG_LINK', from, to, label });
      if (res) {
        $('link-label').value = '';
        showToast(`Connected ${from} → ${to}.`);
      }
    });

    // Segment 5: Handoff save & exports
    $('btn-save-handoff').addEventListener('click', async () => {
      const res = await postAction({
        type: 'UPDATE_HANDOFF',
        northStar: $('handoff-northstar').value.trim(),
        questions: $('handoff-questions').value.trim()
      });
      if (res) showToast('Saved plenary closing synthesis.');
    });

    $('btn-copy-md').addEventListener('click', () => {
      const md = buildMarkdownBrief();
      navigator.clipboard?.writeText(md)
        .then(() => showToast('Copied January 2027 Markdown Brief!'))
        .catch(() => showToast('Use Download .md instead.'));
    });

    $('btn-download-md').addEventListener('click', () => {
      const blob = new Blob([buildMarkdownBrief()], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `REI-PH-SteerComm-2027-${roomState.code}-Handoff.md`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Downloaded Markdown brief.');
    });

    $('btn-export-json').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(roomState, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rei-ph-3horizons-${roomState.code}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Exported session JSON backup.');
    });

    // Parking Lot form
    $('form-add-parking').addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = $('parking-text').value.trim();
      if (!text) return;
      const res = await postAction({
        type: 'ADD_PARKING',
        org: $('parking-org').value,
        author: identity.name || '',
        text
      });
      if (res) {
        $('parking-text').value = '';
        showToast('Parked for January 2027 operations.');
      }
    });

    // Share modal copy link
    $('btn-copy-join-url').addEventListener('click', () => {
      const url = $('share-join-url').value;
      navigator.clipboard?.writeText(url)
        .then(() => showToast('Copied participant join link!'))
        .catch(() => showToast(url));
    });

    // Settings modal save, dry-run & reset
    $('form-session-settings').addEventListener('submit', async (e) => {
      e.preventDefault();
      const orgs = $('set-orgs-textarea').value.split('\n').map(s => s.trim()).filter(Boolean);
      const durations = {
        seg1: Number($('set-dur-seg1').value) || 10,
        seg2: Number($('set-dur-seg2').value) || 10,
        seg3: Number($('set-dur-seg3').value) || 30,
        seg4: Number($('set-dur-seg4').value) || 30,
        seg5: Number($('set-dur-seg5').value) || 10
      };
      const res = await postAction({ type: 'UPDATE_SETTINGS', durations, orgs });
      if (res) {
        closeAllOverlays();
        showToast('Updated segment timings and organisations!');
      }
    });

    $('btn-load-dry-run').addEventListener('click', async () => {
      const res = await postAction({ type: 'LOAD_DRY_RUN' });
      if (res) {
        closeAllOverlays();
        showToast('Loaded generic foresight dry-run sample.');
      }
    });

    $('btn-reset-room').addEventListener('click', async () => {
      if (!window.confirm('Reset all responses in this room to a blank live session?')) return;
      const res = await postAction({ type: 'RESET_ROOM' });
      if (res) {
        closeAllOverlays();
        showToast('Room cleared — ready for live session!');
      }
    });

    // Escape closes overlays
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllOverlays();
    });
  }

  // ==================== INIT ====================
  initTheme();
  wireAppEvents();
  setupLobby();
})();
