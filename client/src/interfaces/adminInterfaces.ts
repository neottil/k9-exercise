// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.

import type { Exercise } from "./exerciseInterfaces";

export interface ExerciseChangeDoc {
  _id: string;
  exerciseId: string;
  fields: Partial<Exercise>;
  user?: string;
  userUpdate?: string;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Payload minimo della lista "Modifiche in attesa": solo ciò che la card
 * mostra davvero. Il dettaglio completo arriva da `GET /pending/:id` quando
 * l'admin seleziona l'elemento.
 */
export interface PendingSummary {
  exercise: Pick<Exercise, "id" | "type" | "variant">;
  change: Pick<ExerciseChangeDoc, "user" | "userUpdate" | "updatedAt"> | null;
  contributors?: string[];
}

/** Payload minimo della lista "Nuovi esercizi". */
export type NewExerciseSummary = Pick<Exercise, "id" | "type" | "variant" | "user"> & {
  createdAt?: string;
};

export interface PendingItem {
  exercise: Exercise & {
    state: string;
    createdAt?: string;
    updatedAt?: string;
  };
  change: ExerciseChangeDoc | null;
  /**
   * Tutti gli utenti che hanno contribuito alla proposta in attesa, in ordine
   * cronologico. Più di uno quando qualcuno ha modificato la proposta di un
   * altro: `change.user` sarebbe solo l'ultimo.
   */
  contributors?: string[];
}

/**
 * Esercizio da approvare, come arriva dal dettaglio (`GET /:id`): il documento
 * completo. `state` e `createdAt` sono opzionali perché non fanno parte
 * dell'interfaccia `Exercise` condivisa col form di inserimento.
 */
export type NewExercise = Exercise & {
  state?: string;
  createdAt?: string;
};

export interface ExercisesCreatedByUser {
  user: string;
  exercisesCreated: number;
}

export interface ChangesProposedByUser {
  user: string;
  changesProposed: number;
}
