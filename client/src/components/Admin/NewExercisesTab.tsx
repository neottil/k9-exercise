// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.

import { useCallback, useEffect, useState } from "react";
import {
  Box,
  Card,
  CardActionArea,
  CardContent,
  Collapse,
  Divider,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import DataLoader from "../DataLoader";
import { getNewExercises, getExerciseById, approveExercise, rejectExercise } from "../../api/exercises";
import { describeError } from "../../api/apiFetch";
import type { NewExerciseSummary } from "../../interfaces/adminInterfaces";
import type { Exercise } from "../../interfaces/exerciseInterfaces";
import NewExerciseDetail from "./NewExerciseDetail";
import { useNotification } from "../../contexts/NotificationContext";

const NewExercisesTab = () => {
  const [items, setItems] = useState<NewExerciseSummary[]>([]);
  // Come per le modifiche: la lista porta il minimo, il form di dettaglio
  // carica l'esercizio completo alla selezione.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Exercise | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const { showSuccess, showError } = useNotification();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getNewExercises();
      setItems(data);
    } catch {
      setError("Impossibile caricare i nuovi esercizi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    setSelectedId((prev) => (prev === id ? null : prev));
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      setDetail(await getExerciseById(id));
    } catch {
      setDetailError("Impossibile caricare il dettaglio dell'esercizio.");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleSelectItem = (item: NewExerciseSummary) => {
    setSelectedId(item.id);
    setDetail(null);
    loadDetail(item.id);
    if (isMobile) setListOpen(false);
  };

  const handleApprove = async (editedExercise: Exercise) => {
    if (!selectedId) return;
    setActionLoading(true);
    try {
      await approveExercise(selectedId, editedExercise);
      removeItem(selectedId);
      showSuccess("Esercizio approvato con successo");
    } catch (err) {
      const { message, details } = describeError(err, "Errore durante l'approvazione dell'esercizio");
      showError(message, details);
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async () => {
    if (!selectedId) return;
    setActionLoading(true);
    try {
      await rejectExercise(selectedId);
      removeItem(selectedId);
      showSuccess("Esercizio rifiutato");
    } catch (err) {
      const { message, details } = describeError(err, "Errore durante il rifiuto dell'esercizio");
      showError(message, details);
    } finally {
      setActionLoading(false);
    }
  };

  const listCards = (
    <DataLoader loading={loading} error={error} onRetry={load} minHeight={120}>
      {items.length === 0 ? (
        <Box sx={{ p: 3, textAlign: "center" }}>
          <Typography color="text.secondary" variant="body2">
            Nessun nuovo esercizio in attesa
          </Typography>
        </Box>
      ) : (
        <>
          {items.map((item) => {
            const isSelected = selectedId === item.id;
            const submittedAt = item.createdAt
              ? new Date(item.createdAt).toLocaleDateString("it-IT")
              : null;
            return (
              <Card
                key={item.id}
                variant="outlined"
                sx={{
                  m: 1,
                  borderColor: isSelected ? "primary.main" : "divider",
                  borderLeftWidth: isSelected ? 4 : 1,
                  borderRadius: 1,
                }}
              >
                <CardActionArea onClick={() => handleSelectItem(item)}>
                  <CardContent sx={{ py: 1.5, px: 2 }}>
                    <Typography variant="body1" noWrap sx={{ fontWeight: "bold" }}>
                      {item.type}
                    </Typography>
                    {item.variant && (
                      <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block", fontStyle: "italic" }}>
                        {item.variant}
                      </Typography>
                    )}
                    {item.user && (
                      <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>
                        Da: {item.user}
                      </Typography>
                    )}
                    {submittedAt && (
                      <Typography variant="caption" color="text.secondary">
                        Il {submittedAt}
                      </Typography>
                    )}
                  </CardContent>
                </CardActionArea>
              </Card>
            );
          })}
        </>
      )}
    </DataLoader>
  );

  return (
    <Box sx={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: { xs: "column", md: "row" } }}>

      {/* Mobile: lista collassabile */}
      <Box
        sx={{
          display: { xs: "flex", md: "none" },
          flexDirection: "column",
          flexShrink: 0,
          borderBottom: 1,
          borderColor: "divider",
        }}
      >
        <Box
          sx={{ px: 2, py: 1.5, display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", userSelect: "none" }}
          onClick={() => setListOpen((o) => !o)}
        >
          <Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: "bold" }}>Nuovi esercizi</Typography>
            {!loading && (
              <Typography variant="caption" color="text.secondary">
                {items.length} {items.length === 1 ? "esercizio" : "esercizi"}
              </Typography>
            )}
          </Box>
          {listOpen ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
        </Box>
        <Collapse in={listOpen}>
          <Box sx={{ maxHeight: "40vh", overflowY: "auto" }}>{listCards}</Box>
        </Collapse>
      </Box>

      {/* Desktop: pannello fisso a sinistra */}
      <Box
        sx={{
          display: { xs: "none", md: "flex" },
          width: 300,
          flexShrink: 0,
          borderRight: 1,
          borderColor: "divider",
          flexDirection: "column",
          overflowY: "auto",
        }}
      >
        <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider", display: "flex", alignItems: "baseline", gap: 1 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: "bold" }}>Nuovi esercizi</Typography>
          {!loading && (
            <Typography variant="caption" color="text.secondary">
              {items.length} {items.length === 1 ? "esercizio" : "esercizi"}
            </Typography>
          )}
        </Box>
        {listCards}
      </Box>

      {/* Pannello dettaglio */}
      <Box sx={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column", minHeight: 0 }}>
        {!selectedId ? (
          <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 1 }}>
            <Typography color="text.secondary" variant="body1">Seleziona un esercizio dalla lista</Typography>
            <Typography color="text.disabled" variant="caption">per visualizzare il dettaglio</Typography>
          </Box>
        ) : (
          <>
            <Divider />
            <Box sx={{ flex: 1, overflow: "hidden" }}>
              <DataLoader
                loading={detailLoading}
                error={detailError}
                onRetry={() => loadDetail(selectedId)}
                minHeight={300}
              >
                {detail && (
                  <NewExerciseDetail
                    key={selectedId}
                    exercise={detail}
                    onApprove={handleApprove}
                    onReject={handleReject}
                    loading={actionLoading}
                  />
                )}
              </DataLoader>
            </Box>
          </>
        )}
      </Box>

    </Box>
  );
};

export default NewExercisesTab;
