'use client';

// app/lib/bluetoothPrinter.ts
// Direct Web Bluetooth thermal printer engine (ESC/POS GS v 0 + TSPL BITMAP + CPCL CG)
// Renders crisp Lao/Thai labels via HTML Canvas -> 1-bit monochrome raster bitmap
// Works on Android Chrome, Windows/macOS Chrome & Edge, and iOS Bluefy browser.

import QRCode from 'qrcode';

export type PrinterPaperWidthMm = 58 | 80;
export type PrinterProtocol = 'escpos' | 'tspl' | 'cpcl';

export interface PrinterPreferences {
  paperWidthMm: PrinterPaperWidthMm;
  protocol: PrinterProtocol;
  /** Horizontal offset in mm for printers that ignore ESC a 1 on raster images (0 = Auto Center via ESC a 1) */
  leftOffsetMm: number;
  /** When true, skip trailing tear-bar feed after printing so back-to-back single-bill prints have 0 blank gap (use Feed button to eject last bill) */
  continuousNoFeed: boolean;
}

export interface ShippingBillPrintData {
  orderId?: string;
  senderName: string;
  senderPhone: string;
  recipientName: string;
  recipientPhone: string;
  branchName: string;
  village: string;
  district: string;
  provincePrint: string;
  transportPrint: string;
  remaining: number;
}

/**
 * Compact alphanumeric QR payload (12 chars -> QR Version 1, 21x21 modules)
 * so every module is 3x3 thermal dots on 58mm paper and scans instantaneously.
 */
export function getTransportShortCode(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '-';
  const upper = s.toUpperCase();
  if (s.includes('ອານຸສິດ') || upper.includes('ANOUSITH') || upper === 'ANS') return 'ANS';
  if (s.includes('ຮຸ່ງອາລຸນ') || upper.includes('HAL')) return 'HAL';
  return /^[A-Za-z0-9\s&-]+$/.test(s) ? upper : s;
}

export function buildOrderQrPayload(orderId?: string): string {
  const clean = String(orderId || '')
    .trim()
    .replace(/[^a-zA-Z0-9-]/g, '');
  if (!clean) return '';
  return `ORD:${clean.slice(-8).toUpperCase()}`;
}

export function parseOrderCodeFromQr(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  const ordMatch = trimmed.match(/^ORD:([A-Za-z0-9-]{4,36})$/i);
  if (ordMatch && ordMatch[1]) return ordMatch[1].trim().toUpperCase();
  try {
    const url = new URL(trimmed);
    const idParam = url.searchParams.get('id') || url.searchParams.get('orderId');
    if (idParam && idParam.trim()) return idParam.trim();
  } catch {
    // not a URL
  }
  const cleaned = trimmed.replace(/^#/, '').trim();
  if (/^[A-Za-z0-9-]{4,40}$/.test(cleaned)) return cleaned;
  return null;
}

function drawQrCodeOnCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  boxSize: number
): void {
  try {
    const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const data = qr.modules.data;
    // Keep clean pure-white quiet zone inside the box so cameras detect it in <0.2s
    const minQuiet = Math.max(4, Math.round(boxSize * 0.08));
    const cellSize = Math.max(2, Math.floor((boxSize - minQuiet * 2) / count));
    const qrPixelSize = cellSize * count;
    const startX = Math.round(x + (boxSize - qrPixelSize) / 2);
    const startY = Math.round(y + (boxSize - qrPixelSize) / 2);

    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x, y, boxSize, boxSize);
    ctx.fillStyle = '#000000';
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (data[row * count + col]) {
          ctx.fillRect(startX + col * cellSize, startY + row * cellSize, cellSize, cellSize);
        }
      }
    }
    ctx.restore();
  } catch {
    // ignore malformed QR payload
  }
}

function renderQrCodeSvgHtml(text: string, sizePx: number): string {
  try {
    const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const quiet = 2;
    const viewSize = count + quiet * 2;
    const rects: string[] = [];
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (data[row * count + col]) {
          rects.push(`<rect x="${col + quiet}" y="${row + quiet}" width="1" height="1"/>`);
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${viewSize} ${viewSize}" shape-rendering="crispEdges" style="display:block;background:#fff;"><g fill="#000">${rects.join('')}</g></svg>`;
  } catch {
    return '';
  }
}

export interface BluetoothPrinterState {
  supported: boolean;
  isIOS: boolean;
  connected: boolean;
  connecting: boolean;
  printing: boolean;
  deviceName: string | null;
  progressText: string | null;
  lastError: string | null;
  prefs: PrinterPreferences;
}

const PREFS_KEY = 'preorder_bt_printer_prefs';
const DEFAULT_PREFS: PrinterPreferences = {
  paperWidthMm: 58,
  protocol: 'escpos',
  leftOffsetMm: 0,
  continuousNoFeed: true,
};

// Standard BLE GATT service UUIDs used by 58mm/80mm thermal printers (Xprinter, Gprinter, HPRT, Qirui, etc.)
const OPTIONAL_BLE_SERVICES: string[] = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000ffe5-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '0000af30-0000-1000-8000-00805f9b34fb',
  '0000fff0-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000fee8-0000-1000-8000-00805f9b34fb',
  '0000fee9-0000-1000-8000-00805f9b34fb',
  '0000ff01-0000-1000-8000-00805f9b34fb',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  '0000abf0-0000-1000-8000-00805f9b34fb',
  '0000f000-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
];

const IGNORED_GENERIC_SERVICES = new Set([
  '00001800-0000-1000-8000-00805f9b34fb', // Generic Access
  '00001801-0000-1000-8000-00805f9b34fb', // Generic Attribute
  '0000180a-0000-1000-8000-00805f9b34fb', // Device Information
]);

// Minimal Web Bluetooth typings so TypeScript compiles without extra @types packages
interface BleCharacteristicLike {
  uuid: string;
  properties: {
    write: boolean;
    writeWithoutResponse: boolean;
  };
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
}

