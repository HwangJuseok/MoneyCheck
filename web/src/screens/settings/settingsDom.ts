// Browser helpers for the settings screens (download, clipboard).

/** Saves `text` as a file through a temporary link. */
export function downloadTextFile(fileName: string, text: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export type ShareFileResult = 'shared' | 'downloaded' | 'cancelled'

/** Home-screen app (iOS standalone / installed PWA): `<a download>` is unreliable there. */
function isStandalone(): boolean {
  const nav = window.navigator as Navigator & { standalone?: boolean }
  return (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) || nav.standalone === true
}

function isTouchDevice(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
}

/**
 * Hands a file to the user. On phones and in the home-screen app it opens the share sheet with the file
 * (Web Share API level 2: "파일에 저장", Numbers, Excel …), because iOS standalone apps ignore
 * `<a download>`. Desktop browsers (and phones without file sharing) get a normal download.
 * Must be called from a click handler: navigator.share needs the user activation.
 */
export async function shareOrDownloadFile(fileName: string, text: string, type: string): Promise<ShareFileResult> {
  const nav = window.navigator as Navigator
  if ((isStandalone() || isTouchDevice()) && typeof nav.share === 'function' && typeof nav.canShare === 'function') {
    const file = new File([text], fileName, { type })
    let canShare: boolean
    try {
      canShare = nav.canShare({ files: [file] })
    } catch {
      canShare = false
    }
    if (canShare) {
      try {
        await nav.share({ files: [file], title: fileName })
        return 'shared'
      } catch (error) {
        // Closing the share sheet rejects with AbortError: nothing to do.
        if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
        // Any other failure (NotAllowedError after a lost activation …): fall back to a download.
      }
    }
  }
  downloadTextFile(fileName, text, type)
  return 'downloaded'
}

/** Copies text: async Clipboard API first, then a hidden textarea + execCommand fallback. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the legacy path
  }
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '0'
  area.style.left = '0'
  area.style.opacity = '0'
  document.body.appendChild(area)
  const previous = document.activeElement as HTMLElement | null
  area.select()
  let ok: boolean
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  area.remove()
  previous?.focus?.({ preventScroll: true })
  return ok
}
