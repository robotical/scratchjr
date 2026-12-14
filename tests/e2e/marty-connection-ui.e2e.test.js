import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gn } from '@/utils/lib';
import { closeDialog, openDialog } from '@/utils/accessibility';

const elementsById = new Map();

const { microBitUpdaterMocks, newButtonMock, newHTMLMock } = vi.hoisted(() => ({
    microBitUpdaterMocks: {
        isSupported: vi.fn(() => false),
        selectAndUpdate: vi.fn()
    },
    newButtonMock: vi.fn(),
    newHTMLMock: vi.fn()
}));

vi.mock('@/editor/ScratchJr', () => ({
    default: {
        isMartyModeEnabled: false,
        stage: {
            currentPage: {}
        }
    }
}));
vi.mock('@/editor/blocks/BlockSpecs', () => ({ default: {} }));
vi.mock('@/editor/ui/Alert', () => ({ default: {} }));
vi.mock('@/editor/ui/Project', () => ({ default: {} }));
vi.mock('@/editor/ProjectCloud', () => ({ default: {} }));
vi.mock('@/editor/ui/Thumbs', () => ({ default: {} }));
vi.mock('@/editor/ui/Palette', () => ({ default: {} }));
vi.mock('@/editor/ui/Grid', () => ({ default: {} }));
vi.mock('@/editor/engine/Stage', () => ({ default: {} }));
vi.mock('@/editor/ui/ScriptsPane', () => ({ default: {} }));
vi.mock('@/editor/ui/Undo', () => ({ default: {} }));
vi.mock('@/editor/ui/Library', () => ({ default: {} }));
vi.mock('@/tablet/OS', () => ({ default: {} }));
vi.mock('@/tablet/IO', () => ({ default: {} }));
vi.mock('@/tablet/MediaLib', () => ({ default: {} }));
vi.mock('@/painteditor/Paint', () => ({ default: {} }));
vi.mock('@/utils/Events', () => ({ default: {} }));
vi.mock('@/utils/Localization', () => ({
    default: {
        localize: (key, args = {}) => ({
            A11Y_CONNECT: 'Connect', A11Y_DISCONNECT: 'Disconnect',
            A11Y_CONNECT_DEVICE: 'Connect ' + args.NAME, A11Y_DISCONNECT_DEVICE: 'Disconnect ' + args.NAME
        }[key] || key),
        localizeOptional: key => key
    }
}));
vi.mock('@/utils/ScratchAudio', () => ({ default: { sndFX: vi.fn() } }));
vi.mock('@/utils/cloudLocalStore', () => ({
    addStoredCloudId: vi.fn(),
    getStoredCloudIds: vi.fn(() => []),
    removeStoredCloudId: vi.fn(),
    touchStoredCloudId: vi.fn()
}));
vi.mock('@/utils/goToLink', () => ({ default: vi.fn() }));
vi.mock('@/utils/lib', () => ({
    frame: null,
    gn: vi.fn(),
    CSSTransition: vi.fn(),
    localx: vi.fn(),
    newHTML: newHTMLMock,
    newButton: newButtonMock,
    scaleMultiplier: 1,
    fullscreenScaleMultiplier: 1,
    getIdFor: vi.fn(),
    isTablet: false,
    newDiv: vi.fn(),
    newTextInput: vi.fn(),
    isAndroid: false,
    getDocumentWidth: vi.fn(() => 1024),
    getDocumentHeight: vi.fn(() => 768),
    setProps: vi.fn(),
    globalx: vi.fn()
}));
vi.mock('@/utils/accessibility', () => ({
    closeDialog: vi.fn(),
    openDialog: vi.fn(),
    registerDialog: vi.fn(),
    setMainLandmark: vi.fn(),
    setPressedState: vi.fn(),
    setSelectedState: vi.fn()
}));
vi.mock('@/html-svgs/cog', () => ({ cogSvg: '<svg></svg>' }));
vi.mock('@/html-svgs/microbit', () => ({ microBitSvg: '<svg></svg>' }));
vi.mock('@/html-svgs/sprite', () => ({ spriteSvg: '<svg></svg>' }));
vi.mock('@/html-svgs/marty', () => ({ martySvg: '<svg></svg>' }));
vi.mock('@/html-svgs/sprite-deselected', () => ({ spriteDeselectedSvg: '<svg></svg>' }));
vi.mock('@/html-svgs/marty-deselected', () => ({ martyDeselectedSvg: '<svg></svg>' }));
vi.mock('@/html-svgs/marty_toggle_on', () => ({ martyToggleOn: '<svg></svg>' }));
vi.mock('@/html-svgs/sprite_toggle_on', () => ({ spriteToggleOn: '<svg></svg>' }));
vi.mock('@/html-svgs/battery-svg', () => ({ batterySvg: () => '<svg id="battery"></svg>' }));
vi.mock('@/html-svgs/signal-svg', () => ({ signalSvg: () => '<svg id="signal"></svg>' }));
vi.mock('@/utils/raft-subscription-helpers', () => ({
    createRaftConnectionIssueDetectedHelper: raft => ({
        subscribe: vi.fn(callback => {
            raft.__connectionIssueDetectedCallback = callback;
        }),
        unsubscribe: vi.fn(() => {
            raft.__connectionIssueDetectedUnsubscribed = true;
        })
    }),
    createRaftConnectionIssueResolvedHelper: raft => ({
        subscribe: vi.fn(callback => {
            raft.__connectionIssueResolvedCallback = callback;
        }),
        unsubscribe: vi.fn(() => {
            raft.__connectionIssueResolvedUnsubscribed = true;
        })
    }),
    raftVerifiedSubscriptionHelper: raft => {
        let callback;
        return {
            subscribe: vi.fn(nextCallback => {
                callback = nextCallback;
                raft.__verifiedCallbacks = raft.__verifiedCallbacks || [];
                raft.__verifiedCallbacks.push(callback);
            }),
            unsubscribe: vi.fn(() => {
                raft.__verifiedUnsubscribeCount = (raft.__verifiedUnsubscribeCount || 0) + 1;
                raft.__verifiedCallbacks = (raft.__verifiedCallbacks || []).filter(item => item !== callback);
            })
        };
    },
    raftDisconnectedSubscriptionHelper: raft => {
        const helper = {
            subscribe: vi.fn(callback => {
                raft.__disconnectCallback = callback;
            }),
            unsubscribe: vi.fn(() => {
                raft.__disconnectedUnsubscribed = true;
            })
        };
        return helper;
    }
}));
vi.mock('@/utils/truncate-string', () => ({ truncateString: value => value }));
vi.mock('@/editor/ui/Trace', () => ({
    default: {
        clear: vi.fn()
    }
}));
vi.mock('@/microbit/MicroBitUpdater', () => ({
    MicroBitUpdateErrorCode: {
        FLASH_FAILED: 'flash-failed',
        INTERFACE_FIRMWARE: 'interface-firmware',
        USB_ACCESS: 'usb-access'
    },
    isMicroBitUpdateSupported: microBitUpdaterMocks.isSupported,
    microBitHexUrl: '/assets/scratch-microbit.hex',
    selectAndUpdateMicroBit: microBitUpdaterMocks.selectAndUpdate
}));

