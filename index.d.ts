import EventEmitter from 'bare-events'
import { Readable } from 'bare-stream'

type IO = 'inherit' | 'pipe' | 'ignore'

interface DeviceProcessEvents {
  /** A line the process wrote to its standard output, if it is piped. */
  stdout: [line: string]
  /** A line the process wrote to its standard error, if it is piped. */
  stderr: [line: string]
}

/**
 * A running process on a device, seen from this machine. Piped output is emitted line by line, and
 * can also be read as a stream. The lines of an output are held until something takes them, and
 * then go to everything that took them in the same tick.
 */
interface DeviceProcess extends EventEmitter<DeviceProcessEvents> {
  /**
   * What the process writes to its standard output, as lines that each end in `\n`, or `null` if it
   * is not piped. Made the first time it is read.
   */
  readonly stdout: Readable | null
  /** As `stdout`, for standard error. */
  readonly stderr: Readable | null
  /** Resolves when the process this machine runs for it exits. */
  readonly exited: Promise<{ code: number | null; signal: string | null }>
  /** Resolves when the process has no more output, which can be after it exits. */
  readonly ended: Promise<void>

  /** Stop the process, and resolve once it has stopped and been cleaned up after. */
  close(): Promise<void>
}

interface SpawnOptions {
  /** How the standard streams are connected. Defaults to `['ignore', 'pipe', 'pipe']`. */
  stdio?: IO | [stdin?: IO, stdout?: IO, stderr?: IO]
  /** Environment variables to set for the process, on top of those it gets anyway. */
  env?: Record<string, string>
}

interface Device {
  readonly id: string
  readonly name: string
  /** The platform of the device, such as `darwin`, `ios` or `android`. */
  readonly platform: string
  readonly kind: 'local' | 'simulator' | 'emulator' | 'device'
  /** What to build for, such as `darwin-arm64`, `ios-arm64-simulator` or `android-arm64`. */
  readonly host: string
  /** Whether the device is up, so that it can be used without being started first. */
  readonly running: boolean

  /** Run a standalone executable built for `host`. */
  spawn(executable: string, args?: string[], opts?: SpawnOptions): Promise<DeviceProcess>

  /**
   * Make `port` on this machine reachable as `port` on the device, and resolve with the address the
   * device reaches it at. That is `127.0.0.1` where the port is forwarded or the network is shared,
   * and the local network address of this machine for an iOS device.
   */
  reverse(port: number): Promise<string>
}

/** A device that apps can be installed on and launched. */
interface AppDevice extends Device {
  /** Install the app at `app`, booting the device first if it has to be. */
  install(
    app: string,
    opts?: {
      /**
       * Grant the app its runtime permissions as it is installed, so it never has to ask. Android
       * only, and ignored elsewhere.
       */
      grant?: boolean
    }
  ): Promise<void>

  /**
   * Launch the app at `app`, passing it `args`. Resolves once the app is running. With `activate`,
   * the app is asked to come to the front, which the platform may decline.
   */
  launch(
    app: string,
    opts?: {
      args?: string[]
      activate?: boolean
      /**
       * Leave out the lines of output that match any of these. On Android, what the platform logs
       * for every app, such as its garbage collector starting, is always left out.
       */
      ignore?: RegExp[]
    } & SpawnOptions
  ): Promise<DeviceProcess>
}

/**
 * This machine. An app is the bundle `bare-build` makes: the `.app` on macOS, the `.AppDir` on
 * Linux, and the content directory on Windows. On macOS, an app is launched through Launch
 * Services, as the Finder launches it, so it does not inherit the environment of this process,
 * only `env`, and how it exits is not reported. Standard input is not connected.
 */
interface LocalDevice extends AppDevice {
  readonly kind: 'local'
}

declare class LocalDevice {
  constructor()
}

/** An iOS simulator. How a launched app exits is not reported. */
interface SimulatorDevice extends AppDevice {
  readonly kind: 'simulator'
  readonly booted: boolean

  boot(): Promise<void>
}

declare class SimulatorDevice {
  protected constructor()

  static list(): Promise<SimulatorDevice[]>
}

/**
 * An iPhone or iPad paired with this machine. Only apps can be run on it, and only when it is
 * reachable, so `spawn()` rejects. It reaches this machine over the local network, so the two must
 * share one. The app's standard streams are bridged by
 * `devicectl`, and stopping the app stops the bridge.
 */
interface IOSDevice extends AppDevice {
  readonly kind: 'device'
}

declare class IOSDevice {
  protected constructor()

  static list(): Promise<IOSDevice[]>
}

/**
 * An Android device or emulator. Launching an APK requires the optional `bare-apk` dependency, and
 * an app's output is read from its log, so it includes what Android itself logs for the app.
 */
interface AndroidDevice extends AppDevice {
  readonly kind: 'emulator' | 'device'

  /** Run `command` in a shell on the device, and resolve with what it printed. */
  shell(command: string, args?: string[]): Promise<string>
}

declare class AndroidDevice {
  protected constructor()

  static list(): Promise<AndroidDevice[]>
}

/** Something that using devices from this machine depends on. */
interface Requirement {
  /** The platform it is needed for, such as `ios` or `android`. */
  platform: string
  /** Whether this machine has it. */
  met: boolean
  /** What this machine has, or what it lacks and what that prevents. */
  message: string
}

/**
 * What using devices from this machine depends on, such as the tools that reach them, and whether
 * this machine has it.
 */
declare function requirements(): Promise<Requirement[]>

/** Every device that can be used from this machine, this machine first. */
declare function devices(): Promise<Device[]>

/**
 * Find a device for `platform`, which defaults to this machine's. A `name` picks a device by its
 * `id`, or else by name, preferring an exact match, and a device given in its place is used as it
 * is. Without one, the
 * first device that is already running is picked. For `ios`, the newest iPhone simulator is picked
 * if none is running, and is booted when first used.
 */
declare function find<T extends Device = Device>(opts?: {
  platform?: string
  name?: T | string | null
}): Promise<T>

export {
  AndroidDevice,
  AppDevice,
  Device,
  DeviceProcess,
  IOSDevice,
  LocalDevice,
  SimulatorDevice,
  Requirement,
  SpawnOptions,
  devices,
  find,
  requirements
}
