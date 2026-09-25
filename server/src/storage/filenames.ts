export function sanitizeDownloadFilename(name: string): string {
  const withoutControls = [...name].filter((char) => {
    const code = char.charCodeAt(0)
    return code > 31 && code !== 127
  }).join('')
  const leaf = withoutControls.split(/[/\\]/).pop() ?? ''
  const cleaned = leaf.replace(/[<>:"|?*]/g, '').replace(/["']/g, '').trim()
  const clipped = cleaned.slice(0, 180)
  return clipped.length > 0 ? clipped : 'document'
}

export function contentDispositionAttachment(name: string): string {
  const safe = sanitizeDownloadFilename(name)
  const ascii = safe.replace(/[^\x20-\x7E]/g, '_')
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(safe)}`
}
