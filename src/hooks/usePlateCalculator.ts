'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { PLATE_CONFIG } from '@/lib/constants';
import { sanitizeAvailablePlates, toCentiKg } from '@/lib/plateCalculator';
import { getDefaultPlatePrefs, loadPlatePrefs, savePlatePrefs } from '@/lib/storage';
import type { PlateCalculatorPrefs } from '@/types/workout';

function arePlateArraysEqual(a: ReadonlyArray<number>, b: ReadonlyArray<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (toCentiKg(a[i]) !== toCentiKg(b[i])) return false;
  }
  return true;
}

export function usePlateCalculator() {
  const [prefs, setPrefs] = useState<PlateCalculatorPrefs>(() => getDefaultPlatePrefs());

  useEffect(() => {
    setPrefs(loadPlatePrefs());
  }, []);

  const setBarWeight = useCallback((barWeightKg: number) => {
    setPrefs((prev) => {
      const next = savePlatePrefs({
        barWeightKg,
        enabledPlatesKg: prev.enabledPlatesKg,
      });
      return next;
    });
  }, []);

  const togglePlate = useCallback((plateWeightKg: number) => {
    const targetCenti = toCentiKg(plateWeightKg);
    setPrefs((prev) => {
      const isEnabled = prev.enabledPlatesKg.some((w) => toCentiKg(w) === targetCenti);
      if (isEnabled && prev.enabledPlatesKg.length <= 1) {
        return prev;
      }
      const nextList = isEnabled
        ? prev.enabledPlatesKg.filter((w) => toCentiKg(w) !== targetCenti)
        : sanitizeAvailablePlates([...prev.enabledPlatesKg, plateWeightKg]);

      if (nextList.length === 0) return prev;
      return savePlatePrefs({
        barWeightKg: prev.barWeightKg,
        enabledPlatesKg: nextList,
      });
    });
  }, []);

  const resetPlatePrefs = useCallback(() => {
    const defaults = getDefaultPlatePrefs();
    setPrefs(savePlatePrefs(defaults));
  }, []);

  const isDefaultPlates = useMemo(
    () => arePlateArraysEqual(prefs.enabledPlatesKg, PLATE_CONFIG.defaultEnabledPlatesKg),
    [prefs.enabledPlatesKg]
  );

  return {
    prefs,
    setBarWeight,
    togglePlate,
    resetPlatePrefs,
    isDefaultPlates,
  };
}
