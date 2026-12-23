import * as React from 'react';
import classNames from 'classnames';
import {ImperativePanelGroupHandle, Panel, PanelGroup, PanelResizeHandle} from 'react-resizable-panels';
import {clamp, ILimits, IPanelSize, ISize, resolveLimits, toPercent} from './resolve-limits';

export type {IPanelSize, ISize} from './resolve-limits';

type IPane = 'primary' | 'secondary';

export interface IResizablePanelsSizes {
    primary: {px: number; percent: number};
    secondary: {px: number; percent: number};
}

export interface IResizablePanelsHandle {
    /**
     * While a change is animating, these are the sizes it ends at.
     */
    getSizes(): IResizablePanelsSizes;

    /**
     * Kept within the limits. While a pane is collapsed, the size applies once it reopens.
     */
    setPrimarySize(size: ISize): void;

    /**
     * Goes back to the default size. Does not call `onReset`.
     */
    reset(): void;
}

interface IProps {
    /**
     * component will set primary dimension(width when horizontal, height when vertical) to 100%
     * parent component has to support this
     */
    direction: 'horizontal' | 'vertical';

    /**
     * Sizes are in percent, or in pixels when given as `{px: number}`.
     * If both minimums do not fit, the primary pane keeps its own.
     */
    primarySize?: IPanelSize;
    secondarySize?: IPanelSize;

    /**
     * Size of the primary pane to start from, e.g. one remembered from `onResizeEnd`.
     * Only read when mounting. Resetting still goes to the default size.
     */
    initialSize?: ISize;

    /**
     * Hides one pane without unmounting it. Users can not collapse a pane themselves.
     */
    collapsed?: IPane;

    /**
     * Called on every size change after the first layout, including when the container is resized.
     */
    onResize?(sizes: IResizablePanelsSizes): void;

    /**
     * Called once a change has settled: after a drag, a key press, or an animation.
     * Not called when only the container was resized.
     */
    onResizeEnd?(sizes: IResizablePanelsSizes): void;

    /**
     * Called after a double click on the separator restored the default size.
     */
    onReset?(): void;

    /**
     * Only 2 items are supported to keep API surface minimal so it's easy to switch to another library if needed.
     * An empty child(`null` or `false`) is treated as a collapsed pane.
     */
    children: [React.ReactNode, React.ReactNode];
}

interface IState {
    groupSize: number; // pixels; 0 until measured
    separatorSize: number; // pixels
    collapsed: IPane | null;
    layoutKey: string; // changes when props that affect the layout change
    animating: boolean;
    dragging: boolean;
}

// has to match the `::after` inset of `.sd-resizable-panels__separator`
const HIT_AREA_MARGINS = {coarse: 15, fine: 4};

// covers the frame between scheduling the end of a transition and the transition starting
const TRANSITION_END_BUFFER_MS = 50;

function isEmpty(child: React.ReactNode): boolean {
    return child == null || child === false;
}

function getCollapsedPane({collapsed, children}: IProps): IPane | null {
    if (isEmpty(children[1])) {
        return 'secondary';
    } else if (isEmpty(children[0])) {
        return 'primary';
    } else {
        return collapsed ?? null;
    }
}

function getTransitionMs(element: Element): number {
    const seconds = getComputedStyle(element)
        .transitionDuration.split(',')
        .map((duration) => parseFloat(duration) || 0);

    return Math.max(...seconds) * 1000;
}

/**
 Features:
 * No absolute positioning is used
 * Component height is fully dynamic and adjusts according to children inside panes
 * Library supports an arbitrary number of panes. We are not using it to keep API minimal.
 * Library only works with percent units. Pixel sizes are converted here, using the measured size of the container.
 * Both panes always stay mounted, so hiding one can not lose the state of the other.
 */
export class ResizablePanels extends React.PureComponent<IProps, IState> implements IResizablePanelsHandle {
    static getDerivedStateFromProps(props: IProps, state: IState): Partial<IState> | null {
        const collapsed = getCollapsedPane(props);
        const layoutKey = JSON.stringify([props.direction, collapsed, props.primarySize, props.secondarySize]);

        if (layoutKey === state.layoutKey) {
            return null;
        }

        // set together with the new limits, so the transition is already on when sizes change
        return {collapsed, layoutKey, animating: state.layoutKey !== ''};
    }

    private group: ImperativePanelGroupHandle | null = null;
    private separator: HTMLDivElement | null = null;
    private resizeObserver: ResizeObserver | null = null;
    private settleTimeout: number | undefined;

    /**
     * Size chosen by the user or by code. Null follows the default.
     * Limits are applied on top, so a pane gets its size back when they are lifted.
     */
    private chosenSize: ISize | null;

