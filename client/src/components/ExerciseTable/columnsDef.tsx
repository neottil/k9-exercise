// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.

import { Chip, Typography } from "@mui/material";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import EditIcon from "@mui/icons-material/Edit";
import VisibilityIcon from "@mui/icons-material/Visibility";
import {
  GridColDef,
  GridColumnHeaderParams,
  GridRenderCellParams,
  getGridNumericOperators,
  getGridSingleSelectOperators,
  getGridStringOperators,
} from "@mui/x-data-grid";
import { NavigateFunction } from "react-router-dom";
import { Exercise } from "../../interfaces/exerciseInterfaces";
import WorkingAreaTable from "./WorkingAreaTable";
import BodyTargetTable from "./BodyTargetTable";

export const renderHeader = (params: GridColumnHeaderParams) => (
  <strong style={{ whiteSpace: "pre-wrap", overflowWrap: "break-word" }}>
    {params.colDef.headerName}
  </strong>
);

// Evita che DataGrid aggiunga il tooltip nativo (title) sulle celle di testo semplice.
// Il title viene impostato solo quando renderCell non è definita; wrappare in un
// fragment è sufficiente a segnalare che children non è undefined.
const noTooltip = ({ value }: GridRenderCellParams) => <>{value}</>;

// ─── Operatori di filtro ─────────────────────────────────────────────────────
// Con filterMode="server" il DataGrid non applica più nulla da solo: si limita
// a produrre un GridFilterModel che il server traduce in query Mongo. Gli
// operatori offerti qui devono quindi corrispondere esattamente a quelli che
// il server sa tradurre (FILTERABLE_COLUMNS in server/src/utils/gridQuery.ts):
// lasciare quelli di default significherebbe offrire all'utente voci di menu
// ("inizia con", "non contiene") che non filtrano nulla.

const pickOps = <T extends { value: string }>(ops: T[], allowed: string[]): T[] =>
  ops.filter((op) => allowed.includes(op.value));

const textOperators = pickOps(getGridStringOperators(), ["contains", "equals", "isAnyOf"]);
const anyOfOnly = pickOps(getGridStringOperators(), ["isAnyOf"]);
const numberOperators = pickOps(getGridNumericOperators(), [">=", "="]);
const singleSelectAnyOf = pickOps(getGridSingleSelectOperators(), ["isAnyOf"]);

const id: GridColDef = {
  field: "id",
  headerName: "Id",
  renderHeader,
  minWidth: 100,
};

const type: GridColDef = {
  field: "type",
  headerName: "Tipologia",
  headerClassName: "super-app-theme--header",
  renderHeader,
  filterOperators: textOperators,
  minWidth: 110,
  flex: 0.1,
};

/**
 * Factory che restituisce la colonna "Tipologia" con il bottone edit sovrapposto.
 * Riceve navigate come parametro perché è un hook non usabile fuori dai componenti.
 * In ExerciseTable va chiamata dentro useMemo([navigate]).
 */
export const createTypeColumn = (navigate: NavigateFunction): GridColDef => ({
  ...type,
  renderCell: ({ row }: { row: Exercise }) => (
    <Box
      sx={{
        position: "relative",
        width: "100%",
        height: "100%",
        minHeight: 52,
        pt: 0.5,
      }}
    >
      {row.type}
      <IconButton
        className="edit-action"
        size="small"
        sx={{
          position: "absolute",
          bottom: 5,
          left: 4,
          zIndex: 2,
          bgcolor: "primary.main",
          color: "white",
          border: 1,
          borderColor: "primary.main",
          p: "3px",
          "&:hover": {
            bgcolor: "grey.300",
            color: "text.primary",
            borderColor: "grey.300",
          },
        }}
        onClick={(e) => {
          e.stopPropagation();
          navigate(`/update/${row.id}`);
        }}
        title="Modifica esercizio"
      >
        <EditIcon sx={{ fontSize: 16 }} />
      </IconButton>
    </Box>
  ),
});

/**
 * Factory per la colonna "Immagini": mostra l'icona occhio solo se l'esercizio
 * ha immagini; al click apre la modale a carosello tramite il callback onView.
 */
export const createImagesColumn = (onView: (exercise: Exercise) => void): GridColDef => ({
  field: "images",
  headerName: "Immagini",
  headerClassName: "super-app-theme--header",
  renderHeader,
  filterable: false,
  sortable: false,
  // Contenuto: solo icona occhio (o niente) → colonna a larghezza fissa, non
  // deve contendersi spazio con Attrezzi/Descrizione.
  width: 82,
  renderCell: ({ row }: { row: Exercise }) =>
    row.images?.length ? (
      <IconButton
        size="small"
        color="primary"
        onClick={(e) => {
          e.stopPropagation();
          onView(row);
        }}
        title={`Visualizza ${row.images.length} immagin${row.images.length === 1 ? "e" : "i"}`}
      >
        <VisibilityIcon fontSize="small" />
      </IconButton>
    ) : null,
});

