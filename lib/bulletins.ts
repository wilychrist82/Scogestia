const BULLETINS_BUCKET = 'bulletins'
const BULLETINS_PATH_MARKERS = [
  `/storage/v1/object/public/${BULLETINS_BUCKET}/`,
  `/storage/v1/object/sign/${BULLETINS_BUCKET}/`,
]

export function getBulletinStoragePath(fileUrlOrPath: string | null | undefined): string | null {
  if (!fileUrlOrPath) return null

  let objectPath = fileUrlOrPath
  if (/^https?:\/\//i.test(fileUrlOrPath)) {
    try {
      const pathname = new URL(fileUrlOrPath).pathname
      const marker = BULLETINS_PATH_MARKERS.find((candidate) => pathname.includes(candidate))
      if (!marker) return null
      objectPath = pathname.slice(pathname.indexOf(marker) + marker.length)
    } catch {
      return null
    }
  }

  try {
    objectPath = decodeURIComponent(objectPath)
  } catch {
    return null
  }

  const segments = objectPath.split('/')
  if (!objectPath || segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    return null
  }

  return objectPath
}
