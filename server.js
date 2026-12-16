const express = require("express");
const http = require("http");
const path = require("path");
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
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin123";

app.use(express.json());
app.use(express.static(__dirname));

// Default Bot Content
const DEFAULT_CONFIG = {
  key: "main_config",
  botHeader: `*TB WHATSAPP BOT* 🤖\n*NEXT LEVEL COMBINED MATHS*\nEng | *THARAKA B. JAYATHILAKE*\n🌐 *TBMATHS.LK*`,
  mainMenu: `ආයුබෝවන්! ඔබට අවශ්‍ය තොරතුර අංකයෙන් තෝරන්න:

1️⃣ *2027 Class Schedule* (සියලුම පන්ති කාලසටහන)
2️⃣ *Main Revision* (ගම්පහ / නුගේගොඩ / රත්නපුර)
3️⃣ *Theory & Paper Discussions* (2027 & 2028)
4️⃣ *Special Sessions* (Speed Revision / Upside Down / Short & Sweet)
5️⃣ *TBMATHS.LK Web Details*

_"menu"_ හෝ *"0"* ටයිප් කර නැවත ප්‍රධාන මෙනුවට එන්න.`,
  fullSchedule: `📅 *2027 Class Schedule*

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

🌐 *TBMATHS.LK*`,
  mainRevision: `📌 *Main Revision-: Classes*
• බ්‍රහස්පතින්දා 8.00am - 5.00pm *ගම්පහ*
• සිකුරාදා 8.00am - 5.00pm *නුගේගොඩ*
• සදුදා 8.00am - 5.00pm *රත්නපුර*

0️⃣ ප්‍රධාන මෙනුවට (Main Menu)`,
  theoryPapers: `📚 *Theory & Paper Discussions*
• *2027 Theory* - බදාදා 8.00am - 1.00pm
• *2028 Theory Class* - බදාදා 2.00pm - 5.30pm
• *2028 Level Up paper Discussion* - බදාදා 7.30pm
• *Full Paper Discussion-* - අගහරුවදා 8.00am - 1.00pm
• *Revision Paper Discussion-* - සදුදා 2.00pm - 3.30pm

0️⃣ ප්‍රධාන මෙනුවට (Main Menu)`,
  specialSessions: `⚡ *Special Sessions*
• *Speed Revision-:* බදාදා 8.00am - 1.00pm
• *Upside Down -:* අගහරුවදා 7.00pm
• *Short and Sweet-:* බ්‍රහස්පතින්දා 2.00pm - 3.30pm

0️⃣ ප්‍රධාන මෙනුවට (Main Menu)`,
  webDetails: `🌐 *TBMATHS.LK Web Details*
• Website: *https://tbmaths.lk*
• Subject: *NEXT LEVEL COMBINED MATHS (Eng)*
• Lecturer: *THARAKA B. JAYATHILAKE*

0️⃣ ප්‍රධාන මෙනුවට (Main Menu)`
};

// MongoDB Schemas
const UserSessionSchema = new mongoose.Schema({
  jid: { type: String, unique: true },
  step: { type: String, default: "MAIN" },
  updatedAt: { type: Date, default: Date.now }
});
const UserSession = mongoose.model("UserSession", UserSessionSchema);

const BotConfigSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: "main_config" },
  botHeader: String,
  mainMenu: String,
  fullSchedule: String,
  mainRevision: String,
  theoryPapers: String,
  specialSessions: String,
  webDetails: String,
  updatedAt: { type: Date, default: Date.now }
});
const BotConfig = mongoose.model("BotConfig", BotConfigSchema);

let activeConfig = { ...DEFAULT_CONFIG };
let sock = null;
let latestQR = null;
let latestPairingCode = null;
let connectionStatus = "Disconnected";

