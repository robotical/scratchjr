import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import UI from '@/editor/ui/UI';
import ScratchAudio from '@/utils/ScratchAudio';

vi.mock('@/editor/ScratchJr', () => ({default: {}}));
vi.mock('@/utils/ScratchAudio', () => ({default: {sndFX: vi.fn()}}));
vi.mock('@/editor/ui/Grid', () => ({default: {}}));
vi.mock('@/editor/ui/UI', () => ({default: {showMartyVolumeError: vi.fn()}}));
vi.mock('@/utils/lib', () => ({gn: vi.fn(), rgbToHex: vi.fn()}));

let Prims, Thread;

const robot = (id, version = '1.3.19') => ({
    id, type: 'Marty', isVerified: true, getRaftVersion: () => version,
    sendRestMessage: vi.fn().mockResolvedValue({rslt: 'ok'})
});

function volumeThread(value) {
    const whistle = {blocktype: 'martyWhistle', unhighlight() {}};
    const volume = {blocktype: 'martySetVolume', getArgValue: () => value, next: whistle,
        findFirst() { return this; }, unhighlight() {}};
    return new Thread({closeBalloon() {}}, volume);
}

const runVolume = thread => {
    Prims.table.martySetVolume(thread);
    return thread.pendingMartyVolume;
};

describe('Marty speaker volume', () => {
    let host, first, last;
    beforeEach(async () => {
        vi.clearAllMocks();
        first = robot('first');
        last = robot('last');
        host = {connectedRafts: {first, last}, connectedRaftsContext: [{id: first.id, isSelected: true}]};
        vi.stubGlobal('window', {applicationManager: host});
        ({default: Prims} = await import('@/editor/engine/Prims'));
        ({default: Thread} = await import('@/editor/engine/Thread'));
        Prims.init();
        Prims.martyBlocks = {marty: last};
    });
    afterEach(() => { Prims.martyBlocks = null; vi.unstubAllGlobals(); });

    it('sends one request, waits, then plays the sound on the selected robot', async () => {
        let reply;
        first.sendRestMessage.mockReturnValueOnce(new Promise(resolve => { reply = resolve; }));
        const thread = volumeThread('20');
        const request = runVolume(thread);
        expect(runVolume(thread)).toBe(request);
        expect(thread.thisblock.blocktype).toBe('martySetVolume');
        expect(first.sendRestMessage.mock.calls).toEqual([['audio/vol/20']]);
        reply({rslt: 'ok', volPC: 20});
        await request;
        Prims.table[thread.thisblock.blocktype](thread);
        expect(first.sendRestMessage.mock.calls).toEqual([['audio/vol/20'], ['filerun/whistle.mp3']]);
        expect(last.sendRestMessage).not.toHaveBeenCalled();
    });

    it.each([[0, 0], [100, 100], [-5, 0], [105, 100], ['bad', 0], [Infinity, 0], [34.6, 35]])(
        'sends %s as %s percent to the sole verified Marty', async (input, percentage) => {
            host.connectedRafts.first.type = 'Cog';
            const thread = volumeThread(input);
            await runVolume(thread);
            expect(last.sendRestMessage.mock.calls).toEqual([['audio/vol/' + percentage]]);
            expect(thread.thisblock.blocktype).toBe('martyWhistle');
        }
    );

    it('stops before the sound if multiple verified Martys have no selection', async () => {
        host.connectedRaftsContext = [];
        const thread = volumeThread(0);
        await runVolume(thread);
        expect(first.sendRestMessage).not.toHaveBeenCalled();
        expect(last.sendRestMessage).not.toHaveBeenCalled();
        expect(UI.showMartyVolumeError).toHaveBeenCalledOnce();
        expect(thread.isRunning).toBe(false);
    });

    it.each(['selection change', 'disconnect'])('keeps the following whistle quiet after a %s', async reason => {
        const thread = volumeThread(0);
        await runVolume(thread);
        if (reason === 'selection change') host.connectedRaftsContext = [{id: last.id, isSelected: true}];
        if (reason === 'disconnect') host.connectedRafts = {};
        Prims.table.martyWhistle(thread);
        expect(thread.isRunning).toBe(false);
        expect(first.sendRestMessage.mock.calls).toEqual([['audio/vol/0']]);
        expect(last.sendRestMessage).not.toHaveBeenCalled();
        expect(ScratchAudio.sndFX).not.toHaveBeenCalled();
        expect(UI.showMartyVolumeError).toHaveBeenCalledOnce();
    });

    it('keeps offline projects runnable without changing local audio', () => {
        first.isVerified = last.isVerified = false;
        const thread = volumeThread(0);
        runVolume(thread);
        expect(thread.thisblock.blocktype).toBe('martyWhistle');
        expect(ScratchAudio.sndFX).not.toHaveBeenCalled();
        Prims.table.martyWhistle(thread);
        expect(ScratchAudio.sndFX).toHaveBeenCalledWith('whistle.wav');
    });

    it('uses the directly wired robot on a legacy host and retains the old sound path', async () => {
        delete host.connectedRafts;
        last.getRaftVersion = () => '1.2.46';
        const thread = volumeThread(10);
        await runVolume(thread);
        Prims.table.martyWhistle(thread);
        expect(last.sendRestMessage.mock.calls).toEqual([['audio/vol/10'], ['filerun/spiffs/whistle.raw']]);
    });

    it.each(['1.2.12', 'negative reply', 'volume still high', 'disconnect'])('stops the strip on %s', async reason => {
        if (reason === '1.2.12') first.getRaftVersion = () => reason;
        if (reason === 'negative reply') first.sendRestMessage.mockResolvedValue({rslt: 'fail'});
        if (reason === 'volume still high') first.sendRestMessage.mockResolvedValue({rslt: 'ok', volPC: 50});
        if (reason === 'disconnect') first.sendRestMessage.mockRejectedValue(new Error('Disconnected'));
        const thread = volumeThread(0);
        await runVolume(thread).catch(() => {});
        expect(thread.isRunning).toBe(false);
        expect(UI.showMartyVolumeError).toHaveBeenCalledOnce();
    });

    it('accepts a lower firmware limit and runs Celebrate on the same robot', async () => {
        vi.useFakeTimers();
        try {
            first.sendRestMessage.mockResolvedValueOnce({rslt: 'ok', volPC: 60});
            const thread = volumeThread(100);
            await runVolume(thread);
            expect(thread.thisblock.blocktype).toBe('martyWhistle');
            thread.thisblock.blocktype = 'martyCelebrate';
            Prims.table[thread.thisblock.blocktype](thread);
            expect(first.sendRestMessage.mock.calls.map(([cmd]) => cmd)).toContain('filerun/celebrate.mp3');
            expect(last.sendRestMessage).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('ignores a late reply after the same strip restarts', async () => {
        let reply;
        first.sendRestMessage.mockReturnValueOnce(new Promise(resolve => { reply = resolve; }));
        const thread = volumeThread(0);
        const firstRequest = runVolume(thread);
        thread.stopping();
        const restarted = runVolume(thread);
        await restarted;
        reply({rslt: 'fail'});
        await firstRequest;
        expect(thread.thisblock.blocktype).toBe('martyWhistle');
        expect(thread.isRunning).toBe(true);
        expect(UI.showMartyVolumeError).not.toHaveBeenCalled();
    });
});
