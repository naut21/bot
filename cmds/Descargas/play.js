const idRe = /(?:youtu\.be\/|youtube\.com\/(?:watch\?.*v=|embed\/|v\/|shorts\/|live\/))([a-zA-Z0-9_-]{11})/
const hdr = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36', 'Accept-Language': 'es-ES,es;q=0.9', Cookie: 'SOCS=CAI' }

export default {
  command: ["play", "playaudio"],
  desc: "Descarga audio de YouTube por nombre o enlace.",
  run: async ({ msg, sock, m }) => {
    const input = (msg.args?.length ? msg.args.join(' ') : (msg.text || '').replace(/^[.!/#]?\S+\s*/i, '')).trim()
    if (!input) return sock.sendMessage(msg.chat, { text: '🌵 *¡Falta el enlace o nombre!*\n\n- 🎵 *Uso:* play <nombre o enlace>\n\n> Intenta de nuevo.' }, { quoted: msg.raw })
   // m.react("⏳")
    try {
      const v = await resolve(input)
      const info = `🌵 *¡Audio encontrado!*\n\n` +
        `- 🎵 *Título:* ${v.title}\n` +
        `- 👤 *Autor:* ${v.author}\n` +
        (v.duration ? `- ⏱️ *Duración:* ${v.duration}\n` : '')
      await sock.sendMessage(msg.chat, { image: { url: v.thumbnail }, caption: info }, { quoted: msg.raw })

      const api = await fetch(`https://sylphyy.xyz/download/ytmp3?url=${encodeURIComponent(v.url)}`, {
        headers: { 'X-API-Key': apiKey },
        signal: AbortSignal.timeout(180000)
      }).then(r => r.json())
      if (!api?.status || !api?.result?.dl_url) throw new Error(api?.error || 'Sin URL de descarga')

      //const buf = Buffer.from(await (await fetch(api.result.dl_url, { signal: AbortSignal.timeout(300000) })).arrayBuffer())
      //if (!buf.length) throw new Error('Archivo vacío')

      await sock.sendMessage(msg.chat, { audio: { url: api.result.dl_url }, mimetype: 'audio/mpeg', fileName: `${api.result.title || 'audio'}.mp3` }, { quoted: msg.raw })
     // m.react("✅")
    } catch (e) {
      await sock.sendMessage(msg.chat, { text: `🌵 *¡Error!*\n\n- ⚠️ ${e.message || 'Fallo desconocido'}\n\n> Intenta de nuevo.` }, { quoted: msg.raw })
    }
  }
}

const durFmt = (s) => {
  const t = Math.floor(Number(s) || 0)
  if (!t) return null
  const [h, m, sec] = [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60]
  const p = n => String(n).padStart(2, '0')
  return h ? `${h}:${p(m)}:${p(sec)}` : `${m}:${p(sec)}`
}

const resolve = async (input) => {
  let id = /^[a-zA-Z0-9_-]{11}$/.test(input.trim()) ? input.trim() : input.match(idRe)?.[1]
  if (!id) {
    const r = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(input)}&hl=es`, { headers: hdr, signal: AbortSignal.timeout(30000) })
    if (!r.ok) throw new Error(`YouTube ${r.status}`)
    id = (await r.text()).match(/"videoId":"([\w-]{11})"/)?.[1]
    if (!id) throw new Error('No se encontraron resultados.')
  }
  const url = `https://www.youtube.com/watch?v=${id}`
  const [o, html] = await Promise.all([
    fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`, { signal: AbortSignal.timeout(15000) })
      .then(r => r.ok ? r.json() : {}).catch(() => ({})),
    fetch(`${url}&hl=es`, { headers: hdr, signal: AbortSignal.timeout(15000) })
      .then(r => r.ok ? r.text() : '').catch(() => '')
  ])
  let sec = null
  const l = html.match(/"lengthSeconds"\s*:\s*"?(\d+)"?/)
  const a = html.match(/"approxDurationMs"\s*:\s*"?(\d+)"?/)
  if (l) sec = Number(l[1])
  else if (a) sec = Math.round(Number(a[1]) / 1000)
  return {
    url,
    title: o.title || html.match(/"title":"([^"]+)"/)?.[1] || 'Sin título',
    author: o.author_name || html.match(/"ownerChannelName":"([^"]+)"/)?.[1] || 'Desconocido',
    duration: sec ? durFmt(sec) : null,
    thumbnail: o.thumbnail_url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
  }
}
