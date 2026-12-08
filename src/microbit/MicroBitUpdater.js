import {
    isUniversalHex,
    separateUniversalHex
} from '@microbit/microbit-universal-hex';
import {DAPLink, WebUSB} from 'dapjs';

import microBitHexUrl from './MicroBitHex';

const DeviceVersion = {
    V1: 'V1',
    V2: 'V2'
};

const MICROBIT_VENDOR_ID = 0x0d28;
const MICROBIT_PRODUCT_ID = 0x0204;
const DAP_INFO = 0x00;
const DAP_PACKET_COUNT = 0xfe;
const DAP_PACKET_SIZE = 0xff;
const MAX_STALE_REPLIES = 8;
const USB_SYNC_TIMEOUT_MS = 2000;

class MicroBitWebUSB extends WebUSB {
    async open () {
        await super.open();
        // MakeCode can release the interface with a serial reply still queued.
        // Read up to our own replies before DAPLink starts its command/response pairs.
        let timer;
        const timeout = new Promise((resolve, reject) => {
            timer = setTimeout(() => reject(new Error('Timed out waiting for the micro:bit USB reply.')), USB_SYNC_TIMEOUT_MS);
        });
        try {
            // These read-only queries return different lengths, so a packet-size
            // reply left by an interrupted install cannot complete a new handshake.
            await this.waitForInfo(DAP_PACKET_COUNT, 1, timeout);
            await this.waitForInfo(DAP_PACKET_SIZE, 2, timeout);
        } finally {
            clearTimeout(timer);
        }
    }

    async waitForInfo (id, length, timeout) {
        await Promise.race([this.write(new Uint8Array([DAP_INFO, id])), timeout]);
        for (let skipped = 0; skipped <= MAX_STALE_REPLIES; skipped++) {
            const reply = await Promise.race([this.read(), timeout]);
            if (reply && reply.byteLength >= 2 + length &&
                reply.getUint8(0) === DAP_INFO && reply.getUint8(1) === length) {
                return;
            }
        }
        throw new Error('Could not synchronize with the micro:bit USB interface.');
    }
}

const MicroBitUpdateErrorCode = Object.freeze({
    BOARD_UNSUPPORTED: 'board-unsupported',
    FLASH_FAILED: 'flash-failed',
    HEX_LOAD_FAILED: 'hex-load-failed',
    INTERFACE_FIRMWARE: 'interface-firmware',
    USB_ACCESS: 'usb-access'
});

class MicroBitUpdateError extends Error {
    constructor (code, message, cause) {
        super(message);
        this.name = 'MicroBitUpdateError';
        this.code = code;
        if (cause) {
            this.cause = cause;
        }
    }
}

function wrapUpdateError (code, error) {
    if (error instanceof MicroBitUpdateError) {
        return error;
    }
    const message = error && error.message ? error.message : String(error || 'Unknown micro:bit update error.');
    return new MicroBitUpdateError(code, message, error);
}

function getDeviceVersion (device) {
    const serialNumber = device && device.serialNumber ? device.serialNumber : '';
    const boardId = serialNumber.substring(0, 4);
    switch (boardId) {
        case '9900':
        case '9901':
            return DeviceVersion.V1;
        case '9903':
        case '9904':
        case '9905':
        case '9906':
            return DeviceVersion.V2;
        default:
            throw new Error('Could not identify the micro:bit board version.');
    }
}

function getHexVersion (hex) {
    switch (hex.boardId) {
        case 0x9900:
        case 0x9901:
            return DeviceVersion.V1;
        case 0x9903:
        case 0x9904:
        case 0x9905:
        case 0x9906:
            return DeviceVersion.V2;
        default:
            throw new Error('Could not identify the target board in the micro:bit HEX file.');
    }
}

async function getHexMap () {
    const response = await fetch(microBitHexUrl);
    if (!response.ok) {
        throw new Error(`Could not load the micro:bit HEX file: HTTP ${response.status}`);
    }
    const hex = await response.text();
    if (!isUniversalHex(hex)) {
        throw new Error('The micro:bit HEX file is not in universal format.');
    }

    const encoder = new TextEncoder();
    const hexMap = new Map();
    for (const individualHex of separateUniversalHex(hex)) {
        // DAPLink can reject a Universal HEX over WebUSB even when the MICROBIT drive accepts it.
        hexMap.set(getHexVersion(individualHex), encoder.encode(individualHex.hex));
    }
    return hexMap;
}

async function updateMicroBit (device, progress) {
    const transport = new MicroBitWebUSB(device);
    const target = new DAPLink(transport);
    if (progress) {
        target.on(DAPLink.EVENT_PROGRESS, progress);
    }

    let version;
    try {
        version = getDeviceVersion(device);
    } catch (error) {
        throw wrapUpdateError(MicroBitUpdateErrorCode.BOARD_UNSUPPORTED, error);
    }

    let hexMap;
    try {
        hexMap = await getHexMap();
    } catch (error) {
        throw wrapUpdateError(MicroBitUpdateErrorCode.HEX_LOAD_FAILED, error);
    }
    const hexData = hexMap.get(version);
    if (!hexData) {
        throw new MicroBitUpdateError(
            MicroBitUpdateErrorCode.BOARD_UNSUPPORTED,
            `The bundled HEX file does not support micro:bit ${version}.`
        );
    }

    try {
        await target.connect();
    } catch (error) {
        // DAPjs opens the USBDevice before claiming its interface. If claiming
        // fails, connected remains false and DAPLink.disconnect() will not close it.
        try {
            await transport.close();
        } catch (closeError) {
            // Preserve the useful connection failure rather than replacing it.
        }
        const code = error && error.message === 'No valid interfaces found.' ?
            MicroBitUpdateErrorCode.INTERFACE_FIRMWARE :
            MicroBitUpdateErrorCode.USB_ACCESS;
        throw wrapUpdateError(code, error);
    }

    try {
        try {
            await target.flash(hexData);
        } catch (error) {
            throw wrapUpdateError(MicroBitUpdateErrorCode.FLASH_FAILED, error);
        }
    } finally {
        if (target.connected) {
            await target.disconnect();
        }
    }
}

async function selectAndUpdateMicroBit (progress) {
    if (!isMicroBitUpdateSupported()) {
        throw new Error('Installing micro:bit software is not supported in this browser.');
    }
    const device = await navigator.usb.requestDevice({
        filters: [{
            vendorId: MICROBIT_VENDOR_ID,
            productId: MICROBIT_PRODUCT_ID
        }]
    });
    return updateMicroBit(device, progress);
}

function isMicroBitUpdateSupported () {
    return !!(typeof navigator !== 'undefined' &&
        navigator.usb &&
        typeof navigator.usb.requestDevice === 'function');
}

export {
    DeviceVersion,
    MicroBitUpdateError,
    MicroBitUpdateErrorCode,
    getDeviceVersion,
    getHexMap,
    isMicroBitUpdateSupported,
    microBitHexUrl,
    selectAndUpdateMicroBit,
    updateMicroBit
};
