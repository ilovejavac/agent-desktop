/** A link displayed in the application navigation. */
export type NavItem = {
    /** Target path, matching the file-based route under src/pages. */
    to: string;
    label: string;
    /** UnoCSS icon class. */
    icon: string;
};
