import { isControlCharacter } from "src/utils/internal/url/isControlCharacter";

// A slash, a backslash or a control character, which a decoded path segment may not hold.
export const isSeparatorCharacter = (code: number) =>
  code === 0x2f || code === 0x5c || isControlCharacter(code);
