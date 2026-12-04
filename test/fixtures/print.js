// Lines end in `\r\n`, as on Windows, where the console already writes every
// `\n` as `\r\n`.
const newline = Bare.platform === 'win32' ? '\n' : '\r\n'

console.log('one' + newline + 'two')
console.error('three')
