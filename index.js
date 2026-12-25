import makeWASocket, {
  Browsers,
  DisconnectReason,
  bytesToCrockford,
  defaultReconnectPolicy,
  isJidBroadcast,
  jidNormalizedUser,
  makeCacheableSignalKeyStore,
  normalizeMessageContent,
  proto,
  toNumber,
  useMultiFileAuthState,
  useSqliteAuthState
} from "baileys"
import { randomBytes } from "crypto"
import fs from "fs"
import path from "path"
import readline from "readline"
import { fileURLToPath } from "url"
import QRCode from "qrcode"
import chalk from "chalk"
import boxen from "boxen"
import figlet from "figlet"
import gradient from "gradient-string"
import { handle, load, matchCommand } from "./lib/handler.js"
import { extractText, serialize } from "./lib/serialize.js"
import { close as closeCache, get, save, watch } from "./lib/cache.js"
import { logger } from "./lib/logger.js"
import { config } from "./config.js"
process.env.TMPDIR = './temp';
const root = path.dirname(fileURLToPath(import.meta.url))
const sessionDir = path.join(root, "data", "sesion", "session")
const authDb = path.join(sessionDir, "auth.sqlite")
const qrFile = path.join(root, "qr.png")
const qrTmp = path.join(root, "qr.png.tmp")

const ALLOWED_SYNC = new Set([
  proto.HistorySync.HistorySyncType.INITIAL_BOOTSTRAP,
  proto.HistorySync.HistorySyncType.NON_BLOCKING_DATA,
  proto.HistorySync.HistorySyncType.PUSH_NAME
])
const FATAL_RESET = new Set([DisconnectReason.loggedOut, DisconnectReason.multideviceMismatch])
const FATAL_STOP = new Set([DisconnectReason.connectionReplaced, DisconnectReason.forbidden])

function makeCache(max, ttlMs = 0) {
  const map = new Map()
  const read = (key) => {
    const entry = map.get(key)
    if (!entry) return undefined
    if (ttlMs && entry.exp < Date.now()) { map.delete(key); return undefined }
    return entry.val
  }
  const write = (key, val) => {
    map.set(key, { val, exp: ttlMs ? Date.now() + ttlMs : 0 })
    if (map.size > max) map.delete(map.keys().next().value)
  }
  return {
    get: read,
    set: write,
    del: (key) => map.delete(key),
    mget: (keys) => Object.fromEntries(keys.map((k) => [k, read(k)]).filter(([, v]) => v !== undefined)),
    mset: (entries) => { for (const { key, value } of entries) write(key, value) },
    flushAll: () => map.clear()
  }
}

const seen = new Set()
const groups = makeCache(500, 30 * 60 * 1000)
const pendingGroups = new Map()
const signalKeyCache = makeCache(4000, 30 * 60 * 1000)
const userDevicesCache = makeCache(2000, 30 * 60 * 1000)
const msgRetryCounterCache = makeCache(1000, 60 * 60 * 1000)
const mediaCache = makeCache(150, 60 * 60 * 1000)
const silent = { level: "silent", info() {}, warn() {}, error() {}, debug() {}, trace() {}, fatal() {}, child() { return silent } }

let sock
let session
let method
let phone
let starting = false
let shuttingDown = false
let pairingRequested = false
let warmedUp = false

async function openSession() {
  try { session?.close?.() } catch {}
  session = undefined
  await fs.promises.mkdir(sessionDir, { recursive: true })
  try {
    return await useSqliteAuthState({ dbPath: authDb })
  } catch {
    await fs.promises.rm(sessionDir, { recursive: true, force: true })
    await fs.promises.mkdir(sessionDir, { recursive: true })
    return useSqliteAuthState({ dbPath: authDb }).catch(() => useMultiFileAuthState(path.join(sessionDir, "files")))
  }
}

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    rl.question(question, (answer) => { rl.close(); resolve(answer.trim()) })
  })
}

async function chooseLinkType() {
  if (!process.stdin.isTTY) return "qr"
  console.log(boxen(
    `${chalk.bold("¿Cómo quieres vincular el bot?")}\n\n${chalk.greenBright.bold("1.")} Código QR\n${chalk.magentaBright.bold("2.")} Pairing code`,
    { padding: { top: 0, bottom: 0, left: 1, right: 1 }, borderStyle: "round", borderColor: "cyan" }
  ))
  while (true) {
    const val = (await ask(chalk.cyan("❯ "))).toLowerCase()
    if (val === "1" || val === "qr") return "qr"
    if (val === "2" || val === "code" || val === "pairing") return "pairing"
    logger.warn("Opción no válida, intenta de nuevo")
  }
}

const removeQrImage = () => Promise.all([qrFile, qrTmp].map((f) => fs.promises.rm(f, { force: true }).catch(() => {})))

