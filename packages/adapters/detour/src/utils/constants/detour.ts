/** The adapter name the source reports in diagnostics. */
export const DETOUR_ADAPTER = "detour";

/** The links Detour's facade hands on, which one source of a Junction may claim. */
export const DETOUR_RESOURCE = "detour";

/** The first parameter Detour appends to every URL it hands on, always with this value. */
export const DETOUR_MARKER = "fromDeepLink=true";

/** The second one, which says how Detour came to the link. */
export const DETOUR_LINK_TYPE = /^linkType=(deferred|verified|scheme)$/;
