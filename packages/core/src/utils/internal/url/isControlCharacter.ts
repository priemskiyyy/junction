// C0, DEL and C1, which is all that Unicode calls a control character.
export const isControlCharacter = (code: number) =>
  code <= 0x1f || (code >= 0x7f && code <= 0x9f);
