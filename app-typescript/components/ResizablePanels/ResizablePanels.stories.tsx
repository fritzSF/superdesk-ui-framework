import React from 'react';
import type {Meta, StoryObj} from '@storybook/react';
import {Button} from '../Button';
import {ResizablePanels} from './ResizablePanels';

const text =
    'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et ' +
    'dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris.';

const meta = {
    title: 'Components/Layout/ResizablePanels',
    component: ResizablePanels,
    parameters: {
        storyWrapper: 'sd-stories-max-w-lg border-strong border-dashed',
        docs: {
            description: {
                component:
                    'Two panes with a draggable divider between them. Sizes are percentages, or pixels when ' +
                    'given as `{px: 300}`. Double-click the divider to reset to the default size, or focus it ' +
                    'and use the arrow keys, Home and End. `collapsed` hides a pane without unmounting it, and ' +
                    'an empty child (`null` or `false`) counts as collapsed. The parent has to give the group ' +
                    'its width (horizontal) or height (vertical). A ref gives `getSizes()`, ' +
                    '`setPrimarySize(size)` and `reset()`.',
            },
        },
    },
    tags: ['autodocs'],
    argTypes: {
        direction: {
            control: 'select',
            options: ['horizontal', 'vertical'],
            description: 'Side by side (`horizontal`) or stacked (`vertical`).',
        },
        primarySize: {
            control: 'object',
            description: 'First pane: `{min, max, default}`, each a percentage or `{px: number}`.',
        },
        secondarySize: {
            control: 'object',
            description:
                'Second pane, same as `primarySize`. If both minimums do not fit, the first pane keeps its own.',
        },
        initialSize: {
            control: false,
            description:
                'Size of the first pane to start from, such as one remembered from `onResizeEnd`. Only read ' +
                'when mounting. Resetting still goes to the default size.',
        },
        collapsed: {
            control: 'select',
            options: [undefined, 'primary', 'secondary'],
            description: 'Hides one pane and the divider. Users can not collapse a pane themselves.',
        },
        onResize: {
            description: 'Called on every size change, including when the container is resized.',
        },
        onResizeEnd: {
            description:
                'Called once a drag, a key press or an animation has finished. Not called when only the ' +
                'container was resized.',
        },
        onReset: {
            description: 'Called after a double click restored the default size.',
        },
        children: {
            control: false,
            description: 'Exactly two panes.',
        },
    },
} satisfies Meta<typeof ResizablePanels>;

export default meta;
type Story = StoryObj<typeof meta>;

type RenderStory = Omit<Story, 'args'> & Partial<Pick<Story, 'args'>>;

export const Playground: Story = {
    args: {
        direction: 'horizontal',
        secondarySize: {default: 30, min: 20, max: 60},
        children: [<div className="p-2">{text}</div>, <div className="p-2">{text}</div>],
    },
};

export const Vertical = {
    render: () => (
        <div className="sd-stories-frame sd-stories-max-w-lg">
            <ResizablePanels direction="vertical" primarySize={{default: 50, min: 20}}>
                <div className="p-2">{text}</div>
                <div className="p-2">{text}</div>
            </ResizablePanels>
        </div>
    ),
    parameters: {
        storyWrapper: undefined,
        controls: {disable: true},
        docs: {
            description: {
                story: 'Stacked panes need a parent with a fixed height.',
            },
        },
    },
} satisfies RenderStory;

export const SinglePane = {
    render: () => (
        <ResizablePanels direction="horizontal">
            <div className="p-2">{text}</div>
            {null}
        </ResizablePanels>
    ),
    parameters: {
        controls: {disable: true},
        docs: {
            description: {
                story: 'With the second pane `null`, the first pane takes all the space.',
            },
        },
    },
} satisfies RenderStory;

export const PixelLimits = {
    render: () => (
        <ResizablePanels
            direction="horizontal"
            primarySize={{min: {px: 200}}}
            secondarySize={{min: {px: 160}, default: 44}}
        >
            <div className="p-2">At least 200px. {text}</div>
            <div className="p-2">At least 160px. {text}</div>
        </ResizablePanels>
    ),
    parameters: {
        controls: {disable: true},
        docs: {
            description: {
                story: 'Pixel limits are recalculated when the container is resized.',
            },
        },
    },
} satisfies RenderStory;

