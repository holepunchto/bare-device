const { PassThrough } = require('bare-stream')
const lines = require('./lines')

exports.normalize = function normalize(stdio = ['ignore', 'pipe', 'pipe']) {
  if (typeof stdio === 'string') return [stdio, stdio, stdio]

  return [stdio[0] || 'ignore', stdio[1] || 'pipe', stdio[2] || 'pipe']
}

exports.sink = function sink(io, log, ignore = []) {
  const stream = io === 'pipe' ? new PassThrough() : null

  return {
    stream,

    write(line) {
      if (ignore.some((pattern) => pattern.test(line))) return

      if (stream !== null) stream.write(line + '\n')
      else if (io === 'inherit') log(line)
    },

    end() {
      if (stream !== null) stream.end()
    }
  }
}

// The output of a child spawned with both of its outputs piped, passed on line
// by line so that lines can be left out.
exports.route = function route(child, stdio, ignore) {
  const [, stdout, stderr] = exports.normalize(stdio)

  const output = exports.sink(stdout, console.log, ignore)
  const errors = exports.sink(stderr, console.error, ignore)

  Promise.all([
    lines(child.stdout, (line) => output.write(line)),
    lines(child.stderr, (line) => errors.write(line))
  ]).then(() => {
    output.end()
    errors.end()
  })

  return { stdout: output.stream, stderr: errors.stream }
}
