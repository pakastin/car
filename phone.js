(() => {
  const phone = document.querySelector('.phone');
  const panel = document.querySelector('.pair');
  const status = panel.querySelector('.status');
  const qr = panel.querySelector('img');
  const connect = panel.querySelector('.connect');
  const end = panel.querySelector('.end');
  let session;

  // Tapping these buttons shouldn't start a swipe.
  for (const el of [phone, panel]) {
    el.ontouchstart = el.ontouchend = e => e.stopPropagation();
  }
  phone.hidden = false;
  phone.onclick = () => {
    phone.hidden = true;
    panel.hidden = false;
    status.textContent = 'Connect runs the latest code from controller.plus for pairing and input. Its phone page counts usage unless GPC or Do Not Track is on.';
  };

  function stop(message) {
    const old = session;
    session = null;
    window.getPhoneControls = null;
    qr.hidden = true;
    qr.onerror = null;
    qr.removeAttribute('src');
    status.textContent = message || '';
    phone.hidden = !!message;
    panel.hidden = !message;
    connect.hidden = false;
    connect.textContent = message ? 'Retry' : 'Connect';
    end.textContent = 'Close';
    if (old) {
      clearTimeout(old.timer);
      old.controller.abort();
      old.players?.close();
      old.room?.close();
    }
  }

  end.onclick = () => stop();
  window.addEventListener('pagehide', () => stop());

  function showControls() {
    if (!session?.driver) return;
    session.room.view(session.driver.id, document.querySelector('.name') ? {
      kind: 'waiting', title: 'Red car', text: 'Press Play! on the game screen.'
    } : {
      kind: 'gamepad', title: 'Red car', modes: ['gamepad'],
      layout: 'compact', move: 'stick', captions: { 'stick.left': 'Steer' },
      hint: 'Up gas, down reverse',
      buttons: [{ id: 'face.south', label: 'Shoot' }]
    });
  }

  document.querySelector('form')?.addEventListener('submit', showControls);

  connect.onclick = async () => {
    connect.hidden = true;
    end.textContent = 'End session';
    status.textContent = 'Connecting…';
    const attempt = { controller: new AbortController() };
    session = attempt;
    const fail = () => {
      if (session === attempt) stop('Could not connect the phone. Try again in a minute.');
    };
    const timeout = () => stop('Phone connection timed out.');
    attempt.timer = setTimeout(timeout, 20000);
    try {
      const { createRoom, trackPlayers, movement } = await import('https://controller.plus/sdk/src/relay-host.mjs');
      if (session !== attempt) return;
      const room = await createRoom({
        game: { id: 'car-js', name: 'Red car' },
        maxPlayers: 1, localControllers: false, relay: 'https://controller.plus',
        fetchImpl: (url, options) => fetch(url, { ...options, signal: attempt.controller.signal })
      });
      if (session !== attempt) return room.close();
      attempt.room = room;
      qr.onerror = () => {
        qr.hidden = true;
        if (!room.joinCode && !attempt.driver) fail();
      };
      qr.src = 'data:image/svg+xml,' + encodeURIComponent(room.qrSVG);
      room.on('error', ({ code }) => {
        if (code || attempt.players.online) fail();
      });
      room.on('event', ({ playerId, event }) => {
        if (event === 'controller-leave' && playerId === attempt.driver?.id) stop();
      });
      attempt.players = trackPlayers(room, {
        changed(players) {
          // Keep the first seat through drops, never hand it to a replacement.
          attempt.driver ||= players.values().next().value;
          const p = attempt.driver;
          if (p && !players.has(p.id)) return stop('Phone seat expired.');
          clearTimeout(attempt.timer);
          qr.hidden = !!p || !players.online;
          if (!players.online || (p && !p.connected)) {
            status.textContent = 'Reconnecting…' + (p ? ' Driver 1 · ' + p.name : '');
            attempt.timer = setTimeout(timeout, players.online ? 300000 : 20000);
          } else if (p) {
            status.textContent = 'Paired · Driver 1 · ' + p.name;
          } else {
            status.textContent = 'Scan and choose Join in your browser.' +
              (room.joinCode ? ' Or enter ' + room.joinCode + ' at controller.plus.' : '');
            attempt.timer = setTimeout(timeout, 120000);
          }
        },
        joined(p) {
          attempt.driver ||= p;
          if (p === attempt.driver) showControls();
        }
      });

      window.getPhoneControls = () => {
        const p = attempt.driver;
        if (!attempt.players.online || !p?.connected) return;
        const [x, y] = movement(p.input);
        return {
          up: Math.max(0, -y), down: Math.max(0, y),
          left: Math.max(0, -x), right: Math.max(0, x),
          shoot: p.input.buttons[0] > 0
        };
      };
    } catch {
      fail();
    }
  };
})();
