/** The checks merchant-logo-cache makes on what its fallback logo sources answer. */

/**
 * The icon of the brand's own app among App Store search results, or null.
 * The search is by name and fuzzy, so a result counts only when the app's
 * website is the brand's domain. A subdomain counts too, except of gov.uk,
 * where it is another department or a council.
 */
export function ownAppArtwork(results: unknown, domain: string): string | null {
  if (!Array.isArray(results)) return null
  for (const app of results as { sellerUrl?: unknown; artworkUrl512?: unknown }[]) {
    if (typeof app?.sellerUrl !== 'string' || typeof app.artworkUrl512 !== 'string') continue
    try {
      const host = new URL(app.sellerUrl).hostname
      if (host === domain || host === `www.${domain}` || (domain !== 'gov.uk' && host.endsWith(`.${domain}`))) return app.artworkUrl512
    } catch {
      // Not a web address, so not the brand's.
    }
  }
  return null
}

/** The width of a PNG, which its header states at byte 16. The caller has checked it is a PNG. */
export const pngWidth = (bytes: Uint8Array): number =>
  bytes.length < 24 ? 0 : new DataView(bytes.buffer, bytes.byteOffset).getUint32(16)
