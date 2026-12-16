const express = require("express");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { Server } = require("socket.io");
const mongoose = require("mongoose");
const QRCode = require("qrcode");
const pino = require("pino");
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  BufferJSON
} = require("@whiskeysockets/baileys");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI || "";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin123";

app.use(express.json());
app.use(express.static(__dirname));

const DEFAULT_CONFIG = {
  key: "main_config",
  botHeader: `*TB WHATSAPP BOT* 🤖\n*NEXT LEVEL COMBINED MATHS*\nEng | *THARAKA B. JAYATHILAKE*\n🌐 *TBMATHS.LK*`,
  menuIntro: `ආයුබෝවන්! ඔබට අවශ්‍ය තොරතුර අංකයෙන් තෝරන්න:`,
  menuFooter: `_"menu"_ හෝ *"0"* ටයිප් කර නැවත ප්‍රධාන මෙනුවට එන්න.`,
  extraMenus: [
    {
      id: "schedule_2027",
      label: "2027 Class Schedule (සියලුම පන්ති කාලසටහන)",
      keywords: ["schedule", "2027"],
      content: `📅 *2027 Class Schedule*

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

🌐 *TBMATHS.LK*`
    },
    {
      id: "main_revision",
      label: "Main Revision (ගම්පහ / නුගේගොඩ / රත්නපුර)",
      keywords: ["revision"],
      content: `📌 *Main Revision-: Classes*
• බ්‍රහස්පතින්දා 8.00am - 5.00pm *ගම්පහ*
• සිකුරාදා 8.00am - 5.00pm *නුගේගොඩ*
• සදුදා 8.00am - 5.00pm *රත්නපුර*

0️⃣ ප්‍රධාන මෙනුවට (Main Menu)`
    },
    {
      id: "theory_papers",
      label: "Theory & Paper Discussions (2027 & 2028)",
      keywords: ["theory", "paper"],
      content: `📚 *Theory & Paper Discussions*
• *2027 Theory* - බදාදා 8.00am - 1.00pm
• *2028 Theory Class* - බදාදා 2.00pm - 5.30pm
• *2028 Level Up paper Discussion* - බදාදා 7.30pm
• *Full Paper Discussion-* - අගහරුවදා 8.00am - 1.00pm
• *Revision Paper Discussion-* - සදුදා 2.00pm - 3.30pm

0️⃣ ප්‍රධාන මෙනුවට (Main Menu)`
    },
    {
      id: "special_sessions",
      label: "Special Sessions (Speed Revision / Upside Down / Short & Sweet)",
      keywords: ["speed", "upside", "short"],
      content: `⚡ *Special Sessions*
• *Speed Revision-:* බදාදා 8.00am - 1.00pm
• *Upside Down -:* අගහරුවදා 7.00pm
• *Short and Sweet-:* බ්‍රහස්පතින්දා 2.00pm - 3.30pm

0️⃣ ප්‍රධාන මෙනුවට (Main Menu)`
    },
    {
      id: "web_details",
      label: "TBMATHS.LK Web Details",
      keywords: ["web", "tbmaths"],
      content: `🌐 *TBMATHS.LK Web Details*
• Website: *https://tbmaths.lk*
• Subject: *NEXT LEVEL COMBINED MATHS (Eng)*
• Lecturer: *THARAKA B. JAYATHILAKE*

0️⃣ ප්‍රධාන මෙනුවට (Main Menu)`
    }
  ]
};

const NUMBER_EMOJIS = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];

// MongoDB Schemas
const UserSessionSchema = new mongoose.Schema({
  jid: { type: String, unique: true },
  pushName: { type: String, default: "" },
  step: { type: String, default: "MAIN" },
  messageCount: { type: Number, default: 1 },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});
const UserSession = mongoose.model("UserSession", UserSessionSchema);

const BotConfigSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: "main_config" },
  botHeader: String,
  menuIntro: String,
  menuFooter: String,
  extraMenus: [
    {
      id: String,
      label: String,
      keywords: [String],
      content: String
    }
  ],
  updatedAt: { type: Date, default: Date.now }
});
const BotConfig = mongoose.model("BotConfig", BotConfigSchema);

const BotAuthSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: "tb_session" },
  credsJson: String,
  updatedAt: { type: Date, default: Date.now }
});
const BotAuth = mongoose.model("BotAuth", BotAuthSchema);

let activeConfig = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
let sock = null;
let latestQR = null;
let latestPairingCode = null;
let connectionStatus = "Disconnected";
let isStartingBot = false;

async function loadBotConfig() {
  if (mongoose.connection.readyState !== 1) return;
  let doc = await BotConfig.findOne({ key: "main_config" });
  if (!doc) {
    doc = await BotConfig.create(DEFAULT_CONFIG);
  }
  activeConfig = {
    botHeader: doc.botHeader ?? DEFAULT_CONFIG.botHeader,
    menuIntro: doc.menuIntro ?? DEFAULT_CONFIG.menuIntro,
    menuFooter: doc.menuFooter ?? DEFAULT_CONFIG.menuFooter,
    extraMenus:
      Array.isArray(doc.extraMenus) && doc.extraMenus.length > 0
        ? doc.extraMenus.map((m) => ({
            id: m.id || String(Date.now()),
            label: m.label || "Menu Item",
            keywords: Array.isArray(m.keywords) ? m.keywords : [],
            content: m.content || ""
          }))
        : JSON.parse(JSON.stringify(DEFAULT_CONFIG.extraMenus))
  };
}

async function getRegisteredUsersCount() {
  if (mongoose.connection.readyState !== 1) return 0;
  return await UserSession.countDocuments({});
}

async function restoreAuthFromDB() {
  if (mongoose.connection.readyState !== 1) return;
  const authDir = path.join(__dirname, "auth_tb_bot");
  const credsPath = path.join(authDir, "creds.json");
  if (fs.existsSync(credsPath)) return;

  const saved = await BotAuth.findOne({ key: "tb_session" });
  if (saved?.credsJson) {
    fs.mkdirSync(authDir, { recursive: true });
    const parsed = JSON.parse(saved.credsJson, BufferJSON.reviver);
    fs.writeFileSync(credsPath, JSON.stringify(parsed, BufferJSON.replacer, 2));
    console.log("Restored WhatsApp session credentials from MongoDB");
  }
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

function buildMainMenuBody() {
  const lines = (activeConfig.extraMenus || []).map((item, idx) => {
    const emoji = NUMBER_EMOJIS[idx] || `${idx + 1}.`;
    return `${emoji} *${item.label}*`;
  });

  return `${activeConfig.menuIntro}\n\n${lines.join("\n")}\n\n${activeConfig.menuFooter}`;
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
  if (isStartingBot) return;
  isStartingBot = true;

  try {
    connectionStatus = "Connecting...";
    io.emit("status", { status: connectionStatus, qr: latestQR, pairingCode: latestPairingCode });

    await restoreAuthFromDB();
    const { state, saveCreds } = await useMultiFileAuthState("./auth_tb_bot");
    const { version } = await fetchLatestBaileysVersion();

    sock = makeWASocket({
      version,
      logger: pino({ level: "silent" }),
      auth: state,
      printQRInTerminal: false,
      browser: ["TB WHATSAPP BOT", "Chrome", "1.0.0"]
    });

    sock.ev.on("creds.update", async () => {
      await saveCreds();
      if (mongoose.connection.readyState === 1 && sock?.authState?.creds) {
        const serialized = JSON.stringify(sock.authState.creds, BufferJSON.replacer);
        await BotAuth.findOneAndUpdate(
          { key: "tb_session" },
          { credsJson: serialized, updatedAt: new Date() },
          { upsert: true }
        );
      }
    });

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
        if (statusCode === DisconnectReason.loggedOut) {
          fs.rmSync(path.join(__dirname, "auth_tb_bot"), { recursive: true, force: true });
          if (mongoose.connection.readyState === 1) {
            await BotAuth.deleteOne({ key: "tb_session" });
          }
        }
        isStartingBot = false;
        setTimeout(startBot, 3000);
        return;
      }
    });

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify") return;
      const msg = messages[0];
      if (!msg.message || msg.key.fromMe) return;

      const jid = msg.key.remoteJid;
      if (!jid || jid.endsWith("@g.us")) return;

      const text = getMessageText(msg).toLowerCase();
      const menus = activeConfig.extraMenus || [];
      let body = buildMainMenuBody();
      let matchedStep = "MAIN";

      if (text === "0" || text === "menu" || text === "hi" || text === "hello") {
        body = buildMainMenuBody();
        matchedStep = "MAIN";
      } else {
        const numIndex = parseInt(text, 10) - 1;
        if (!isNaN(numIndex) && numIndex >= 0 && numIndex < menus.length) {
          body = menus[numIndex].content || buildMainMenuBody();
          matchedStep = menus[numIndex].id || `ITEM_${numIndex + 1}`;
        } else {
          const keywordMatch = menus.find((item) =>
            (item.keywords || []).some((kw) => kw && text.includes(String(kw).toLowerCase()))
          );
          if (keywordMatch) {
            body = keywordMatch.content || buildMainMenuBody();
            matchedStep = keywordMatch.id || "KEYWORD";
          }
        }
      }

      if (mongoose.connection.readyState === 1) {
        await UserSession.findOneAndUpdate(
          { jid },
          {
            $set: {
              pushName: msg.pushName || "",
              step: matchedStep,
              updatedAt: new Date()
            },
            $inc: { messageCount: 1 },
            $setOnInsert: { createdAt: new Date() }
          },
          { upsert: true }
        );
      }

      await sock.sendMessage(jid, { text: formatMessage(body) });
    });
  } finally {
    isStartingBot = false;
  }
}

