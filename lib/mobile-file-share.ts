'use client'

import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

interface CapacitorWindowLike {
  Capacitor?: {
    isNativePlatform?: () => boolean
    isPluginAvailable?: (name: string) => boolean
  }
}

export interface PdfLikeDocument {
  output: (type: 'blob') => Blob
  save: (filename: string) => void
}

/**
 * Détecte si l'application s'exécute dans la coque native Capacitor (Android/iOS).
 */
export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false
  const cap = (window as unknown as CapacitorWindowLike).Capacitor
  return Boolean(cap?.isNativePlatform?.())
}

/**
 * Vérifie que les plugins natifs Capacitor Filesystem + Share sont embarqués dans le binaire Android/iOS (V1.1+).
 */
export function hasNativeFilesystemShare(): boolean {
  if (!isCapacitorNative()) return false
  const cap = (window as unknown as CapacitorWindowLike).Capacitor
  if (typeof cap?.isPluginAvailable !== 'function') return false
  return Boolean(cap.isPluginAvailable('Filesystem') && cap.isPluginAvailable('Share'))
}

/**
 * Vérifie que le plugin natif @capacitor/browser (Chrome Custom Tabs) est disponible pour Google OAuth mobile (V1.2+).
 */
export function hasNativeBrowserOAuth(): boolean {
  if (!isCapacitorNative()) return false
  const cap = (window as unknown as CapacitorWindowLike).Capacitor
  if (typeof cap?.isPluginAvailable !== 'function') return false
  return Boolean(cap.isPluginAvailable('Browser'))
}

function isUserShareCancellation(err: unknown): boolean {
  if (!err) return false
  if (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError') {
    return true
  }
  const msg = err instanceof Error ? err.message : String(err)
  return /cancel|canceled|cancelled|abort|dismiss/i.test(msg)
}

function sanitizeExportFilename(filename: string): string {
  const cleaned = (filename || 'document')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return cleaned || 'document'
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const arrayBuffer =
    typeof blob.arrayBuffer === 'function'
      ? await blob.arrayBuffer()
      : await new Response(blob).arrayBuffer()
  const bytes = new Uint8Array(arrayBuffer)

  if (typeof btoa === 'function') {
    let binary = ''
    const chunkSize = 0x8000
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const sub = bytes.subarray(i, i + chunkSize)
      binary += String.fromCharCode(...Array.from(sub))
    }
    return btoa(binary)
  }

  return Buffer.from(bytes).toString('base64')
}

async function shareViaCapacitorNativePlugins({
  blob,
  filename,
  title,
  text,
}: {
  blob: Blob
  filename: string
  title?: string
  text?: string
}): Promise<'shared' | 'cancelled'> {
  const safeName = sanitizeExportFilename(filename)
  const base64Data = await blobToBase64(blob)
  const cachePath = `exports/${Date.now()}_${safeName}`

  const writeResult = await Filesystem.writeFile({
    path: cachePath,
    data: base64Data,
    directory: Directory.Cache,
    recursive: true,
  })

  const fileUri =
    writeResult?.uri ||
    (await Filesystem.getUri({ path: cachePath, directory: Directory.Cache })).uri

  try {
    await Share.share({
      title: title ?? filename,
      ...(text ? { text } : {}),
      files: [fileUri],
      dialogTitle: title ?? filename,
    })
    return 'shared'
  } catch (err) {
    if (isUserShareCancellation(err)) {
      return 'cancelled'
    }
    throw err
  }
}

/**
 * Déclenche un téléchargement standard via un lien temporaire dans le navigateur Web.
 */
export function triggerWebBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Télécharge un Blob sur navigateur Web ou ouvre la feuille de partage native sur Capacitor (Filesystem + Share).
 */
export async function saveOrShareBlob({
  blob,
  filename,
  title,
  text,
}: {
  blob: Blob
  filename: string
  title?: string
  text?: string
}): Promise<'shared' | 'cancelled' | 'downloaded'> {
  if (isCapacitorNative()) {
    // 1. Priorité absolue : plugins natifs Capacitor Filesystem + Share (Android/iOS V1.1+)
    if (hasNativeFilesystemShare()) {
      try {
        return await shareViaCapacitorNativePlugins({ blob, filename, title, text })
      } catch (err) {
        if (isUserShareCancellation(err)) {
          return 'cancelled'
        }
        console.error('[MobileShare] Échec Filesystem/Share natif, tentative Web Share fallback:', err)
      }
    }

    // 2. Fallback Web Share API (appareils compatibles ou ancienne version V1.0)
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const file = new File([blob], filename, {
        type: blob.type || 'application/octet-stream',
      })
      const canShareFiles =
        typeof navigator.canShare !== 'function' ||
        navigator.canShare({ files: [file] })

      if (canShareFiles) {
        try {
          await navigator.share({
            files: [file],
            title: title ?? filename,
            ...(text ? { text } : {}),
          })
          return 'shared'
        } catch (err) {
          if (isUserShareCancellation(err)) {
            return 'cancelled'
          }
        }
      }
    }
  }

  triggerWebBlobDownload(blob, filename)
  return 'downloaded'
}

/**
 * Exporte un document jsPDF via le partage natif sur Capacitor ou doc.save() sur Web.
 */
export async function saveOrSharePdf(
  doc: PdfLikeDocument,
  filename: string,
  title?: string,
  text?: string,
): Promise<'shared' | 'cancelled' | 'downloaded'> {
  if (isCapacitorNative()) {
    const pdfBlob = doc.output('blob')
    if (hasNativeFilesystemShare()) {
      try {
        return await shareViaCapacitorNativePlugins({
          blob: pdfBlob,
          filename,
          title,
          text,
        })
      } catch (err) {
        if (isUserShareCancellation(err)) {
          return 'cancelled'
        }
        console.error('[MobileShare] Échec PDF Filesystem/Share natif:', err)
      }
    }

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' })
      const canShareFiles =
        typeof navigator.canShare !== 'function' ||
        navigator.canShare({ files: [pdfFile] })

      if (canShareFiles) {
        try {
          await navigator.share({
            files: [pdfFile],
            title: title ?? filename,
            ...(text ? { text } : {}),
          })
          return 'shared'
        } catch (err) {
          if (isUserShareCancellation(err)) {
            return 'cancelled'
          }
        }
      }
    }
  }

  doc.save(filename)
  return 'downloaded'
}

/**
 * Lance l'impression Web ou informe l'utilisateur sur WebView Capacitor où window.print est souvent bloqué.
 */
export function triggerPrintOrNotify(
  onNativeFallback?: (message: string) => void,
): boolean {
  if (isCapacitorNative()) {
    onNativeFallback?.(
      "L'impression directe n'est pas prise en charge dans l'application mobile. Utilisez le bouton PDF ou Excel pour partager ou imprimer.",
    )
    return false
  }
  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print()
    return true
  }
  return false
}

