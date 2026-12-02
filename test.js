const test = require('brittle')
const path = require('path')
const env = require('bare-env')
const { find, requirements } = require('.')

test('spawn with env', async (t) => {
  const device = await find()

  const process = await device.spawn(Bare.argv[0], [path.join(__dirname, 'test/fixtures/env.js')], {
    env: { BARE_DEVICE_TEST: 'spawn' }
  })

  let output = ''

  process.stdout.on('data', (data) => {
    output += data
  })

  const { code } = await process.exited

  t.is(code, 0)
  t.is(output.trim(), 'spawn')
})

test('requirements report a missing adb rather than failing', async (t) => {
  const saved = { ANDROID_HOME: env.ANDROID_HOME, PATH: env.PATH }

  t.teardown(() => {
    for (const name in saved) {
      if (saved[name] === undefined) delete env[name]
      else env[name] = saved[name]
    }
  })

  env.ANDROID_HOME = await t.tmp()
  env.PATH = ''

  const adb = (await requirements()).find(
    (requirement) => requirement.platform === 'android' && requirement.message.includes('adb')
  )

  t.is(adb.met, false)
})

test('find returns a device given as the name', async (t) => {
  const device = await find()

  t.is(await find({ platform: 'android', name: device }), device)
})
