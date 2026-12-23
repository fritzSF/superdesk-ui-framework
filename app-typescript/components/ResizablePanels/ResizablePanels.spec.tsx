import {afterEach, beforeEach, describe, it} from 'mocha';
import * as assert from 'assert';
import {mount, ReactWrapper} from 'enzyme';
import * as React from 'react';
import {IResizablePanelsSizes, ResizablePanels} from './ResizablePanels';
import {resolveLimits, toPercent} from './resolve-limits';

type IProps = ResizablePanels['props'];

describe('ResizablePanels limits', () => {
    it('converts pixels to percent of the available space', () => {
        assert.strictEqual(toPercent({px: 250}, 1000), 25);
        assert.strictEqual(toPercent({px: 2000}, 1000), 100);
        assert.strictEqual(toPercent(30, 1000), 30);
        assert.strictEqual(toPercent({px: 250}, 0), undefined);
    });

    it('combines the limits of both panes', () => {
        assert.deepStrictEqual(resolveLimits({min: {px: 200}}, {min: {px: 300}, default: 44}, 1000), {
            min: 20,
            max: 70,
            default: 56,
        });
        assert.deepStrictEqual(resolveLimits(undefined, {min: 20, max: 60}, 1000), {min: 40, max: 80, default: 50});
    });

    it('keeps the primary minimum when both do not fit', () => {
        assert.deepStrictEqual(resolveLimits({min: {px: 600}}, {min: {px: 700}}, 1000), {
            min: 60,
            max: 60,
            default: 60,
        });
    });
});