const variant: GridColDef = {
  field: "variant",
  headerName: "Variante",
  headerClassName: "super-app-theme--header",
  renderHeader,
  renderCell: noTooltip,
  filterOperators: textOperators,
  minWidth: 110,
  flex: 0.1,
};

const description: GridColDef = {
  field: "description",
  sortable: false,
  // Testo lungo e libero: un filtro per uguaglianza non serve a nessuno e uno
  // per sottostringa sarebbe di fatto una ricerca full-text, fuori scope.
  filterable: false,
  headerName: "Descrizione",
  headerClassName: "super-app-theme--header",
  renderHeader,
  renderCell: noTooltip,
  minWidth: 300,
  flex: 0.1,
};

const tools: GridColDef = {
  field: "tools",
  sortable: false,
  // Campo array: Mongo applica la condizione elemento per elemento, quindi
  // "contiene"/"uguale a" hanno il significato atteso senza codice dedicato.
  filterOperators: textOperators,
  headerName: "Attrezzi",
  headerClassName: "super-app-theme--header",
  renderHeader,
  minWidth: 80,
  renderCell: ({ row }: { row: Exercise }) =>
    row.tools?.map((tool) => <Chip key={tool} label={tool} color="primary" sx={{ m: 0.5 }} />),
  // flex aumentato: lo spazio liberato da Difficoltà/Livello/Immagini (ora a
  // larghezza fissa) va qui, dove i chip più lunghi (es. "Balance disc")
  // venivano troncati.
  flex: 0.6,
};

const setup: GridColDef = {
  field: "setup",
  sortable: false,
  filterable: false,
  headerName: "Setup",
  headerClassName: "super-app-theme--header",
  renderHeader,
  renderCell: noTooltip,
  minWidth: 300,
  flex: 0.1,
};

const workingAreas: GridColDef = {
  field: "workingAreas",
  filterable: false,
  sortable: false,
  headerName: "Area Target",
  headerClassName: "super-app-theme--header",
  renderHeader,
  minWidth: 180,
  renderCell: WorkingAreaTable,
  flex: 1,
};

const bodyTargets: GridColDef = {
  field: "bodyTargets",
  filterable: false,
  sortable: false,
  headerName: "Body Target",
  headerClassName: "super-app-theme--header",
  renderHeader,
  minWidth: 180,
  renderCell: BodyTargetTable,
  flex: 1,
};

const movementPlan: GridColDef = {
  field: "movementPlan",
  sortable: false,
  // Insieme chiuso di valori (Mediano/Trasverso/Dorsale): il solo "è uno di"
  // copre ogni ricerca sensata, e restituisce una selezione multipla.
  filterOperators: anyOfOnly,
  headerName: "Piano di Movimento",
  headerClassName: "super-app-theme--header",
  renderHeader,
  minWidth: 105,
  renderCell: ({ row }: { row: Exercise }) =>
    row.movementPlan?.map((plan) => <Chip key={plan} label={plan} color="primary" sx={{ m: 0.5 }} />),
  flex: 0.1,
};

const difficultyLevel: GridColDef = {
  field: "difficultyLevel",
  type: "number",
  headerName: "Difficoltà",
  headerClassName: "super-app-theme--header",
  renderHeader,
  renderCell: noTooltip,
  // ">=" è l'operatore utile ("almeno questa difficoltà"), "=" quello esatto:
  // gli stessi due già usati dai filtri Area/Body target.
  filterOperators: numberOperators,
  // Contenuto: una sola cifra (0-5) → larghezza fissa, l'header va a capo
  // grazie a renderHeader (whiteSpace: pre-wrap) quindi non serve spazio extra.
  width: 76,
};

/**
 * Colonna "Livello". Filtrabile solo dai CTS: un istruttore BSS vede per
 * definizione i soli esercizi BSS, quindi il filtro sarebbe un no-op — e
 * lasciarglielo suggerirebbe che esista un modo di vedere anche gli altri.
 * Il server scarta comunque il filtro per chi non è CTS: qui si evita solo di
 * offrirlo, non è questo il controllo che conta.
 */
export const createInstructorLevelColumn = (isCTS: boolean): GridColDef => ({
  ...instructorLevel,
  filterable: isCTS,
});

const instructorLevel: GridColDef = {
  field: "instructorLevel",
  type: "singleSelect",
  valueOptions: ["BSS", "CTS"],
  filterOperators: singleSelectAnyOf,
  headerName: "Livello",
  headerClassName: "super-app-theme--header",
  renderHeader,
  // Contenuto: chip "BSS" o "CTS", mai più lungo di così → larghezza fissa.
  width: 76,
  renderCell: ({ value }: GridRenderCellParams) =>
    value ? (
      <Chip
        label={value as string}
        size="small"
        color={value === "CTS" ? "warning" : "primary"}
      />
    ) : (
      <Typography variant="body2" color="text.disabled">—</Typography>
    ),
};

export {
  id,
  type,
  variant,
  description,
  tools,
  setup,
  workingAreas,
  bodyTargets,
  movementPlan,
  difficultyLevel,
};
