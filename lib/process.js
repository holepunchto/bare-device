const EventEmitter = require('bare-events')
const { PassThrough } = require('bare-stream')
const { read } = require('./stdio')

module.exports = class DeviceProcess extends EventEmitter {
  constructor(child, opts = {}) {
    const {
      stdout = read(child && child.stdout),
      stderr = read(child && child.stderr),
      exited = DeviceProcess.exited(child),
      stop = () => DeviceProcess.kill(child)
    } = opts

    super()

    this._stop = stop

    this.exited = exited
    this.ended = Promise.all([stdout && stdout.ended, stderr && stderr.ended]).then(noop)

    this._outputs = { stdout, stderr }
    this._streams = { stdout: null, stderr: null }

    const taken = new Set()

    this.on('newListener', (name) => {
      const output = this._outputs[name]

      if (!output || taken.has(name)) return

      taken.add(name)

      output.take((line) => this.emit(name, line))
    })
  }

  // Made the first time they are asked for, so that lines nobody reads as a
  // stream are not held for one.
  get stdout() {
    return this._stream('stdout')
  }

  get stderr() {
    return this._stream('stderr')
  }

  _stream(name) {
    const output = this._outputs[name]

    if (!output) return null

    if (this._streams[name] === null) {
      const stream = new PassThrough()

      output.take((line) => stream.write(line + '\n'))
      output.ended.then(() => stream.end())

      this._streams[name] = stream
    }

    return this._streams[name]
  }

  static exited(child) {
    return new Promise((resolve, reject) => {
      child.on('error', reject).on('exit', (code, signal) => resolve({ code, signal }))
    })
  }

  static kill(child) {
    if (child.exitCode === null && child.signalCode === null) child.kill()
  }

  async close() {
    await this._stop()

    await this.exited.catch(() => {})
  }
}

function noop() {}
