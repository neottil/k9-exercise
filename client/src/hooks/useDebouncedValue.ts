// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.

import { useEffect, useState } from "react";

/**
 * Restituisce `value` con un ritardo, azzerando l'attesa ad ogni cambiamento.
 *
 * Serve a separare ciò che l'utente vede (aggiornato subito) da ciò che fa
 * partire una query (aggiornato quando ha finito di digitare). Senza, il filtro
 * testuale del DataGrid manderebbe una richiesta per ogni singolo carattere.
 *
 * La `setState` è dentro il callback del timer, non nel corpo dell'effetto:
 * è la forma che `react-hooks/set-state-in-effect` considera corretta.
 */
export const useDebouncedValue = <T,>(value: T, delay = 400): T => {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
};
