const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn } = require('child_process')
const environment = require('#env')
const kill = require('#kill')
const DeviceProcess = require('./process')
const exec = require('./exec')
const pipes = require('./pipes')
const { route } = require('./stdio')

module.exports = class LocalDevice {
  constructor() {
    this.id = 'local'
    this.name = os.hostname()
    this.platform = os.platform()
    this.kind = 'local'
    this.host = `${os.platform()}-${os.arch()}`
    this.running = true
  }

  install(app) {
    return Promise.resolve()
  }

  reverse(port) {
    return Promise.resolve('127.0.0.1')
  }

  async launch(app, opts = {}) {
    const {
      args = [],
      activate = false,
      stdio = ['ignore', 'pipe', 'pipe'],
      env = {},
      ignore
    } = opts

    if (this.platform === 'darwin') return open(app, args, activate, stdio, env, ignore)

    const executable = this._executable(app)

    // Checked up front, so that a virtual display is not started for nothing.
    await fs.promises.access(executable)

    if (this.platform === 'linux' && !environment.DISPLAY && !environment.WAYLAND_DISPLAY) {
      return xvfb(app, executable, args, stdio, env, ignore)
    }

    const child = spawn(executable, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...environment, ...env }
    })

    return new DeviceProcess(child, route(child, stdio, ignore))
  }

  spawn(executable, args = [], opts = {}) {
    const { stdio = ['ignore', 'pipe', 'pipe'], env = {} } = opts

    const child = spawn(executable, args, { stdio, env: { ...environment, ...env } })

    return new Promise((resolve) => resolve(new DeviceProcess(child)))
  }

  _executable(app) {
    switch (this.platform) {
      case 'linux':
        return path.join(app, 'AppRun')
      case 'win32':
        return path.join(app, 'App', path.basename(app) + '.exe')
      default:
        throw new Error(`Launching apps on '${this.platform}' is not supported`)
    }
  }
}

async function open(app, args, activate, stdio, env, ignore) {
  const bundle = await fs.promises.realpath(app)

  const io = await pipes(stdio, { ignore })

  const before = await instances(bundle)

  const child = spawn(
    'open',
    [
      ...(activate ? ['-n', '-W'] : ['-n', '-W', '-g']),
      '-o',
      io.paths[0],
      '--stderr',
      io.paths[1],
      ...Object.entries(env).flatMap(([name, value]) => ['--env', `${name}=${value}`]),
      bundle,
      '--args',
      ...args
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  )

  const reasons = []

  child.stderr.on('data', (data) => reasons.push(data))

  const exited = DeviceProcess.exited(child).then(async ({ code }) => {
    if (code !== 0) io.kill()

    await io.ended

    return { code: null, signal: null }
  })

  let pid = null

  while (pid === null && child.exitCode === null) {
    const id = (await instances(bundle)).find((id) => !before.includes(id))

    if (id === undefined) await new Promise((resolve) => setTimeout(resolve, 100))
    else pid = await instancePid(id)
  }

  if (pid === null && child.exitCode !== 0) {
    await exited

    throw new Error(`Could not launch '${app}': ${Buffer.concat(reasons).toString().trim()}`)
  }

  return new DeviceProcess(child, {
    stdout: io.stdout,
    stderr: io.stderr,
    exited,
    stop: () => {
      if (pid !== null && child.exitCode === null) kill(pid)
    }
  })
}

// A machine without a display, such as a CI runner, gets a virtual one for as
// long as the app runs.
async function xvfb(app, executable, args, stdio, env, ignore) {
  let server
  let stopped
  let display

  try {
    server = spawn('Xvfb', ['-displayfd', '1', '-nolisten', 'tcp'], {
      stdio: ['ignore', 'pipe', 'ignore']
    })

    stopped = DeviceProcess.exited(server).catch(() => {})

    display = await new Promise((resolve, reject) => {
      let buffered = ''

      server.stdout.on('data', (data) => {
        buffered += data.toString()

        const end = buffered.indexOf('\n')

        if (end !== -1) resolve(':' + buffered.slice(0, end).trim())
      })

      server
        .on('error', reject)
        .on('exit', () => reject(new Error('Xvfb exited before opening a display')))
    })
  } catch (err) {
    throw new Error(`Could not launch '${app}' without a display: ${err.message}`)
  }

  const stop = () => {
    DeviceProcess.kill(server)

    return stopped
  }

  // The virtual display has neither a GPU nor an accessibility bus, which GTK
  // and Mesa otherwise warn about. Nor does it have desktop portals, which GTK
  // otherwise waits on for 25 seconds each before giving up.
  const vars = {
    GTK_A11Y: 'none',
    GDK_DEBUG: 'no-portals',
    LIBGL_ALWAYS_SOFTWARE: '1',
    ...environment,
    ...env,
    DISPLAY: display
  }

  let child

  try {
    child = spawn(executable, args, { stdio: ['ignore', 'pipe', 'pipe'], env: vars })
  } catch (err) {
    await stop()

    throw err
  }

  return new DeviceProcess(child, {
    ...route(child, stdio, ignore),
    exited: DeviceProcess.exited(child).finally(stop)
  })
}

async function instances(bundle) {
  const found = await exec('lsappinfo', ['find', `bundlepath=${bundle}`])

  return found.match(/0x[0-9a-f]+-0x[0-9a-f]+/g) || []
}

async function instancePid(id) {
  const info = await exec('lsappinfo', ['info', '-only', 'pid', `ASN:${id}:`])

  // macOS 27 prints `pid = 123` where earlier versions print `"pid"=123`.
  const match = /"?pid"?\s*=\s*(\d+)/.exec(info)

  return match === null ? null : Number(match[1])
}