interface BleServiceLike {
  uuid: string;
  getCharacteristics(): Promise<BleCharacteristicLike[]>;
}

interface BleGattServerLike {
  connected: boolean;
  connect(): Promise<BleGattServerLike>;
  disconnect(): void;
  getPrimaryServices(): Promise<BleServiceLike[]>;
  getPrimaryService?(service: string): Promise<BleServiceLike>;
}

interface BleDeviceLike {
  id: string;
  name?: string;
  gatt?: BleGattServerLike;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

interface NavigatorBluetoothLike {
  requestDevice(options: {
    acceptAllDevices: boolean;
    optionalServices: string[];
  }): Promise<BleDeviceLike>;
}

function getWebBluetooth(): NavigatorBluetoothLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { bluetooth?: NavigatorBluetoothLike };
  return nav.bluetooth ?? null;
}

function detectIsIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/i.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
}

function loadPrefs(): PrinterPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<PrinterPreferences>;
    const rawOffset = Number(parsed.leftOffsetMm);
    const safeOffset = Number.isFinite(rawOffset)
      ? Math.max(0, Math.min(30, Math.round(rawOffset)))
      : 0;
    return {
      paperWidthMm: parsed.paperWidthMm === 80 ? 80 : 58,
      protocol:
        parsed.protocol === 'cpcl'
          ? 'cpcl'
          : parsed.protocol === 'tspl'
          ? 'tspl'
          : 'escpos',
      leftOffsetMm: safeOffset,
      continuousNoFeed:
        typeof parsed.continuousNoFeed === 'boolean' ? parsed.continuousNoFeed : true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePrefs(prefs: PrinterPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

// Singleton connection state shared across OrderBills & OtherServicesSection
let activeDevice: BleDeviceLike | null = null;
let activeCharacteristic: BleCharacteristicLike | null = null;
let disconnectHandler: (() => void) | null = null;
let escPosSessionInitialized = false;

let state: BluetoothPrinterState = {
  supported: false,
  isIOS: false,
  connected: false,
  connecting: false,
  printing: false,
  deviceName: null,
  progressText: null,
  lastError: null,
  prefs: DEFAULT_PREFS,
};

let initializedClient = false;
const listeners = new Set<() => void>();

function ensureClientInit(): void {
  if (initializedClient || typeof window === 'undefined') return;
  initializedClient = true;
  state = {
    ...state,
    supported: Boolean(getWebBluetooth()),
    isIOS: detectIsIOS(),
    prefs: loadPrefs(),
  };

  // Cleanly release the BLE GATT link on reload/close so the printer is immediately free to reconnect
  const releaseOnUnload = () => {
    try {
      activeDevice?.gatt?.disconnect();
    } catch {
      // ignore
    }
  };
  window.addEventListener('beforeunload', releaseOnUnload);
  window.addEventListener('pagehide', releaseOnUnload);
}

function setState(patch: Partial<BluetoothPrinterState>): void {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

export function getBluetoothPrinterState(): BluetoothPrinterState {
  ensureClientInit();
  return state;
}

export function subscribeBluetoothPrinter(listener: () => void): () => void {
  ensureClientInit();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function updatePrinterPreferences(patch: Partial<PrinterPreferences>): void {
  ensureClientInit();
  const rawOffset = patch.leftOffsetMm !== undefined ? Number(patch.leftOffsetMm) : state.prefs.leftOffsetMm;
  const safeOffset = Number.isFinite(rawOffset)
    ? Math.max(0, Math.min(30, Math.round(rawOffset)))
    : 0;
  const next: PrinterPreferences = {
    paperWidthMm: patch.paperWidthMm ?? state.prefs.paperWidthMm,
    protocol: patch.protocol ?? state.prefs.protocol,
    leftOffsetMm: safeOffset,
    continuousNoFeed:
      patch.continuousNoFeed !== undefined
        ? Boolean(patch.continuousNoFeed)
        : state.prefs.continuousNoFeed,
  };
  savePrefs(next);
  if (patch.protocol && patch.protocol !== state.prefs.protocol) {
    escPosSessionInitialized = false;
  }
  setState({ prefs: next });
}

async function discoverWritableCharacteristic(
  server: BleGattServerLike
): Promise<BleCharacteristicLike | null> {
  let services: BleServiceLike[] = [];
  try {
    services = await server.getPrimaryServices();
  } catch {
    services = [];
  }

  // Fallback: probe known printer service UUIDs individually if getPrimaryServices() returned empty/threw
  if (services.length === 0 && typeof server.getPrimaryService === 'function') {
    for (const uuid of OPTIONAL_BLE_SERVICES) {
      try {
        const svc = await server.getPrimaryService(uuid);
        if (svc) services.push(svc);
      } catch {
        // Service not present on this printer
      }
    }
  }

  let foundChar: BleCharacteristicLike | null = null;
  let fallbackWriteChar: BleCharacteristicLike | null = null;

  for (const svc of services) {
    if (IGNORED_GENERIC_SERVICES.has(svc.uuid.toLowerCase())) continue;
    let chars: BleCharacteristicLike[] = [];
    try {
      chars = await svc.getCharacteristics();
    } catch {
      continue;
    }
    for (const ch of chars) {
      if (ch.properties.writeWithoutResponse) {
        foundChar = ch;
        break;
      }
      if (ch.properties.write && !fallbackWriteChar) {
        fallbackWriteChar = ch;
      }
    }
    if (foundChar) break;
  }

  return foundChar || fallbackWriteChar;
}

async function connectToDeviceWithRetry(device: BleDeviceLike): Promise<BleCharacteristicLike> {
  if (!device.gatt) {
    throw new Error('ອຸປະກອນນີ້ບໍ່ຮອງຮັບ GATT (BLE)');
  }

  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      // Clear stale GATT handle before retrying
      if (attempt > 1) {
        try {
          device.gatt.disconnect();
        } catch {
          // ignore
        }
        await sleep(450);
      }

      const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
      // Give Android/Windows BLE stack a brief settle window before service discovery
      await sleep(220);

      const chosenChar = await discoverWritableCharacteristic(server);
      if (!chosenChar) {
        try {
          server.disconnect();
        } catch {
          // ignore
        }
        throw new Error('NO_WRITE_CHAR');
      }
      return chosenChar;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'NO_WRITE_CHAR') break;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr || 'GATT connect failed'));
}

export async function connectBluetoothPrinter(): Promise<boolean> {
  ensureClientInit();
  const bt = getWebBluetooth();
  if (!bt) {
    setState({
      lastError: state.isIOS
        ? 'Safari ບົນ iPhone ບໍ່ຮອງຮັບ Web Bluetooth ໂດຍກົງ (ແນະນຳເປີດຜ່ານແອັບ Bluefy ຫຼື ກົດປຣິ້ນປົກກະຕິ)'
        : 'ເບຣົາເຊີນີ້ບໍ່ຮອງຮັບ Web Bluetooth ກະລຸນາເປີດໃນ Google Chrome ຫຼື Edge',
    });
    return false;
  }

  setState({ connecting: true, lastError: null });
  const requestStart = Date.now();
  try {
    // Release any previous connection cleanly before opening picker
    if (activeDevice?.gatt?.connected) {
      try {
        activeDevice.gatt.disconnect();
      } catch {
        // ignore
      }
      await sleep(200);
    }

    const device = await bt.requestDevice({
      acceptAllDevices: true,
      optionalServices: OPTIONAL_BLE_SERVICES,
    });

    // Clean up any previous disconnect listener
    if (activeDevice && disconnectHandler) {
      try {
        activeDevice.removeEventListener('gattserverdisconnected', disconnectHandler);
      } catch {
        // ignore
      }
    }

    const chosenChar = await connectToDeviceWithRetry(device);

    activeDevice = device;
    activeCharacteristic = chosenChar;
    escPosSessionInitialized = false;
    disconnectHandler = () => {
      activeCharacteristic = null;
      escPosSessionInitialized = false;
      setState({
        connected: false,
        printing: false,
        progressText: null,
        lastError: 'ການເຊື່ອມຕໍ່ Bluetooth ຂາດ — ກະລຸນາກົດເຊື່ອມຕໍ່ໃໝ່',
      });
    };
    device.addEventListener('gattserverdisconnected', disconnectHandler);

    setState({
      connected: true,
      connecting: false,
      deviceName: device.name || 'Bluetooth Printer',
      lastError: null,
    });
    return true;
  } catch (err) {
    const elapsed = Date.now() - requestStart;
    const msg = err instanceof Error ? err.message : String(err);

    // If chooser failed almost immediately (<350ms), the browser/webview blocked Web Bluetooth picker
    const isChooserBlocked = /chooser/i.test(msg) && elapsed < 350;
    const isUserCancelled = /cancelled|canceled/i.test(msg) && !isChooserBlocked;

    let friendlyError: string | null = null;
    if (isChooserBlocked) {
      friendlyError =
        'ເບຣົາເຊີ/ໜ້າຕ່າງນີ້ບໍ່ຮອງຮັບໜ້າຕ່າງເລືອກ Bluetooth — ກະລຸນາເປີດເວັບໃນ Google Chrome ຫຼື Microsoft Edge (ຫຼື Bluefy ບົນ iPhone)';
    } else if (!isUserCancelled) {
      if (msg === 'NO_WRITE_CHAR') {
        friendlyError =
          'ບໍ່ພົບຊ່ອງສົ່ງຂໍ້ມູນຂອງເຄື່ອງປຣິ້ນ — ກະລຸນາເລືອກຊື່ອຸປະກອນ BLE ຂອງເຄື່ອງປຣິ້ນ (ບໍ່ແມ່ນຫູຟັງ/ລຳໂພງ)';
      } else if (/disconnected|networkerror|connection attempt failed|gatt/i.test(msg)) {
        friendlyError =
          'ເຊື່ອມຕໍ່ Bluetooth ບໍ່ສຳເລັດ: ກວດວ່າເຄື່ອງປຣິ້ນເປີດຢູ່ ແລະ ບໍ່ໄດ້ເຊື່ອມຕໍ່ຄ້າງກັບມືຖື/ແທັບອື່ນ (ລອງປິດ-ເປີດເຄື່ອງປຣິ້ນແລ້ວກົດອີກຄັ້ງ)';
      } else {
        friendlyError = `ເຊື່ອມຕໍ່ບໍ່ສຳເລັດ: ${msg}`;
      }
    }

    setState({
      connecting: false,
      connected: Boolean(activeDevice?.gatt?.connected && activeCharacteristic),
      lastError: friendlyError,
    });
    return false;
  }
}

async function ensurePrinterConnected(): Promise<boolean> {
  if (activeDevice?.gatt?.connected && activeCharacteristic) {
    return true;
  }
  // Auto-reconnect to the same already-authorized printer without showing the picker again
  if (activeDevice?.gatt) {
    try {
      setState({ connecting: true, lastError: null });
      const ch = await connectToDeviceWithRetry(activeDevice);
      activeCharacteristic = ch;
      setState({
        connected: true,
        connecting: false,
        deviceName: activeDevice.name || 'Bluetooth Printer',
        lastError: null,
      });
      return true;
    } catch {
      setState({ connecting: false });
    }
  }
  return connectBluetoothPrinter();
}

export function disconnectBluetoothPrinter(): void {
  if (activeDevice && disconnectHandler) {
    try {
      activeDevice.removeEventListener('gattserverdisconnected', disconnectHandler);
    } catch {
      // ignore
    }
  }
  try {
    activeDevice?.gatt?.disconnect();
  } catch {
    // ignore
  }
  activeDevice = null;
  activeCharacteristic = null;
  disconnectHandler = null;
  escPosSessionInitialized = false;
  setState({
    connected: false,
    connecting: false,
    printing: false,
    deviceName: null,
    progressText: null,
    lastError: null,
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function writePacket(char: BleCharacteristicLike, chunk: Uint8Array): Promise<void> {
  const copy = new Uint8Array(chunk.byteLength);
  copy.set(chunk);
  if (char.properties.writeWithoutResponse && typeof char.writeValueWithoutResponse === 'function') {
    await char.writeValueWithoutResponse(copy);
    return;
  }
  if (char.properties.write && typeof char.writeValueWithResponse === 'function') {
    await char.writeValueWithResponse(copy);
    return;
  }
  await char.writeValue(copy);
}

async function sendBytesSequentially(
  data: Uint8Array,
  onProgress?: (percent: number) => void
): Promise<void> {
  if (!activeDevice?.gatt?.connected || !activeCharacteristic) {
    throw new Error('ຍັງບໍ່ໄດ້ເຊື່ອມຕໍ່ເຄື່ອງປຣິ້ນ Bluetooth');
  }
  const char = activeCharacteristic;

  // Prefer 80-byte chunks when writeWithoutResponse is available, auto-fallback to safe 20-byte MTU from vendor SDK
  let chunkSize = char.properties.writeWithoutResponse ? 80 : 20;
  let delayMs = char.properties.writeWithoutResponse ? 16 : 20;

  let offset = 0;
  while (offset < data.length) {
    const end = Math.min(offset + chunkSize, data.length);
    const slice = data.subarray(offset, end);
    try {
      await writePacket(char, slice);
      offset = end;
      if (onProgress) {
        onProgress(Math.min(100, Math.round((offset / data.length) * 100)));
      }
      await sleep(delayMs);
    } catch (err) {
      if (chunkSize > 20) {
        // Downgrade to universal 20-byte BLE MTU (matches vendor Mini-Program SDK maxChunk = 20)
        chunkSize = 20;
        delayMs = 22;
        continue;
      }
      throw err;
    }
  }
}

// Wrap text cleanly for Lao/Thai (character-level fallback when words have no spaces)
function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const raw = (text || '').trim();
  if (!raw) return [''];
  const lines: string[] = [];
  const paragraphs = raw.split(/\r?\n/);

  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    let current = '';
    const tokens = para.split(/(\s+)/);
    for (const token of tokens) {
      if (!token) continue;
      const candidate = current + token;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else if (current && ctx.measureText(token.trim()).width <= maxWidth) {
        lines.push(current.trimEnd());
        current = token.trimStart();
      } else {
        // Long Lao/Thai run without spaces: wrap by grapheme/character
        for (const ch of Array.from(token)) {
          if (current && ctx.measureText(current + ch).width > maxWidth) {
            lines.push(current.trimEnd());
            current = ch === ' ' ? '' : ch;
          } else {
            current += ch;
          }
        }
      }
    }
    if (current.trim()) {
      lines.push(current.trimEnd());
    }
  }
  return lines.length ? lines : [''];
}

function renderShippingBillToCanvas(
  bill: ShippingBillPrintData,
  paperWidthMm: PrinterPaperWidthMm,
  leftOffsetMm = 0
): HTMLCanvasElement {
  // 203 DPI (~8 dots/mm):
  // 58mm paper -> 48mm safe printable width (384 dots) with minimal 4px (0.5mm) symmetric inner padding
  // 80mm paper -> 72mm safe printable width (576 dots) with 12px (1.5mm) symmetric inner padding
  const printableWidthPx = paperWidthMm === 80 ? 576 : 384;
  const leftOffsetPx = Math.max(0, Math.round(leftOffsetMm * 8));
  // Align total canvas width to multiple of 8 dots for clean 1-bit raster rows
  const widthPx = Math.ceil((leftOffsetPx + printableWidthPx) / 8) * 8;
  const originX = leftOffsetPx;
  const padX = paperWidthMm === 80 ? 12 : 4;
  const contentWidth = printableWidthPx - padX * 2;
  const centerX = originX + printableWidthPx / 2;
  const fontFamily = "'Noto Sans Lao', 'Phetsarath OT', system-ui, -apple-system, sans-serif";
  const scale = paperWidthMm === 80 ? 1.35 : 1;

  const fsTitle = Math.round(31 * scale);
  const fsCustomer = Math.round(31 * scale);
  const fsSenderPhone = Math.round(29 * scale);
  const fsCod = Math.round(32 * scale);
  const lineGap = Math.round(9 * scale);

  // Measure pass
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = widthPx;
  measureCanvas.height = 100;
  const mctx = measureCanvas.getContext('2d')!;

  type DrawOp =
    | { kind: 'text'; text: string; font: string; size: number; align?: CanvasTextAlign; extraBottom?: number }
    | { kind: 'transportQr'; code: string; qrPayload: string }
    | { kind: 'divider' }
    | { kind: 'cod'; text: string };

  const ops: DrawOp[] = [];

  const pushWrapped = (
    text: string,
    font: string,
    size: number,
    align: CanvasTextAlign = 'left',
    extraBottom = 0
  ) => {
    mctx.font = font;
    const wrapped = wrapCanvasText(mctx, text, contentWidth);
    wrapped.forEach((line, idx) => {
      ops.push({
        kind: 'text',
        text: line,
        font,
        size,
        align,
        extraBottom: idx === wrapped.length - 1 ? extraBottom : 0,
      });
    });
  };

  const qrPayload = buildOrderQrPayload(bill.orderId);
  const transportCode = getTransportShortCode(bill.transportPrint);

  pushWrapped(bill.senderName, `900 ${fsTitle}px ${fontFamily}`, fsTitle, 'center', 2);
  pushWrapped(`ຜູ້ຝາກ: ${bill.senderPhone}`, `900 ${fsSenderPhone}px ${fontFamily}`, fsSenderPhone, 'center', Math.round(14 * scale));
  ops.push({ kind: 'transportQr', code: transportCode, qrPayload });
  ops.push({ kind: 'divider' });
  pushWrapped(`ຜູ້ຮັບ: ${bill.recipientName}`, `800 ${fsCustomer}px ${fontFamily}`, fsCustomer, 'left', 2);
  pushWrapped(`ເບີໂທ: ${bill.recipientPhone}`, `800 ${fsCustomer}px ${fontFamily}`, fsCustomer, 'left', 2);
  if (bill.branchName && bill.branchName !== '-') {
    pushWrapped(`ສາຂາ: ${bill.branchName}`, `800 ${fsCustomer}px ${fontFamily}`, fsCustomer, 'left', 2);
  }
  pushWrapped(`ບ້ານ: ${bill.village}`, `800 ${fsCustomer}px ${fontFamily}`, fsCustomer, 'left', 2);
  pushWrapped(`ເມືອງ: ${bill.district}`, `800 ${fsCustomer}px ${fontFamily}`, fsCustomer, 'left', 2);
  pushWrapped(`ແຂວງ: ${bill.provincePrint}`, `800 ${fsCustomer}px ${fontFamily}`, fsCustomer, 'left', Math.round(15 * scale));
  ops.push({ kind: 'cod', text: `COD: ${bill.remaining.toLocaleString()} ₭` });
  ops.push({ kind: 'divider' });

  // Compute exact top headroom so stacked Lao tone marks (e.g. ນໍ້າ -> ໍ + ້) never clip at y=0
  mctx.textBaseline = 'top';
  const firstOp = ops[0];
  let firstLineAscent = 0;
  if (firstOp && firstOp.kind === 'text') {
    mctx.font = firstOp.font;
    const metrics = mctx.measureText(firstOp.text);
    firstLineAscent = Math.ceil(Math.max(0, metrics.actualBoundingBoxAscent || 0));
  }
  const transportRowH = Math.round(78 * scale);
  const codBoxH = Math.round(50 * scale);
  const codBottomGap = Math.round(10 * scale);

  const topPad = Math.max(Math.round(20 * scale), firstLineAscent + 6);
  const bottomPad = 2;
  const dividerAbove = 8;
  const dividerBelow = 14;
  let totalHeight = topPad;
  ops.forEach((op, idx) => {
    if (op.kind === 'divider') {
      const isBottomDivider = idx === ops.length - 1;
      totalHeight += dividerAbove + (isBottomDivider ? 2 : dividerBelow);
    } else if (op.kind === 'transportQr') {
      totalHeight += transportRowH + 4;
    } else if (op.kind === 'cod') {
      totalHeight += codBoxH + codBottomGap;
    } else {
      totalHeight += op.size + lineGap + (op.extraBottom || 0);
    }
  });
  totalHeight += bottomPad;

  // Render pass
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthPx, totalHeight);
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#000000';
  ctx.textBaseline = 'top';

  let y = topPad;
  ops.forEach((op, idx) => {
    if (op.kind === 'divider') {
      const isBottomDivider = idx === ops.length - 1;
      y += dividerAbove;
      ctx.save();
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(originX + padX, y);
      ctx.lineTo(originX + printableWidthPx - padX, y);
      ctx.stroke();
      ctx.restore();
      y += isBottomDivider ? 2 : dividerBelow;
    } else if (op.kind === 'transportQr') {
      const rowH = transportRowH;
      const gap = Math.round(8 * scale);
      const qrSize = op.qrPayload ? rowH : 0;
      const boxX = originX + padX;
      const boxW = op.qrPayload ? contentWidth - qrSize - gap : contentWidth;
      const boxCenterX = boxX + boxW / 2;

      ctx.save();
      ctx.lineWidth = 3;
      ctx.strokeRect(boxX, y, boxW, rowH);

      // Large crisp ANS / HAL short code centered cleanly inside its box
      let badgeSize = Math.round(46 * scale);
      ctx.font = `900 ${badgeSize}px ${fontFamily}`;
      const maxBadgeW = boxW - Math.round(18 * scale);
      while (badgeSize > 20 && ctx.measureText(op.code).width > maxBadgeW) {
        badgeSize -= 1;
        ctx.font = `900 ${badgeSize}px ${fontFamily}`;
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      const metrics = ctx.measureText(op.code);
      const ascent = metrics.actualBoundingBoxAscent || badgeSize * 0.72;
      const descent = metrics.actualBoundingBoxDescent || badgeSize * 0.14;
      ctx.fillText(op.code, boxCenterX, y + (rowH + ascent - descent) / 2);
      ctx.restore();

      // Render crisp square QR code right beside the ANS/HAL box on the same row
      if (op.qrPayload) {
        drawQrCodeOnCanvas(ctx, op.qrPayload, boxX + boxW + gap, y, qrSize);
      }

      y += rowH + 4;
    } else if (op.kind === 'cod') {
      const boxH = codBoxH;
      const codBoxX = originX + padX;
      const codBoxW = contentWidth;
      const innerPadX = Math.round(14 * scale);

      ctx.save();
      ctx.lineWidth = 2.5;
      ctx.strokeRect(codBoxX, y, codBoxW, boxH);

      // Left-aligned COD text inside full-width box, vertically centered by glyph ink metrics
      let codSize = fsCod;
      ctx.font = `900 ${codSize}px ${fontFamily}`;
      const maxCodWidth = codBoxW - innerPadX * 2;
      while (codSize > 16 && ctx.measureText(op.text).width > maxCodWidth) {
        codSize -= 1;
        ctx.font = `900 ${codSize}px ${fontFamily}`;
      }
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const metrics = ctx.measureText(op.text);
      const ascent = metrics.actualBoundingBoxAscent || codSize * 0.72;
      const descent = metrics.actualBoundingBoxDescent || codSize * 0.18;
      const centeredBaselineY = y + (boxH + ascent - descent) / 2;
      ctx.fillText(op.text, codBoxX + innerPadX, centeredBaselineY);
      ctx.restore();

      y += boxH + codBottomGap;
    } else {
      ctx.font = op.font;
      ctx.textAlign = op.align || 'left';
      const x = op.align === 'center' ? centerX : originX + padX;
      ctx.fillText(op.text, x, y);
      y += op.size + lineGap + (op.extraBottom || 0);
    }
  });

  return canvas;
}

function renderTestPageToCanvas(
  paperWidthMm: PrinterPaperWidthMm,
  leftOffsetMm = 0
): HTMLCanvasElement {
  const alignInfo = leftOffsetMm > 0 ? `+${leftOffsetMm}mm` : 'Auto Center';
  const bill: ShippingBillPrintData = {
    orderId: 'TEST0001',
    senderName: 'ທົດສອບເຄື່ອງປຣິ້ນ Bluetooth',
    senderPhone: `${paperWidthMm}mm • ${state.prefs.protocol.toUpperCase()} • ${alignInfo}`,
    recipientName: 'ທ້າວ ທົດສອບ ລະບົບ (Test)',
    recipientPhone: '020 5555 8888',
    branchName: 'ສາຂາ ວຽງຈັນ',
    village: 'ບ້ານ ໂພນໄຊ',
    district: 'ໄຊເສດຖາ',
    provincePrint: 'ນະຄອນຫຼວງວຽງຈັນ',
    transportPrint: 'ອານຸສິດ / ຮຸ່ງອາລຸນ',
    remaining: 150000,
  };
  return renderShippingBillToCanvas(bill, paperWidthMm, leftOffsetMm);
}

function canvasToMonoBitmap(canvas: HTMLCanvasElement): {
  widthBytes: number;
  height: number;
  bitmap: Uint8Array;
} {
  const ctx = canvas.getContext('2d')!;
  const width = canvas.width;
  const height = canvas.height;
  const widthBytes = Math.ceil(width / 8);
  const imgData = ctx.getImageData(0, 0, width, height).data;
  const bitmap = new Uint8Array(widthBytes * height);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * widthBytes;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];
      const a = imgData[idx + 3];
      // Treat transparent pixels as white; dark pixels (< 192) as black thermal dots for thick crisp text
      const lum = a < 128 ? 255 : 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum < 192) {
        bitmap[rowOffset + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }

  return { widthBytes, height, bitmap };
}

function isBitmapRowBlank(bitmap: Uint8Array, widthBytes: number, row: number): boolean {
  const start = row * widthBytes;
  const end = start + widthBytes;
  for (let i = start; i < end; i++) {
    if (bitmap[i] !== 0) return false;
  }
  return true;
}

function encodeEscPosRaster(
  canvas: HTMLCanvasElement,
  feedLines = 5,
  centerOnPrinthead = true,
  sendHardwareInit = true
): Uint8Array {
  const { widthBytes, height, bitmap } = canvasToMonoBitmap(canvas);
  // Slice vertically ONLY on all-white gap rows between lines of text so a GS v 0 band
  // transition never splits through a character (e.g. sender phone line) and causes missing dots.
  const TARGET_BAND_HEIGHT = 96;
  const MAX_BAND_HEIGHT = 160;
  const MIN_BAND_HEIGHT = 32;
  const chunks: Uint8Array[] = [];

  // Send ESC @ (Initialize printer) only once per BLE session; subsequent bills keep continuous state
  // to avoid triggering unnecessary hardware re-init/backfeed on dual-mode label printers.
  if (sendHardwareInit) {
    chunks.push(new Uint8Array([0x1b, 0x40]));
  }
  // GS L 0 0 (Reset hardware left margin to 0 so alignment is predictable)
  chunks.push(new Uint8Array([0x1d, 0x4c, 0x00, 0x00]));
  // ESC a 1 (Center justification) centers 58mm (384-dot) content on wider 80mm/108mm printheads
  // When user sets a manual leftOffsetMm > 0, use ESC a 0 (Left) so pixel offset applies deterministically
  chunks.push(new Uint8Array([0x1b, 0x61, centerOnPrinthead ? 0x01 : 0x00]));

  const xL = widthBytes & 0xff;
  const xH = (widthBytes >> 8) & 0xff;

  let y = 0;
  while (y < height) {
    let nextY = Math.min(height, y + TARGET_BAND_HEIGHT);
    if (nextY < height) {
      let splitRow = -1;
      const maxSearchY = Math.min(height - 1, y + MAX_BAND_HEIGHT - 1);
      for (let r = nextY; r <= maxSearchY; r++) {
        if (isBitmapRowBlank(bitmap, widthBytes, r)) {
          splitRow = r + 1;
          break;
        }
      }
      if (splitRow === -1) {
        const minSearchY = Math.min(nextY - 1, y + MIN_BAND_HEIGHT);
        for (let r = nextY - 1; r >= minSearchY; r--) {
          if (isBitmapRowBlank(bitmap, widthBytes, r)) {
            splitRow = r + 1;
            break;
          }
        }
      }
      if (splitRow !== -1 && splitRow > y) {
        nextY = splitRow;
      }
    }

    const sliceH = nextY - y;
    const yL = sliceH & 0xff;
    const yH = (sliceH >> 8) & 0xff;
    // GS v 0 m xL xH yL yH d1...dk
    chunks.push(new Uint8Array([0x1d, 0x76, 0x30, 0x00, xL, xH, yL, yH]));
    const startByte = y * widthBytes;
    const endByte = (y + sliceH) * widthBytes;
    chunks.push(bitmap.subarray(startByte, endByte));
    y = nextY;
  }

  // ESC d n (Print and feed n lines past tear bar; 0 = back-to-back with zero extra gap) + reset align to left
  if (feedLines > 0) {
    chunks.push(new Uint8Array([0x1b, 0x64, Math.min(10, feedLines)]));
  }
  chunks.push(new Uint8Array([0x1b, 0x61, 0x00]));

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

function encodeTsplBitmap(
  canvas: HTMLCanvasElement,
  feedLines = 0,
  paperWidthMm: PrinterPaperWidthMm = 58
): Uint8Array {
  const { widthBytes, height, bitmap } = canvasToMonoBitmap(canvas);
  // 203 DPI (~8 dots/mm); keep continuous roll gap=0 and disable tear-off/backfeed
  const extraDots = feedLines > 0 ? Math.round(feedLines * 8) : 0;
  const heightMm = Math.max(10, Number(((height + extraDots) / 8).toFixed(1)));
  const enc = new TextEncoder();
  const header = enc.encode(
    `SIZE ${paperWidthMm} mm,${heightMm} mm\r\n` +
      `GAP 0 mm,0 mm\r\n` +
      `DIRECTION 0\r\n` +
      `REFERENCE 0,0\r\n` +
      `SET PEEL OFF\r\n` +
      `SET TEAR OFF\r\n` +
      `SET CUTTER OFF\r\n` +
      `CLS\r\n` +
      `BITMAP 0,0,${widthBytes},${height},0,`
  );
  // TSPL BITMAP polarity: bit 0 = print black dot, bit 1 = leave white paper
  const invertedBitmap = new Uint8Array(bitmap.length);
  for (let i = 0; i < bitmap.length; i++) {
    invertedBitmap[i] = bitmap[i] ^ 0xff;
  }
  const footer = enc.encode('\r\nPRINT 1,1\r\n');

  const out = new Uint8Array(header.length + invertedBitmap.length + footer.length);
  out.set(header, 0);
  out.set(invertedBitmap, header.length);
  out.set(footer, header.length + invertedBitmap.length);
  return out;
}

function encodeCpclBitmap(canvas: HTMLCanvasElement): Uint8Array {
  const { widthBytes, height, bitmap } = canvasToMonoBitmap(canvas);
  const enc = new TextEncoder();
  const labelHeight = height + 24;
  const header = enc.encode(
    `! 0 200 200 ${labelHeight} 1\r\nPAGE-WIDTH ${canvas.width}\r\nCG ${widthBytes} ${height} 0 8 `
  );
  const footer = enc.encode('\r\nFORM\r\nPRINT\r\n');

  const out = new Uint8Array(header.length + bitmap.length + footer.length);
  out.set(header, 0);
  out.set(bitmap, header.length);
  out.set(footer, header.length + bitmap.length);
  return out;
}

async function encodeCanvasForPrinter(
  canvas: HTMLCanvasElement,
  feedLines = 2
): Promise<Uint8Array> {
  if (state.prefs.protocol === 'tspl') {
    return encodeTsplBitmap(canvas, feedLines, state.prefs.paperWidthMm);
  }
  if (state.prefs.protocol === 'cpcl') {
    return encodeCpclBitmap(canvas);
  }
  const useAutoCenter = state.prefs.leftOffsetMm === 0;
  const sendInit = !escPosSessionInitialized;
  const bytes = encodeEscPosRaster(canvas, feedLines, useAutoCenter, sendInit);
  escPosSessionInitialized = true;
  return bytes;
}

export async function printBillsViaBluetooth(bills: ShippingBillPrintData[]): Promise<boolean> {
  ensureClientInit();
  if (!bills.length) return false;

  const ok = await ensurePrinterConnected();
  if (!ok) return false;

  setState({ printing: true, lastError: null, progressText: `ກຳລັງກຽມບິນ 1/${bills.length}...` });
  try {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await document.fonts.ready;
    }

    for (let i = 0; i < bills.length; i++) {
      const canvas = renderShippingBillToCanvas(
        bills[i],
        state.prefs.paperWidthMm,
        state.prefs.leftOffsetMm
      );
      const isLast = i === bills.length - 1;
      // Zero extra feed between bills in a batch; on the last bill either keep 0 (continuous mode) or feed 6 lines to clear the tear bar
      const finalFeed = state.prefs.continuousNoFeed ? 0 : 6;
      const payload = await encodeCanvasForPrinter(canvas, isLast ? finalFeed : 0);
      await sendBytesSequentially(payload, (pct) => {
        setState({ progressText: `ກຳລັງປຣິ້ນ ${i + 1}/${bills.length} (${pct}%)` });
      });
      if (!isLast) {
        await sleep(300);
      }
    }

    setState({ printing: false, progressText: null, lastError: null });
    return true;
  } catch (err) {
    escPosSessionInitialized = false;
    const msg = err instanceof Error ? err.message : String(err);
    setState({
      printing: false,
      progressText: null,
      lastError: `ປຣິ້ນບໍ່ສຳເລັດ: ${msg}`,
    });
    return false;
  }
}

export async function printTestViaBluetooth(): Promise<boolean> {
  ensureClientInit();
  const ok = await ensurePrinterConnected();
  if (!ok) return false;

  setState({ printing: true, lastError: null, progressText: 'ກຳລັງປຣິ້ນທົດສອບ...' });
  try {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await document.fonts.ready;
    }
    const canvas = renderTestPageToCanvas(state.prefs.paperWidthMm, state.prefs.leftOffsetMm);
    const payload = await encodeCanvasForPrinter(canvas, 6);
    await sendBytesSequentially(payload, (pct) => {
      setState({ progressText: `ກຳລັງປຣິ້ນທົດສອບ (${pct}%)` });
    });
    setState({ printing: false, progressText: null, lastError: null });
    return true;
  } catch (err) {
    escPosSessionInitialized = false;
    const msg = err instanceof Error ? err.message : String(err);
    setState({
      printing: false,
      progressText: null,
      lastError: `ປຣິ້ນທົດສອບບໍ່ສຳເລັດ: ${msg}`,
    });
    return false;
  }
}

