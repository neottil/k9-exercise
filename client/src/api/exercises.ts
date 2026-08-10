// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.

import type { GridFilterModel, GridSortModel } from "@mui/x-data-grid";
import { Exercise } from "../interfaces/exerciseInterfaces";
import type {
  NewExerciseSummary,
  PendingItem,
  PendingSummary,
} from "../interfaces/adminInterfaces";
import { Filters, NumFilterWithOp, WorkingAreaFilters, BodyTargetFilters } from "../interfaces/filterInterfaces";
import { apiFetch, apiError } from "./apiFetch";

const BASE_URL = "/api/exercises";

const appendFilterGroup = (
  prefix: string,
  group: WorkingAreaFilters | BodyTargetFilters,
  params: URLSearchParams
) => {
  for (const [key, filter] of Object.entries(group) as [string, NumFilterWithOp][]) {
    // value === 0 è un filtro no-op per "gte" (tutti gli esercizi hanno
    // valore >= 0), ma è un filtro attivo e significativo per "eq" — stessa
    // regola di isActive in StatBarsFilter (StatBars/index.tsx).
    if (filter.value > 0 || filter.operation === "eq") {
      params.set(`${prefix}.${key}.value`, String(filter.value));
      params.set(`${prefix}.${key}.operation`, filter.operation);
    }
  }
};

export interface ExerciseQuery {
  filters?: Filters;
  page: number;
  pageSize: number;
  sortModel?: GridSortModel;
  filterModel?: GridFilterModel;
}

export interface ExercisePage {
  rows: Exercise[];
  /** Totale dei risultati che passano il filtro, non della pagina: serve al footer del DataGrid. */
  total: number;
}

export const listExercises = async (
  { filters, page, pageSize, sortModel, filterModel }: ExerciseQuery,
  signal?: AbortSignal
): Promise<ExercisePage> => {
  const params = new URLSearchParams();

  if (filters) {
    appendFilterGroup("workingArea", filters.workingArea, params);
    appendFilterGroup("bodyTarget", filters.bodyTarget, params);
  }

  params.set("skip", String(page * pageSize));
  params.set("limit", String(pageSize));

  // Il DataGrid ammette più criteri di ordinamento, il server ne applica uno:
  // la UI, senza multi-sort abilitato, non ne produce comunque più di uno.
  const sort = sortModel?.[0];
  if (sort?.sort) {
    params.set("sortField", sort.field);
    params.set("sortDir", sort.sort);
  }

  // Il filter model viaggia come JSON: è una struttura annidata, e il server
  // la valida comunque campo per campo contro la propria whitelist.
  if (filterModel?.items?.length) {
    params.set("filter", JSON.stringify(filterModel));
  }

  // `signal` arriva da TanStack Query: quando l'utente cambia filtro o pagina
  // prima che la risposta sia arrivata, la richiesta obsoleta viene annullata.
  const res = await apiFetch(`${BASE_URL}?${params.toString()}`, { signal });
  if (!res.ok) throw await apiError(res, "Errore nel recupero degli esercizi");
  return res.json();
};

export interface ExerciseWithChanges {
  exercise: Exercise;
  /**
   * Utenti diversi da chi sta aprendo il form che hanno già una proposta di
   * modifica aperta su questo esercizio. Vuoto nel caso normale.
   */
  otherContributors: string[];
}

export const getExercise = async (id: string): Promise<ExerciseWithChanges> => {
  const res = await apiFetch(`${BASE_URL}/${id}/changes`);
  if (!res.ok) throw await apiError(res, `Errore nel recupero dell'esercizio con id: ${id}`);
  // `otherContributors` è un metadato della risposta, non un campo
  // dell'esercizio: va tolto qui, così il form non se lo ritrova nel payload
  // che rispedisce in PUT.
  const { otherContributors = [], ...exercise } = await res.json();
  return { exercise: exercise as Exercise, otherContributors };
};

// Costruisce il FormData multipart: l'esercizio come JSON nel campo "exercise"
// (include le immagini esistenti da mantenere) + i nuovi file in "images".
const buildExerciseFormData = (exercise: Exercise, newImages: File[]): FormData => {
  const fd = new FormData();
  fd.append("exercise", JSON.stringify(exercise));
  for (const file of newImages) fd.append("images", file);
  return fd;
};

