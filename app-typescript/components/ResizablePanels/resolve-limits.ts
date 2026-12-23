/**
 * A plain number is percent of the space both panes share.
 */
export type ISize = number | {px: number};

export interface IPanelSize {
    min?: ISize;
    max?: ISize;
    default?: ISize;
}

/**
 * All in percent, for the primary pane. The secondary pane gets what is left of 100.
 */
export interface ILimits {
    min: number;
    max: number;
    default: number;
}

export function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(value, max));
}

/**
 * Returns undefined for a pixel size while `available`(pixels shared by the panes) is not known.
 */
export function toPercent(size: ISize | undefined, available: number): number | undefined {
    if (size == null) {
        return undefined;
    }

    if (typeof size === 'number') {
        return clamp(size, 0, 100);
    }

    return available > 0 ? clamp((size.px / available) * 100, 0, 100) : undefined;
}

/**
 * Turns the limits of both panes into one range for the primary pane, so they can never contradict
 * each other. When not all of them fit, they win in this order: primary min, secondary min,
 * primary max, secondary max.
 */
export function resolveLimits(
    primary: IPanelSize | undefined,
    secondary: IPanelSize | undefined,
    available: number,
): ILimits {
    const primaryMin = toPercent(primary?.min, available) ?? 0;
    const primaryMax = toPercent(primary?.max, available) ?? 100;
    const secondaryMin = toPercent(secondary?.min, available) ?? 0;
    const secondaryMax = toPercent(secondary?.max, available) ?? 100;

    const max = Math.max(primaryMin, Math.min(primaryMax, 100 - secondaryMin));
    const min = clamp(100 - secondaryMax, primaryMin, max);

    const primaryDefault = toPercent(primary?.default, available);
    const secondaryDefault = toPercent(secondary?.default, available);
    const defaultSize = primaryDefault ?? (secondaryDefault == null ? 50 : 100 - secondaryDefault);

    return {min, max, default: clamp(defaultSize, min, max)};
}
