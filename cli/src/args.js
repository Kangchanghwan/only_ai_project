/**
 * 명령줄 인자 해석. 외부 의존성 없이 필요한 만큼만.
 * 값을 받는 옵션과 켜고 끄는 옵션을 구분한다. `--opt=값` 과 `--opt 값` 모두 된다. `--` 뒤는 전부 위치 인자.
 */

const VALUE_FLAGS = {
  room: 'room', r: 'room',
  output: 'output', o: 'output',
  server: 'server',
  name: 'name', n: 'name',
  share: 'share', receive: 'receive', sync: 'sync',
  lines: 'lines'
}
const BOOL_FLAGS = {
  json: 'json', all: 'all', net: 'net', print: 'print', help: 'help', h: 'help', version: 'version', v: 'version', quiet: 'quiet', q: 'quiet'
}

export class UsageError extends Error {
  constructor(message) { super(message); this.name = 'UsageError'; this.code = 'USAGE' }
}

/** @param {string[]} argv process.argv.slice(2) */
export function parseArgs(argv) {
  const flags = {}
  const positional = []
  let rest = false
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (rest) { positional.push(a); continue }
    if (a === '--') { rest = true; continue }
    if (a === '-') { positional.push(a); continue }
    const m = /^--?([A-Za-z][\w-]*)(?:=(.*))?$/.exec(a)
    if (!m) { positional.push(a); continue }
    const key = m[1]
    if (key in BOOL_FLAGS && m[2] === undefined) { flags[BOOL_FLAGS[key]] = true; continue }
    if (key in VALUE_FLAGS) {
      let value = m[2]
      if (value === undefined) {
        value = argv[++i]
        if (value === undefined) throw new UsageError(`missing value: ${a}`)
      }
      flags[VALUE_FLAGS[key]] = value
      continue
    }
    throw new UsageError(`unknown option: ${a}`)
  }
  const [cmd, ...args] = positional
  return { cmd, args, flags }
}
