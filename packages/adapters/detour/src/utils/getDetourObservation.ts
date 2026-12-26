import type { SourceObservation } from "@priemskiyyy/junction";
import type { DetourInput } from "src/types/DetourInput";
import { DETOUR_LINK_TYPE, DETOUR_MARKER } from "src/utils/constants/detour";

// Detour appends its values, so the last one of each name is its own. React Native's URLSearchParams writes equal names together, so they are not always at the end.
export const getDetourObservation = (
  url: string,
): SourceObservation<DetourInput> => {
  const start = url.indexOf("?");
  const pairs = url.slice(start + 1).split("&");

  const types = pairs.filter((pair) => pair.startsWith("linkType="));
  const match = DETOUR_LINK_TYPE.exec(types[types.length - 1] ?? "");
  const marker = pairs.lastIndexOf(DETOUR_MARKER);

  if (start === -1 || match === null || marker === -1) {
    return { input: { url } };
  }

  const type = pairs.lastIndexOf(match[0]);

  const own = pairs.filter(
    (_pair, index) => index !== marker && index !== type,
  );

  const path = url.slice(0, start);

  return {
    input: { url: own.length === 0 ? path : `${path}?${own.join("&")}` },
    deferred: match[1] === "deferred",
  };
};
