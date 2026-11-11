import { useEffect, useState } from "react";
import { operationalToday } from "./operational-day";

/** Faz a virada de dia automaticamente, mesmo sem recarregar a página. */
export function useOperationalToday() {
  const [today, setToday] = useState(operationalToday);
  useEffect(() => {
    const refreshDay = () => setToday(operationalToday());
    const interval = window.setInterval(refreshDay, 30_000);
    document.addEventListener("visibilitychange", refreshDay);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshDay);
    };
  }, []);
  return today;
}
