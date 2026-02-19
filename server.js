// ─────────────────────────────────────────────
//  NOVA Messenger - WebSocket Server
//  اجرا: node server.js
//  پورت پیش‌فرض: 8080
// ─────────────────────────────────────────────
const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8080;

// HTTP server (برای serve کردن فایل HTML)
const httpServer = http.createServer((req, res) => {
  const filePath = path.join(__dirname, 'index.html');
  if (req.url === '/' || req.url === '/index.html') {
    fs.readFile(filePath, (err, data) => {
      if (err) { res.writeHead(404); res.end('File not found'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    });
  } else {
    res.writeHead(404); res.end();
  }
});

// WebSocket server
const wss = new WebSocket.Server({ server: httpServer });

// State
const clients = new Map(); // ws -> { id, name, avatar, gradClass, status }

function broadcast(data, excludeWs = null) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(ws => {
    if (ws !== excludeWs && ws.readyState === WebSocket.OPEN) {
      ws.send(msg);
    }
  });
}

function sendTo(ws, data) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}

function getUserList() {
  return Array.from(clients.values()).map(u => ({
    id: u.id, name: u.name, avatar: u.avatar,
    gradClass: u.gradClass, status: u.status
  }));
}

wss.on('connection', (ws) => {
  console.log('اتصال جدید');

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    switch (msg.type) {

      // کاربر وارد شد
      case 'join': {
        const user = {
          id: msg.id || ('u_' + Date.now() + '_' + Math.random().toString(36).substr(2,5)),
          name: msg.name,
          avatar: msg.avatar,
          gradClass: msg.gradClass || '',
          status: 'online',
          ws
        };
        clients.set(ws, user);

        // به خودش بگو خوش اومدی + لیست کاربران
        sendTo(ws, { type: 'welcome', myId: user.id, users: getUserList() });

        // به بقیه بگو یه نفر اومد
        broadcast({ type: 'user_joined', user: { id:user.id, name:user.name, avatar:user.avatar, gradClass:user.gradClass, status:'online' } }, ws);

        console.log(`✓ ${user.name} وارد شد | آنلاین: ${clients.size}`);
        break;
      }

      // ارسال پیام خصوصی
      case 'private_msg': {
        const sender = clients.get(ws);
        if (!sender) return;

        // پیدا کردن گیرنده
        let targetWs = null;
        clients.forEach((u, w) => { if (u.id === msg.toId) targetWs = w; });

        const packet = {
          type: 'private_msg',
          fromId: sender.id,
          fromName: sender.name,
          fromAvatar: sender.avatar,
          fromGradClass: sender.gradClass,
          text: msg.text,
          time: new Date().toLocaleTimeString('fa', { hour: '2-digit', minute: '2-digit' })
        };

        if (targetWs) sendTo(targetWs, packet);
        // تأییدیه به فرستنده
        sendTo(ws, { type: 'msg_sent', toId: msg.toId, text: msg.text, time: packet.time });
        break;
      }

      // درخواست دوستی
      case 'friend_request': {
        const from = clients.get(ws);
        if (!from) return;
        let targetWs = null;
        clients.forEach((u, w) => { if (u.id === msg.toId) targetWs = w; });
        if (targetWs) sendTo(targetWs, { type: 'friend_request', fromId: from.id, fromName: from.name, fromAvatar: from.avatar, fromGradClass: from.gradClass });
        break;
      }

      // قبول درخواست دوستی
      case 'friend_accept': {
        const accepter = clients.get(ws);
        if (!accepter) return;
        let targetWs = null;
        clients.forEach((u, w) => { if (u.id === msg.toId) targetWs = w; });
        if (targetWs) sendTo(targetWs, { type: 'friend_accepted', byId: accepter.id, byName: accepter.name, byAvatar: accepter.avatar, byGradClass: accepter.gradClass });
        break;
      }

      // تایپینگ
      case 'typing': {
        const typer = clients.get(ws);
        if (!typer) return;
        let targetWs = null;
        clients.forEach((u, w) => { if (u.id === msg.toId) targetWs = w; });
        if (targetWs) sendTo(targetWs, { type: 'typing', fromId: typer.id, isTyping: msg.isTyping });
        break;
      }

      // تغییر وضعیت
      case 'status_change': {
        const user = clients.get(ws);
        if (!user) return;
        user.status = msg.status;
        broadcast({ type: 'user_status', userId: user.id, status: msg.status });
        break;
      }
    }
  });

  ws.on('close', () => {
    const user = clients.get(ws);
    if (user) {
      console.log(`✗ ${user.name} رفت`);
      clients.delete(ws);
      broadcast({ type: 'user_left', userId: user.id });
    }
  });

  ws.on('error', (err) => console.error('خطا:', err.message));
});

httpServer.listen(PORT, () => {
  console.log(`\n🚀 NOVA Server روشنه!`);
  console.log(`🌐 آدرس: http://localhost:${PORT}`);
  console.log(`📡 WebSocket: ws://localhost:${PORT}`);
  console.log(`\nبرای دیدن چت: مرورگر رو باز کن و برو به http://localhost:${PORT}\n`);
});