export async function feedPaperViaBluetooth(lines = 6): Promise<boolean> {
  ensureClientInit();
  const ok = await ensurePrinterConnected();
  if (!ok) return false;

  setState({ printing: true, lastError: null, progressText: 'ກຳລັງເລື່ອນເຈ້ຍ...' });
  try {
    const safeLines = Math.max(1, Math.min(12, Math.round(lines)));
    const enc = new TextEncoder();
    const payload =
      state.prefs.protocol === 'tspl'
        ? enc.encode(
            `SIZE ${state.prefs.paperWidthMm} mm,${Math.max(4, safeLines * 2)} mm\r\nGAP 0 mm,0 mm\r\nSET TEAR OFF\r\nCLS\r\nPRINT 1,1\r\n`
          )
        : state.prefs.protocol === 'cpcl'
        ? enc.encode(`! 0 200 200 ${safeLines * 30} 1\r\nFORM\r\nPRINT\r\n`)
        : new Uint8Array([0x1b, 0x64, safeLines]);
    await sendBytesSequentially(payload);
    setState({ printing: false, progressText: null, lastError: null });
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setState({
      printing: false,
      progressText: null,
      lastError: `ເລື່ອນເຈ້ຍບໍ່ສຳເລັດ: ${msg}`,
    });
    return false;
  }
}

