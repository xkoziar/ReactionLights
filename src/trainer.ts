import { Targets, type Mode } from './modes';
import { requireNativeModule } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';
import { BleATTErrorCode, BleError, BleErrorCode, BleManager, State, type Device, type Subscription } from 'react-native-ble-plx';
import { COLORS, type Color, OFF, RX, STATUS_REQUEST, TX, UART, isHit, lightNumber, lightOn, type Settings } from './protocol';

type Phase = 'idle' | 'running' | 'paused';
type LinkState = 'connecting' | 'ready' | 'lost';
type Light = { id: string; number: number; state: LinkState };
type LinkedLight = Light & {
  monitor?: Subscription;
  disconnect?: Subscription;
  queue: Promise<void>;
  writeWithResponse: boolean;
  writeWithoutResponse: boolean;
  writeTimeouts: number;
  gattOpened: boolean;
  gattSettled: boolean;
  closing?: Promise<void>;
  checking?: Promise<boolean>;
};
type Attempt = { link: LinkedLight; sentAt?: number };
type Search = { cancelled: boolean; interrupted: Promise<void>; interrupt(): void; connecting?: LinkedLight };
type AndroidAcl = {
  observe(address: string): boolean;
  getState(address: string): 'pending' | 'connected' | 'disconnected';
  markOpened(address: string): void;
  closePending(address: string): void;
};

export type Timing = { duration: number; delay: number; random: boolean; limit: number };
export const defaults: Timing = { duration: 0, delay: 250, random: false, limit: 10000 };
export type Snapshot = {
  secondsLeft?: number;
  elapsedMs?: number;
  lastMode?: Mode;
  bluetooth: State;
  searching: boolean;
  lights: Light[];
  phase: Phase;
  activeLight?: string;
  battle?: { points: number[]; seconds: number; times: number[][] };
  scores: number[];
  misses: number;
  message: string;
  canResume: boolean;
};

export const initialSnapshot: Snapshot = {
  bluetooth: State.Unknown, searching: false, lights: [], phase: 'idle', scores: [], misses: 0,
  message: 'Zapni světla krátkým stiskem tlačítka a spusť hledání.', canResume: false,
};

const MAX_LIGHTS = 6;
const SCAN_MS = 3000;
const FIRST_TURN_MS = 300;
const NEXT_TURN_MS = 250;
const TURN_MS = 10000;
const WRITE_TIMEOUT_MS = 2500;
const ACL_WAIT_MS = 3000;
const RECONNECT_MS = 1000;
const RETRY_MS = 5000;

class BluetoothTimeout extends Error {
  constructor() { super('Bluetooth operation timed out'); }
}

function isTimeout(error: unknown) {
  return error instanceof BluetoothTimeout ||
    (error instanceof BleError && error.errorCode === BleErrorCode.OperationTimedOut);
}

async function withTimeout<T>(operation: Promise<T>, delay: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new BluetoothTimeout()), delay);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function androidPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const permissions = Number(Platform.Version) >= 31
    ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
    : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const result = await PermissionsAndroid.requestMultiple(permissions);
  return permissions.every(permission => result[permission] === PermissionsAndroid.RESULTS.GRANTED);
}

export class Trainer {
  private readonly androidAcl = Platform.OS === 'android' ? requireNativeModule<AndroidAcl>('ReactionLightsAcl') : undefined;
  private readonly ble = new BleManager();
  private readonly links = new Map<string, LinkedLight>();
  private readonly radio: Subscription;
  private readonly upkeep: ReturnType<typeof setInterval>;
  private retry?: ReturnType<typeof setTimeout>;
  private cancelScan?: () => void;
  private search?: Search;
  private timer?: ReturnType<typeof setTimeout>;
  private closed = false;
  private foreground = true;
  private state = initialSnapshot;
  private settings?: Settings;
  private trainingLights: string[] = [];
  private attempt?: Attempt;
  private targets?: Targets;
  private game?: 'difference' | 'battle';
  private round?: Map<LinkedLight, Color>;
  private clock?: ReturnType<typeof setInterval>;
  private remaining = 0;
  private activeSince?: number;
  private elapsed = 0;
  private freezeTime() {
    if (this.activeSince !== undefined) this.elapsed += performance.now() - this.activeSince;
    this.activeSince = undefined;
  }
  private timing = defaults;
  private deadline = 0;
  private writeSequence = 0;

