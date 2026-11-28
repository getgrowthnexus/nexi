"use client";
import { createContext, useContext } from "react";

const TimezoneContext = createContext("Asia/Karachi");

/** Gives client components the owner's timezone from Settings (set in the app layout). */
export function TimezoneProvider({
  tz,
  children,
}: {
  tz: string;
  children: React.ReactNode;
}) {
  return <TimezoneContext value={tz}>{children}</TimezoneContext>;
}

export const useTimezone = () => useContext(TimezoneContext);

/** "20 Nov, 10:00" in the given timezone. */
export const stamp = (iso: string, tz: string) =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: tz,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
