const test = require('brittle')
const path = require('path')
const env = require('bare-env')
const { find, requirements } = require('.')

test('spawn with env', async (t) => {
  const device = await find()

  const process = await device.spawn(Bare.argv[0], [path.join(__dirname, 'test/fixtures/env.js')], {
    env: { BARE_DEVICE_TEST: 'spawn' }
  })

  const output = []

  process.on('stdout', (line) => output.push(line))

  const { code } = await process.exited

  await process.ended

  t.is(code, 0)
  t.alike(output, ['spawn'])
})

test('output is kept line by line until something listens', async (t) => {
  const device = await find()

  const process = await device.spawn(Bare.argv[0], [path.join(__dirname, 'test/fixtures/print.js')])

  await process.exited

  const stdout = []
  const stderr = []

  process.on('stdout', (line) => stdout.push(line)).on('stderr', (line) => stderr.push(line))

  await process.ended

  t.alike(stdout, ['one', 'two'])
  t.alike(stderr, ['three'])
})

test('output can be read as a stream and as lines at once', async (t) => {
  const device = await find()

  const process = await device.spawn(Bare.argv[0], [path.join(__dirname, 'test/fixtures/print.js')])

  await process.exited

  const piped = []
  const lines = []

  process.stdout.on('data', (data) => piped.push(data))
  process.on('stdout', (line) => lines.push(line))

  await new Promise((resolve) => process.stdout.on('end', resolve))

  t.is(Buffer.concat(piped).toString(), 'one\ntwo\n')
  t.alike(lines, ['one', 'two'])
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

test('find matches a device by its id', async (t) => {
  const device = await find()

  t.is((await find({ name: device.id })).id, device.id)
})