const CollapsibleExample = () => {
    const [collapsed, setCollapsed] = React.useState<'primary' | 'secondary' | undefined>();

    return (
        <div className="d-flex flex-col gap-2">
            <div className="d-flex gap-1">
                <Button type="tertiary" text="Show both" onClick={() => setCollapsed(undefined)} />
                <Button type="tertiary" text="Hide first" onClick={() => setCollapsed('primary')} />
                <Button type="tertiary" text="Hide second" onClick={() => setCollapsed('secondary')} />
            </div>

            <div className="border-strong border-dashed">
                <ResizablePanels direction="horizontal" collapsed={collapsed}>
                    <div className="p-2">
                        <textarea
                            className="sd-stories-auto-textarea"
                            aria-label="First pane"
                            defaultValue="Text typed here is kept"
                        />
                    </div>
                    <div className="p-2">
                        <textarea
                            className="sd-stories-auto-textarea"
                            aria-label="Second pane"
                            defaultValue="Text typed here is kept"
                        />
                    </div>
                </ResizablePanels>
            </div>
        </div>
    );
};

export const Collapsed = {
    render: () => <CollapsibleExample />,
    parameters: {
        storyWrapper: 'sd-stories-max-w-lg',
        controls: {disable: true},
        docs: {
            description: {
                story: 'Panes stay mounted while hidden, and reopen at the size they had.',
            },
        },
    },
} satisfies RenderStory;

const ChangingLimitsExample = () => {
    const [pinned, setPinned] = React.useState(false);
    const [sizes, setSizes] = React.useState('');
    const panels = React.useRef<ResizablePanels>(null);

    return (
        <div className="d-flex flex-col gap-2">
            <div className="d-flex gap-1">
                <Button
                    type="tertiary"
                    text={pinned ? 'Unpin widget' : 'Pin widget'}
                    onClick={() => setPinned(!pinned)}
                />
                <Button
                    type="tertiary"
                    text="Set first to 200px"
                    onClick={() => panels.current?.setPrimarySize({px: 200})}
                />
                <Button type="tertiary" text="Reset" onClick={() => panels.current?.reset()} />
            </div>

            <div className="border-strong border-dashed">
                <ResizablePanels
                    ref={panels}
                    direction="horizontal"
                    primarySize={{min: {px: pinned ? 100 : 160}, default: 56}}
                    secondarySize={{min: {px: pinned ? 340 : 180}}}
                    onResizeEnd={({primary, secondary}) => setSizes(`${primary.px}px / ${secondary.px}px`)}
                >
                    <div className="p-2">{text}</div>
                    <div className="d-flex" style={{blockSize: '100%'}}>
                        <div className="p-2">{text}</div>
                        {pinned && <div className="p-2 m-1 border-strong border-dashed radius-md">Pinned widget</div>}
                    </div>
                </ResizablePanels>
            </div>

            <div>Last size: {sizes || 'not changed yet'}</div>
        </div>
    );
};

export const ChangingLimits = {
    render: () => <ChangingLimitsExample />,
    parameters: {
        storyWrapper: 'sd-stories-max-w-lg',
        controls: {disable: true},
        docs: {
            description: {
                story:
                    'Pinning raises the minimum of the second pane, which makes room for the widget. ' +
                    'Unpinning gives the space back.',
            },
        },
    },
} satisfies RenderStory;

const RememberedSizeExample = () => {
    const [open, setOpen] = React.useState(true);
    const [size, setSize] = React.useState<number | undefined>();

    return (
        <div className="d-flex flex-col gap-2">
            <div className="d-flex gap-1">
                <Button type="tertiary" text={open ? 'Leave view' : 'Open view'} onClick={() => setOpen(!open)} />
            </div>

            {open && (
                <div className="border-strong border-dashed">
                    <ResizablePanels
                        direction="horizontal"
                        primarySize={{min: {px: 100}, default: 56}}
                        secondarySize={{min: {px: 100}}}
                        initialSize={size}
                        onResizeEnd={({primary}) => setSize(primary.percent)}
                    >
                        <div className="p-2">{text}</div>
                        <div className="p-2">{text}</div>
                    </ResizablePanels>
                </div>
            )}
        </div>
    );
};

export const RememberedSize = {
    render: () => <RememberedSizeExample />,
    parameters: {
        storyWrapper: 'sd-stories-max-w-lg',
        controls: {disable: true},
        docs: {
            description: {
                story:
                    'Resize the panes, leave the view and open it again: it starts at the size it had. ' +
                    'Double-clicking the divider still restores the default.',
            },
        },
    },
} satisfies RenderStory;
