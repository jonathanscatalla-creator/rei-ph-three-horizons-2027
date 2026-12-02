'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { createAppServer } = require('../server');
const { createMatrix, generateQrSvg } = require('../lib/qr');

function startTestServer(dataDir, facilitatorPin = '2027') {
  return new Promise((resolve) => {
    const { server, store } = createAppServer({ dataDir, facilitatorPin });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        server,
        store,
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

test('QR code generator produces valid ISO matrices and SVG for join URLs', () => {
  const shortM = createMatrix('https://example.com/?room=REI2027');
  assert.equal(shortM.size, 29); // Version 3 (33 bytes fits v3 max 53)
  // Check top-left finder pattern center (3,3) is dark and ring (1,1) is light
  assert.equal(shortM.grid[3][3], 1);
  assert.equal(shortM.grid[1][1], 0);
  assert.equal(shortM.grid[0][0], 1);

  const svg = generateQrSvg('https://rei-ph-three-horizons-2027.onrender.com/?room=REI2027');
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.includes('<path d="M'));
  assert.ok(svg.endsWith('</svg>'));
});

test('Full workshop API, facilitator auth, SSE broadcast, and persistence', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rei-3h-test-'));
  const app = await startTestServer(tmpDir, '9999');

  try {
    // 1. Health & QR endpoints
    const health = await fetch(`${app.baseUrl}/api/health`).then(r => r.json());
    assert.equal(health.ok, true);

    const qrRes = await fetch(`${app.baseUrl}/api/qr?text=${encodeURIComponent('https://example.com/?room=REI2027')}`);
    assert.equal(qrRes.status, 200);
    assert.ok((await qrRes.text()).includes('<svg'));

    // 2. Facilitator auth check
    const badAuth = await fetch(`${app.baseUrl}/api/auth/facilitator`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: 'wrong' })
    });
    assert.equal(badAuth.status, 401);

    const goodAuth = await fetch(`${app.baseUrl}/api/auth/facilitator`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' })
    });
    assert.equal(goodAuth.status, 200);

    // 3. Participant cannot invoke facilitator-only actions
    const forbiddenRes = await fetch(`${app.baseUrl}/api/rooms/STEER1/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'SET_SEGMENT', segment: 'seg3' })
    });
    assert.equal(forbiddenRes.status, 403);

    // 4. Open an SSE listener before submitting actions
    const ssePromise = new Promise((resolve, reject) => {
      const req = http.get(`${app.baseUrl}/api/rooms/STEER1/events`, (res) => {
        let buf = '';
        res.on('data', (chunk) => {
          buf += chunk.toString('utf8');
          const events = buf.split('\n\n').filter(Boolean);
          for (const ev of events) {
            if (ev.includes('event: state')) {
              const dataLine = ev.split('\n').find(l => l.startsWith('data: '));
              if (dataLine) {
                const snap = JSON.parse(dataLine.slice(6));
                if (snap.participants.some(p => p.name === 'Mina R.' && p.first === 'H2')) {
                  req.destroy();
                  resolve(snap);
                  return;
                }
              }
            }
          }
        });
      });
      req.on('error', (err) => {
        if (err.code !== 'ECONNRESET') reject(err);
      });
      setTimeout(() => { req.destroy(); reject(new Error('SSE broadcast timed out')); }, 4000);
    });

    // Give SSE connection a brief moment to register
    await new Promise(r => setTimeout(r, 80));

    // 5. Participant submits Horizon Voice
    const voiceRes = await fetch(`${app.baseUrl}/api/rooms/STEER1/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'SUBMIT_VOICE',
        org: 'The CentRE',
        name: 'Mina R.',
        mode: 'Room',
        first: 'H2',
        second: 'H3'
      })
    });
    assert.equal(voiceRes.status, 200);
    const voiceSnap = await voiceRes.json();
    const mina = voiceSnap.participants.find(p => p.name === 'Mina R.');
    assert.equal(mina.third, 'H1'); // Auto-filled remaining horizon!

    // Verify SSE subscriber received live broadcast
    const sseSnap = await ssePromise;
    assert.ok(sseSnap.participants.some(p => p.name === 'Mina R.' && p.third === 'H1'));

    // 6. Facilitator paces segment, starts timer, adds second voice & auto-pairs
    const facHeaders = { 'Content-Type': 'application/json', 'x-facilitator-pin': '9999' };

    await fetch(`${app.baseUrl}/api/rooms/STEER1/actions`, {
      method: 'POST',
      headers: facHeaders,
      body: JSON.stringify({
        type: 'SUBMIT_VOICE',
        org: 'Forum for the Future',
        name: 'Jonathan',
        mode: 'Room',
        first: 'H3',
        second: 'H2',
        third: 'H1'
      })
    });

    const pairSnap = await fetch(`${app.baseUrl}/api/rooms/STEER1/actions`, {
      method: 'POST',
      headers: facHeaders,
      body: JSON.stringify({ type: 'GENERATE_PAIRS' })
    }).then(r => r.json());
    assert.ok(pairSnap.pairs.length >= 1);
    assert.ok(pairSnap.pairs.some(p => p.members.some(m => m.includes('1st:') && m.includes('2nd:'))));

    // Update settings with H1 pre-read URL
    const setSnap = await fetch(`${app.baseUrl}/api/rooms/STEER1/actions`, {
      method: 'POST',
      headers: facHeaders,
      body: JSON.stringify({ type: 'UPDATE_SETTINGS', preReadUrl: 'https://docs.google.com/document/d/example-h1' })
    }).then(r => r.json());
    assert.equal(setSnap.preReadUrl, 'https://docs.google.com/document/d/example-h1');

    const segSnap = await fetch(`${app.baseUrl}/api/rooms/STEER1/actions`, {
      method: 'POST',
      headers: facHeaders,
      body: JSON.stringify({ type: 'SET_SEGMENT', segment: 'seg3' })
    }).then(r => r.json());
    assert.equal(segSnap.activeSegment, 'seg3');

    // 7. Submit MEL (with voice anchor & prompt), News (with REI PH 2030 role), Org Role + Confirm, Parking, Closing Reflection, Handoff
    await fetch(`${app.baseUrl}/api/rooms/STEER1/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'ADD_MEL',
        category: 'keep',
        promptKey: 'more_of',
        org: 'ICSC',
        voicePrimary: 'H2',
        voiceSecondary: 'H3',
        text: 'Coalition solidarity'
      })
    });
    await fetch(`${app.baseUrl}/api/rooms/STEER1/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'ADD_NEWS',
        pair: 'Table Pair A',
        horizon: 'H3',
        headline: 'Responsible Clean Energy Standard Adopted',
        subhead: 'Every project co-designed with host communities.',
        reiPhRole2030: 'REI PH convened communities, agencies, and developers to co-author national norms.'
      })
    });
    await fetch(`${app.baseUrl}/api/rooms/STEER1/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'TOGGLE_ORG_CONFIRMED', org: 'The CentRE' })
    });
    await fetch(`${app.baseUrl}/api/rooms/STEER1/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'ADD_PARKING', org: 'BHRRC', text: 'Q1 budget schedule' })
    });
    await fetch(`${app.baseUrl}/api/rooms/STEER1/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'ADD_CLOSING_REFLECTION',
        org: 'Oxfam Pilipinas',
        author: 'Mina R.',
        mode: 'Online',
        voicePrimary: 'H2',
        voiceSecondary: 'H3',
        text: 'Excited to carry our shared H3 co-ownership vision into January 2027.'
      })
    });
    const finalSnap = await fetch(`${app.baseUrl}/api/rooms/STEER1/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'UPDATE_HANDOFF', northStar: 'Just & nature-positive 2030', questions: 'Top 2 bets?' })
    }).then(r => r.json());

    assert.equal(finalSnap.melItems.length, 1);
    assert.equal(finalSnap.melItems[0].voicePrimary, 'H2');
    assert.equal(finalSnap.melItems[0].promptKey, 'more_of');
    assert.equal(finalSnap.newsItems.length, 1);
    assert.ok(finalSnap.newsItems[0].reiPhRole2030.includes('REI PH'));
    assert.equal(finalSnap.orgRoles['The CentRE'].confirmed, true);
    assert.equal(finalSnap.parkingLot.length, 1);
    assert.equal(finalSnap.closingReflections.length, 1);
    assert.equal(finalSnap.handoff.northStar, 'Just & nature-positive 2030');
  } finally {
    await app.close();
  }

  // 8. Verify JSON disk persistence across restart
  const restarted = await startTestServer(tmpDir, '9999');
  try {
    const persisted = await fetch(`${restarted.baseUrl}/api/rooms/STEER1`).then(r => r.json());
    assert.equal(persisted.activeSegment, 'seg3');
    assert.equal(persisted.preReadUrl, 'https://docs.google.com/document/d/example-h1');
    assert.equal(persisted.newsItems.length, 1);
    assert.equal(persisted.closingReflections.length, 1);
    assert.equal(persisted.orgRoles['The CentRE'].confirmed, true);
    assert.equal(persisted.handoff.northStar, 'Just & nature-positive 2030');
  } finally {
    await restarted.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