    private lastSizes: IResizablePanelsSizes | null = null;
    private resizeEndPending = false;

    /**
     * The library reports layout changes without saying who made them.
     * Anything reported while this is false comes from the user.
     */
    private applyingLayout = true;

    constructor(props: IProps) {
        super(props);

        this.chosenSize = props.initialSize ?? null;

        this.state = {
            groupSize: 0,
            separatorSize: 0,
            collapsed: null,
            layoutKey: '',
            animating: false,
            dragging: false,
        };

        this.getSizes = this.getSizes.bind(this);
        this.setPrimarySize = this.setPrimarySize.bind(this);
        this.reset = this.reset.bind(this);
        this.measure = this.measure.bind(this);
        this.settle = this.settle.bind(this);
        this.finishResize = this.finishResize.bind(this);
        this.finishUserResize = this.finishUserResize.bind(this);
        this.handleLayout = this.handleLayout.bind(this);
        this.handleDragging = this.handleDragging.bind(this);
        this.handleDoubleClick = this.handleDoubleClick.bind(this);
    }

    componentDidMount() {
        this.measure();

        const groupElement = this.getGroupElement();

        if (groupElement != null && typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(this.measure);
            this.resizeObserver.observe(groupElement);
        }

        // the library computes its first layout in the update that follows mounting
        this.forceUpdate();
    }

    getSnapshotBeforeUpdate() {
        // changed limits make the library adjust the layout before `componentDidUpdate`
        this.applyingLayout = true;

        return null;
    }

    componentDidUpdate(_prevProps: IProps, prevState: IState) {
        const layoutKeyChanged = prevState.layoutKey !== this.state.layoutKey;
        const spaceChanged =
            prevState.groupSize !== this.state.groupSize || prevState.separatorSize !== this.state.separatorSize;

        if (layoutKeyChanged) {
            this.measure();
        }

        if (layoutKeyChanged || spaceChanged || this.lastSizes == null) {
            this.applyLayout();
        }

        this.applyingLayout = false;

        if (layoutKeyChanged || spaceChanged || this.lastSizes == null) {
            this.notify(layoutKeyChanged);
        }

        if (layoutKeyChanged) {
            this.settle();
        }
    }

    componentWillUnmount() {
        this.resizeObserver?.disconnect();
        window.clearTimeout(this.settleTimeout);
    }

    getSizes(): IResizablePanelsSizes {
        const {groupSize, separatorSize, collapsed} = this.state;
        const available = collapsed == null ? groupSize - separatorSize : groupSize;
        const primary = this.group?.getLayout()[0] ?? this.getTargetSize();
        const primaryPx = Math.round((available * primary) / 100);

        return {
            primary: {percent: primary, px: primaryPx},
            secondary: {percent: 100 - primary, px: available - primaryPx},
        };
    }

    setPrimarySize(size: ISize) {
        // percent, so the panes keep their proportions when the container is resized;
        // pixels can not be converted before the container is measured
        this.chooseSize(toPercent(size, this.getAvailableSpace()) ?? size);
    }

    reset() {
        this.chooseSize(null);
    }

    private getGroupElement(): HTMLElement | null {
        return this.separator?.closest<HTMLElement>('[data-panel-group]') ?? null;
    }

    private getAvailableSpace(): number {
        return Math.max(0, this.state.groupSize - this.state.separatorSize);
    }

    private getLimits(): ILimits {
        return resolveLimits(this.props.primarySize, this.props.secondarySize, this.getAvailableSpace());
    }

    private getTargetSize(): number {
        const {collapsed} = this.state;

        if (collapsed != null) {
            return collapsed === 'primary' ? 0 : 100;
        }

        const limits = this.getLimits();
        const chosenSize = toPercent(this.chosenSize ?? undefined, this.getAvailableSpace());

        return clamp(chosenSize ?? limits.default, limits.min, limits.max);
    }

    private measure() {
        const groupElement = this.getGroupElement();
        const handleElement = this.separator?.parentElement;

        if (groupElement == null || handleElement == null) {
            return;
        }

        const horizontal = this.props.direction === 'horizontal';
        const groupSize = horizontal ? groupElement.offsetWidth : groupElement.offsetHeight;
        const separatorSize = horizontal ? handleElement.offsetWidth : handleElement.offsetHeight;

        // the container is hidden; keep the last known sizes until it is shown again
        if (groupSize < 1) {
            return;
        }

        this.setState((state) => ({
            groupSize,
            // not rendered while a pane is collapsed
            separatorSize: state.collapsed == null ? separatorSize : state.separatorSize,
        }));
    }

