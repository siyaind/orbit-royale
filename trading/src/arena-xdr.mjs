import { xdr, nativeToScVal, Address } from '@stellar/stellar-sdk'
export const vec = xdr.ScVal.scvVec.bind(xdr.ScVal)
export const number = (v, type = 'u32') => nativeToScVal(v, { type })
export const barValue = (bar) => vec(bar.map((n, i) => number(n, i ? 'u32' : 'u64')))
export const payload = (id, bar) => vec([Address.fromString(id).toScVal(), barValue(bar)]).toXDR()
export const signedValue = ([bar, sig]) => vec([barValue(bar), nativeToScVal(Uint8Array.from(sig))])
