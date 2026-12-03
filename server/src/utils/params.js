import { notFound } from './httpError.js'

export function parseId(value, what = 'record') {
  const id = Number(value)
  if (!Number.isSafeInteger(id) || id < 1) throw notFound(`This ${what} was not found.`)
  return id
}

export function parseCode(value, prefix, what) {
  const match = /^([A-Z]+)-(\d{1,9})$/.exec(String(value).toUpperCase())
  if (!match || match[1] !== prefix) throw notFound(`${what} ${value} was not found.`)
  return Number(match[2])
}

export const toCode = (prefix, id) => `${prefix}-${id}`