describe('Marty connection UI', () => {
    let UI;
    let ScratchJr;
    let warnSpy;

    beforeEach(async () => {
        vi.useFakeTimers();
        vi.clearAllMocks();
        elementsById.clear();
        gn.mockImplementation(id => elementsById.get(id));
        microBitUpdaterMocks.isSupported.mockReturnValue(false);
        global.window = {
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            applicationManager: {
                disconnectGeneric: vi.fn(raft => {
                    raft.__disconnectCallback();
                })
            },
            martyManager: {
                addMarty: vi.fn(),
                wireMartyWithBlocks: vi.fn(() => {
                    throw new Error('metadata not ready');
                }),
                removeMarty: vi.fn(),
                setMartySensorAvailability: vi.fn(),
                getActiveMarty: vi.fn(() => null)
            },
            cogManager: {
                addCog: vi.fn(),
                wireCogWithBlocks: vi.fn(),
                removeCog: vi.fn()
            },
            microBitManager: {
                addMicroBit: vi.fn(),
                wireMicroBitWithBlocks: vi.fn(),
                removeMicroBit: vi.fn(),
                getActiveMicroBit: vi.fn(() => null)
            }
        };
        warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const [uiModule, scratchJrModule] = await Promise.all([
            import('@/editor/ui/UI.js'),
            import('@/editor/ScratchJr')
        ]);
        newHTMLMock.mockImplementation((type, className, parent) => {
            const element = new FakeElement(className ? className.split(' ') : []);
            if (parent) {
                parent.appendChild(element);
            }
            return element;
        });
        newButtonMock.mockImplementation((className, parent, props = {}) => {
            const element = new FakeElement(className ? className.split(' ') : []);
            Object.keys(props).forEach(key => {
                if (key === 'id') {
                    element.setAttribute('id', props[key]);
                } else {
                    element[key] = props[key];
                }
            });
            if (parent) {
                parent.appendChild(element);
            }
            return element;
        });
        UI = uiModule.default;
        ScratchJr = scratchJrModule.default;
        ScratchJr.isMartyModeEnabled = false;
        ScratchJr.isMicroBitExtensionEnabled = false;
        ScratchJr.stage = {
            currentPage: {}
        };
    });

    afterEach(() => {
        warnSpy.mockRestore();
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
        delete global.window;
    });

    it('installs the Marty disconnect action before sensor and block metadata are ready', () => {
        const button = createConnectionButton();
        const oldOnClick = vi.fn();
        button.onclick = oldOnClick;
        const raft = createMartyRaft();

        UI.setupMartyConnectionButton(button, raft);

        button.onclick();
        vi.advanceTimersByTime(1000);

        expect(window.applicationManager.disconnectGeneric).toHaveBeenCalledWith(raft);
        expect(window.martyManager.removeMarty).toHaveBeenCalledWith(raft);
        expect(button.onclick).toBe(oldOnClick);
        expect(button.classList.contains('connectButtonConnected')).toBe(false);
        expect(button.querySelector('.iconButtonContainer').classList.contains('notConnectedButtonContainer')).toBe(true);
        expect(raft.__disconnectedUnsubscribed).toBe(true);
    });

    it('stops monitoring Marty and ignores pending disconnects when the editor closes', async () => {
        const button = createConnectionButton();
        const raft = createMartyRaft();
        const readBattery = vi.spyOn(raft, 'getBatteryStrength');
        window.applicationManager.connectedRaftsContext = [raft];
        window.applicationManager.disconnectGeneric = vi.fn();

        UI.setupMartyConnectionButton(button, raft);
        button.onclick();
        const pageHide = window.addEventListener.mock.calls.find(([name]) => name === 'pagehide')[1];
        pageHide();

        // The confirmation poll can finish after the host has opened a new editor.
        window.applicationManager.connectedRaftsContext = [];
        await vi.advanceTimersByTimeAsync(1000);
        expect(raft.__disconnectedUnsubscribed).toBe(true);
        expect(window.removeEventListener).toHaveBeenCalledWith('pagehide', pageHide);
        expect(readBattery).not.toHaveBeenCalled();
        expect(window.martyManager.removeMarty).not.toHaveBeenCalled();
    });

    it('switches from Sprite mode to Marty mode after Marty connects', () => {
        const button = createConnectionButton();
        button.onclick = vi.fn();
        const raft = createMartyRaft();

        UI.setupMartyConnectionButton(button, raft);

        expect(ScratchJr.isMartyModeEnabled).toBe(true);
    });

    it('still disconnects Marty after switching back to Sprite mode', () => {
        const button = createConnectionButton();
        const oldOnClick = vi.fn();
        button.onclick = oldOnClick;
        const raft = createMartyRaft();

        UI.setupMartyConnectionButton(button, raft);
        UI.setMartyModeEnabled(false);

        expect(ScratchJr.isMartyModeEnabled).toBe(false);

        button.onclick();
        vi.advanceTimersByTime(1000);

        expect(window.applicationManager.disconnectGeneric).toHaveBeenCalledWith(raft);
        expect(window.martyManager.removeMarty).toHaveBeenCalledWith(raft);
        expect(button.onclick).toBe(oldOnClick);
        expect(button.classList.contains('connectButtonConnected')).toBe(false);
        expect(button.querySelector('.iconButtonContainer').classList.contains('notConnectedButtonContainer')).toBe(true);
    });

    it('clears the Marty button after confirmed host-context removal without waiting for the RAFT event', async () => {
        const button = createConnectionButton();
        const oldOnClick = vi.fn();
        button.onclick = oldOnClick;
        const raft = createMartyRaft();
        window.applicationManager.connectedRaftsContext = [{ id: raft.id }];
        window.applicationManager.disconnectGeneric = vi.fn(() => {
            window.applicationManager.connectedRaftsContext = [];
        });

        UI.setupMartyConnectionButton(button, raft);

        button.onclick();
        await Promise.resolve();
        vi.advanceTimersByTime(1000);

        expect(window.applicationManager.disconnectGeneric).toHaveBeenCalledWith(raft);
        expect(window.martyManager.removeMarty).toHaveBeenCalledWith(raft);
        expect(button.onclick).toBe(oldOnClick);
        expect(button.classList.contains('connectButtonConnected')).toBe(false);
        expect(button.querySelector('.iconButtonContainer').classList.contains('notConnectedButtonContainer')).toBe(true);
        expect(raft.__disconnectedUnsubscribed).toBe(true);
    });

    it('keeps the Marty button connected when the disconnect confirmation is cancelled', async () => {
        const button = createConnectionButton();
        const oldOnClick = vi.fn();
        button.onclick = oldOnClick;
        const raft = createMartyRaft();
        window.applicationManager.connectedRaftsContext = [{ id: raft.id }];
        window.applicationManager.disconnectGeneric = vi.fn();

        UI.setupMartyConnectionButton(button, raft);

        button.onclick();
        vi.advanceTimersByTime(31000);
        await Promise.resolve();

        expect(window.applicationManager.disconnectGeneric).toHaveBeenCalledWith(raft);
        expect(window.martyManager.removeMarty).not.toHaveBeenCalled();
        expect(button.onclick).not.toBe(oldOnClick);
        expect(button.classList.contains('connectButtonConnected')).toBe(true);
        expect(button.querySelector('.iconButtonContainer').classList.contains('connectedButtonContainer')).toBe(true);
    });

    it('uses one verified subscription instance and cleans it up after setup', () => {
        const button = createConnectionButton();
        const raft = createCogRaft();
        const setupConnectionButton = vi.fn();

        UI.setupConnectionButtonWhenVerified(button, raft, setupConnectionButton);

        expect(raft.__verifiedCallbacks).toHaveLength(1);
        const verifiedCallback = raft.__verifiedCallbacks[0];
        raft.isVerified = true;
        verifiedCallback();
        verifiedCallback();

        expect(setupConnectionButton).toHaveBeenCalledTimes(1);
        expect(setupConnectionButton).toHaveBeenCalledWith(button, raft);
        expect(raft.__verifiedUnsubscribeCount).toBe(1);
        expect(raft.__verifiedCallbacks).toHaveLength(0);
    });

    it('sets up an already verified Cog even when its verified event was missed', () => {
        const button = createConnectionButton();
        const raft = createCogRaft();
        const setupConnectionButton = vi.fn();
        raft.isVerified = true;

        UI.setupConnectionButtonWhenVerified(button, raft, setupConnectionButton);

        expect(setupConnectionButton).toHaveBeenCalledWith(button, raft);
        expect(raft.__verifiedUnsubscribeCount).toBe(1);
        expect(raft.__verifiedCallbacks).toHaveLength(0);
    });

    it('reconciles an existing verified Cog after the host application manager is injected', () => {
        const cogButton = createConnectionButton();
        const martyButton = createConnectionButton();
        const raft = createCogRaft();
        raft.isVerified = true;
        const setupCogSpy = vi.spyOn(UI, 'setupCogConnectionButton').mockImplementation(() => {});
        window.applicationManager = undefined;

        expect(UI.reconcileConnectionButtonsWhenApplicationManagerReady(cogButton, martyButton)).toBe(false);
        window.applicationManager = {
            getTheCurrentlySelectedDeviceOrFirstOfItsKind: vi.fn(type => type === 'Cog' ? raft : undefined)
        };
        vi.advanceTimersByTime(100);

        expect(setupCogSpy).toHaveBeenCalledWith(cogButton, raft);
        expect(raft.__verifiedUnsubscribeCount).toBe(1);
        setupCogSpy.mockRestore();
    });

    it('disconnects and clears a stale Cog when the connection issue countdown expires', () => {
        const button = createConnectionButton();
        const raft = createCogRaft();
        window.applicationManager.disconnectGeneric = vi.fn((disconnectedRaft, onDisconnected) => {
            onDisconnected();
        });

        UI.setupCogConnectionButton(button, raft);
        raft.__connectionIssueDetectedCallback();

        expect(button.querySelector('.connIssueOverlay').textContent).toBe('A11Y_CONNECTION_LOST 60');
        expect(button.style.pointerEvents).toBe('none');

        vi.advanceTimersByTime(59000);
        expect(window.applicationManager.disconnectGeneric).not.toHaveBeenCalled();
        expect(button.querySelector('.connIssueOverlay').textContent).toBe('A11Y_CONNECTION_LOST 1');

        vi.advanceTimersByTime(1000);

        expect(window.applicationManager.disconnectGeneric).toHaveBeenCalledWith(raft, expect.any(Function), true);
        expect(window.cogManager.removeCog).toHaveBeenCalledWith(raft);
        expect(button.querySelector('.connIssueOverlay')).toBeNull();
        expect(button.style.pointerEvents).toBe('auto');
        expect(button.classList.contains('connectButtonConnected')).toBe(false);
        expect(raft.__connectionIssueDetectedUnsubscribed).toBe(true);
        expect(raft.__connectionIssueResolvedUnsubscribed).toBe(true);
    });

    it('cancels the Cog countdown when the connection issue resolves', () => {
        const button = createConnectionButton();
        const raft = createCogRaft();

        UI.setupCogConnectionButton(button, raft);
        raft.__connectionIssueDetectedCallback();
        vi.advanceTimersByTime(30000);
        raft.__connectionIssueResolvedCallback();
        vi.advanceTimersByTime(31000);

        expect(window.applicationManager.disconnectGeneric).not.toHaveBeenCalled();
        expect(button.querySelector('.connIssueOverlay')).toBeNull();
        expect(button.style.pointerEvents).toBe('auto');

        raft.__disconnectCallback();
    });

    it('finishes Cog cleanup after an embedded document replaces its global manager', () => {
        const button = createConnectionButton();
        const raft = createCogRaft();
        const originalCogManager = window.cogManager;

        UI.setupCogConnectionButton(button, raft);
        window.cogManager = undefined;

        expect(() => raft.__disconnectCallback()).not.toThrow();
        expect(originalCogManager.removeCog).toHaveBeenCalledWith(raft);
        expect(raft.__disconnectedUnsubscribed).toBe(true);
        expect(raft.__connectionIssueDetectedUnsubscribed).toBe(true);
        expect(raft.__connectionIssueResolvedUnsubscribed).toBe(true);
        expect(button.classList.contains('connectButtonConnected')).toBe(false);
    });

    it('releases Cog observers when the embedded page is hidden', () => {
        const button = createConnectionButton();
        const raft = createCogRaft();

        UI.setupCogConnectionButton(button, raft);
        const pageHideHandler = window.addEventListener.mock.calls.find(
            ([eventName]) => eventName === 'pagehide'
        )[1];
        pageHideHandler();

        expect(window.cogManager.removeCog).toHaveBeenCalledWith(raft);
        expect(raft.__disconnectedUnsubscribed).toBe(true);
        expect(raft.__connectionIssueDetectedUnsubscribed).toBe(true);
        expect(raft.__connectionIssueResolvedUnsubscribed).toBe(true);
        expect(window.removeEventListener).toHaveBeenCalledWith('pagehide', pageHideHandler);
    });

    it('uses a friendly message when the micro:bit chooser is cancelled', () => {
        const message = UI.getMicroBitConnectionErrorMessage(
            new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError')
        );

        expect(message).toBe('No micro:bit was selected. Click Connect again when you are ready.');
    });

    it.each([
        [true, false],
        [false, false],
        [true, true]
    ])('opens a choice on explicit extension addition (USB %s, host %s)', (usbSupported, hostManaged) => {
        microBitUpdaterMocks.isSupported.mockReturnValue(usbSupported);
        const button = createConnectionButton();
        button.setAttribute('id', 'microBitConnectionButton');
        const requestBluetooth = vi.fn();
        window.microBitManager.createAndConnectMicroBit = requestBluetooth;
        const hostConnect = vi.fn();
        if (hostManaged) {
            window.applicationManager.connectGenericMicroBit = hostConnect;
        }
        UI.createExtensionsLibrary();
        const openSpy = vi.spyOn(UI, 'openMicroBitConnectionDialog');

        gn('microBitExtensionCard').onclick();

        const dialog = gn('microBitConnectionDialog');
        expect(ScratchJr.isMicroBitExtensionEnabled).toBe(true);
        expect(gn('extensionsLibrary').className).toBe('extensionsLibrary fade');
        expect(dialog.getAttribute('data-activity')).toBe('choice');
        expect(dialog.className).toBe('microBitConnectionDialog fade in');
        expect(dialog.microBitControls.connectButton.style.display).toBe('');
        expect(dialog.microBitControls.updateButton.style.display).toBe(
            usbSupported && !hostManaged ? '' : 'none'
        );
        expect(button.focus.mock.invocationCallOrder[0]).toBeLessThan(openSpy.mock.invocationCallOrder[0]);
        expect(requestBluetooth).not.toHaveBeenCalled();
        expect(hostConnect).not.toHaveBeenCalled();
        expect(microBitUpdaterMocks.selectAndUpdate).not.toHaveBeenCalled();
        expect(openDialog).toHaveBeenCalledWith(dialog);

        dialog.microBitControls.backButton.onclick();
        expect(closeDialog).toHaveBeenCalledWith(dialog, {restoreFocus: true});
        expect(dialog.className).toBe('microBitConnectionDialog fade');
        expect(requestBluetooth).not.toHaveBeenCalled();
        expect(hostConnect).not.toHaveBeenCalled();
        openSpy.mockRestore();
    });

    it('starts the host connection only after Connect in the automatic choice', () => {
        const button = createConnectionButton();
        button.setAttribute('id', 'microBitConnectionButton');
        const hostConnect = vi.fn();
        window.applicationManager.connectGenericMicroBit = hostConnect;
        UI.createExtensionsLibrary();
        gn('microBitExtensionCard').onclick();

        gn('microBitConnectionDialog').microBitControls.connectButton.onclick();

        expect(hostConnect).toHaveBeenCalledOnce();
        expect(gn('microBitConnectionDialog').className).toBe('microBitConnectionDialog fade');
    });

    it('installs before Bluetooth and connects from the successful installation dialog', async () => {
        microBitUpdaterMocks.isSupported.mockReturnValue(true);
        microBitUpdaterMocks.selectAndUpdate.mockResolvedValue(undefined);
        const button = createConnectionButton();
        button.setAttribute('id', 'microBitConnectionButton');
        const microBit = createMicroBit();
        window.microBitManager.createAndConnectMicroBit = vi.fn().mockResolvedValue(microBit);
        UI.createExtensionsLibrary();
        gn('microBitExtensionCard').onclick();
        const dialog = gn('microBitConnectionDialog');

        dialog.microBitControls.updateButton.onclick();
        expect(dialog.getAttribute('data-activity')).toBe('ready');
        expect(microBitUpdaterMocks.selectAndUpdate).not.toHaveBeenCalled();
        dialog.microBitControls.updateButton.onclick();
        await Promise.resolve();

        expect(dialog.getAttribute('data-activity')).toBe('success');
        expect(dialog.microBitControls.connectButton.style.display).toBe('');
        expect(window.microBitManager.createAndConnectMicroBit).not.toHaveBeenCalled();
        dialog.microBitControls.connectButton.onclick();
        await Promise.resolve();

        expect(window.microBitManager.createAndConnectMicroBit).toHaveBeenCalledOnce();
        expect(window.microBitManager.addMicroBit).toHaveBeenCalledWith(microBit);
        expect(button.classList.contains('connectButtonConnected')).toBe(true);
    });

    it('keeps retry and manual installation available after failure without searching for Bluetooth', async () => {
        microBitUpdaterMocks.isSupported.mockReturnValue(true);
        microBitUpdaterMocks.selectAndUpdate.mockRejectedValue({code: 'usb-access', message: 'Unable to claim interface'});
        const button = createConnectionButton();
        button.setAttribute('id', 'microBitConnectionButton');
        window.microBitManager.createAndConnectMicroBit = vi.fn();
        UI.openMicroBitConnectionDialog(button);
        const dialog = gn('microBitConnectionDialog');
        dialog.microBitControls.updateButton.onclick();
        dialog.microBitControls.updateButton.onclick();
        await Promise.resolve();

        expect(dialog.getAttribute('data-activity')).toBe('error');
        expect(dialog.microBitControls.connectButton.style.display).toBe('none');
        expect(dialog.microBitControls.manualDownload.style.display).toBe('block');
        expect(dialog.microBitControls.updateButton.textContent).toBe('Try again');
        expect(window.microBitManager.createAndConnectMicroBit).not.toHaveBeenCalled();

        microBitUpdaterMocks.selectAndUpdate.mockResolvedValue(undefined);
        dialog.microBitControls.updateButton.onclick();
        await Promise.resolve();
        expect(dialog.getAttribute('data-activity')).toBe('success');
        expect(window.microBitManager.createAndConnectMicroBit).not.toHaveBeenCalled();
    });

    it('opens the software-or-connect dialog for the direct web path when WebUSB is available', () => {
        const button = createConnectionButton();
        const openDialogSpy = vi.spyOn(UI, 'openMicroBitConnectionDialog').mockImplementation(() => {});
        microBitUpdaterMocks.isSupported.mockReturnValue(true);

        UI.connectMicroBit(button);

        expect(openDialogSpy).toHaveBeenCalledWith(button);
        openDialogSpy.mockRestore();
    });

    it('keeps the host-managed micro:bit connection path unchanged', () => {
        const button = createConnectionButton();
        const microBit = createMicroBit();
        const connectGenericMicroBit = vi.fn(callback => callback(microBit));
        const openDialogSpy = vi.spyOn(UI, 'openMicroBitConnectionDialog').mockImplementation(() => {});
        window.applicationManager.connectGenericMicroBit = connectGenericMicroBit;
        microBitUpdaterMocks.isSupported.mockReturnValue(true);

        UI.connectMicroBit(button);

        expect(connectGenericMicroBit).toHaveBeenCalledOnce();
        expect(openDialogSpy).not.toHaveBeenCalled();
        expect(microBit.__mbjrHostManaged).toBe(true);
        openDialogSpy.mockRestore();
    });

    it('shows installation success after the WebUSB updater completes', async () => {
        const dialog = createMicroBitUpdateDialog();
        const renderSpy = vi.spyOn(UI, 'renderMicroBitConnectionDialog').mockImplementation(() => {});
        microBitUpdaterMocks.selectAndUpdate.mockImplementation(async progress => progress(0.755));

        await UI.startMicroBitUpdate(dialog);

        expect(renderSpy).toHaveBeenNthCalledWith(1, dialog, 'updating');
        expect(dialog.microBitControls.progress.attributes.value).toBe('75.5');
        expect(dialog.microBitControls.progressLabel.textContent).toBe('Installing 75%');
        expect(renderSpy).toHaveBeenNthCalledWith(2, dialog, 'success');
        renderSpy.mockRestore();
    });

    it('offers the bundled HEX file as a manual installation fallback', () => {
        const dialog = UI.createMicroBitConnectionDialog();

        expect(dialog.microBitControls.hexDownload.getAttribute('href')).toBe('/assets/scratch-microbit.hex');
        expect(dialog.microBitControls.hexDownload.getAttribute('download')).toBe('scratch-microbit.hex');

        UI.renderMicroBitConnectionDialog(dialog, 'ready');
        expect(dialog.microBitControls.manualDownload.style.display).toBe('block');
    });

    it('shows MakeCode recovery steps when another context may own WebUSB', async () => {
        const dialog = createMicroBitUpdateDialog();
        const renderSpy = vi.spyOn(UI, 'renderMicroBitConnectionDialog').mockImplementation(() => {});
        microBitUpdaterMocks.selectAndUpdate.mockRejectedValue({
            name: 'MicroBitUpdateError',
            code: 'usb-access',
            message: 'Unable to claim interface.'
        });

        await UI.startMicroBitUpdate(dialog);

        expect(renderSpy).toHaveBeenNthCalledWith(2, dialog, 'error', expect.objectContaining({
            message: 'Blocks Jr could not access your micro:bit. MakeCode or another browser tab may still be using it.',
            details: '',
            showManualDownload: true,
            showUsbTroubleshooting: true
        }));
        renderSpy.mockRestore();
    });

    it('shows a board flash failure without suggesting MakeCode owns the device', async () => {
        const dialog = createMicroBitUpdateDialog();
        const renderSpy = vi.spyOn(UI, 'renderMicroBitConnectionDialog').mockImplementation(() => {});
        microBitUpdaterMocks.selectAndUpdate.mockRejectedValue({
            name: 'MicroBitUpdateError',
            code: 'flash-failed',
            message: 'Flash error'
        });

        await UI.startMicroBitUpdate(dialog);

        expect(renderSpy).toHaveBeenLastCalledWith(dialog, 'error', expect.objectContaining({
            details: 'Flash error',
            showUsbTroubleshooting: false,
            showManualDownload: true
        }));
        renderSpy.mockRestore();
    });

    it('keeps keyboard focus on a visible installer control as its state changes', () => {
        const dialog = createCompleteMicroBitUpdateDialog();

        UI.renderMicroBitConnectionDialog(dialog, 'updating');
        expect(dialog.microBitControls.progress.focus).toHaveBeenCalledOnce();

        UI.renderMicroBitConnectionDialog(dialog, 'success');
        expect(dialog.microBitControls.connectButton.focus).toHaveBeenCalledOnce();

        UI.renderMicroBitConnectionDialog(dialog, 'error');
        expect(dialog.microBitControls.updateButton.focus).toHaveBeenCalledOnce();
    });

    it('uses the micro:bit five-character friendly name when it is advertised', () => {
        const microBit = {
            getFriendlyName: () => 'BBC micro:bit [vopet]'
        };

        expect(UI.getMicroBitFriendlyName(microBit)).toBe('BBC micro:bit [vopet]');
        expect(UI.getMicroBitDisplayName(microBit)).toBe('vopet');
        expect(UI.getMicroBitDisplayName({getFriendlyName: () => 'micro:bit'})).toBe('micro:bit');
    });

    it('registers micro:bit blocks and restores the button after direct disconnect', () => {
        const button = createConnectionButton();
        const oldOnClick = vi.fn();
        button.onclick = oldOnClick;
        const microBit = createMicroBit();

        UI.setupMicroBitConnectionButton(button, microBit);

        expect(window.microBitManager.addMicroBit).toHaveBeenCalledWith(microBit);
        expect(window.microBitManager.wireMicroBitWithBlocks).toHaveBeenCalledWith('microbit-1');
        expect(button.classList.contains('connectButtonConnected')).toBe(true);
        expect(button.querySelector('.iconButtonContainer').textContent).toBe('Disconnect');
        expect(button.querySelector('.raftNameConnectButton').textContent).toBe('micro:bit One');
        expect(button.attributes.title).toBe('Disconnect micro:bit One');

        button.onclick();
        vi.advanceTimersByTime(1000);

        expect(microBit.disconnect).toHaveBeenCalled();
        expect(window.microBitManager.removeMicroBit).toHaveBeenCalledWith(microBit);
        expect(button.onclick).toBe(oldOnClick);
        expect(button.classList.contains('connectButtonConnected')).toBe(false);
        expect(button.querySelector('.iconButtonContainer').classList.contains('notConnectedButtonContainer')).toBe(true);
        expect(button.querySelector('.iconButtonContainer').textContent).toBe('');
        expect(microBit.__disconnectUnsubscribed).toBe(true);
    });

    it('switches from Marty mode to Sprite mode when micro:bit connects without Marty', () => {
        const button = createConnectionButton();
        const microBit = createMicroBit();
        ScratchJr.isMartyModeEnabled = true;

        UI.setupMicroBitConnectionButton(button, microBit);

        expect(ScratchJr.isMartyModeEnabled).toBe(false);
    });

    it('preserves Marty mode when micro:bit connects alongside Marty', () => {
        const button = createConnectionButton();
        const microBit = createMicroBit();
        const marty = createMartyRaft();
        window.martyManager.getActiveMarty.mockReturnValue(marty);
        ScratchJr.isMartyModeEnabled = true;

        UI.setupMicroBitConnectionButton(button, microBit);

        expect(ScratchJr.isMartyModeEnabled).toBe(true);
    });

    it('switches to Sprite mode when Marty disconnect leaves micro:bit connected', () => {
        const button = createConnectionButton();
        const raft = createMartyRaft();
        const microBit = createMicroBit();
        window.microBitManager.getActiveMicroBit.mockReturnValue(microBit);

        UI.setupMartyConnectionButton(button, raft);
        expect(ScratchJr.isMartyModeEnabled).toBe(true);

        button.onclick();

        expect(ScratchJr.isMartyModeEnabled).toBe(false);
    });
});

