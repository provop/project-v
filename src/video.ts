import { maxVideoBytes, validVideoBlob } from './db/portable'

// Decode once during import so library rows never load full video players.
export async function prepareVideo(file: File) {
  if (file.size > maxVideoBytes) throw new Error('Choose a video up to 1 GB.')
  const mime = file.type.split(';', 1)[0].trim().toLowerCase()
  if (mime !== 'video/mp4' && mime !== 'video/webm')
    throw new Error('Choose an MP4 or WebM video.')

  const player = document.createElement('video')
  player.muted = true
  player.playsInline = true
  const url = URL.createObjectURL(file)
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(new Error('Could not play this video. Try another MP4 or WebM file.'))
      const timer = window.setTimeout(fail, 30000)
      player.onloadeddata = () => {
        clearTimeout(timer)
        if (player.videoWidth && player.videoHeight) resolve()
        else fail()
      }
      player.onerror = () => { clearTimeout(timer); fail() }
      player.preload = 'auto'
      player.src = url
    })
    const blob = file.type === mime ? file : file.slice(0, file.size, mime)
    if (!(await validVideoBlob(blob))) throw new Error('Choose a valid MP4 or WebM video.')
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 640 / Math.max(player.videoWidth, player.videoHeight))
    canvas.width = Math.max(1, Math.round(player.videoWidth * scale))
    canvas.height = Math.max(1, Math.round(player.videoHeight * scale))
    const context = canvas.getContext('2d')
    context?.drawImage(player, 0, 0, canvas.width, canvas.height)
    const poster = context ? canvas.toDataURL('image/jpeg', .84) : undefined
    return { blob, poster }
  } finally {
    player.onloadeddata = player.onerror = null
    player.removeAttribute('src')
    player.load()
    URL.revokeObjectURL(url)
  }
}
