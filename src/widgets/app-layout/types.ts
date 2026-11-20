import type { ReactNode } from 'react';

/** A link displayed in the application navigation. */
export type NavItem = {
    /** Target path, matching the file-based route under src/pages. */
    to: string;
    label: string;
    labelContent?: ReactNode;
    /** UnoCSS icon class. */
    icon: string;
    trailing?: ReactNode;
    action?: ReactNode;
};
