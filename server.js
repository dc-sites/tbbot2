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
  fetchLatestBaileysVersion
} = require("@whiskeysockets/baileys");

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Rejection:", reason?.message || reason);
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err?.message || err);
});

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
  welcomeImageUrl: "",
  menuImageUrl: "",
  welcomeMessage: `ආයුබෝවන් <name> !\n*NEXT LEVEL COMBINED MATHS* වෙත ඔබව සාදරයෙන් පිළිගනිමු.`,
  menuIntro: `ඔබට අවශ්‍ය තොරතුර අංකයෙන් තෝරන්න:`,
  menuFooter: `_"menu"_ හෝ *"0"* ටයිප් කර නැවත ප්‍රධාන මෙනුවට එන්න.`,
  extraMenus: [
    {
      id: "schedule_2027",
      label: "2027 Class Schedule (සියලුම පන්ති කාලසටහන)",
      keywords: ["schedule", "2027"],
      imageUrl: "",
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
      imageUrl: "",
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
      imageUrl: "",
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
      imageUrl: "",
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
      imageUrl: "",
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
  welcomeImageUrl: { type: String, default: "" },
  menuImageUrl: { type: String, default: "" },
  welcomeMessage: { type: String, default: DEFAULT_CONFIG.welcomeMessage },
  menuIntro: String,
  menuFooter: String,
  extraMenus: [
    {
      id: String,
      label: String,
      keywords: [String],
      imageUrl: { type: String, default: "" },
      content: String
    }
  ],
  updatedAt: { type: Date, default: Date.now }
});
const BotConfig = mongoose.model("BotConfig", BotConfigSchema);

const BotAuthSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: "tb_session" },
  filesMap: { type: Object, default: {} },
  updatedAt: { type: Date, default: Date.now }
});
const BotAuth = mongoose.model("BotAuth", BotAuthSchema);

const AUTH_DIR = path.join(__dirname, "auth_tb_bot");

let activeConfig = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
let sock = null;
let latestQR = null;
let latestPairingCode = null;
let connectionStatus = "Disconnected";
let isStartingBot = false;
let isBroadcasting = false;

async function loadBotConfig() {
  if (mongoose.connection.readyState !== 1) return;
  let doc = await BotConfig.findOne({ key: "main_config" });
  if (!doc) {
    doc = await BotConfig.create(DEFAULT_CONFIG);
  }
  activeConfig = {
    botHeader: doc.botHeader ?? DEFAULT_CONFIG.botHeader,
    welcomeImageUrl: doc.welcomeImageUrl ?? DEFAULT_CONFIG.welcomeImageUrl,
    menuImageUrl: doc.menuImageUrl ?? DEFAULT_CONFIG.menuImageUrl,
    welcomeMessage: doc.welcomeMessage ?? DEFAULT_CONFIG.welcomeMessage,
    menuIntro: doc.menuIntro ?? DEFAULT_CONFIG.menuIntro,
    menuFooter: doc.menuFooter ?? DEFAULT_CONFIG.menuFooter,
    extraMenus:
      Array.isArray(doc.extraMenus) && doc.extraMenus.length > 0
        ? doc.extraMenus.map((m) => ({
            id: m.id || String(Date.now()),
            label: m.label || "Menu Item",
            keywords: Array.isArray(m.keywords) ? m.keywords : [],
            imageUrl: m.imageUrl || "",
            content: m.content || ""
          }))
        : JSON.parse(JSON.stringify(DEFAULT_CONFIG.extraMenus))
  };
}

async function getRegisteredUsersCount() {
  if (mongoose.connection.readyState !== 1) return 0;
  return await UserSession.countDocuments({});
}

async function saveAllAuthFilesToDB() {
  if (mongoose.connection.readyState !== 1) return;
  if (!fs.existsSync(AUTH_DIR)) return;

  const files = fs.readdirSync(AUTH_DIR);
  const filesMap = {};

  for (const file of files) {
    const fullPath = path.join(AUTH_DIR, file);
    if (fs.statSync(fullPath).isFile()) {
      filesMap[file] = fs.readFileSync(fullPath, "utf8");
    }
  }

  if (Object.keys(filesMap).length > 0) {
    await BotAuth.findOneAndUpdate(
      { key: "tb_session" },
      { filesMap, updatedAt: new Date() },
      { upsert: true }
    );
  }
}

