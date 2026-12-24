import makeWASocket, {
  Browsers,
  DisconnectReason,
  bytesToCrockford,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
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
import { get, save, watch } from "./lib/cache.js"
import { logger } from "./lib/logger.js"
import { config } from "./config.js"

const root = path.dirname(fileURLToPath(import.meta.url))
const sessionDir = path.join(root, "data", "sesion", "session")
const authDb = path.join(sessionDir, "auth.sqlite")
const qrFile = path.join(root, "qr.png")
const qrTmp = path.join(root, "qr.png.tmp")

const seen = new Set()
const groups = new Map()
const mediaStore = new Map()
const mediaCache = {
  get: (key) => mediaStore.get(key),
  set: (key, value) => {
    mediaStore.set(key, value)
    if (mediaStore.size > 100) mediaStore.delete(mediaStore.keys().next().value)
  },
  del: (key) => mediaStore.delete(key)
}
const silent = { level: "silent", info() {}, warn() {}, error() {}, debug() {}, trace() {}, fatal() {}, child() { return silent } }

let sock
let method
let phone
let starting = false
let pairingRequested = false
let usingSavedSession = false
let retries = 0
let connectedOnce = false

async function openSession() {
  await fs.promises.mkdir(sessionDir, { recursive: true })
  try {
    const sqlite = await import("node:sqlite")
    if (typeof (sqlite.DatabaseSync ?? sqlite.Database) === "function") {
      return await useSqliteAuthState({ dbPath: authDb, driver: "node:sqlite" })
    }
  } catch {
    await fs.promises.rm(sessionDir, { recursive: true, force: true })
    await fs.promises.mkdir(sessionDir, { recursive: true })
    try {
      return await useSqliteAuthState({ dbPath: authDb, driver: "node:sqlite" })
    } catch {}
  }
  return useMultiFileAuthState(path.join(sessionDir, "files"))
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
  if (data?.id) groups.set(data.id, { data, expire: Date.now() + 600000 })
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
      const jid = typeof entry === "string" ? entry : (entry?.phoneNumber || entry?.jid || entry?.id || entry?.lid || "")
      if (!jid) continue
      const text = template
        .replace(/@user/g, `@${String(jid).split("@")[0].split(":")[0]}`)
        .replace(/@group/g, meta?.subject || meta?.name || id)
        .replace(/@desc/g, meta?.description || "")
      await sock.sendMessage(id, { text, mentions: [String(jid).replace(/:\d+@/, "@")] })
    }
  } catch (error) {
    logger.error(`Error en bienvenida/despedida: ${error?.message || error}`)
  }
}

async function onMessage(raw) {
  if (!raw.message || Date.now() - Number(raw.messageTimestamp) * 1000 > 60000) return
  const id = raw.key?.id
  if (!id || seen.has(id)) return
  seen.add(id)
  if (seen.size > 500) seen.delete(seen.values().next().value)
  await handle(serialize(raw, sock), sock)
}

function registerEvents() {
  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      if (method === "qr") showQr(qr).catch((e) => logger.error(e?.message || String(e)))
      else requestPairing()
    }

    if (connection === "open") {
      connectedOnce = true
      usingSavedSession = false
      retries = 0
      removeQrImage()
      const user = sock.user?.name || sock.user?.id || ""
      console.log(boxen(
        `${chalk.green.bold("● Conectado correctamente")}\n${chalk.gray("Usuario:")} ${chalk.white(`@${user}`)}\n${chalk.gray("Número:")} ${chalk.white(formatPhone(sock.user?.id))}`,
        { padding: { top: 0, bottom: 0, left: 1, right: 1 }, borderStyle: "round", borderColor: "green", title: " WhatsApp ", titleAlignment: "left" }
      ))
      sock.groupFetchAllParticipating().catch(() => {})
    }

    if (connection === "close") {
      removeQrImage()
      const code = lastDisconnect?.error?.output?.statusCode
      console.clear()
      logger.warn(`Conexión cerrada (código: ${code ?? "desconocido"}): ${lastDisconnect?.error?.message || "sin detalle"}`)

      const resetSession = code === DisconnectReason.loggedOut || (usingSavedSession && ++retries >= 3)
      if (resetSession) {
        logger.warn(code === DisconnectReason.loggedOut ? "Sesión cerrada." : "La sesión guardada no es válida, se borrará para vincular de nuevo.")
        method = undefined
        usingSavedSession = false
        retries = 0
        fs.promises.rm(sessionDir, { recursive: true, force: true }).then(() => setTimeout(start, 1500))
        return
      }
      if (usingSavedSession) logger.warn(`Reintentando con la sesión guardada (${retries}/3)...`)
      setTimeout(start, 2000)
    }
  })

  sock.ev.on("messages.upsert", ({ messages, type }) => {
    if (type && type !== "notify") return
    for (const msg of messages) {
      onMessage(msg).catch((e) => logger.error(e?.message || String(e)))
      queueMicrotask(() => save(msg))
    }
  })

  sock.ev.on("groups.update", (updates) => {
    for (const u of Array.isArray(updates) ? updates : [updates]) {
      if (u.participants) cacheGroup(u)
      else if (u.id) groups.delete(u.id)
    }
  })

  sock.ev.on("group-participants.update", onGroupParticipants)
}

async function start() {
  if (starting) return
  starting = true
  try {
    console.info("")
    logger.rule()
    await load()

    const session = await openSession()
    const hasSession = Boolean(session.state.creds?.registered || session.state.creds?.me?.id || session.state.creds?.account)
    if (hasSession && !connectedOnce && !usingSavedSession && !method) {
      usingSavedSession = true
      retries = 0
    }

    if (!hasSession && !method) {
      usingSavedSession = false
      retries = 0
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

    const latest = await fetchLatestBaileysVersion().catch(() => null)
    const version = Array.isArray(latest?.version) && latest.version.length === 3 && latest.version.every(Number.isInteger)
      ? latest.version
      : undefined
    const browser = method === "pairing"
      ? (typeof Browsers.safari === "function" ? Browsers.safari("MacOS") : Browsers.macOS("Safari"))
      : Browsers.android("13")

    pairingRequested = false
    sock = makeWASocket({
      ...(version ? { version } : {}),
      auth: { creds: session.state.creds, keys: makeCacheableSignalKeyStore(session.state.keys, silent) },
      logger: silent,
      browser,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      fireInitQueries: false,
      markOnlineOnConnect: false,
      emitOwnEvents: false,
      enableRecentMessageCache: false,
      generateHighQualityLinkPreview: false,
      qrTimeout: 120000,
      mediaCache,
      getMessage: async (key) => get(key.id)?.message,
      cachedGroupMetadata: getGroup
    })

    sock.ev.on("creds.update", session.saveCreds)
    watch(sock)
    registerEvents()
  } catch (error) {
    logger.error(error?.message || String(error))
    setTimeout(start, 3000)
  } finally {
    starting = false
  }
}

await removeQrImage()
let header
try {
  header = gradient.pastel.multiline(figlet.textSync(config.bot_name, { font: "Small" }).trimEnd())
} catch {
  header = chalk.cyan.bold(config.bot_name)
}
console.clear()
console.log(boxen(`${header}\n${chalk.gray("WhatsApp bot")} ${chalk.dim("•")} ${chalk.cyan("Baileys")}`, {
  padding: { top: 0, bottom: 0, left: 1, right: 1 },
  borderStyle: "round",
  borderColor: "cyan",
  title: " 🤖 ",
  titleAlignment: "center"
}))
console.log("")
await start()
