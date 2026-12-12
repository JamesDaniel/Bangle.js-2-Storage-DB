import { DB_ID } from "./types";

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function toUTC(date: Date): Date {
  return new Date(date.getTime() + date.getTimezoneOffset() * 60000);
}

export function formatUTCDate(date: Date): string {
  const utc = toUTC(date);
  return `${utc.getFullYear()}${pad2(utc.getMonth() + 1)}${pad2(utc.getDate())}`;
}

export function getDailyFilename(appShort: string, nsShort: string, date: Date): string {
  return `${DB_ID}.${appShort}.${nsShort}.${formatUTCDate(date)}.csv`;
}

export function parseDailyCsvDate(fn: string): string | undefined {
  const parts = fn.split(".");
  if (parts.length !== 5 || parts[0] !== DB_ID || parts[4] !== "csv" || parts[3].length !== 8) {
    return undefined;
  }
  return parts[3];
}