async function showQr(qr) {
  logger.info("Generando código QR.")
  try {
    console.log(await QRCode.toString(qr, { type: "terminal", small: true, errorCorrectionLevel: "L", margin: 1 }))
    const png = await QRCode.toBuffer(qr, { type: "png", errorCorrectionLevel: "L", margin: 2, width: 640 })
    await fs.promises.writeFile(qrTmp, png)
    await fs.promises.rename(qrTmp, qrFile)
  } catch (error) {
    logger.error(error?.message || String(error))
  }
  logger.info('Si no se puede escanear el código QR descarga la imagen "qr.png" y escanea desde ahí')
}

async function requestPairing() {
  if (pairingRequested) return
  pairingRequested = true
  try {
    const code = await sock.requestPairingCode(phone, bytesToCrockford(randomBytes(5)))
    console.clear()
    console.log(boxen(
      `${chalk.gray("Ingresa este código en WhatsApp")}\n\n${chalk.bold.greenBright(`${code.slice(0, 4)}-${code.slice(4)}`)}`,
      { padding: { top: 0, bottom: 0, left: 1, right: 1 }, borderStyle: "round", borderColor: "magenta", title: " 🔑 ", titleAlignment: "center", textAlignment: "center" }
    ))
    console.log("")
  } catch (error) {
    pairingRequested = false
    logger.error(error?.message || String(error))
  }
}

function formatPhone(jid) {
  const digits = String(jid || "").match(/(\d{8,15})/)?.[1] || ""
  if (digits.length < 8) return digits
  const rest = digits.startsWith("52") ? digits.slice(2) : digits
  return `+${digits.startsWith("52") ? "52 " : ""}${(rest.match(/.{3}/g) || []).join(" ")}`.trim()
}

function getGroup(jid) {
  const cached = groups.get(jid)
  if (cached) return cached
  if (pendingGroups.has(jid)) return pendingGroups.get(jid)

  const req = sock.groupMetadata(jid)
    .then((data) => { if (data?.id) groups.set(data.id, data); return data })
    .catch(() => undefined)
    .finally(() => pendingGroups.delete(jid))
  pendingGroups.set(jid, req)
  return req
}

async function onGroupParticipants({ id, action, participants } = {}) {
  if (!id || !["add", "remove", "leave"].includes(action)) return
  groups.del(id)
  const template = action === "add" ? config.messages.welcome : config.messages.bye
  try {
    const meta = await getGroup(id)
    for (const entry of Array.isArray(participants) ? participants : []) {
      const rawJid = typeof entry === "string" ? entry : (entry?.phoneNumber || entry?.jid || entry?.id || entry?.lid || "")
      if (!rawJid) continue
      const mention = jidNormalizedUser(rawJid)
      const text = template
        .replace(/@user/g, `@${mention.split("@")[0]}`)
        .replace(/@group/g, meta?.subject || meta?.name || id)
        .replace(/@desc/g, meta?.description || "")
      await sock.sendMessage(id, { text, mentions: [mention] })
    }
  } catch (error) {
    logger.error(`Error en bienvenida/despedida: ${error?.message || error}`)
  }
}

async function onMessage(raw) {
  if (!raw.message || Date.now() - toNumber(raw.messageTimestamp) * 1000 > 60000) return
  const id = raw.key?.id
  if (!id || seen.has(id)) return
  seen.add(id)
  if (seen.size > 500) seen.delete(seen.values().next().value)

  const normalized = normalizeMessageContent(raw.message)
  const matched = matchCommand(extractText(normalized))
  if (!matched) return
  await handle(serialize(raw, sock, 0, normalized), sock, matched)
}

async function teardownSocket() {
  const current = sock
  sock = undefined
  if (current) {
    try { await current.destroy() } catch {}
  }
}

function handleFinalClose(code) {
  if (shuttingDown) return
  if (FATAL_STOP.has(code)) {
    logger.error("Sesión detenida (reemplazada o bloqueada). Revisa tu dispositivo y vuelve a iniciar el bot.")
    return
  }

  const reset = FATAL_RESET.has(code)
  if (reset) {
    logger.warn("Sesión cerrada o inválida. Limpiando sesión para vincular de nuevo...")
    method = undefined
    warmedUp = false
  }

  teardownSocket()
    .then(() => { try { session?.close?.() } catch {}; session = undefined })
    .then(() => reset && fs.promises.rm(sessionDir, { recursive: true, force: true }))
    .then(() => setTimeout(start, reset ? 1500 : 2000))
}