  constructor(private readonly onChange: (snapshot: Snapshot) => void) {
    this.radio = this.ble.onStateChange(bluetooth => {
      this.update({ bluetooth });
      if (bluetooth !== State.PoweredOn) {
        this.cancelSearch();
        clearTimeout(this.retry);
        this.retry = undefined;
        const message = 'Bluetooth není dostupný.';
        for (const link of this.links.values()) this.lose(link, message);
        this.pause(message);
        this.update({ message });
      } else {
        this.scheduleReconnect();
      }
    }, true);
    this.upkeep = setInterval(() => this.checkLinks(), 1000);
  }

  private checkLinks() {
    if (!this.canUseBluetooth()) return;
    for (const link of this.links.values()) {
      if (link.state === 'ready' && !link.checking) void this.checkLink(link);
    }
  }

  private checkLink(link: LinkedLight) {
    if (link.checking) return link.checking;
    link.checking = (async () => {
      if (link.state !== 'ready') return false;
      try {
        if (this.androidAcl?.getState(link.id) === 'disconnected' ||
            !await withTimeout(this.ble.isDeviceConnected(link.id), WRITE_TIMEOUT_MS)) {
          this.lose(link);
          return false;
        }
      } catch (error) {
        if (!isTimeout(error)) this.lose(link, undefined, error);
      }
      return link.state === 'ready';
    })().finally(() => { link.checking = undefined; });
    return link.checking;
  }

  private canUseBluetooth() {
    return !this.closed && this.foreground && this.state.bluetooth === State.PoweredOn;
  }

  private cancelSearch() {
    const search = this.search;
    if (!search || search.cancelled) return;
    search.cancelled = true;
    this.cancelScan?.();
    if (search.connecting?.state === 'connecting') this.lose(search.connecting);
    search.interrupt();
  }

  private update(patch: Partial<Snapshot> = {}) {
    if (this.closed) return;
    this.state = {
      ...this.state, ...patch,
      lights: Array.from(this.links.values(), ({ id, number, state }) => ({ id, number, state }))
        .sort((a, b) => a.number - b.number),
      canResume: (patch.bluetooth ?? this.state.bluetooth) === State.PoweredOn &&
        this.trainingLights.length > 0 && this.trainingLights.every(id => this.links.get(id)?.state === 'ready'),
    };
    this.onChange(this.state);
  }