describe('ResizablePanels', () => {
    // 1000px for the panes
    const groupSize = 1003;
    const separatorSize = 3;
    const originalOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!;

    // Node's own can not be used with event listeners of jsdom
    const originalAbortController = global.AbortController;

    let wrapper: ReactWrapper<IProps> | null = null;
    let host: HTMLDivElement;
    let mounted: number;
    let unmounted: number;

    class Pane extends React.Component<{id: string}> {
        componentDidMount() {
            mounted++;
        }

        componentWillUnmount() {
            unmounted++;
        }

        render() {
            return <textarea id={this.props.id} />;
        }
    }

    const panes: IProps['children'] = [<Pane key="a" id="a" />, <Pane key="b" id="b" />];

    function render(props: Partial<IProps>): ResizablePanels {
        wrapper = mount<IProps>(
            <ResizablePanels direction="horizontal" {...props}>
                {props.children ?? panes}
            </ResizablePanels>,
            {attachTo: host},
        );

        return wrapper.instance() as ResizablePanels;
    }

    function primaryPx(panels: ResizablePanels) {
        return panels.getSizes().primary.px;
    }

    function getHandle() {
        return host.querySelector<HTMLElement>('[role="separator"]')!;
    }

    function pressKey(key: string) {
        getHandle().dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true, cancelable: true}));
    }

    beforeEach(() => {
        mounted = 0;
        unmounted = 0;
        host = document.createElement('div');
        document.body.appendChild(host);
        global.AbortController = window.AbortController;

        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
            configurable: true,
            get(this: HTMLElement) {
                return this.getAttribute('role') === 'separator' ? separatorSize : groupSize;
            },
        });
    });

    afterEach(() => {
        wrapper?.detach();
        wrapper = null;
        host.remove();
        global.AbortController = originalAbortController;
        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', originalOffsetWidth);
    });

    it('starts at the default size, without reporting it', () => {
        const calls: Array<IResizablePanelsSizes> = [];
        const panels = render({primarySize: {default: {px: 300}}, onResize: (sizes) => calls.push(sizes)});

        assert.deepStrictEqual(panels.getSizes(), {
            primary: {px: 300, percent: 30},
            secondary: {px: 700, percent: 70},
        });
        assert.strictEqual(calls.length, 0);
    });

    it('starts at the initial size, and still resets to the default', () => {
        const calls: Array<IResizablePanelsSizes> = [];

        for (const initialSize of [30, {px: 300}]) {
            const panels = render({initialSize, primarySize: {default: 56}, onResize: (sizes) => calls.push(sizes)});

            assert.strictEqual(primaryPx(panels), 300);
            assert.strictEqual(calls.length, 0);

            panels.reset();
            assert.strictEqual(primaryPx(panels), 560);

            calls.length = 0;
            wrapper!.unmount();
        }
    });

    it('keeps the initial size within the limits, and applies it after reopening', () => {
        const panels = render({initialSize: {px: 100}, primarySize: {min: {px: 200}}, collapsed: 'primary'});

        assert.strictEqual(primaryPx(panels), 0);

        wrapper!.setProps({collapsed: undefined});
        assert.strictEqual(primaryPx(panels), 200);
    });

    it('accepts a size as soon as the parent mounts, without animating', () => {
        const panels = React.createRef<ResizablePanels>();

        class Parent extends React.Component {
            componentDidMount() {
                panels.current!.setPrimarySize({px: 300});
            }

            render() {
                return (
                    <ResizablePanels ref={panels} direction="horizontal">
                        {panes}
                    </ResizablePanels>
                );
            }
        }

        const parent = mount(<Parent />, {attachTo: host});

        assert.strictEqual(primaryPx(panels.current!), 300);
        assert.strictEqual(panels.current!.state.animating, false);
        parent.detach();
    });

    it('keeps sizes set by code within the limits, and reports them', () => {
        const events: Array<string> = [];
        const panels = render({
            primarySize: {min: {px: 200}},
            secondarySize: {min: {px: 300}},
            onResize: ({primary}) => events.push(`resize ${primary.px}`),
            onResizeEnd: ({primary}) => events.push(`end ${primary.px}`),
        });

        panels.setPrimarySize({px: 400});
        assert.strictEqual(primaryPx(panels), 400);

        panels.setPrimarySize(90);
        assert.strictEqual(primaryPx(panels), 700);

        panels.setPrimarySize({px: 10});
        assert.strictEqual(primaryPx(panels), 200);

        assert.deepStrictEqual(events, ['resize 400', 'end 400', 'resize 700', 'end 700', 'resize 200', 'end 200']);
    });

    it('makes room when a minimum grows, and gives it back', () => {
        const panels = render({secondarySize: {min: {px: 300}, default: 44}});

        assert.strictEqual(primaryPx(panels), 560);

        wrapper!.setProps({secondarySize: {min: {px: 630}, default: 44}});
        assert.strictEqual(primaryPx(panels), 370);

        wrapper!.setProps({secondarySize: {min: {px: 300}, default: 44}});
        assert.strictEqual(primaryPx(panels), 560);
    });

    it('collapses either pane and reopens it at its size, without remounting', () => {
        const panels = render({primarySize: {min: {px: 200}, max: 80}, secondarySize: {min: {px: 300}}});
        const editor = host.querySelector<HTMLTextAreaElement>('#b')!;

        editor.value = 'unsaved';
        panels.setPrimarySize({px: 400});

        wrapper!.setProps({collapsed: 'primary'});
        assert.deepStrictEqual(panels.getSizes(), {
            primary: {px: 0, percent: 0},
            secondary: {px: groupSize, percent: 100},
        });

        wrapper!.setProps({collapsed: 'secondary'});
        assert.strictEqual(primaryPx(panels), groupSize);

        wrapper!.setProps({collapsed: undefined});
        assert.strictEqual(primaryPx(panels), 400);

        assert.strictEqual(host.querySelector('#b'), editor);
        assert.strictEqual(editor.value, 'unsaved');
        assert.deepStrictEqual([mounted, unmounted], [2, 0]);
    });

    it('applies a size set while collapsed once the pane reopens', () => {
        const panels = render({collapsed: 'primary'});

        panels.setPrimarySize(25);
        assert.strictEqual(primaryPx(panels), 0);

        wrapper!.setProps({collapsed: undefined});
        assert.strictEqual(primaryPx(panels), 250);
    });

    it('keeps the other pane mounted when a child becomes empty', () => {
        const panels = render({});

        wrapper!.setProps({children: [panes[0], null]});
        assert.strictEqual(primaryPx(panels), groupSize);
        assert.deepStrictEqual([mounted, unmounted], [2, 1]);

        wrapper!.setProps({children: panes});
        assert.strictEqual(primaryPx(panels), 500);
        assert.deepStrictEqual([mounted, unmounted], [3, 1]);
    });

    it('remembers a size set with the keyboard, and reports its end on key up', () => {
        const ends: Array<number> = [];
        const panels = render({onResizeEnd: ({primary}) => ends.push(primary.px)});

        pressKey('ArrowRight');
        pressKey('ArrowRight');
        assert.strictEqual(primaryPx(panels), 700);
        assert.deepStrictEqual(ends, []);

        getHandle().dispatchEvent(new KeyboardEvent('keyup', {key: 'ArrowRight', bubbles: true}));
        assert.deepStrictEqual(ends, [700]);

        wrapper!.setProps({collapsed: 'secondary'});
        wrapper!.setProps({collapsed: undefined});
        assert.strictEqual(primaryPx(panels), 700);
    });

    it('can not be collapsed with the keyboard', () => {
        const panels = render({primarySize: {min: {px: 200}}});

        pressKey('Home');
        pressKey('Enter');
        assert.strictEqual(primaryPx(panels), 200);
    });

    it('restores the default on double click, and reports the reset', () => {
        let resets = 0;
        const panels = render({primarySize: {default: 56}, onReset: () => resets++});

        panels.setPrimarySize(20);
        wrapper!.find('.sd-resizable-panels__separator').simulate('doubleclick');

        assert.strictEqual(primaryPx(panels), 560);
        assert.strictEqual(resets, 1);
    });

    it('can be resized again from onReset', () => {
        const panels = render({onReset: () => panels.setPrimarySize({px: 300})});

        wrapper!.find('.sd-resizable-panels__separator').simulate('doubleclick');
        assert.strictEqual(primaryPx(panels), 300);
    });
});
