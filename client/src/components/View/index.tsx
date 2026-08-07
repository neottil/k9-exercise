// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.

import { useCallback, useEffect, useRef, useState } from "react";
import { Exercise } from "../../interfaces/exerciseInterfaces";
import { listExercises as fetchExercisesApi } from "../../api/exercises";
import { useFilters } from "../../contexts/FiltersContext";
import Box from "@mui/material/Box";

import WorkingAreaFilters from "../filters/WorkingAreaFilters";
import BodyTargetFilters from "../filters/BodyTargetFilters";
import ExerciseTable from "../ExerciseTable";
import DataLoader from "../DataLoader";

const View = () => {
  const { filters, updateFilter, resetFilter, dataGridState } = useFilters();
  const { filterModel, sortModel, paginationModel } = dataGridState;

  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [rowCount, setRowCount] = useState(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [firstLoadDone, setFirstLoadDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Ogni cambio di filtro, ordinamento o pagina fa partire una richiesta: le
  // risposte possono tornare fuori ordine e una più lenta sovrascriverebbe una
  // più recente. Vince sempre l'ultima richiesta partita.
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const current = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const { rows, total } = await fetchExercisesApi({
        filters,
        page: paginationModel.page,
        pageSize: paginationModel.pageSize,
        sortModel,
        filterModel,
      });
      if (current !== requestId.current) return;
      setExercises(rows);
      setRowCount(total);
    } catch (err) {
      if (current !== requestId.current) return;
      setError("Impossibile caricare gli esercizi.");
      console.error("Errore nel recupero degli esercizi", err);
    } finally {
      if (current === requestId.current) {
        setLoading(false);
        setFirstLoadDone(true);
      }
    }
  }, [filters, filterModel, sortModel, paginationModel]);

  useEffect(() => { load(); }, [load]);

  return (
    <Box sx={{ mx: 1 }}>
      <Box sx={{ display: { xs: "block", md: "flex" }, my: 1 }}>
        <WorkingAreaFilters onChangeCallback={updateFilter} resetCallback={resetFilter} value={filters.workingArea} />
        <BodyTargetFilters onChangeCallback={updateFilter} resetCallback={resetFilter} value={filters.bodyTarget} />
      </Box>

      {/*
        DataLoader copre il solo primo caricamento: dal secondo in poi la
        tabella resta a schermo e l'attesa è segnalata dall'overlay del
        DataGrid — cambiare pagina non deve far sparire la griglia.
      */}
      <DataLoader loading={loading && !firstLoadDone} error={error} onRetry={load} minHeight={300}>
        <ExerciseTable
          rows={exercises}
          rowCount={rowCount}
          loading={loading}
          error={error !== null}
        />
      </DataLoader>
    </Box>
  );
};

export default View;
