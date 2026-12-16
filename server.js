const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const mongoose = require("mongoose");
const QRCode = require("qrcode");
const pino = require("pino");
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} = require("@whiskeysockets/baileys");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI || "";

app.use(express.json());
app.use(express.static(__dirname));

// MongoDB Schema (User session state & logs)
const UserSessionSchema = new mongoose.Schema({
  jid: { type: String, unique: true },
  step: { type: String, default: "MAIN" },
  updatedAt: { type: Date, default: Date.now }
});
const UserSession = mongoose.model("UserSession", UserSessionSchema);

let sock = null;
let latestQR = null;
let latestPairingCode = null;
let connectionStatus = "Disconnected";

const BOT_HEADER = `*TB WHATSAPP BOT* 🤖\n*NEXT LEVEL COMBINED MATHS*\nEng | *THARAKA B. JAYATHILAKE*\n🌐 *TBMATHS.LK*`;

const MAIN_MENU = `${BOT_HEADER}

ආයුබෝවන්! ඔබට අවශ්‍ය තොරතුර අංකයෙන් තෝරන්න:

1️⃣ *2027 Class Schedule* (සියලුම පන්ති කාලසටහන)
2️⃣ *Main Revision* (ගම්පහ / නුගේගොඩ / රත්නපුර)
3️⃣ *Theory & Paper Discussions* (2027 & 2028)
4️⃣ *Special Sessions* (Speed Revision / Upside Down / Short & Sweet)
5️⃣ *TBMATHS.LK Web Details*

_"menu"_ හෝ *"0"* ටයිප් කර නැවත ප්‍රධාන මෙනුවට එන්න.`;

const FULL_SCHEDULE = `${BOT_HEADER}

📅 *2027 Class Schedule*

*Main Revision-:*
• බ්‍රහස්පතින්දා 8.00am - 5.00pm ගම්පහ
• සිකුරාදා 8.00am - 5.00pm නුගේගොඩ
• සදුදා 8.00am - 5.00pm රත්නපුර

*Speed Revision-:*
• බදාදා 8.00am - 1.00pm

*Upside Down -:*
• අගහරුවදා 7.00pm

*Short and Sweet-:*
• බ්‍රහස්පතින්දා 2.00pm - 3.30pm

*Full Paper Discussion-:*
• අගහරුවදා 8.00am - 1.00pm

*Revision Paper Discussion-:*
• සදුදා 2.00pm - 3.30pm

*Theory Classes-:*
• 2027 Theory - බදාදා 8.00am - 1.00pm
• 2028 Theory Class - බදාදා 2.00pm - 5.30pm
• 2028 Level Up paper Discussion බදාදා 7.30pm

🌐 *TBMATHS.LK*`;

const MAIN_REVISION_MSG = `${BOT_HEADER}

📌 *Main Revision-: Classes*
• බ්‍රහස්පතින්දා 8.00am - 5.00pm *ගම්පහ*
• සිකුරාදා 8.00am - 5.00pm *නුගේගොඩ*
• සදුදා 8.00am - 5.00pm *රත්නපුර*

0️⃣ ප්‍රධාන මෙනුවට (Main Menu)`;

const THEORY_PAPERS_MSG = `${BOT_HEADER}

📚 *Theory & Paper Discussions*
• *2027 Theory* - බදාදා 8.00am - 1.00pm
• *2028 Theory Class* - බදාදා 2.00pm - 5.30pm
• *2028 Level Up paper Discussion* - බදාදා 7.30pm
• *Full Paper Discussion-* - අගහරුවදා 8.00am - 1.00pm
• *Revision Paper Discussion-* - සදුදා 2.00pm - 3.30pm

0️⃣ ප්‍රධාන මෙනුවට (Main Menu)`;

const SPECIAL_SESSIONS_MSG = `${BOT_HEADER}

⚡ *Special Sessions*
• *Speed Revision-:* බදාදා 8.00am - 1.00pm
• *Upside Down -:* අගහරුවදා 7.00pm
• *Short and Sweet-:* බ්‍රහස්පතින්දා 2.00pm - 3.30pm

0️⃣ ප්‍රධාන මෙනුවට (Main Menu)`;

const WEB_DETAILS_MSG = `${BOT_HEADER}

🌐 *TBMATHS.LK Web Details*
• Website: *https://tbmaths.lk*
• Subject: *NEXT LEVEL COMBINED MATHS (Eng)*
• Lecturer: *THARAKA B. JAYATHILAKE*

0️⃣ ප්‍රධාන මෙනුවට (Main Menu)`;

