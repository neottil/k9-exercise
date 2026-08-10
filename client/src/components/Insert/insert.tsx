// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.

import { useEffect } from "react";
import { useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import DataLoader from "../DataLoader";
import { defaultExercise } from "../../interfaces/exerciseInterfaces";
import { getExercise as getExerciseApi } from "../../api/exercises";
import { useNotification } from "../../contexts/NotificationContext";
import ExerciseEditor from "./ExerciseEditor";

/**
 * Rotta di inserimento (`/insert`) e di modifica (`/update/:id`).
 *
 * Si occupa solo del caricamento: il form vero è `ExerciseEditor`, montato con
 * `key` sull'id così che il suo stato riparta dai valori appena caricati senza
 * bisogno di un effetto che li copi dentro.
 */
const Insert = () => {
  const { id } = useParams();
  const { showWarning } = useNotification();

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["exercises", "detail", id],
    queryFn: () => getExerciseApi(id!),
    enabled: !!id,
  });

  // Il form parte dall'esercizio con le modifiche in attesa già applicate: se
  // quelle modifiche sono di altri, chi sta per intervenire deve saperlo, o
  // crederebbe di partire dalla versione approvata.
  useEffect(() => {
    if (data && data.otherContributors.length > 0) {
      showWarning("Altri utenti hanno già modificato questo esercizio");
    }
  }, [data, showWarning]);

  if (!id) return <ExerciseEditor initial={defaultExercise} />;

  return (
    <DataLoader
      loading={isPending}
      error={error ? "Impossibile caricare i dati dell'esercizio. Verifica la connessione e riprova." : null}
      onRetry={refetch}
      minHeight={400}
    >
      {data && <ExerciseEditor key={id} id={id} initial={data.exercise} />}
    </DataLoader>
  );
};

export default Insert;
