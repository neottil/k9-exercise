// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Box from "@mui/material/Box";

import { listExercises } from "../../api/exercises";
import { useFilters } from "../../contexts/FiltersContext";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";

import WorkingAreaFilters from "../filters/WorkingAreaFilters";
import BodyTargetFilters from "../filters/BodyTargetFilters";
import ExerciseTable from "../ExerciseTable";
import DataLoader from "../DataLoader";

const View = () => {
  const { filters, updateFilter, resetFilter, dataGridState } = useFilters();
  const { filterModel, sortModel, paginationModel } = dataGridState;

  // Solo il filtro di colonna è ritardato: si digita carattere per carattere e
  // ogni tasto farebbe partire una query. Pagina, ordinamento e filtri
  // Area/Body target nascono già da un click, quindi partono subito.
  const debouncedFilterModel = useDebouncedValue(filterModel);

  const { data, isFetching, isPending, error, refetch } = useQuery({
    queryKey: ["exercises", filters, debouncedFilterModel, sortModel, paginationModel],
    queryFn: ({ signal }) =>
      listExercises(
        {
          filters,
          page: paginationModel.page,
          pageSize: paginationModel.pageSize,
          sortModel,
          filterModel: debouncedFilterModel,
        },
        signal
      ),
    // Cambiando pagina la griglia resta popolata con il risultato precedente
    // finché non arriva il nuovo: senza, si svuoterebbe ad ogni click.
    placeholderData: keepPreviousData,
  });

  return (
    <Box sx={{ mx: 1 }}>
      <Box sx={{ display: { xs: "block", md: "flex" }, my: 1 }}>
        <WorkingAreaFilters onChangeCallback={updateFilter} resetCallback={resetFilter} value={filters.workingArea} />
        <BodyTargetFilters onChangeCallback={updateFilter} resetCallback={resetFilter} value={filters.bodyTarget} />
      </Box>

      {/*
        DataLoader copre il solo primo caricamento (isPending): dal secondo in
        poi la tabella resta a schermo e l'attesa è segnalata dall'overlay del
        DataGrid.
      */}
      <DataLoader
        loading={isPending}
        error={error ? "Impossibile caricare gli esercizi." : null}
        onRetry={refetch}
        minHeight={300}
      >
        <ExerciseTable
          rows={data?.rows ?? []}
          rowCount={data?.total ?? 0}
          loading={isFetching}
          error={error !== null}
        />
      </DataLoader>
    </Box>
  );
};

export default View;