    private chooseSize(size: ISize | null) {
        this.chosenSize = size;

        const currentSize = this.group?.getLayout()[0];

        // without a layout yet, the first one will use the chosen size
        if (currentSize == null || Math.abs(currentSize - this.getTargetSize()) < 0.001) {
            return;
        }

        this.setState({animating: true});
        this.applyingLayout = true;
        this.applyLayout();
        this.applyingLayout = false;
        this.notify(true);

        // in a callback, because the transition can only be read once it is rendered
        this.setState({animating: true}, this.settle);
    }

    private applyLayout() {
        // the server build of the library, which node resolves, never computes a layout
        if (this.group == null || this.group.getLayout().length < 2) {
            return;
        }

        const primary = this.getTargetSize();

        this.group.setLayout([primary, 100 - primary]);
    }

    private notify(settles: boolean) {
        const previous = this.lastSizes;
        const sizes = this.getSizes();

        this.lastSizes = sizes;

        if (
            previous == null ||
            (previous.primary.px === sizes.primary.px &&
                previous.secondary.px === sizes.secondary.px &&
                Math.abs(previous.primary.percent - sizes.primary.percent) < 0.001)
        ) {
            return;
        }

        this.resizeEndPending = this.resizeEndPending || settles;
        this.props.onResize?.(sizes);
    }

    /**
     * Finishes a change made by code, once its animation is over.
     */
    private settle() {
        window.clearTimeout(this.settleTimeout);

        const pane = this.separator?.parentElement?.previousElementSibling;
        const transitionMs = pane == null ? 0 : getTransitionMs(pane);

        if (transitionMs > 0) {
            this.settleTimeout = window.setTimeout(this.finishResize, transitionMs + TRANSITION_END_BUFFER_MS);
        } else {
            this.finishResize();
        }
    }

    private finishResize() {
        this.stopAnimation();

        // the end of the drag will report it
        if (this.resizeEndPending && !this.state.dragging) {
            this.resizeEndPending = false;
            this.props.onResizeEnd?.(this.getSizes());
        }
    }

    private stopAnimation() {
        window.clearTimeout(this.settleTimeout);

        if (this.state.animating) {
            this.setState({animating: false});
        }
    }

    private handleLayout(layout: Array<number>) {
        if (this.applyingLayout) {
            return;
        }

        this.stopAnimation();
        this.chosenSize = layout[0];
        this.notify(true);
    }

    private handleDragging(dragging: boolean) {
        if (dragging) {
            this.stopAnimation();
        }

        this.setState({dragging}, dragging ? undefined : this.finishUserResize);
    }

    private finishUserResize() {
        // an animation running now was started by code, and finishes by itself
        if (!this.state.animating) {
            this.finishResize();
        }
    }

    private handleDoubleClick() {
        this.reset();
        this.props.onReset?.();
    }

    render(): React.ReactNode {
        const {direction, children} = this.props;
        const {collapsed, animating, dragging} = this.state;
        const limits = this.getLimits();
        const size = this.getTargetSize();

        // A fixed range is used to collapse, because `collapsible` panes of the library
        // can also be collapsed by the user.
        const min = collapsed == null ? limits.min : size;
        const max = collapsed == null ? limits.max : size;

        return (
            <PanelGroup
                direction={direction}
                className={classNames('resizable-panels', {
                    'resizable-panels--animated': animating && !dragging,
                })}
                onLayout={this.handleLayout}
                ref={(group) => {
                    this.group = group;
                }}
            >
                <Panel
                    id="primary"
                    order={1}
                    className={classNames('resizable-panels__pane', {
                        'resizable-panels__pane--collapsed': collapsed === 'primary',
                    })}
                    minSize={min}
                    maxSize={max}
                    defaultSize={size}
                >
                    {children[0]}
                </Panel>

                <PanelResizeHandle
                    className={classNames('resizable-panels__handle', {
                        'resizable-panels__handle--hidden': collapsed != null,
                    })}
                    disabled={collapsed != null}
                    hitAreaMargins={HIT_AREA_MARGINS}
                    onDragging={this.handleDragging}
                    onKeyUp={this.finishUserResize}
                    onBlur={this.finishUserResize}
                >
                    <div
                        className={`sd-resizable-panels__separator sd-resizable-panels__separator--${direction}`}
                        ref={(separator) => {
                            this.separator = separator;
                        }}
                        onDoubleClick={this.handleDoubleClick}
                    />
                </PanelResizeHandle>

                <Panel
                    id="secondary"
                    order={2}
                    className={classNames('resizable-panels__pane', {
                        'resizable-panels__pane--collapsed': collapsed === 'secondary',
                    })}
                    minSize={100 - max}
                    maxSize={100 - min}
                    defaultSize={100 - size}
                >
                    {children[1]}
                </Panel>
            </PanelGroup>
        );
    }
}