async function loadBotConfig() {
  if (mongoose.connection.readyState !== 1) return;
  let doc = await BotConfig.findOne({ key: "main_config" });
  if (!doc) {
    doc = await BotConfig.create(DEFAULT_CONFIG);
  }
  activeConfig = {
    botHeader: doc.botHeader || DEFAULT_CONFIG.botHeader,
    mainMenu: doc.mainMenu || DEFAULT_CONFIG.mainMenu,
    fullSchedule: doc.fullSchedule || DEFAULT_CONFIG.fullSchedule,
    mainRevision: doc.mainRevision || DEFAULT_CONFIG.mainRevision,
    theoryPapers: doc.theoryPapers || DEFAULT_CONFIG.theoryPapers,
    specialSessions: doc.specialSessions || DEFAULT_CONFIG.specialSessions,
    webDetails: doc.webDetails || DEFAULT_CONFIG.webDetails
  };
}

async function connectDB() {
  if (!MONGODB_URI) {
    console.warn("MONGODB_URI is not set. Running with default memory config.");
    return;
  }
  await mongoose.connect(MONGODB_URI);
  console.log("MongoDB connected");
  await loadBotConfig();
}

function formatMessage(body) {
  return `${activeConfig.botHeader}\n\n${body}`;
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
    let body = activeConfig.mainMenu;

    if (text === "0" || text === "menu" || text === "hi" || text === "hello") {
      body = activeConfig.mainMenu;
    } else if (text === "1" || text.includes("schedule") || text.includes("2027")) {
      body = activeConfig.fullSchedule;
    } else if (text === "2" || text.includes("revision")) {
      body = activeConfig.mainRevision;
    } else if (text === "3" || text.includes("theory") || text.includes("paper")) {
      body = activeConfig.theoryPapers;
    } else if (text === "4" || text.includes("speed") || text.includes("upside") || text.includes("short")) {
      body = activeConfig.specialSessions;
    } else if (text === "5" || text.includes("web") || text.includes("tbmaths")) {
      body = activeConfig.webDetails;
    }

    if (mongoose.connection.readyState === 1) {
      await UserSession.findOneAndUpdate(
        { jid },
        { step: text || "MAIN", updatedAt: new Date() },
        { upsert: true }
      );
    }

    await sock.sendMessage(jid, { text: formatMessage(body) });
  });
}

// --- Admin Config APIs ---
app.post("/api/admin/login", (req, res) => {
  const { password } = req.body;
  if (password === ADMIN_PASSWORD) {
    return res.json({ ok: true, config: activeConfig });
  }
  return res.status(401).json({ error: "වැරදි Admin Password එකකි!" });
});

app.post("/api/admin/save", async (req, res) => {
  try {
    const { password, config } = req.body;
    if (password !== ADMIN_PASSWORD) {
      return res.status(401).json({ error: "අවසර නැත (Invalid Password)" });
    }
    if (!config) {
      return res.status(400).json({ error: "Config දත්ත ලැබී නැත." });
    }

    activeConfig = {
      botHeader: config.botHeader ?? activeConfig.botHeader,
      mainMenu: config.mainMenu ?? activeConfig.mainMenu,
      fullSchedule: config.fullSchedule ?? activeConfig.fullSchedule,
      mainRevision: config.mainRevision ?? activeConfig.mainRevision,
      theoryPapers: config.theoryPapers ?? activeConfig.theoryPapers,
      specialSessions: config.specialSessions ?? activeConfig.specialSessions,
      webDetails: config.webDetails ?? activeConfig.webDetails
    };

    if (mongoose.connection.readyState === 1) {
      await BotConfig.findOneAndUpdate(
        { key: "main_config" },
        { ...activeConfig, updatedAt: new Date() },
        { upsert: true }
      );
    }

    res.json({ ok: true, message: "සියලුම වෙනස්කම් සාර්ථකව සුරැකිණි!" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Pairing Code API
app.post("/api/pairing-code", async (req, res) => {
  try {
    const cleanNumber = String(req.body.phoneNumber || "").replace(/\D/g, "");
    if (!cleanNumber || cleanNumber.length < 9) {
      return res.status(400).json({ error: "වලංගු WhatsApp අංකයක් ඇතුළත් කරන්න (උදා: 94771234567)." });
    }
    if (!sock) {
      return res.status(503).json({ error: "Bot socket තවම ආරම්භ වී නැත." });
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

app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "admin.html"));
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
