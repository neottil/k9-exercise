// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.

import { useEffect, useState } from "react";
import {
  Box,
  CircularProgress,
  Dialog,
  DialogContent,
  IconButton,
  Typography,
} from "@mui/material";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import CloseIcon from "@mui/icons-material/Close";
import BrokenImageIcon from "@mui/icons-material/BrokenImage";
import { type ExerciseImage } from "../../interfaces/exerciseInterfaces";
import { fetchExerciseImage } from "../../api/exercises";

export interface ImagesModalProps {
  open: boolean;
  exerciseId: string;
  images: ExerciseImage[];
  onClose: () => void;
  /** Immagine su cui aprire il carosello (es. quella su cui si è cliccato). Default: 0. */
  initialIndex?: number;
}

/**
 * Carosello vero e proprio, montato solo a modale aperta.
 *
 * Non usa TanStack Query di proposito: qui non si mette in cache un JSON, si
 * creano object URL, che sono risorse del browser da revocare quando la modale
 * si chiude. È esattamente il caso in cui un effetto con cleanup è lo strumento
 * giusto — e infatti nessuna `setState` viene chiamata in modo sincrono nel
 * corpo dell'effetto: `urls === null` significa "sto ancora caricando", e
 * l'indice iniziale arriva dall'inizializzatore di `useState` grazie al
 * rimontaggio.
 */
const ImagesCarousel = ({ exerciseId, images, onClose, initialIndex = 0 }: Omit<ImagesModalProps, "open">) => {
  const [urls, setUrls] = useState<(string | null)[] | null>(null);
  const [index, setIndex] = useState(initialIndex);

  useEffect(() => {
    let active = true;
    const created: string[] = [];

    Promise.all(
      images.map((img) =>
        fetchExerciseImage(exerciseId, img.id)
          .then((blob) => {
            const url = URL.createObjectURL(blob);
            created.push(url);
            return url;
          })
          .catch(() => null)
      )
    ).then((result) => {
      if (!active) {
        created.forEach((u) => URL.revokeObjectURL(u));
        return;
      }
      setUrls(result);
    });

    return () => {
      active = false;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [exerciseId, images]);

  const loading = urls === null;
  const count = images.length;
  const prev = () => setIndex((i) => (i - 1 + count) % count);
  const next = () => setIndex((i) => (i + 1) % count);
  const currentUrl = urls?.[index];

  return (
    <DialogContent sx={{ p: 1 }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {count > 0 ? `${index + 1} / ${count}` : "Nessuna immagine"}
          </Typography>
          <IconButton size="small" onClick={onClose} title="Chiudi">
            <CloseIcon />
          </IconButton>
        </Box>

        <Box
          sx={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            minHeight: 320,
            bgcolor: "action.hover",
            borderRadius: 1,
          }}
        >
          {loading ? (
            <CircularProgress />
          ) : currentUrl ? (
            <Box
              component="img"
              src={currentUrl}
              alt={images[index]?.filename ?? `Immagine ${index + 1}`}
              sx={{ maxWidth: "100%", maxHeight: "70vh", objectFit: "contain", display: "block" }}
            />
          ) : (
            <Box sx={{ textAlign: "center", color: "text.disabled" }}>
              <BrokenImageIcon sx={{ fontSize: 48 }} />
              <Typography variant="body2">Immagine non disponibile</Typography>
            </Box>
          )}

          {count > 1 && !loading && (
            <>
              <IconButton
                onClick={prev}
                sx={{ position: "absolute", left: 8, bgcolor: "rgba(0,0,0,0.4)", color: "white", "&:hover": { bgcolor: "rgba(0,0,0,0.6)" } }}
                title="Precedente"
              >
                <ChevronLeftIcon />
              </IconButton>
              <IconButton
                onClick={next}
                sx={{ position: "absolute", right: 8, bgcolor: "rgba(0,0,0,0.4)", color: "white", "&:hover": { bgcolor: "rgba(0,0,0,0.6)" } }}
                title="Successiva"
              >
                <ChevronRightIcon />
              </IconButton>
            </>
          )}
        </Box>
    </DialogContent>
  );
};

/**
 * Modale a carosello: scarica le immagini dell'esercizio all'apertura e le
 * tiene in memoria finché resta aperta.
 *
 * Il contenuto è montato solo quando `open` è vero, con `key` su esercizio e
 * indice iniziale: chiudere e riaprire su un altro esercizio rimonta il
 * carosello, che riparte da capo senza dover risincronizzare nulla.
 */
const ImagesModal = ({ open, exerciseId, images, onClose, initialIndex = 0 }: ImagesModalProps) => (
  <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
    {open && (
      <ImagesCarousel
        key={`${exerciseId}:${initialIndex}`}
        exerciseId={exerciseId}
        images={images}
        onClose={onClose}
        initialIndex={initialIndex}
      />
    )}
  </Dialog>
);

export default ImagesModal;
