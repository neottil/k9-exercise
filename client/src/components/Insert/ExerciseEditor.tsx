// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.
//
// Form di inserimento/modifica. Riceve i valori iniziali già pronti: chi lo
// monta (insert.tsx) si occupa del caricamento. La separazione serve a poter
// inizializzare lo stato locale direttamente da `initial`, senza un effetto che
// copi i dati del server dentro lo stato quando arrivano.

import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { v4 as uuid } from "uuid";
import { Box, Button } from "@mui/material";
import { Exercise } from "../../interfaces/exerciseInterfaces";
import { validate } from "./validationFunction";
import { createExercise as createExerciseApi, updateExercise as updateExerciseApi } from "../../api/exercises";
import { describeError } from "../../api/apiFetch";
import { deepCopy } from "../../utils/objectUtils";
import { useNotification } from "../../contexts/NotificationContext";
import ExerciseForm from "./ExerciseForm";

interface ExerciseEditorProps {
  /** Valori iniziali del form. Va montato con `key` sull'id per ripartire da zero. */
  initial: Exercise;
  /** Presente in modifica, assente in inserimento. */
  id?: string;
}

const ExerciseEditor = ({ initial, id }: ExerciseEditorProps) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showSuccess, showError, showErrors } = useNotification();

  const [exerciseToSave, setExerciseToSave] = useState<Exercise>(() => deepCopy(initial));
  const [newImages, setNewImages] = useState<File[]>([]);

  const updateExerciseToSave = useCallback((name: string, value: string | string[] | number) => {
    setExerciseToSave((prevState) => {
      const updatedState = { ...prevState };
      const keys = name.split(".");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let temp: any = updatedState;
      for (let i = 0; i < keys.length - 1; i++) {
        temp = temp[keys[i]];
      }
      temp[keys[keys.length - 1]] = value;
      return updatedState;
    });
  }, []);

  // Aggiunge nuovi file immagine (già compressi da ImagesField).
  const onAddImages = useCallback((files: File[]) => {
    setNewImages((prev) => [...prev, ...files]);
  }, []);

  // Rimuove un nuovo file non ancora caricato.
  const onRemoveNewImage = useCallback((index: number) => {
    setNewImages((prev) => prev.filter((_, i) => i !== index));
  }, []);

  // Rimuove un'immagine già esistente: togliere il riferimento è sufficiente,
  // il file fisico verrà raccolto dal garbage collector lato server.
  const onRemoveExistingImage = useCallback((imageId: string) => {
    setExerciseToSave((prev) => ({
      ...prev,
      images: (prev.images ?? []).filter((img) => img.id !== imageId),
    }));
  }, []);

  const save = useMutation({
    mutationFn: (exercise: Exercise) =>
      id ? updateExerciseApi(id, exercise, newImages) : createExerciseApi(exercise, newImages),
    onSuccess: () => {
      // La lista in Home e il dettaglio di questo esercizio non sono più
      // attuali: al rientro vanno ricaricati.
      queryClient.invalidateQueries({ queryKey: ["exercises"] });
      showSuccess("Esercizio salvato correttamente");
      setTimeout(() => navigate("/"), 1000);
    },
    onError: (err) => {
      const { message, details } = describeError(err, "Errore durante il salvataggio");
      showError(message, details);
    },
  });

  const onClickSave = () => {
    const errors: Error[] = validate(exerciseToSave);
    if (errors.length > 0) {
      showErrors(errors.map((e) => e.message));
      return;
    }
    // L'id si assegna qui, non nello stato prima di salvare: serve subito alla
    // chiamata, e passarlo alla mutation evita di dover attendere un render.
    const toSave = exerciseToSave.id ? exerciseToSave : { ...exerciseToSave, id: uuid() };
    setExerciseToSave(toSave);
    save.mutate(toSave);
  };

  return (
    <Box sx={{ m: 1 }}>
      <ExerciseForm
        exercise={exerciseToSave}
        onChange={updateExerciseToSave}
        newImages={newImages}
        onAddImages={onAddImages}
        onRemoveExistingImage={onRemoveExistingImage}
        onRemoveNewImage={onRemoveNewImage}
      />
      <Box sx={{ my: 2 }}>
        <Button fullWidth variant="contained" onClick={onClickSave} disabled={save.isPending}>
          Salva
        </Button>
      </Box>
    </Box>
  );
};

export default ExerciseEditor;
