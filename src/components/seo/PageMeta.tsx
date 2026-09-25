import { useEffect } from 'react'
import { getMetadataForPath, setPageMetadata } from '../../lib/seo.ts'

type PageMetaProps = {
  path: string
}

export function PageMeta({ path }: PageMetaProps) {
  useEffect(() => {
    setPageMetadata(getMetadataForPath(path))
  }, [path])
  return null
}
