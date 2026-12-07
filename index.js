const os = require('os')
const LocalDevice = require('./lib/local')
const SimulatorDevice = require('./lib/simulator')
const IOSDevice = require('./lib/ios')
const AndroidDevice = require('./lib/android')

exports.LocalDevice = LocalDevice
exports.SimulatorDevice = SimulatorDevice
exports.IOSDevice = IOSDevice
exports.AndroidDevice = AndroidDevice

exports.requirements = require('./lib/requirements')

exports.devices = async function devices() {
  return [new LocalDevice(), ...(await simulators()), ...(await iphones()), ...(await androids())]
}

exports.find = async function find(opts = {}) {
  const { platform = os.platform(), name = null } = opts

  if (typeof name === 'object' && name !== null) return name

  const candidates = (await list(platform)).filter((device) => device.platform === platform)

  if (candidates.length === 0) throw new Error(`No devices for platform '${platform}'`)

  if (name !== null) {
    const query = name.toLowerCase()

    const device =
      candidates.find((device) => device.id.toLowerCase() === query) ||
      candidates.find((device) => device.name.toLowerCase() === query) ||
      candidates.find((device) => device.name.toLowerCase().includes(query))

    if (device === undefined) throw new Error(`No device matching '${name}'`)

    return device
  }

  // A simulator is booted when it is first used, so one can be picked even if none is running.
  const device =
    candidates.find((device) => device.running) ||
    candidates.find((device) => device.kind === 'simulator')

  if (device === undefined) {
    throw new Error(`No running device for platform '${platform}', so one must be named`)
  }

  return device
}

async function list(platform) {
  switch (platform) {
    case 'ios':
      return [...(await simulators()), ...(await iphones())]
    case 'android':
      return androids()
    default:
      return [new LocalDevice()]
  }
}

function simulators() {
  if (os.platform() !== 'darwin') return []

  return SimulatorDevice.list().catch(() => [])
}

function iphones() {
  if (os.platform() !== 'darwin') return []

  return IOSDevice.list().catch(() => [])
}

function androids() {
  return AndroidDevice.list().catch(() => [])
}