// --- Admin Config & Stats APIs ---
app.post("/api/admin/login", async (req, res) => {
  try {
    const { password } = req.body;
    if (password !== ADMIN_PASSWORD) {
      return res.status(401).json({ error: "වැරදි Admin Password එකකි!" });
    }
    const totalUsers = await getRegisteredUsersCount();
    return res.json({ ok: true, config: activeConfig, totalUsers });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get("/api/admin/stats", async (req, res) => {
  try {
    const password = req.headers["x-admin-password"];
    if (password !== ADMIN_PASSWORD) {
      return res.status(401).json({ error: "අවසර නැත (Invalid Password)" });
    }
    const totalUsers = await getRegisteredUsersCount();
    return res.json({ ok: true, totalUsers });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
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

    const sanitizedMenus = Array.isArray(config.extraMenus)
      ? config.extraMenus.map((m, idx) => ({
          id: m.id || `menu_${idx + 1}_${Date.now()}`,
          label: String(m.label || `Menu ${idx + 1}`).trim(),
          keywords: Array.isArray(m.keywords)
            ? m.keywords.map((k) => String(k).trim()).filter(Boolean)
            : String(m.keywords || "")
                .split(",")
                .map((k) => k.trim())
                .filter(Boolean),
          content: String(m.content || "")
        }))
      : activeConfig.extraMenus;

    activeConfig = {
      botHeader: config.botHeader ?? activeConfig.botHeader,
      menuIntro: config.menuIntro ?? activeConfig.menuIntro,
      menuFooter: config.menuFooter ?? activeConfig.menuFooter,
      extraMenus: sanitizedMenus
    };

    if (mongoose.connection.readyState === 1) {
      await BotConfig.findOneAndUpdate(
        { key: "main_config" },
        { ...activeConfig, updatedAt: new Date() },
        { upsert: true }
      );
    }

    const totalUsers = await getRegisteredUsersCount();
    res.json({ ok: true, message: "සියලුම වෙනස්කම් සජීවීව සුරැකිණි!", totalUsers });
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
