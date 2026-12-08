import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {createUniversalHex} from '@microbit/microbit-universal-hex';
import {updateMicroBit} from '@/microbit/MicroBitUpdater.js';

const hex = [
    ':020000040000FA',
    ':20000000' + '00'.repeat(32) + 'E0',
    ':10002000' + '00'.repeat(16) + 'D0',
    ':00000001FF',
    ''
].join('\n');

// Model only the USB device. The updater, WebUSB transport and DAPLink all run normally.
function makeDevice (queuedReplies = []) {
    const replies = queuedReplies.slice();
    return {
        serialNumber: '9906ABCDEF',
        configuration: {interfaces: [{
            interfaceNumber: 5,
            alternates: [{interfaceClass: 255, endpoints: [
                {direction: 'in', endpointNumber: 1},
                {direction: 'out', endpointNumber: 2}
            ]}]
        }]},
        open: vi.fn(),
        selectConfiguration: vi.fn(),
        claimInterface: vi.fn(),
        close: vi.fn(),
        transferOut: vi.fn(async (endpoint, [command, argument]) => {
            if (command === 0x00) {
                replies.push(argument === 0xfe ? [0, 1, 1] : [0, 2, 64, 0]);
            } else {
                replies.push([command, command === 0x02 ? 1 : 0]);
            }
        }),
        transferIn: vi.fn(async () => {
            const reply = replies.shift();
            if (!reply) throw new Error('USB read without an outstanding reply');
            return {data: new DataView(new Uint8Array(reply).buffer)};
        })
    };
}

describe('micro:bit USB handoff', () => {
    beforeEach(() => {
        const universalHex = createUniversalHex([{boardId: 0x9903, hex}]);
        vi.stubGlobal('fetch', vi.fn(async () => ({ok: true, text: async () => universalHex})));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it.each([
        ['a clean handoff', []],
        ['a MakeCode serial reply and a previous abort', [[0x83, 0], [0x08, 0]]],
        ['an interrupted packet-count query', [[0, 1, 1]]],
        ['an interrupted packet-size query', [[0, 2, 64, 0]]]
    ])('can retry on the same board after %s', async (description, queuedReplies) => {
        const device = makeDevice(queuedReplies);
        device.claimInterface.mockRejectedValueOnce(new Error('Unable to claim interface.'));
        await expect(updateMicroBit(device)).rejects.toMatchObject({code: 'usb-access'});
        expect(device.transferOut).not.toHaveBeenCalled();

        await updateMicroBit(device);

        const commands = device.transferOut.mock.calls.map(([, packet]) => packet[0]);
        expect(commands.slice(0, 4)).toEqual([0, 0, 0x11, 0x02]);
        expect(commands.filter(command => command === 0x8a)).toHaveLength(1);
        expect(commands.slice(-3)).toEqual([0x8b, 0x89, 0x03]);
        expect(device.close).toHaveBeenCalledTimes(2);
    });

    it('stops before flashing if the board keeps returning unrelated replies', async () => {
        const device = makeDevice(Array(20).fill([0x83, 0]));
        await expect(updateMicroBit(device)).rejects.toMatchObject({code: 'usb-access'});
        expect(device.transferOut).toHaveBeenCalledTimes(1);
        expect(device.close).toHaveBeenCalledOnce();
    });

    it('releases the interface when the synchronization reply never arrives', async () => {
        vi.useFakeTimers();
        const device = makeDevice();
        device.transferIn.mockImplementation(() => new Promise(() => {}));
        const error = expect(updateMicroBit(device)).rejects.toMatchObject({code: 'usb-access'});
        await vi.runAllTimersAsync();
        await error;
        expect(device.transferOut).toHaveBeenCalledTimes(1);
        expect(device.close).toHaveBeenCalledOnce();
    });
});