function createMartyRaft() {
    return {
        id: 'marty-1',
        getFriendlyName: () => 'Marty One',
        getBatteryStrength: () => 70,
        getRSSI: () => -45,
        publishedDataAnalyser: {
            connectedSensors: undefined
        }
    };
}

function createCogRaft() {
    return {
        id: 'cog-1',
        isVerified: false,
        hasVerifiedConnection() {
            return this.isVerified;
        },
        getFriendlyName: () => 'Cog One',
        getBatteryStrength: () => 70,
        getRSSI: () => -45
    };
}

function createConnectionButton() {
    const button = new FakeElement();
    button.children['.iconButtonContainer'] = new FakeElement(['iconButtonContainer', 'notConnectedButtonContainer']);
    button.children['.batteryIndicatorContainer'] = new FakeElement(['batteryIndicatorContainer']);
    button.children['.signalIndicatorContainer'] = new FakeElement(['signalIndicatorContainer']);
    button.children['.raftNameConnectButton'] = new FakeElement(['raftNameConnectButton']);
    return button;
}

function createMicroBit() {
    const microBit = {
        id: 'microbit-1',
        getFriendlyName: () => 'micro:bit One',
        disconnect: vi.fn(() => {
            if (microBit.__disconnectCallback) {
                microBit.__disconnectCallback(microBit);
            }
        }),
        addDisconnectListener: vi.fn(callback => {
            microBit.__disconnectCallback = callback;
            return () => {
                microBit.__disconnectUnsubscribed = true;
            };
        })
    };
    return microBit;
}