async function restoreAuthFromDB() {
  if (mongoose.connection.readyState !== 1) return;
  const credsPath = path.join(AUTH_DIR, "creds.json");
  if (fs.existsSync(credsPath)) return;

  const saved = await BotAuth.findOne({ key: "tb_session" });
  const filesMap = saved?.filesMap;

  if (filesMap && typeof filesMap === "object" && Object.keys(filesMap).length > 0) {
    fs.mkdirSync(AUTH_DIR, { recursive: true });
    for (const [file, content] of Object.entries(filesMap)) {
      if (typeof content === "string") {
        fs.writeFileSync(path.join(AUTH_DIR, file), content, "utf8");
      }
    }
    console.log(`Restored ${Object.keys(filesMap).length} WhatsApp session files from MongoDB`);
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

function buildPersonalizedWelcome(pushName) {
  const safeName = (pushName || "").trim() || "Student";
  const rawWelcome = (activeConfig.welcomeMessage || DEFAULT_CONFIG.welcomeMessage).trim();
  return rawWelcome.replace(/<name>/gi, safeName);
}

function buildMainMenuBody(prefixGreeting = "") {
  const lines = (activeConfig.extraMenus || []).map((item, idx) => {
    const emoji = NUMBER_EMOJIS[idx] || `${idx + 1}.`;
    return `${emoji} *${item.label}*`;
  });

  const parts = [];
  if (prefixGreeting) parts.push(prefixGreeting);
  if (activeConfig.menuIntro) parts.push(activeConfig.menuIntro);
  parts.push(lines.join("\n"));
  if (activeConfig.menuFooter) parts.push(activeConfig.menuFooter);

  return parts.join("\n\n");
}

function formatMessage(body) {
  return `${activeConfig.botHeader}\n\n${body}`;
}

async function sendTypingIndicator(jid, durationMs = 1200) {
  if (!sock || !jid) return;
  try {
    await sock.presenceSubscribe(jid);
    await sock.sendPresenceUpdate("composing", jid);
    await new Promise((r) => setTimeout(r, durationMs));
    await sock.sendPresenceUpdate("paused", jid);
  } catch (err) {
    // Presence update error එකකින් message යැවීම නවත්වන්නේ නැත
  }
}

function evaluateSafeMath(expr) {
  const normalized = String(expr || "")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/\^/g, "**")
    .trim();

  if (!normalized) {
    throw new Error("Empty expression");
  }

  if (!/^[0-9+\-*/().%\s*]+$/.test(normalized)) {
    throw new Error("Invalid characters");
  }

  const result = Function(`"use strict"; return (${normalized});`)();
  if (typeof result !== "number" || !Number.isFinite(result)) {
    throw new Error("Invalid result");
  }

  return Number(result.toFixed(8));
}

async function sendMessageWithOptionalImage(jid, textBody, imageUrl = "") {
  const fullText = formatMessage(textBody);
  const cleanImg = String(imageUrl || "").trim();

  await sendTypingIndicator(jid, 1200);

  if (cleanImg) {
    try {
      await sock.sendMessage(jid, {
        image: { url: cleanImg },
        caption: fullText
      });
      return;
    } catch (err) {
      console.warn("Image send failed, falling back to text:", err.message);
    }
  }

  await sock.sendMessage(jid, { text: fullText });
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
      await saveAllAuthFilesToDB();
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
        await saveAllAuthFilesToDB();
      } else if (connection === "close") {
        connectionStatus = "Disconnected";
        io.emit("status", { status: connectionStatus, qr: latestQR, pairingCode: latestPairingCode });
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        if (statusCode === DisconnectReason.loggedOut) {
          fs.rmSync(AUTH_DIR, { recursive: true, force: true });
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

      const existingUser =
        mongoose.connection.readyState === 1
          ? await UserSession.findOne({ jid })
          : null;

      const rawText = getMessageText(msg);
      const text = rawText.toLowerCase();

      if (text.startsWith(".calc")) {
        const expr = rawText.slice(5).trim();
        let calcReply = "";

        if (!expr) {
          calcReply = `🧮 *Calculator Usage*\n\nඋදාහරණය: *.calc (25 + 15) * 3*\n\n0️⃣ ප්‍රධාන මෙනුවට (Main Menu)`;
        } else {
          try {
            const answer = evaluateSafeMath(expr);
            calcReply = `🧮 *Calculator Result*\n\n• Expression: \`${expr}\`\n• Answer: *${answer}*\n\n0️⃣ ප්‍රධාන මෙනුවට (Main Menu)`;
          } catch (err) {
            calcReply = `❌ *Invalid Calculation*\n\nකරුණාකර නිවැරදි ගණිත ප්‍රකාශනයක් ඇතුළත් කරන්න.\nඋදා: *.calc 120 / 4 + 18*`;
          }
        }

        if (mongoose.connection.readyState === 1) {
          await UserSession.findOneAndUpdate(
            { jid },
            {
              $set: {
                pushName: msg.pushName || existingUser?.pushName || "",
                step: "CALC",
                updatedAt: new Date()
              },
              $inc: { messageCount: 1 },
              $setOnInsert: { createdAt: new Date() }
            },
            { upsert: true }
          );
        }

        await sendMessageWithOptionalImage(jid, calcReply, "");
        return;
      }

      const isFirstTimeUser = !existingUser;
      const userName = msg.pushName || existingUser?.pushName || "Student";
      const menus = activeConfig.extraMenus || [];

      let body = buildMainMenuBody();
      let selectedImageUrl = "";
      let matchedStep = "MAIN";
      const isMenuCommand = text === "0" || text === "menu" || text === "hi" || text === "hello";

      if (isFirstTimeUser) {
        const greeting = buildPersonalizedWelcome(userName);
        body = buildMainMenuBody(greeting);
        selectedImageUrl = activeConfig.welcomeImageUrl || "";
        matchedStep = "MAIN";
      } else if (isMenuCommand) {
        body = buildMainMenuBody();
        selectedImageUrl = activeConfig.menuImageUrl || "";
        matchedStep = "MAIN";
      } else {
        const numIndex = parseInt(text, 10) - 1;
        if (!isNaN(numIndex) && numIndex >= 0 && numIndex < menus.length) {
          body = menus[numIndex].content || buildMainMenuBody();
          selectedImageUrl = menus[numIndex].imageUrl || "";
          matchedStep = menus[numIndex].id || `ITEM_${numIndex + 1}`;
        } else {
          const keywordMatch = menus.find((item) =>
            (item.keywords || []).some((kw) => kw && text.includes(String(kw).toLowerCase()))
          );
          if (keywordMatch) {
            body = keywordMatch.content || buildMainMenuBody();
            selectedImageUrl = keywordMatch.imageUrl || "";
            matchedStep = keywordMatch.id || "KEYWORD";
          }
        }
      }

      if (mongoose.connection.readyState === 1) {
        await UserSession.findOneAndUpdate(
          { jid },
          {
            $set: {
              pushName: msg.pushName || existingUser?.pushName || "",
              step: matchedStep,
              updatedAt: new Date()
            },
            $inc: { messageCount: 1 },
            $setOnInsert: { createdAt: new Date() }
          },
          { upsert: true }
        );
      }

      await sendMessageWithOptionalImage(jid, body, selectedImageUrl);
    });
  } finally {
    isStartingBot = false;
  }
}

