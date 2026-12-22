export const UART = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
export const RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
export const TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

export const COLORS = {
  red: { label: 'Červená', code: 0x01, swatch: '#ff777b' },
  green: { label: 'Zelená', code: 0x02, swatch: '#7ee4a4' },
  blue: { label: 'Modrá', code: 0x04, swatch: '#8db7ff' },
};

export const SENSORS = {
  lightTap: { label: 'Lehké klepnutí', code: 0x80 },
  firmTap: { label: 'Silnější klepnutí', code: 0xc0 },
  near: { label: 'Přiblížení nablízko', code: 0x00 },
  far: { label: 'Přiblížení na dálku', code: 0x40 },
};

export type Color = keyof typeof COLORS;
export type Sensor = keyof typeof SENSORS;
export type Settings = { color: Color; sensor: Sensor; beep: boolean };

export const OFF = 'BQ==';
export const STATUS_REQUEST = 'IA==';

export function lightOn({ color, sensor, beep }: Settings): string {
  const options = COLORS[color].code | SENSORS[sensor].code | (beep ? 0x08 : 0);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  return `A${alphabet[32 | (options >> 4)]}${alphabet[(options & 15) << 2]}=`;
}

export function isHit(value: string | null): boolean {
  // Four-byte messages from the tested firmware start with 30 00. Battery
  // notifications start with 60 and must never count as a hit.
  return value !== null && /^MA[A-D][A-Za-z0-9+/][A-Za-z0-9+/][AQgw]==$/.test(value);
}

export function lightNumber(name: string | null | undefined): number | undefined {
  const digits = /^\$REACT-(\d+)(?:-|$)/i.exec(name ?? '')?.[1];
  const number = Number(digits);
  return number >= 1 && number <= 99 ? number : undefined;
}