function createMicroBitUpdateDialog() {
    return {
        microBitControls: {
            progress: new FakeElement(),
            progressLabel: new FakeElement()
        }
    };
}

function createCompleteMicroBitUpdateDialog() {
    const dialog = new FakeElement();
    dialog.microBitControls = {
        closeButton: new FakeElement(),
        title: new FakeElement(),
        message: new FakeElement(),
        progressArea: new FakeElement(),
        progress: new FakeElement(),
        progressLabel: new FakeElement(),
        errorDetails: new FakeElement(),
        usbTroubleshooting: new FakeElement(),
        firmwareHelp: new FakeElement(),
        manualDownload: new FakeElement(),
        hexDownload: new FakeElement(),
        backButton: new FakeElement(),
        updateButton: new FakeElement(),
        connectButton: new FakeElement()
    };
    return dialog;
}

class FakeElement {
    constructor(classes = []) {
        this.classList = new FakeClassList(classes);
        this.children = {};
        this.childNodes = [];
        this.style = {};
        this.attributes = {};
        this.textContent = '';
        this.innerHTML = '';
        this.onclick = null;
        this.focus = vi.fn();
    }

    querySelector(selector) {
        if (this.children[selector]) {
            return this.children[selector];
        }
        if (selector.startsWith('.')) {
            const className = selector.slice(1);
            return this.childNodes.find(child => child.classList.contains(className)) || null;
        }
        return null;
    }

    appendChild(child) {
        if (!this.childNodes.includes(child)) {
            this.childNodes.push(child);
        }
        child.parentNode = this;
        return child;
    }

    removeChild(child) {
        this.childNodes = this.childNodes.filter(item => item !== child);
        child.parentNode = null;
        return child;
    }

    setAttribute(name, value) {
        this.attributes[name] = value;
        if (name === 'id') {
            elementsById.set(value, this);
        }
    }

    removeAttribute(name) {
        delete this.attributes[name];
    }

    getAttribute(name) {
        return this.attributes[name];
    }
}

class FakeClassList {
    constructor(classes = []) {
        this.classes = new Set(classes);
    }

    add(...classes) {
        classes.forEach(className => this.classes.add(className));
    }

    remove(...classes) {
        classes.forEach(className => this.classes.delete(className));
    }

    toggle(className, enabled) {
        if (enabled) {
            this.add(className);
        } else {
            this.remove(className);
        }
    }

    contains(className) {
        return this.classes.has(className);
    }
}
