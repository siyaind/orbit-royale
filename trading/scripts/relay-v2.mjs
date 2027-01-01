import { consensus } from './oracle-v2.mjs'
import { deployment, readJson, serve } from './v2-service.mjs'

const urls = process.argv.slice(3)
if (urls.length !== 3 || new Set(urls).size !== 3) throw Error('Provide three operator feed URLs')
const d = await deployment(process.argv[2])
serve('/market', process.env.PORT || 5200, async () => {
  const replies = await Promise.allSettled(urls.map((url) => readJson(url, 12000)))
  const result = consensus(
    d,
    replies.filter((r) => r.status === 'fulfilled').map((r) => r.value),
  )
  // Allow two minutes for worker caches and transport before a client ages out
  // the oldest row. Even the longest unsettled round needs only 18 minutes.
  result.prices = result.prices.filter(([[ts]]) => result.now - ts <= 1800)
  if (!result.prices.length) throw Error('No quorum')
  return result
})
