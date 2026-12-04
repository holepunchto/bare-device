const lines = require('./lines')

exports.normalize = function normalize(stdio = ['ignore', 'pipe', 'pipe']) {
  if (typeof stdio === 'string') return [stdio, stdio, stdio]

  return [stdio[0] || 'ignore', stdio[1] || 'pipe', stdio[2] || 'pipe']
}

// Where the lines of an output go. Piped lines are held until something takes
// them, as the process they belong to is handed over only after it has started
// printing. They are let go of a tick later, so that everything that takes
// them in the same tick gets them all.
exports.sink = function sink(io, log, ignore = []) {
  const takers = []

  let queue = []
  let flowing = false
  let scheduled = false
  let end

  const ended = new Promise((resolve) => {
    end = resolve
  })

  function flush() {
    flowing = true

    for (const line of queue) {
      for (const fn of takers) fn(line)
    }

    queue = []
  }

  return {
    ended,

    write(line) {
      if (ignore.some((pattern) => pattern.test(line))) return

      if (io === 'inherit') log(line)
      else if (io !== 'pipe') return
      else if (!flowing) queue.push(line)
      else for (const fn of takers) fn(line)
    },

    end() {
      end()
    },

    take(fn) {
      takers.push(fn)

      if (scheduled) return

      scheduled = true

      queueMicrotask(flush)
    }
  }
}

// The lines of a stream, as piped output.
exports.read = function read(stream) {
  if (stream === null || stream === undefined) return null

  const output = exports.sink('pipe')

  lines(stream, (line) => output.write(line)).then(() => output.end())

  return output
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

  return { stdout: output, stderr: errors }
}
