const os = require('os')
const environment = require('#env')
const adb = require('./adb')
const exec = require('./exec')

module.exports = function requirements() {
  return Promise.all([
    ...(os.platform() === 'darwin' ? [xcode()] : []),
    android(),
    apk(),
    ...(os.platform() === 'linux' ? [display()] : [])
  ])
}

async function xcode() {
  const [simctl, devicectl] = await Promise.all([
    found('xcrun', ['--find', 'simctl']),
    found('xcrun', ['--find', 'devicectl'])
  ])

  if (!simctl) {
    return unmet('ios', 'Xcode is not installed, so simulators and iPhones cannot be used')
  }

  if (!devicectl) {
    return unmet('ios', 'Xcode has no devicectl, so iPhones cannot be used')
  }

  return met('ios', 'Xcode is installed')
}

async function android() {
  if (await found(adb(), ['version'])) return met('android', 'adb is available')

  return unmet('android', 'adb is not available, so Android devices cannot be used')
}

function apk() {
  try {
    require.resolve('bare-apk')

    return met('android', 'bare-apk is installed')
  } catch {
    return unmet('android', 'bare-apk is not installed, so apps cannot be launched on Android')
  }
}

async function display() {
  if (environment.DISPLAY || environment.WAYLAND_DISPLAY) {
    return met('linux', 'A display is available')
  }

  if (await found('Xvfb', ['-help'])) {
    return met('linux', 'Xvfb is installed for running without a display')
  }

  return unmet('linux', 'There is no display and Xvfb is not installed, so apps cannot be launched')
}

// A command that runs at all is there, whatever it exits with.
async function found(command, args) {
  try {
    await exec(command, args)

    return true
  } catch (err) {
    return err.code !== 'ENOENT'
  }
}

function met(platform, message) {
  return { platform, met: true, message }
}

function unmet(platform, message) {
  return { platform, met: false, message }
}
