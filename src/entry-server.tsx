import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import App from './App.tsx'

export { absoluteUrl, getMetadataForPath, getPublicPaths, sitemapXml, twitterCard } from './lib/seo.ts'

export function render(url: string) {
  return renderToString(
    <StaticRouter location={url}>
      <App />
    </StaticRouter>
  )
}