  async findLights(reconnectOnly = false) {
    if (this.closed || !this.foreground || this.search) return;
    if (this.state.phase === 'running') {
      if (reconnectOnly) return;
      this.pause('Ověřuji připojení světel.');
    }
    let interrupt!: () => void;
    const interrupted = new Promise<void>(resolve => { interrupt = resolve; });
    const search: Search = { cancelled: false, interrupted, interrupt };
    this.search = search;
    this.update({ searching: true, message: 'Hledám světla v okolí…' });
    try {
      if (!reconnectOnly && !await androidPermissions()) {
        if (!search.cancelled) this.update({ message: 'V nastavení telefonu povol Bluetooth nebo zařízení v okolí.' });
        return;
      }
      if (this.closed || search.cancelled || !this.foreground) return;
      const bluetooth = await withTimeout(this.ble.state(), WRITE_TIMEOUT_MS);
      if (this.closed || search.cancelled || !this.foreground) return;
      if (bluetooth !== State.PoweredOn) {
        this.update({ message: 'Zapni Bluetooth a povol k němu přístup aplikaci.' });
        return;
      }
      this.update({ bluetooth });
      await Promise.all([...this.links.values()].filter(link => link.state === 'ready').map(link => this.checkLink(link)));
      // The S20 can try known addresses directly, avoiding a full scan on ordinary recovery.
      if (reconnectOnly && Platform.OS === 'android') {
        for (const link of [...this.links.values()]) {
          if (search.cancelled || !this.canUseBluetooth()) return;
          if (link.state === 'lost') await this.connect(search, link.id, link.number, 3000);
        }
        if (search.cancelled) return;
        if (![...this.links.values()].some(link => link.state === 'lost')) {
          this.update({ message: 'Spojení se světly obnoveno.' });
          return;
        }
      }
      if (search.cancelled || !this.canUseBluetooth()) return;
      const candidates = await this.collectLights(reconnectOnly);
      for (const { id, number } of candidates) {
        if (search.cancelled || !this.canUseBluetooth()) return;
        const link = this.links.get(id);
        if (link?.state === 'ready') {
          // A manual scan can find a light advertising again while Android still has a GATT client.
          if (link.writeWithResponse) {
            try {
              if (await this.write(link, STATUS_REQUEST) && link.writeWithResponse) continue;
            } catch (error) {
              if (search.cancelled) return;
              if (this.handleWriteFailure(link, 'ověření spojení', error)) continue;
            }
          }
          if (search.cancelled) return;
          this.lose(link);
        }
        await this.connect(search, id, number);
      }
      if (search.cancelled) return;
      const ready = this.state.lights.filter(light => light.state === 'ready').length;
      const waitingForAcl = [...this.links.values()].some(light => light.state === 'lost' && !this.aclIsClosed(light.id));
      this.update({ message: this.state.phase === 'paused' && !this.state.canResume
        ? 'Trénink čeká na chybějící světlo. Pokud zhaslo, znovu ho zapni.'
        : ready === 0 && waitingForAcl ? 'Čekám, až Android ukončí předchozí spojení. Pokud se stav nemění, vypni a zapni Bluetooth.'
        : ready > 0 ? `Připojená světla: ${ready}.` : 'Žádné světlo se nepřipojilo. Zapni ho a uvolni případné spojení s jinou aplikací.' });
    } catch (error) {
      if (!search.cancelled) {
        this.update({ message: `Bluetooth hledání selhalo. ${error instanceof Error ? error.message : ''}`.trim() });
      }
    } finally {
      this.search = undefined;
      this.update({ searching: false });
      this.scheduleReconnect(RETRY_MS);
    }
  }

