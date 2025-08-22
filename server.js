const path = require('path');
const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

let nextId = 1;

function broadcast(obj, except) {
  const msg = JSON.stringify(obj);
  for (const client of wss.clients) {
    if (client.readyState === 1 && client !== except) {
      client.send(msg);
    }
  }
}

wss.on('connection', (ws) => {
  ws.id = nextId++;
  ws.name = 'Anonymous';
  ws.isAlive = true;

  ws.on('pong', () => (ws.isAlive = true));

  // Let the new client know how many are online
  ws.send(JSON.stringify({ type: 'presence', online: wss.clients.size }));

  ws.on('message', (raw) => {
    let data;
    try { data = JSON.parse(raw); } catch { return; }

    if (data.type === 'hello') {
      ws.name = String(data.name || 'Anonymous').slice(0, 32);
      broadcast({ type: 'presence', online: wss.clients.size, who: ws.name, event: 'join' });
      return;
    }

    if (data.type === 'typing') {
      // Notify others that this user is typing
      broadcast({ type: 'typing', id: ws.id, name: ws.name }, ws);
      return;
    }

    if (data.type === 'chat') {
      const text = String(data.text || '').slice(0, 1000);
      if (!text.trim()) return;
      const payload = { type: 'chat', id: ws.id, name: ws.name, text, ts: Date.now() };
      broadcast(payload);
      return;
    }
  });

  ws.on('close', () => {
    broadcast({ type: 'presence', online: wss.clients.size, who: ws.name, event: 'leave' });
  });
});

// Keep connections healthy
const interval = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (ws.isAlive === false) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

wss.on('close', () => clearInterval(interval));

server.listen(PORT, () => {
  console.log(`HelloChat running on http://localhost:${PORT}`);
});
