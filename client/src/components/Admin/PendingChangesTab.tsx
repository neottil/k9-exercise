// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { getPending, getPendingDetail, approveChange, rejectChange } from "../../api/exercises";
import { describeError } from "../../api/apiFetch";
import type { PendingSummary } from "../../interfaces/adminInterfaces";
import ExerciseDiff from "./ExerciseDiff";
import { useNotification } from "../../contexts/NotificationContext";

const PENDING_LIST_KEY = ["pending", "list"];

const PendingChangesTab = () => {
  // La lista porta il minimo per disegnare le card; il diff ha bisogno dei
  // documenti interi, caricati solo quando l'admin apre un elemento.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(true);

  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const { showSuccess, showError, showWarning } = useNotification();
  const queryClient = useQueryClient();

  const list = useQuery({
    queryKey: PENDING_LIST_KEY,
    queryFn: getPending,
  });

  const detail = useQuery({
    queryKey: ["pending", "detail", selectedId],
    queryFn: () => getPendingDetail(selectedId!),
    enabled: selectedId !== null,
  });

  // `null` significa 404: la lista è più vecchia del database, un altro admin
  // ha già deciso. Non è un errore da mostrare come tale — si avvisa e si
  // ricarica la lista, così la card sparisce. La selezione resta, e il pannello
  // di destra mostra il messaggio finché non se ne apre un'altra.
  useEffect(() => {
    if (detail.data === null) {
      showWarning("Questa modifica è già stata gestita da un altro amministratore");
      queryClient.invalidateQueries({ queryKey: PENDING_LIST_KEY });
    }
  }, [detail.data, showWarning, queryClient]);

  const approve = useMutation({
    mutationFn: ({ id, fieldsToApply }: { id: string; fieldsToApply: Record<string, unknown> }) =>
      approveChange(id, fieldsToApply),
    onSuccess: () => {
      setSelectedId(null);
      queryClient.invalidateQueries({ queryKey: PENDING_LIST_KEY });
      showSuccess("Modifica approvata con successo");
    },
    onError: (err) => {
      const { message, details } = describeError(err, "Errore durante l'approvazione della modifica");
      showError(message, details);
    },
  });

  const reject = useMutation({
    mutationFn: rejectChange,
    onSuccess: () => {
      setSelectedId(null);
      queryClient.invalidateQueries({ queryKey: PENDING_LIST_KEY });
      showSuccess("Modifica rifiutata");
    },
    onError: (err) => {
      const { message, details } = describeError(err, "Errore durante il rifiuto della modifica");
      showError(message, details);
    },
  });

  const handleSelectItem = (item: PendingSummary) => {
    setSelectedId(item.exercise.id);
    if (isMobile) setListOpen(false);
  };

  const items = list.data ?? [];

  const listCards = (
    <DataLoader
      loading={list.isPending}
      error={list.error ? "Impossibile caricare le modifiche in attesa." : null}
      onRetry={list.refetch}
      minHeight={120}
    >
      {items.length === 0 ? (
        <Box sx={{ p: 3, textAlign: "center" }}>
          <Typography color="text.secondary" variant="body2">
            Nessuna modifica in attesa
          </Typography>
        </Box>
      ) : (
        <>
          {items.map((item) => {
            const isSelected = selectedId === item.exercise.id;
            // Più nomi quando la proposta è passata per le mani di più utenti:
            // `change.user` da solo mostrerebbe l'ultimo, nascondendo chi
            // l'aveva aperta.
            const modifiedBy = item.contributors?.length
              ? item.contributors.join(", ")
              : item.change?.userUpdate || item.change?.user;
            const modifiedAt = item.change?.updatedAt
              ? new Date(item.change.updatedAt).toLocaleDateString("it-IT")
              : null;
            return (
              <Card
                key={item.exercise.id}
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
                      {item.exercise.type}
                    </Typography>
                    {item.exercise.variant && (
                      <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block", fontStyle: "italic" }}>
                        {item.exercise.variant}
                      </Typography>
                    )}
                    {modifiedBy && (
                      <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>
                        Da: {modifiedBy}
                      </Typography>
                    )}
                    {modifiedAt && (
                      <Typography variant="caption" color="text.secondary">
                        Il {modifiedAt}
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
            <Typography variant="subtitle1" sx={{ fontWeight: "bold" }}>Modifiche in attesa</Typography>
            {!list.isPending && (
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
          <Typography variant="subtitle1" sx={{ fontWeight: "bold" }}>Modifiche in attesa</Typography>
          {!list.isPending && (
            <Typography variant="caption" color="text.secondary">
              {items.length} {items.length === 1 ? "esercizio" : "esercizi"}
            </Typography>
          )}
        </Box>
        {listCards}
      </Box>

      {/* Pannello diff */}
      <Box sx={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column", minHeight: 0 }}>
        {!selectedId ? (
          <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 1 }}>
            <Typography color="text.secondary" variant="body1">Seleziona un esercizio dalla lista</Typography>
            <Typography color="text.disabled" variant="caption">per visualizzare le modifiche in attesa</Typography>
          </Box>
        ) : (
          <>
            <Divider />
            <Box sx={{ flex: 1, overflow: "hidden" }}>
              <DataLoader
                loading={detail.isPending}
                error={detail.error ? "Impossibile caricare il dettaglio della modifica." : null}
                onRetry={detail.refetch}
                minHeight={300}
              >
                {detail.data === null ? (
                  <Box sx={{ p: 3, textAlign: "center" }}>
                    <Typography color="text.secondary" variant="body2">
                      Questa modifica è già stata gestita da un altro amministratore.
                    </Typography>
                    <Typography color="text.disabled" variant="caption">
                      Seleziona un altro esercizio dalla lista.
                    </Typography>
                  </Box>
                ) : detail.data && (
                  <ExerciseDiff
                    key={selectedId}
                    item={detail.data}
                    onApprove={(fieldsToApply) => approve.mutate({ id: selectedId, fieldsToApply })}
                    onReject={() => reject.mutate(selectedId)}
                    loading={approve.isPending || reject.isPending}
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

export default PendingChangesTab;