  private async collectLights(reconnectOnly: boolean) {
    const found = new Map<string, { id: string; number: number }>();
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(finish, SCAN_MS);
        function finish() { clearTimeout(timer); resolve(); }
        this.cancelScan = finish;
        void this.ble.startDeviceScan(null, null, (error, device) => {
          if (error) { clearTimeout(timer); reject(error); return; }
          if (!device || device.isConnectable === false) return;
          const known = this.links.get(device.id);
          const number = known?.number ?? lightNumber(device.localName) ?? lightNumber(device.name);
          if (number === undefined || (reconnectOnly && known?.state !== 'lost')) return;
          found.set(device.id, { id: device.id, number });
        }).catch(error => { clearTimeout(timer); reject(error); });
      });
    } finally {
      this.cancelScan = undefined;
      if (!this.closed) await withTimeout(this.ble.stopDeviceScan(), WRITE_TIMEOUT_MS).catch(() => undefined);
    }
    return [...found.values()].sort((a, b) => a.number - b.number);
  }

  private async connect(search: Search, id: string, number: number, timeout = 5000) {
    const existing = this.links.get(id);
    if (existing?.state === 'ready') return;
    await Promise.race([existing?.closing, search.interrupted]);
    if (search.cancelled || !this.canUseBluetooth()) return;
    if (!existing && this.links.size >= MAX_LIGHTS) {
      const replaceable = [...this.links.values()].find(link =>
        link.state === 'lost' && !this.trainingLights.includes(link.id) && this.aclIsClosed(link.id));
      if (!replaceable) return;
      this.links.delete(replaceable.id);
    }
    const link: LinkedLight = {
      id, number, state: 'connecting', queue: Promise.resolve(),
      writeWithResponse: false, writeWithoutResponse: false, writeTimeouts: 0, gattOpened: false, gattSettled: false,
    };
    if (this.androidAcl && !this.androidAcl.observe(id)) {
      // Remember advertisements seen while an ACL from the old process is still open.
      if (!existing) {
        link.state = 'lost';
        this.links.set(id, link);
        this.update();
      }
      return;
    }
    this.links.set(id, link);
    search.connecting = link;
    this.update();
    try {
      await Promise.race([withTimeout(this.initializeLink(link, timeout), timeout + 12000), search.interrupted]);
    } catch (error) {
      this.lose(link, undefined, error);
    } finally {
      search.connecting = undefined;
    }
  }

  private async initializeLink(link: LinkedLight, timeout: number) {
    const device = await this.ble.connectToDevice(link.id, { timeout }).catch(error => {
      link.gattSettled = true;
      if (!this.closed && link.state === 'lost' && this.links.get(link.id) === link) link.closing = this.closeLink(link);
      throw error;
    });
    link.gattSettled = true;
    link.gattOpened = true;
    if (this.closed || link.state !== 'connecting') {
      if (!this.closed && this.links.get(link.id) === link) {
        this.androidAcl?.markOpened(link.id);
        link.closing = this.closeLink(link);
      }
      return;
    }
    this.androidAcl?.markOpened(link.id);
    link.disconnect = this.ble.onDeviceDisconnected(link.id, error => this.lose(link, undefined, error));
    await device.discoverAllServicesAndCharacteristics();
    if (this.closed || link.state !== 'connecting') return;
    await this.subscribe(link, device);
  }

  private async subscribe(link: LinkedLight, device: Device) {
    const characteristics = await device.characteristicsForService(UART);
    if (this.closed || link.state !== 'connecting') return;
    const rx = characteristics.find(c => c.uuid.toLowerCase() === RX);
    if ((!rx?.isWritableWithoutResponse && !rx?.isWritableWithResponse) ||
      !characteristics.some(c => c.uuid.toLowerCase() === TX && c.isNotifiable)) {
      throw new Error('Unsupported light');
    }
    link.writeWithResponse = rx.isWritableWithResponse;
    link.writeWithoutResponse = rx.isWritableWithoutResponse;
    link.monitor = device.monitorCharacteristicForService(UART, TX, (error, characteristic) => {
      if (error) this.lose(link, undefined, error);
      else if (link.state === 'ready' && characteristic && isHit(characteristic.value)) this.hit(link);
    });
    let offSent: boolean;
    try {
      offSent = await this.write(link, OFF);
    } catch (error) {
      // OFF is idempotent and can be retried during setup.
      if (!this.handleWriteFailure(link, 'úvodní zhasnutí', error)) return;
      offSent = await this.write(link, OFF);
    }
    if (!offSent || this.closed || link.state !== 'connecting') return;
    if (!await this.ble.isDeviceConnected(link.id)) throw new Error('Light disconnected during setup');
    if (this.closed || link.state !== 'connecting') return;
    link.state = 'ready';
    this.update();
  }

  private handleWriteFailure(link: LinkedLight, command: string, error: unknown): boolean {
    if (this.closed || link.state === 'lost') return false;
    if (isTimeout(error) && ++link.writeTimeouts === 1) {
      console.warn(`Reaction Lights BLE, světlo ${link.number}: ${command} vypršel, spojení ponecháno.`);
      return true;
    }
    this.lose(link, `Světlo ${link.number} neodpovídá. Obnovuji spojení.`, error);
    return false;
  }

  private aclIsClosed(id: string) {
    const state = this.androidAcl?.getState(id);
    return state === undefined || state === 'disconnected';
  }

  private async closeLink(link: LinkedLight) {
    const closedGatt = await withTimeout(this.ble.cancelDeviceConnection(link.id), WRITE_TIMEOUT_MS).then(
      () => true,
      error => error instanceof BleError && error.errorCode === BleErrorCode.DeviceNotConnected,
    );
    if (closedGatt && link.gattSettled && !link.gattOpened) this.androidAcl?.closePending(link.id);
    const deadline = performance.now() + ACL_WAIT_MS;
    while (!this.closed && !this.aclIsClosed(link.id) && performance.now() < deadline) {
      await new Promise<void>(resolve => setTimeout(resolve, 150));
    }
    // The reconnect path checks again. An expired wait never authorizes a new connection.
  }

  private lose(link: LinkedLight, message = `Světlo ${link.number} se odpojilo.`, error?: unknown) {
    if (this.closed || this.links.get(link.id) !== link || link.state === 'lost') return;
    if (error) console.warn(`Reaction Lights BLE, světlo ${link.number}:`, error);
    link.state = 'lost';
    link.monitor?.remove();
    link.disconnect?.remove();
    link.closing = this.closeLink(link);
    if (this.trainingLights.includes(link.id)) this.pause(message);
    this.update(this.state.phase === 'idle' && !this.state.searching ? { message } : {});
    this.scheduleReconnect();
  }

  private scheduleReconnect(delay = RECONNECT_MS) {
    if (this.retry || this.closed || !this.foreground || this.state.searching || this.state.phase === 'running' ||
      this.state.bluetooth !== State.PoweredOn || ![...this.links.values()].some(light => light.state === 'lost')) return;
    this.retry = setTimeout(() => {
      this.retry = undefined;
      void this.findLights(true);
    }, delay);
  }

  private write(link: LinkedLight, bytes: string, beforeWrite?: () => boolean) {
    const operation = link.queue.then(async () => {
      if (this.closed || link.state === 'lost' || (beforeWrite && !beforeWrite())) return false;
      if (link.writeWithResponse && (bytes === STATUS_REQUEST || !link.writeWithoutResponse)) {
        try {
          await this.writeGatt(link.id, bytes, true);
          link.writeTimeouts = 0;
          return true;
        } catch (error) {
          const unsupported = error instanceof BleError && (
            error.attErrorCode === BleATTErrorCode.WriteNotPermitted || error.attErrorCode === BleATTErrorCode.RequestNotSupported
          );
          if (!unsupported || !link.writeWithoutResponse || this.closed || link.closing) throw error;
          // An explicit ATT rejection is safe to retry. A timeout does not tell us whether the write reached the light.
          link.writeWithResponse = false;
        }
      }
      await this.writeGatt(link.id, bytes, false);
      link.writeTimeouts = 0;
      return true;
    });
    link.queue = operation.then(() => undefined, () => undefined);
    return operation;
  }

  private async writeGatt(id: string, bytes: string, withResponse: boolean) {
    const transaction = `reaction-lights-write-${++this.writeSequence}`;
    const operation = withResponse
      ? this.ble.writeCharacteristicWithResponseForDevice(id, UART, RX, bytes, transaction)
      : this.ble.writeCharacteristicWithoutResponseForDevice(id, UART, RX, bytes, transaction);
    try {
      await withTimeout(operation, WRITE_TIMEOUT_MS);
    } catch (error) {
      if (error instanceof BluetoothTimeout) {
        await withTimeout(this.ble.cancelTransaction(transaction), 1000).catch(() => undefined);
      }
      throw error;
    }
  }

  start(settings: Settings, mode: Mode, players = 2, seconds = 30, timing = defaults) {
    if (this.state.phase !== 'idle' || !this.canUseBluetooth()) return;
    const ready = this.state.lights.filter(light => light.state === 'ready').map(light => light.id);
    if (ready.length === 0) return;
    if (mode === 'difference' && ready.length < 3) return;
    if (mode === 'battle' && (![2, 3].includes(players) || ready.length < players || seconds <= 0)) return;
    this.game = mode === 'difference' || mode === 'battle' ? mode : undefined;
    this.timing = mode === 'standard' ? { ...timing } : defaults;
    this.remaining = (mode === 'battle' ? seconds : this.timing.duration) * 1000;
    this.elapsed = 0;
    this.trainingLights = ready;
    this.settings = { ...settings };
    this.targets = new Targets(ready, this.game ? 'standard' : mode);
    this.update({ phase: 'running', lastMode: mode, elapsedMs: undefined, secondsLeft: this.timing.duration || undefined, battle: mode === 'battle' ? { points: Array(players).fill(0), times: Array.from({length: players}, () => []), seconds } : undefined, scores: [], misses: 0, message: 'Počkej na rozsvícení.' });
    this.cancelSearch();
    this.begin();
  }

  resume() {
    if (this.state.phase !== 'paused' || !this.state.canResume || !this.canUseBluetooth()) return;
    this.update({ phase: 'running', message: 'Počkej na rozsvícení.' });
    this.cancelSearch();
    this.begin();
  }

  private begin() {
    this.timer = setTimeout(() => {
      this.activeSince = performance.now();
      if (this.game === 'battle' || this.timing.duration) {
        this.deadline = performance.now() + this.remaining;
        this.clock = setInterval(() => {
          const seconds = Math.ceil((this.deadline - performance.now()) / 1000);
          const battle = this.state.battle;
          if (seconds <= 0) this.stop(true);
          else if (!battle && seconds !== this.state.secondsLeft) this.update({secondsLeft: seconds});
          else if (battle && seconds !== battle.seconds) this.update({ battle: { ...battle, seconds } });
        }, 100);
      }
      void this.next();
    }, FIRST_TURN_MS);
  }

  private async colorRound(target: LinkedLight) {
    const colors = Object.keys(COLORS) as Color[];
    const round = new Map<LinkedLight, Color>();
    this.round = round;
    const pool = this.trainingLights.map(id => this.links.get(id)!);
    if (this.game === 'difference') {
      const common = colors.splice(Math.floor(Math.random() * colors.length), 1)[0];
      const unique = colors[Math.floor(Math.random() * colors.length)];
      for (const link of pool) round.set(link, link === target ? unique : common);
    } else {
      for (const color of colors.slice(0, this.state.battle!.points.length)) {
        round.set(pool.splice(Math.floor(Math.random() * pool.length), 1)[0], color);
      }
    }
    const attempt: Attempt = { link: target };
    this.attempt = attempt;
    this.update({ message: this.game === 'battle' ? 'Zasáhni svou barvu.' : 'Najdi odlišnou barvu.' });
    await Promise.all([...round].map(async ([link, color]) => {
      try {
        await this.write(link, lightOn({ ...this.settings!, color }), () => {
          if (this.round !== round) return false;
          attempt.sentAt ??= performance.now();
          return true;
        });
      } catch (error) {
        if (this.round !== round) return;
        this.handleWriteFailure(link, 'rozsvícení', error);
        this.pause('Nepodařilo se rozsvítit všechna světla.');
      }
    }));
    if (this.round === round && this.game === 'difference') {
      this.timer = setTimeout(() => this.finishAttempt(attempt), TURN_MS);
    }
  }

  private get turnLimit() {
    if (this.state.lastMode === 'ten') return 2000;
    if (this.state.lastMode === 'rush') return Math.max(600, 3000 - this.state.scores.length * 200);
    return this.timing.limit;
  }

  private async next() {
    if (this.state.phase !== 'running' || !this.settings || !this.targets) return;
    if (this.clock !== undefined && performance.now() >= this.deadline) return this.stop(true);
    const link = this.links.get(this.targets.current());
    if (!link || link.state !== 'ready') { this.pause('Čekám na připojení světel.'); return; }
    if (this.game) return this.colorRound(link);
    const attempt: Attempt = { link };
    this.attempt = attempt;
    try {
      const sent = await this.write(link, lightOn(this.settings), () => {
        if (this.attempt !== attempt) return false;
        attempt.sentAt = performance.now();
        return true;
      });
      if (this.closed || this.attempt !== attempt || !sent || attempt.sentAt === undefined) return;
      clearTimeout(this.timer);
      this.update({ activeLight: link.id, message: `Cíl: světlo ${link.number}.` });
      this.timer = setTimeout(() => this.finishAttempt(attempt), this.turnLimit - (performance.now() - attempt.sentAt));
    } catch (error) {
      if (this.attempt === attempt && this.handleWriteFailure(link, 'povel k rozsvícení', error)) {
        this.pause(`Vypršel čas pro povel světlu ${link.number}. Můžeš zkusit pokračovat.`);
      }
    }
  }

  private hit(link: LinkedLight) {
    if (this.clock !== undefined && performance.now() >= this.deadline) return this.stop(true);
    const attempt = this.attempt;
    if (this.round && attempt?.sentAt !== undefined) {
      const color = this.round.get(link);
      if (!color) return;
      const battle = this.state.battle;
      if (battle) {
        if (performance.now() >= this.deadline) return this.stop(true);
        const points = [...battle.points];
        const index = Object.keys(COLORS).indexOf(color);
        points[index]++;
        const times = [...battle.times];
        times[index] = [...times[index], performance.now() - attempt.sentAt];
        this.clearAttempt();
        this.update({ battle: { ...battle, points, times }, message: COLORS[color].label + ' získává bod.' });
        this.timer = setTimeout(() => void this.next(), NEXT_TURN_MS);
        return;
      }
      if (link !== attempt.link) return this.finishAttempt(attempt, undefined, 'Jiná barva. Zkus to znovu.');
    }
    if (attempt?.link !== link || attempt.sentAt === undefined) return;
    const elapsed = performance.now() - attempt.sentAt;
    this.finishAttempt(attempt, elapsed <= this.turnLimit ? elapsed : undefined);
  }

  private finishAttempt(attempt: Attempt, elapsed?: number, miss = 'Čas vypršel.') {
    if (this.attempt !== attempt) return;
    this.clearAttempt();
    this.targets?.advance();
    this.update(elapsed === undefined
      ? { misses: this.state.misses + 1, message: miss }
      : { scores: [...this.state.scores, elapsed], message: 'Zásah zaznamenán.' });
    const { lastMode, scores, misses } = this.state;
    if ((lastMode === 'ten' && scores.length + misses >= 10) ||
        (lastMode === 'rush' && misses >= 3)) return this.stop();
    const { random, delay } = this.timing;
    this.timer = setTimeout(() => void this.next(), random ? delay * (0.5 + Math.random()) : delay);
  }

  private clearAttempt() {
    clearTimeout(this.timer);
    const attempt = this.attempt;
    this.attempt = undefined;
    const round = this.round;
    this.round = undefined;
    if (round) {
      for (const link of round.keys()) {
        void this.write(link, OFF).catch(error => this.handleWriteFailure(link, 'zhasnutí', error));
      }
    } else if (attempt?.sentAt !== undefined) {
      void this.write(attempt.link, OFF).catch(error => this.handleWriteFailure(attempt.link, 'povel ke zhasnutí', error));
    }
    this.update({ activeLight: undefined });
  }

  private pause(message: string) {
    if (this.state.phase !== 'running') return;
    if (this.clock !== undefined) {
      this.remaining = Math.max(0, this.deadline - performance.now());
      clearInterval(this.clock);
      this.clock = undefined;
    }
    this.clearAttempt();
    this.freezeTime();
    this.update({ phase: 'paused', message });
  }

  stop(expired = false) {
    if (this.state.phase === 'idle') return;
    this.freezeTime();
    clearInterval(this.clock);
    this.clock = undefined;
    this.clearAttempt();
    this.trainingLights = [];
    const battle = this.state.battle;
    let message = 'Trénink ukončen.';
    if (battle) {
      const max = Math.max(...battle.points);
      const winners = (Object.keys(COLORS) as Color[]).filter((_, i) => battle.points[i] === max);
      message = winners.length > 1 ? 'Remíza.' : 'Vítězí ' + COLORS[winners[0]].label.toLowerCase() + '.';
    }
    this.update({ phase: 'idle', elapsedMs: this.elapsed, secondsLeft: undefined, message, battle: battle && expired ? { ...battle, seconds: 0 } : battle });
    this.scheduleReconnect();
  }

  setForeground(foreground: boolean) {
    this.foreground = foreground;
    if (foreground) {
      this.checkLinks();
      this.scheduleReconnect();
    }
    else {
      this.cancelSearch();
      this.pause('Trénink je pozastavený, protože aplikace přešla na pozadí.');
    }
  }

  dispose() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.clock);
    clearInterval(this.upkeep);
    clearTimeout(this.retry);
    clearTimeout(this.timer);
    this.cancelSearch();
    this.radio.remove();
    for (const link of this.links.values()) {
      link.monitor?.remove();
      link.disconnect?.remove();
    }
    void this.ble.destroy().catch(() => undefined);
  }
}