function escapeHtml(s: string): string {
  return (s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Browser / USB / AirPrint fallback tuned to selected paper width (58mm or 80mm)
export function printBillsViaBrowser(
  bills: ShippingBillPrintData[],
  paperWidthMm: PrinterPaperWidthMm = 58
): void {
  if (!bills.length || typeof window === 'undefined') return;
  const is58 = paperWidthMm === 58;
  // 58mm physical roll -> 48mm safe printable width with uniform large bold customer text
  const labelWidth = is58 ? '48mm' : '72mm';
  const pageSize = is58 ? '58mm auto' : '80mm auto';
  const titleSize = is58 ? '18px' : '21px';
  const bigSize = is58 ? '18px' : '20.5px';
  const bodySize = is58 ? '18px' : '20px';
  const codSize = is58 ? '18.5px' : '21.5px';
  const leftOffset = state.prefs.leftOffsetMm > 0 ? `${state.prefs.leftOffsetMm}mm` : '0';

  const labelsHtml = bills
    .map((b, idx) => {
      const pageBreak = idx < bills.length - 1 ? 'page-break-after: always;' : '';
      const qrPayload = buildOrderQrPayload(b.orderId);
      const qrSvg = qrPayload ? renderQrCodeSvgHtml(qrPayload, is58 ? 48 : 60) : '';
      const transportCode = getTransportShortCode(b.transportPrint);
      return `
        <div class="label" style="${pageBreak}">
          <div class="sender-name">${escapeHtml(b.senderName)}</div>
          <div class="row center"><strong>ຜູ້ຝາກ:</strong> ${escapeHtml(b.senderPhone)}</div>
          <div class="transport-qr-row">
            <div class="transport-badge">${escapeHtml(transportCode)}</div>
            ${qrSvg ? `<div class="qr-box">${qrSvg}</div>` : ''}
          </div>
          <div class="divider"></div>
          <div class="row big"><strong>ຜູ້ຮັບ:</strong> ${escapeHtml(b.recipientName)}</div>
          <div class="row big"><strong>ເບີໂທ:</strong> ${escapeHtml(b.recipientPhone)}</div>
          <div class="row"><strong>ສາຂາ:</strong> ${escapeHtml(b.branchName)}</div>
          <div class="row"><strong>ບ້ານ:</strong> ${escapeHtml(b.village)}</div>
          <div class="row"><strong>ເມືອງ:</strong> ${escapeHtml(b.district)}</div>
          <div class="row"><strong>ແຂວງ:</strong> ${escapeHtml(b.provincePrint)}</div>
          <div class="cod">COD: ${escapeHtml(b.remaining.toLocaleString())} ₭</div>
          <div class="divider"></div>
        </div>
      `;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="lo">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>ປຣິ້ນໃບບິນຂົນສົ່ງ (${bills.length})</title>
  <style>
    @page { size: ${pageSize}; margin: 0; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 4px;
      font-family: 'Noto Sans Lao', 'Phetsarath OT', system-ui, -apple-system, sans-serif;
      color: #000;
      background: #fff;
    }
    .label {
      width: ${labelWidth};
      max-width: 100%;
      margin: 0 auto 6px auto;
      padding: 1.5mm 1mm;
      border: 1px dashed #333;
      border-radius: 4px;
      ${leftOffset !== '0' ? `transform: translateX(${leftOffset});` : ''}
    }
    .sender-name { font-size: ${titleSize}; font-weight: 900; text-align: center; margin-bottom: 1px; }
    .row { font-size: ${bodySize}; line-height: 1.32; font-weight: 600; word-break: break-word; }
    .row.center { text-align: center; }
    .row.big { font-size: ${bigSize}; font-weight: 800; }
    .row.transport { margin-top: 2px; font-size: ${bigSize}; font-weight: 800; }
    .transport-qr-row {
      margin-top: 8px;
      display: flex;
      align-items: stretch;
      gap: 5px;
    }
    .transport-badge {
      flex: 1;
      min-height: ${is58 ? '48px' : '60px'};
      padding: 4px 6px;
      border: 2px solid #000;
      font-size: ${is58 ? '26px' : '32px'};
      font-weight: 900;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      line-height: 1;
    }
    .qr-box {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .cod {
      margin-top: 9px;
      min-height: ${is58 ? '34px' : '42px'};
      padding: 4px 10px;
      border: 2px solid #000;
      font-size: ${codSize};
      font-weight: 900;
      display: flex;
      align-items: center;
      justify-content: flex-start;
      text-align: left;
      line-height: 1;
    }
    .divider { border-top: 1.5px dashed #000; margin: 6px 0 9px 0; }
    @media print {
      body { padding: 0; }
      .label { border: none; margin: 0 auto; padding: 1mm 1mm; }
    }
  </style>
</head>
<body>
  ${labelsHtml}
</body>
</html>`;

  const win = window.open('', '_blank', 'width=420,height=640');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    setTimeout(() => {
      try {
        win.focus();
        win.print();
      } catch {
        // ignore
      }
    }, 300);
  } else {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => {
          try {
            document.body.removeChild(iframe);
          } catch {
            // ignore
          }
        }, 2000);
      }, 300);
    }
  }
}