function registerEvents() {
  sock.ev.on("creds.update", () => session?.saveCreds?.())

  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      if (method === "qr") showQr(qr).catch((e) => logger.error(e?.message || String(e)))
      else requestPairing()
    }

    if (connection === "open") {
      pairingRequested = false
      removeQrImage()
      const user = sock.user?.name || sock.user?.id || ""
      console.log(boxen(
        `${chalk.green.bold("● Conectado correctamente")}\n${chalk.gray("Usuario:")} ${chalk.white(`@${user}`)}\n${chalk.gray("Número:")} ${chalk.white(formatPhone(sock.user?.id))}`,
        { padding: { top: 0, bottom: 0, left: 1, right: 1 }, borderStyle: "round", borderColor: "green", title: " WhatsApp ", titleAlignment: "left" }
      ))
      if (!warmedUp) {
        warmedUp = true
        sock.fetchPrivacySettings().catch(() => {})
        sock.groupFetchAllParticipating().catch(() => {})
      }
    }

    if (connection === "close") {
      removeQrImage()
      const code = lastDisconnect?.error?.output?.statusCode
      if (code !== DisconnectReason.restartRequired) pairingRequested = false
      logger.warn(`Conexión cerrada (código: ${code ?? "desconocido"}): ${lastDisconnect?.error?.message || "sin detalle"}`)
    }
  })

  sock.ev.on("messages.upsert", ({ messages, type }) => {
    if (type && type !== "notify") return
    for (const msg of messages) {
      onMessage(msg).catch((e) => logger.error(e?.message || String(e)))
      queueMicrotask(() => save(msg))
    }
  })

  const syncGroups = (updates) => {
    for (const u of Array.isArray(updates) ? updates : [updates]) {
      if (u?.participants) groups.set(u.id, u)
      else if (u?.id) groups.del(u.id)
    }
  }
  sock.ev.on("groups.upsert", syncGroups)
  sock.ev.on("groups.update", syncGroups)
  sock.ev.on("group-participants.update", onGroupParticipants)
}

async function start() {
  if (!fs.existsSync("./temp")) {
    fs.mkdirSync("./temp", { recursive: true });
  }
  if (starting || shuttingDown) return
  starting = true
  try {
    console.info("")
    logger.rule()

    await teardownSocket()
    session = await openSession()
    const hasSession = Boolean(session.state.creds?.registered || session.state.creds?.me?.id || session.state.creds?.account)

    if (!hasSession && !method) {
      method = await chooseLinkType()
      if (method === "pairing") {
        if (process.stdin.isTTY) {
          logger.info("Ingresa el número de WhatsApp para vincular (solo dígitos).")
          phone = await ask(chalk.cyan("❯ "))
          while (!/^\d{8,15}$/.test(phone)) {
            logger.warn("Número inválido")
            phone = await ask(chalk.cyan("❯ "))
          }
        } else {
          phone = [config.creator].flat()[0]
        }
      }
    }

    pairingRequested = false
    sock = makeWASocket({
      auth: { creds: session.state.creds, keys: makeCacheableSignalKeyStore(session.state.keys, silent, signalKeyCache) },
      logger: silent,
      browser: method === "pairing" ? Browsers.macOS("Safari") : Browsers.ubuntu("Chrome"),
      autoConnect: false,
      reconnect: (info) => {
        const delay = defaultReconnectPolicy(info)
        if (delay === false) queueMicrotask(() => handleFinalClose(info.statusCode))
        return delay
      },
      syncFullHistory: false,
      shouldSyncHistoryMessage: ({ syncType }) => ALLOWED_SYNC.has(syncType),
      shouldIgnoreJid: (jid) => isJidBroadcast(jid),
      fireInitQueries: false,
      markOnlineOnConnect: false,
      emitOwnEvents: false,
      enableRecentMessageCache: true,
      enableAutoSessionRecreation: true,
      generateHighQualityLinkPreview: false,
      qrTimeout: 120000,
      userDevicesCache,
      msgRetryCounterCache,
      mediaCache,
      getMessage: async (key) => get(key.id)?.message,
      cachedGroupMetadata: getGroup
    })

    watch(sock)
    registerEvents()
    sock.connect().catch(() => {})
  } catch (error) {
    logger.error(error?.message || String(error))
    setTimeout(start, 3000)
  } finally {
    starting = false
  }
}

async function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  logger.warn(`Cerrando bot (${signal})...`)
  await removeQrImage()
  await teardownSocket()
  try { session?.close?.() } catch {}
  closeCache()
  process.exit(0)
}

process.on("SIGINT", () => shutdown("SIGINT"))
process.on("SIGTERM", () => shutdown("SIGTERM"))
process.on("unhandledRejection", (err) => logger.error("Unhandled rejection:", err?.message || err))
process.on("uncaughtException", (err) => logger.error("Uncaught exception:", err?.stack || err?.message || err))

await removeQrImage()
await load()

let header
try {
  header = gradient.pastel.multiline(figlet.textSync(config.bot_name, { font: "Small" }).trimEnd())
} catch {
  header = chalk.cyan.bold(config.bot_name)
}
console.clear()
console.log(boxen(`${header}\n${chalk.gray("WhatsApp bot")} ${chalk.dim("•")} ${chalk.cyan("Bugleys")}`, {
  padding: { top: 0, bottom: 0, left: 1, right: 1 },
  borderStyle: "round",
  borderColor: "cyan",
  title: " 🤖 ",
  titleAlignment: "center"
}))
console.log("")
await start()
