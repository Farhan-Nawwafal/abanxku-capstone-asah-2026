// Use the same rules for rack matching, duplicate detection and persisted labels.
export const cleanText = (value: string) =>
  value
    .replace(/\p{White_Space}/gu, " ")
    .replace(/[\p{Default_Ignorable_Code_Point}\p{Cc}]/gu, "")
    .normalize("NFC")
    .trim()
    .replace(/ +/g, " ");

export const catalogTextKey = (value: string) => cleanText(value).toLowerCase();