export const createExercise = async (exercise: Exercise, newImages: File[] = []): Promise<Exercise> => {
  // Niente header Content-Type: il browser lo imposta con il boundary multipart.
  const res = await apiFetch(BASE_URL, {
    method: "POST",
    body: buildExerciseFormData(exercise, newImages),
  });
  if (!res.ok) throw await apiError(res, "Errore nel salvataggio dell'esercizio");
  return res.json();
};

export const updateExercise = async (id: string, exercise: Exercise, newImages: File[] = []): Promise<Exercise> => {
  const res = await apiFetch(`${BASE_URL}/${id}`, {
    method: "PUT",
    body: buildExerciseFormData(exercise, newImages),
  });
  if (!res.ok) throw await apiError(res, "Errore nell'aggiornamento dell'esercizio");
  return res.json();
};

/** URL del binario immagine — utilizzabile direttamente come `<img src>`. */
export const exerciseImageUrl = (exerciseId: string, imageId: string): string =>
  `${BASE_URL}/${exerciseId}/images/${imageId}`;

/** Scarica il binario di un'immagine come Blob (per la modale a carosello). */
export const fetchExerciseImage = async (exerciseId: string, imageId: string): Promise<Blob> => {
  const res = await apiFetch(exerciseImageUrl(exerciseId, imageId));
  if (!res.ok) throw await apiError(res, "Errore nel recupero dell'immagine");
  return res.blob();
};

export const listExerciseTypes = async (): Promise<string[]> => {
  const res = await apiFetch(`${BASE_URL}/types`);
  if (!res.ok) throw await apiError(res, "Errore nel recupero dei tipi");
  return res.json();
};

export const getPending = async (): Promise<PendingSummary[]> => {
  const res = await apiFetch(`${BASE_URL}/pending`);
  if (!res.ok) throw await apiError(res, "Errore nel caricamento delle modifiche in attesa");
  return res.json();
};

/**
 * Dettaglio completo di una modifica in attesa. Restituisce `null` sul 404,
 * che qui non è un errore ma un caso previsto: un altro admin può aver
 * approvato o rifiutato la stessa modifica dopo che la lista è stata caricata.
 */
export const getPendingDetail = async (id: string): Promise<PendingItem | null> => {
  const res = await apiFetch(`${BASE_URL}/pending/${id}`);
  if (res.status === 404) return null;
  if (!res.ok) throw await apiError(res, "Errore nel caricamento della modifica");
  return res.json();
};

/** Esercizio come salvato, senza le modifiche in attesa applicate. */
export const getExerciseById = async (id: string): Promise<Exercise> => {
  const res = await apiFetch(`${BASE_URL}/${id}`);
  if (!res.ok) throw await apiError(res, `Errore nel recupero dell'esercizio con id: ${id}`);
  return res.json();
};

export const approveChange = async (id: string, fieldsToApply: Record<string, unknown>): Promise<void> => {
  const res = await apiFetch(`${BASE_URL}/${id}/approve-change`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fieldsToApply }),
  });
  if (!res.ok) throw await apiError(res, "Errore nell'approvazione");
};

export const rejectChange = async (id: string): Promise<void> => {
  const res = await apiFetch(`${BASE_URL}/${id}/reject-change`, { method: "POST" });
  if (!res.ok) throw await apiError(res, "Errore nel rifiuto");
};

export const getNewExercises = async (): Promise<NewExerciseSummary[]> => {
  const res = await apiFetch(`${BASE_URL}/to-approve`);
  if (!res.ok) throw await apiError(res, "Errore nel caricamento dei nuovi esercizi");
  return res.json();
};

export const approveExercise = async (id: string, exercise: Exercise): Promise<void> => {
  const res = await apiFetch(`${BASE_URL}/${id}/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(exercise),
  });
  if (!res.ok) throw await apiError(res, "Errore nell'approvazione");
};

export const rejectExercise = async (id: string): Promise<void> => {
  const res = await apiFetch(`${BASE_URL}/${id}/reject`, { method: "POST" });
  if (!res.ok) throw await apiError(res, "Errore nel rifiuto");
};
