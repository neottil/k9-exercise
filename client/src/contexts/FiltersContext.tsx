// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.

import { createContext, useCallback, useContext, useState } from "react";
import type { ReactNode } from "react";
import type { GridFilterModel, GridPaginationModel, GridSortModel } from "@mui/x-data-grid";

import {
  Filters,
  defaultFilters,
  NumberWithOperationOnChangeCallback,
  ResetCallBack,
} from "../interfaces/filterInterfaces";
import { deepCopy } from "../utils/objectUtils";

// Stato del DataGrid (filtri colonne + ordinamento + pagina). Da quando la
// lista è paginata lato server questi non sono più dettagli interni alla
// griglia: sono i parametri della query, e vivono qui perché sopravvivano alla
// navigazione verso il form di modifica e ritorno.
interface DataGridState {
  filterModel: GridFilterModel;
  sortModel: GridSortModel;
  paginationModel: GridPaginationModel;
}

const defaultDataGridState: DataGridState = {
  filterModel: { items: [] },
  sortModel: [],
  paginationModel: { page: 0, pageSize: 25 },
};

interface FiltersContextValue {
  // Filtri WorkingArea / BodyTarget (usati per la query al backend)
  filters: Filters;
  updateFilter: NumberWithOperationOnChangeCallback;
  resetFilter: ResetCallBack;
  // Stato del DataGrid (filtri colonne, ordinamento, pagina)
  dataGridState: DataGridState;
  setDataGridFilterModel: (model: GridFilterModel) => void;
  setDataGridSortModel: (model: GridSortModel) => void;
  setDataGridPaginationModel: (model: GridPaginationModel) => void;
}

const FiltersContext = createContext<FiltersContextValue | null>(null);

export const FiltersProvider = ({ children }: { children: ReactNode }) => {
  const [filters, setFilters] = useState<Filters>(deepCopy(defaultFilters));
  const [dataGridState, setDataGridStateRaw] = useState<DataGridState>(defaultDataGridState);

  const updateFilter: NumberWithOperationOnChangeCallback = useCallback(
    (name, value, operation) => {
      setFilters((prevState) => {
        const updatedState = { ...prevState };
        const keys = name.split(".");

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let temp: any = updatedState;
        for (let i = 0; i < keys.length - 1; i++) {
          temp = temp[keys[i]];
        }
        temp[keys[keys.length - 1]] = { value, operation };

        return updatedState;
      });
      // Stesso motivo del filtro colonna: cambia l'insieme dei risultati.
      setDataGridStateRaw((prev) => ({
        ...prev,
        paginationModel: { ...prev.paginationModel, page: 0 },
      }));
    },
    []
  );

  const resetFilter: ResetCallBack = useCallback(
    (name) => {
      const keys = name.split(".");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let defaultValue: any = defaultFilters;
      for (const key of keys) {
        defaultValue = defaultValue[key];
      }
      updateFilter(name, defaultValue.value, defaultValue.operation);
    },
    [updateFilter]
  );

  // Cambiare filtro o ordinamento cambia l'insieme dei risultati: restare
  // sulla pagina corrente significherebbe mostrare una griglia vuota ogni
  // volta che il nuovo risultato ha meno pagine di prima.
  const setDataGridFilterModel = useCallback((model: GridFilterModel) => {
    setDataGridStateRaw((prev) => ({
      ...prev,
      filterModel: model,
      paginationModel: { ...prev.paginationModel, page: 0 },
    }));
  }, []);

  const setDataGridSortModel = useCallback((model: GridSortModel) => {
    setDataGridStateRaw((prev) => ({
      ...prev,
      sortModel: model,
      paginationModel: { ...prev.paginationModel, page: 0 },
    }));
  }, []);

  const setDataGridPaginationModel = useCallback((model: GridPaginationModel) => {
    setDataGridStateRaw((prev) => ({ ...prev, paginationModel: model }));
  }, []);

  return (
    <FiltersContext.Provider
      value={{
        filters,
        updateFilter,
        resetFilter,
        dataGridState,
        setDataGridFilterModel,
        setDataGridSortModel,
        setDataGridPaginationModel,
      }}
    >
      {children}
    </FiltersContext.Provider>
  );
};

export const useFilters = (): FiltersContextValue => {
  const ctx = useContext(FiltersContext);
  if (!ctx) throw new Error("useFilters deve essere usato dentro FiltersProvider");
  return ctx;
};
