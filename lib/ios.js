const os = require('os')
const path = require('path')
const { spawn } = require('child_process')
const DeviceProcess = require('./process')
const exec = require('./exec')
const { route } = require('./stdio')

module.exports = class IOSDevice {
  constructor({ identifier, connectionProperties, deviceProperties, hardwareProperties }) {
    this.id = identifier
    this.name = deviceProperties.name
    this.platform = 'ios'
    this.kind = 'device'
    this.host = `ios-${arch(hardwareProperties)}`
    this.running =
      deviceProperties.bootState === 'booted' && connectionProperties.tunnelState !== 'unavailable'
  }

  static async list() {
    const json = JSON.parse(await devicectl(['list', 'devices']))

    return json.result.devices
      .filter(
        (device) =>
          device.hardwareProperties.reality !== 'simulated' &&
          device.hardwareProperties.platform === 'iOS' &&
          device.connectionProperties.pairingState === 'paired'
      )
      .map((device) => new IOSDevice(device))
  }

  async install(app) {
    await devicectl(['device', 'install', 'app', '--device', this.id, path.resolve(app)])
  }

  // Nothing forwards ports to an iOS device, so it reaches this machine over the
  // local network instead.
  async reverse(port) {
    const address = localAddress(await defaultInterface())

    if (address === null) {
      throw new Error('This machine has no local network address for an iOS device to reach')
    }

    return address
  }

  spawn(executable, args = [], opts = {}) {
    return Promise.reject(new Error('Running executables on an iOS device is not supported'))
  }

  async launch(app, opts = {}) {
    const { args = [], activate = true, stdio, ignore } = opts

    const identifier = (
      await exec('plutil', [
        '-extract',
        'CFBundleIdentifier',
        'raw',
        '-o',
        '-',
        path.join(app, 'Info.plist')
      ])
    ).trim()

    const child = spawn(
      'xcrun',
      [
        'devicectl',
        'device',
        'process',
        'launch',
        '--quiet',
        '--console',
        '--terminate-existing',
        activate ? '--activate' : '--no-activate',
        '--device',
        this.id,
        identifier,
        ...args
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    )

    return new DeviceProcess(child, route(child, stdio, ignore))
  }
}

// The interface of the default route is the one on the local network. Without
// one, Ethernet and Wi-Fi interfaces are named `en` on macOS, unlike those of
// VPNs and virtual machines, which the device cannot reach.
function localAddress(preferred) {
  const candidates = []

  for (const [name, entries] of Object.entries(os.networkInterfaces())) {
    for (const { family, address, internal } of entries) {
      if (family !== 'IPv4' || internal || address.startsWith('169.254.')) continue

      candidates.push({ name, address })
    }
  }

  const candidate =
    candidates.find(({ name }) => name === preferred) ||
    candidates.find(({ name }) => name.startsWith('en')) ||
    candidates[0]

  return candidate === undefined ? null : candidate.address
}

async function defaultInterface() {
  try {
    const match = (await exec('route', ['-n', 'get', 'default'])).match(/interface: (\S+)/)

    return match === null ? null : match[1]
  } catch {
    return null
  }
}

function arch({ cpuType }) {
  if (cpuType === undefined || cpuType.name === 'arm64e') return 'arm64'

  return cpuType.name
}

function devicectl(args) {
  return exec('xcrun', ['devicectl', ...args, '--json-output', '-'])
}
