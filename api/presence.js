import { presence, socialHandler } from '../trading/scripts/presence.mjs'
import { hostedSocial } from '../trading/scripts/social-pg.mjs'

export default process.env.MIRAGE_SOCIAL_URL ? presence : socialHandler(hostedSocial)
