# bare-device

Find devices and run things on them. A device is this machine, an iOS simulator or device, or an Android device or emulator, and each one says which host to build for with <https://github.com/holepunchto/bare-build>. A standalone executable can be run on any of them, and an app can be installed and launched on any of them.

```
npm i bare-device
```

## Usage

```js
const { find } = require('bare-device')

const device = await find({ platform: 'ios', name: 'iPhone 17' })

// Build the app for `device.host`, then:

await device.install('out/App.app')

const app = await device.launch('out/App.app')

app.on('stdout', (line) => console.log(line))

// Or pipe it somewhere:

app.stderr.pipe(fs.createWriteStream('app.log'))

await app.close()
```

A standalone executable is run with `spawn()`:

```js
const device = await find({ platform: 'android' })

// Build a standalone executable for `device.host`, then:

const process = await device.spawn('out/bare', [], { stdio: 'inherit' })

const { code } = await process.exited

await process.close()
```

Both take `env`, environment variables to set for the process on top of those it gets anyway, such as the ones `bare-make test env` prints.

The `name` also matches the `id` of a device, such as the serial number that `adb devices` lists, which tells apart devices that share a name. A device can also be given as the `name`, in which case `find()` returns it as it is, so that a module can take either from its caller. Without a `name`, `find()` picks a device that is already running. On iOS, a booted simulator is picked before a paired iPhone, and the newest iPhone simulator is picked if none is running, such as on a CI runner, and is booted when it is first used.

An iPhone has to be paired with this machine, with developer mode on, and reachable over USB or the local network. The app has to be signed for it. Only apps can be run on an iPhone, so `spawn()` is not available.

A port on this machine is made reachable from a device with `reverse()`, which resolves with the address the device reaches this machine at. An iPhone reaches it over the local network, so the two have to share one.

On Linux, an app launched without a display, such as on a CI runner, is given a virtual one using `Xvfb`, which must then be installed.

On Android, Bare writes `console` output to logcat rather than to standard output, from which what Android logs for every app, such as its garbage collector starting, is left out. Other lines can be left out on any device with `launch(app, { ignore: [/pattern/] })`. An app that needs runtime permissions can be installed with `install(app, { grant: true })`, which grants them up front so the app never has to ask.

On Android, `launch(app, { args })` sends the arguments as a JSON array in the string extra `to.holepunch.bare.extra.ARGS` of the intent that starts the app, which the runtime of <https://github.com/holepunchto/bare-ndk> passes on to Bare.

To see what this machine is missing for the devices it should reach, such as Xcode for iOS or `adb` for Android, list its requirements:

```js
const { requirements } = require('bare-device')

for (const { met, message } of await requirements()) {
  console.log(met ? 'ok' : 'missing', message)
}
```

## License

Apache-2.0