async function connectDB() {
  if (!MONGODB_URI) {
    console.warn("MONGODB_URI is not set. Running without DB persistence.");
    return;
  }
  await mongoose.connect(MONGODB_URI);
  console.log("MongoDB connected");
}

function getMessageText(msg) {
  return (
    msg.message?.conversation ||
    msg.message?.extendedTextMessage?.text ||
    msg.message?.buttonsResponseMessage?.selectedButtonId ||
    msg.message?.listResponseMessage?.singleSelectReply?.selectedRowId ||
    ""
  ).trim();
}

async function startBot() {
  connectionStatus = "Connecting...";
  io.emit("status", { status: connectionStatus, qr: latestQR, pairingCode: latestPairingCode });

  const { state, saveCreds } = await useMultiFileAuthState("./auth_tb_bot");
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({
    version,
    logger: pino({ level: "silent" }),
    auth: state,
    printQRInTerminal: false,
    browser: ["TB WHATSAPP BOT", "Chrome", "1.0.0"]
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      latestQR = await QRCode.toDataURL(qr);
      connectionStatus = "QR Ready - Scan with WhatsApp";
      io.emit("qr", { qr: latestQR, status: connectionStatus });
    }

    if (connection === "open") {
      latestQR = null;
      latestPairingCode = null;
      connectionStatus = "Connected (TB WHATSAPP BOT Online)";
      io.emit("connected", { status: connectionStatus });
    } else if (connection === "close") {
      connectionStatus = "Disconnected";
      io.emit("status", { status: connectionStatus, qr: latestQR, pairingCode: latestPairingCode });
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      if (statusCode !== DisconnectReason.loggedOut) {
        setTimeout(startBot, 3000);
      }
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;

    const jid = msg.key.remoteJid;
    if (!jid || jid.endsWith("@g.us")) return;

    const text = getMessageText(msg).toLowerCase();
    let reply = MAIN_MENU;

    if (text === "0" || text === "menu" || text === "hi" || text === "hello") {
      reply = MAIN_MENU;
    } else if (text === "1" || text.includes("schedule") || text.includes("2027")) {
      reply = FULL_SCHEDULE;
    } else if (text === "2" || text.includes("revision")) {
      reply = MAIN_REVISION_MSG;
    } else if (text === "3" || text.includes("theory") || text.includes("paper")) {
      reply = THEORY_PAPERS_MSG;
    } else if (text === "4" || text.includes("speed") || text.includes("upside") || text.includes("short")) {
      reply = SPECIAL_SESSIONS_MSG;
    } else if (text === "5" || text.includes("web") || text.includes("tbmaths")) {
      reply = WEB_DETAILS_MSG;
    }

    if (mongoose.connection.readyState === 1) {
      await UserSession.findOneAndUpdate(
        { jid },
        { step: text || "MAIN", updatedAt: new Date() },
        { upsert: true }
      );
    }

    await sock.sendMessage(jid, { text: reply });
  });
}

// Request Pairing Code via API / Socket
app.post("/api/pairing-code", async (req, res) => {
  try {
    const cleanNumber = String(req.body.phoneNumber || "").replace(/\D/g, "");
    if (!cleanNumber || cleanNumber.length < 9) {
      return res.status(400).json({ error: "වලංගු WhatsApp අංකයක් ඇතුළත් කරන්න (උදා: 94771234567)." });
    }
    if (!sock) {
      return res.status(503).json({ error: "Bot socket තවම ආරම්භ වී නැත. තත්පර කිහිපයකින් නැවත උත්සාහ කරන්න." });
    }
    const code = await sock.requestPairingCode(cleanNumber);
    latestPairingCode = code;
    connectionStatus = "Pairing Code Generated";
    io.emit("pairingCode", { pairingCode: code, status: connectionStatus });
    res.json({ pairingCode: code });
  } catch (err) {
    res.status(500).json({ error: err.message || "Pairing code ලබා ගැනීමට නොහැකි විය." });
  }
});

app.get("/api/state", (req, res) => {
  res.json({
    status: connectionStatus,
    qr: latestQR,
    pairingCode: latestPairingCode
  });
});

io.on("connection", (socket) => {
  socket.emit("status", {
    status: connectionStatus,
    qr: latestQR,
    pairingCode: latestPairingCode
  });
});

(async () => {
  await connectDB();
  server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    startBot();
  });
})();
