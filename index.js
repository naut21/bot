import makeWASocket, {
  Browsers,
  DisconnectReason,
  bytesToCrockford,
  defaultReconnectPolicy,
  isJidBroadcast,
  jidNormalizedUser,
  makeCacheableSignalKeyStore,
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
import { handle, load } from "./lib/handler.js"
import { serialize } from "./lib/serialize.js"
import { close as closeCache, get, save, watch } from "./lib/cache.js"
import { logger } from "./lib/logger.js"
import { config } from "./config.js"

const root = path.dirname(fileURLToPath(import.meta.url))
const sessionDir = path.join(root, "data", "sesion", "session")
const authDb = path.join(sessionDir, "auth.sqlite")
const qrFile = path.join(root, "qr.png")
const qrTmp = path.join(root, "qr.png.tmp")

const ALLOWED_SYNC_TYPES = new Set([
  proto.HistorySync.HistorySyncType.INITIAL_BOOTSTRAP,
  proto.HistorySync.HistorySyncType.NON_BLOCKING_DATA,
  proto.HistorySync.HistorySyncType.PUSH_NAME
])

const FATAL_RESET_CODES = new Set([
  DisconnectReason.loggedOut,
  DisconnectReason.multideviceMismatch
])

const FATAL_STOP_CODES = new Set([
  DisconnectReason.connectionReplaced,
  DisconnectReason.forbidden
])

const seen = new Set()
const groups = new Map()
const mediaStore = new Map()
const mediaCache = {
  get: (key) => mediaStore.get(key),
  set: (key, value) => {
    mediaStore.set(key, value)
    if (mediaStore.size > 150) mediaStore.delete(mediaStore.keys().next().value)
  },
  del: (key) => mediaStore.delete(key)
}
const silent = { level: "silent", info() {}, warn() {}, error() {}, debug() {}, trace() {}, fatal() {}, child() { return silent } }

let sock
let session
let method
let phone
let starting = false
let shuttingDown = false
let pairingRequested = false
let fetchedGroupsOnce = false

async function closeSession() {
  try { session?.close?.() } catch {}
  session = undefined
}

async function openSession() {
  await closeSession()
  await fs.promises.mkdir(sessionDir, { recursive: true })
  try {
    return await useSqliteAuthState({ dbPath: authDb })
  } catch {
    await fs.promises.rm(sessionDir, { recursive: true, force: true })
    await fs.promises.mkdir(sessionDir, { recursive: true })
    try {
      return await useSqliteAuthState({ dbPath: authDb })
    } catch {
      return useMultiFileAuthState(path.join(sessionDir, "files"))
    }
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

async function removeQrImage() {
  await Promise.all([qrFile, qrTmp].map((f) => fs.promises.rm(f, { force: true }).catch(() => {})))
}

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

function cacheGroup(data) {
  if (!data?.id) return
  groups.set(data.id, { data, expire: Date.now() + 600000 })
  if (groups.size > 500) groups.delete(groups.keys().next().value)
}

async function getGroup(jid) {
  const cached = groups.get(jid)
  if (cached && cached.expire > Date.now()) return cached.data
  try {
    const data = await sock.groupMetadata(jid)
    cacheGroup(data)
    return data
  } catch {
    groups.delete(jid)
    return undefined
  }
}

async function onGroupParticipants({ id, action, participants } = {}) {
  if (!id || !["add", "remove", "leave"].includes(action)) return
  groups.delete(id)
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
  await handle(serialize(raw, sock), sock)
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

  if (FATAL_STOP_CODES.has(code)) {
    logger.error("Sesión detenida (reemplazada o bloqueada). Revisa tu dispositivo y vuelve a iniciar el bot.")
    return
  }

  if (FATAL_RESET_CODES.has(code)) {
    logger.warn("Sesión cerrada o inválida. Limpiando sesión para vincular de nuevo...")
    method = undefined
    fetchedGroupsOnce = false
    teardownSocket()
      .then(closeSession)
      .then(() => fs.promises.rm(sessionDir, { recursive: true, force: true }))
      .then(() => setTimeout(start, 1500))
    return
  }

  teardownSocket()
    .then(closeSession)
    .then(() => setTimeout(start, 2000))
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
      if (!fetchedGroupsOnce) {
        fetchedGroupsOnce = true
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
      if (u?.participants) cacheGroup(u)
      else if (u?.id) groups.delete(u.id)
    }
  }
  sock.ev.on("groups.upsert", syncGroups)
  sock.ev.on("groups.update", syncGroups)
  sock.ev.on("group-participants.update", onGroupParticipants)
}

async function start() {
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

    const browser = method === "pairing" ? Browsers.macOS("Safari") : Browsers.ubuntu("Chrome")

    pairingRequested = false
    sock = makeWASocket({
      auth: { creds: session.state.creds, keys: makeCacheableSignalKeyStore(session.state.keys, silent) },
      logger: silent,
      browser,
      autoConnect: false,
      reconnect: (info) => {
        const delay = defaultReconnectPolicy(info)
        if (delay === false) queueMicrotask(() => handleFinalClose(info.statusCode))
        return delay
      },
      syncFullHistory: false,
      shouldSyncHistoryMessage: ({ syncType }) => ALLOWED_SYNC_TYPES.has(syncType),
      shouldIgnoreJid: (jid) => isJidBroadcast(jid),
      fireInitQueries: false,
      markOnlineOnConnect: false,
      emitOwnEvents: false,
      enableRecentMessageCache: true,
      enableAutoSessionRecreation: true,
      generateHighQualityLinkPreview: false,
      qrTimeout: 120000,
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
  await closeSession()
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
