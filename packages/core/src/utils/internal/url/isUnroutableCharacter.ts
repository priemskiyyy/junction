import { isControlCharacter } from "src/utils/internal/url/isControlCharacter";

// A space, a backslash or a control character: none belongs raw in a routable URL.
export const isUnroutableCharacter = (code: number) =>
  code === 0x20 || code === 0x5c || isControlCharacter(code);