// --- Admin Config, Stats & Broadcast APIs ---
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
          imageUrl: String(m.imageUrl || "").trim(),
          content: String(m.content || "")
        }))
      : activeConfig.extraMenus;

    activeConfig = {
      botHeader: config.botHeader ?? activeConfig.botHeader,
      welcomeImageUrl: String(config.welcomeImageUrl ?? activeConfig.welcomeImageUrl ?? "").trim(),
      menuImageUrl: String(config.menuImageUrl ?? activeConfig.menuImageUrl ?? "").trim(),
      welcomeMessage: String(config.welcomeMessage ?? activeConfig.welcomeMessage ?? DEFAULT_CONFIG.welcomeMessage),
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

app.post("/api/admin/broadcast", async (req, res) => {
  try {
    const { password, messageText, imageUrl } = req.body;
    if (password !== ADMIN_PASSWORD) {
      return res.status(401).json({ error: "අවසර නැත (Invalid Password)" });
    }
    if (!sock || !connectionStatus.startsWith("Connected")) {
      return res.status(400).json({ error: "WhatsApp Bot දැනට සම්බන්ධ වී නැත." });
    }
    if (isBroadcasting) {
      return res.status(409).json({ error: "Broadcast එකක් දැනටමත් ක්‍රියාත්මක වෙමින් පවතී." });
    }
    if (mongoose.connection.readyState !== 1) {
      return res.status(400).json({ error: "MongoDB සම්බන්ධ වී නැත." });
    }

    const cleanText = String(messageText || "").trim();
    const cleanImgUrl = String(imageUrl || "").trim();

    if (!cleanText && !cleanImgUrl) {
      return res.status(400).json({ error: "Broadcast Message එකක් හෝ Image URL එකක් ඇතුළත් කරන්න." });
    }

    const users = await UserSession.find({}, { jid: 1 }).lean();
    if (!users.length) {
      return res.status(400).json({ error: "Registered WhatsApp users කිසිවෙක් හමු නොවීය." });
    }

    isBroadcasting = true;
    let sentCount = 0;
    let failedCount = 0;

    try {
      for (const u of users) {
        if (!u.jid || u.jid.endsWith("@g.us")) continue;
        try {
          if (cleanImgUrl) {
            await sock.sendMessage(u.jid, {
              image: { url: cleanImgUrl },
              caption: cleanText || undefined
            });
          } else {
            await sock.sendMessage(u.jid, { text: cleanText });
          }
          sentCount++;
        } catch (err) {
          failedCount++;
        }
        await new Promise((r) => setTimeout(r, 600));
      }
    } finally {
      isBroadcasting = false;
    }

    return res.json({
      ok: true,
      totalTargets: users.length,
      sentCount,
      failedCount,
      message: `Broadcast සම්පූර්ණයි! යැවූ ගණන: ${sentCount} / ${users.length}`
    });
  } catch (err) {
    isBroadcasting = false;
    return res.status(500).json({ error: err.message });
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

app.get("/health", (req, res) => {
  res.status(200).json({ ok: true, status: connectionStatus });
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
