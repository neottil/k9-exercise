// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.
//
// Traduzione del `GridFilterModel` / `GridSortModel` di MUI X DataGrid in
// filtro e ordinamento MongoDB, per la lista esercizi paginata lato server.
//
// Principio: nulla che arrivi dal client viene usato come chiave o come
// operatore Mongo. Campi e operatori sono presi da una whitelist statica, i
// valori sono coercizzati (numeri) o messi in escape (regex). Un item non
// riconosciuto viene scartato senza rifiutare la richiesta con un 400: la
// griglia deve continuare a funzionare anche se una versione futura di MUI
// introduce un operatore che qui non è ancora mappato.
//
// Scartato non vuol dire silenzioso: ogni item buttato via viene loggato a
// livello warn in ogni ambiente, produzione inclusa. È l'unico segnale che
// resta di un filtro che l'utente ha impostato e che non ha avuto effetto —
// senza, un disallineamento tra UI e whitelist si manifesterebbe solo come
// "il filtro non funziona" senza traccia da nessuna parte.

import { logger } from "./logger.js";

type ColumnKind = "text" | "array" | "number" | "enum";

interface ColumnSpec {
  kind: ColumnKind;
  ops: readonly string[];
  /** Solo per kind "enum": valori ammessi. */
  values?: readonly string[];
}

/**
 * Colonne filtrabili e operatori ammessi per ciascuna.
 * Fuori da qui: `description`, `setup` e `images` (non filtrabili per scelta),
 * `workingArea`/`bodyTarget` (hanno già i filtri dedicati del pannello
 * StatBars, vedi buildMongoFilter in routes/exercises.ts).
 */
export const FILTERABLE_COLUMNS: Record<string, ColumnSpec> = {
  type:            { kind: "text",   ops: ["contains", "equals", "isAnyOf"] },
  variant:         { kind: "text",   ops: ["contains", "equals", "isAnyOf"] },
  tools:           { kind: "array",  ops: ["contains", "equals", "isAnyOf"] },
  movementPlan:    { kind: "array",  ops: ["isAnyOf"] },
  difficultyLevel: { kind: "number", ops: [">=", "="] },
  instructorLevel: { kind: "enum",   ops: ["isAnyOf"], values: ["BSS", "CTS"] },
};

/** Campi su cui è ammesso l'ordinamento richiesto dalla UI. */
const SORTABLE_FIELDS = ["type", "variant", "difficultyLevel", "instructorLevel"];

/**
 * Ordinamento di default: tipologia alfabetica, difficoltà crescente
 * all'interno della stessa tipologia, variante a parità di entrambe.
 * È già un ordine totale (l'unique parziale { type, variant } garantisce che
 * non esistano due esercizi visibili con la stessa coppia), quindi NON serve
 * il tiebreaker su _id — che anzi renderebbe l'ordinamento non più coperto
 * dall'indice { type, difficultyLevel, variant }.
 */
const DEFAULT_SORT: Record<string, 1 | -1> = { type: 1, difficultyLevel: 1, variant: 1 };

const MAX_FILTER_ITEMS = 10;
const MAX_VALUE_LENGTH = 100;

const RE_META = /[.*+?^${}()|[\]\\]/g;
const escapeRegex = (value: string): string => value.replace(RE_META, "\\$&");

const asString = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_VALUE_LENGTH) return null;
  return trimmed;
};

/** Valori ammessi per isAnyOf: array di stringhe non vuote, deduplicato. */
const asStringList = (value: unknown, allowed?: readonly string[]): string[] | null => {
  if (!Array.isArray(value)) return null;
  const list = [
    ...new Set(
      value
        .map(asString)
        .filter((v): v is string => v !== null)
        .filter((v) => !allowed || allowed.includes(v))
    ),
  ];
  return list.length > 0 ? list.slice(0, MAX_FILTER_ITEMS) : null;
};

/**
 * Traduce un singolo item del filter model. `null` = item da scartare.
 *
 * Nota sui campi array (`tools`, `movementPlan`): non serve una traduzione
 * dedicata. Mongo applica la condizione elemento per elemento, quindi
 * `{ tools: "Balance disc" }` matcha se l'array contiene quel valore e
 * `{ tools: { $regex } }` se un elemento qualsiasi soddisfa la regex.
 */
const discard = (reason: string, item: unknown): null => {
  logger.warn(`[gridQuery] filtro scartato (${reason}):`, JSON.stringify(item));
  return null;
};

/** Il DataGrid manda l'item appena si sceglie l'operatore, prima che l'utente digiti. */
const isEmptyValue = (value: unknown): boolean =>
  value === undefined || value === null || value === "" ||
  (Array.isArray(value) && value.length === 0);

const translateItem = (item: unknown): object | null => {
  if (typeof item !== "object" || item === null) return discard("item non valido", item);
  const { field, operator, value } = item as {
    field?: unknown;
    operator?: unknown;
    value?: unknown;
  };

  if (typeof field !== "string" || typeof operator !== "string") {
    return discard("campo o operatore mancante", item);
  }
  const spec = FILTERABLE_COLUMNS[field];
  if (!spec) return discard(`campo '${field}' non filtrabile`, item);
  if (!spec.ops.includes(operator)) {
    return discard(`operatore '${operator}' non ammesso su '${field}'`, item);
  }

  // Filtro ancora incompleto: è uno stato normale della UI, non un errore.
  if (isEmptyValue(value)) return null;

  if (operator === "isAnyOf") {
    const values = asStringList(value, spec.values);
    return values ? { [field]: { $in: values } } : discard("nessun valore ammesso", item);
  }

  if (spec.kind === "number") {
    const num = parseFloat(value as string);
    if (isNaN(num)) return discard("valore non numerico", item);
    return operator === "=" ? { [field]: num } : { [field]: { $gte: num } };
  }

  const text = asString(value);
  if (!text) return discard("valore non valido o troppo lungo", item);

  // "equals" resta un confronto diretto: l'insensibilità a maiuscole e accenti
  // arriva dalla collation applicata alla query (vedi IT_COLLATION), che a
  // differenza di una regex può anche usare gli indici.
  if (operator === "equals") return { [field]: text };

  // "contains": la collation non si applica alle regex, quindi il case-insensitive
  // va chiesto esplicitamente con $options: "i".
  return { [field]: { $regex: escapeRegex(text), $options: "i" } };
};

/**
 * Traduce il `GridFilterModel` serializzato come JSON nel query param `filter`.
 * Restituisce `{}` se non c'è nulla di applicabile.
 *
 * `excludeFields` serve al filtro su `instructorLevel`, che un istruttore BSS
 * non deve poter usare: la visibilità per livello è imposta dal server e non
 * può essere allargata da un filtro di colonna.
 */
export const buildGridFilter = (
  rawFilter: unknown,
  excludeFields: readonly string[] = []
): object => {
  if (typeof rawFilter !== "string" || !rawFilter) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawFilter);
  } catch {
    logger.warn("[gridQuery] filter model non deserializzabile:", rawFilter.slice(0, 200));
    return {};
  }
  if (typeof parsed !== "object" || parsed === null) {
    logger.warn("[gridQuery] filter model non è un oggetto:", rawFilter.slice(0, 200));
    return {};
  }

  const { items, logicOperator } = parsed as { items?: unknown; logicOperator?: unknown };
  if (!Array.isArray(items)) {
    logger.warn("[gridQuery] filter model senza items:", rawFilter.slice(0, 200));
    return {};
  }

  if (items.length > MAX_FILTER_ITEMS) {
    logger.warn(`[gridQuery] ${items.length} filtri ricevuti, applicati i primi ${MAX_FILTER_ITEMS}`);
  }

  const conditions = items
    .slice(0, MAX_FILTER_ITEMS)
    .filter((item) => {
      const field = (item as { field?: unknown } | null)?.field;
      if (typeof field === "string" && excludeFields.includes(field)) {
        // Non è un errore del client: è un filtro che questo utente non ha il
        // diritto di applicare. Va comunque tracciato.
        logger.warn(`[gridQuery] filtro su '${field}' non consentito a questo utente`);
        return false;
      }
      return true;
    })
    .map(translateItem)
    .filter((c): c is object => c !== null);

  if (conditions.length === 0) return {};
  return logicOperator === "or" ? { $or: conditions } : { $and: conditions };
};

/**
 * Traduce il `GridSortModel` (già scomposto in campo + direzione dal client).
 * Fuori whitelist o assente → ordinamento di default.
 */
export const buildSort = (
  sortField: unknown,
  sortDir: unknown
): Record<string, 1 | -1> => {
  if (typeof sortField !== "string" || !SORTABLE_FIELDS.includes(sortField)) {
    return DEFAULT_SORT;
  }
  const direction: 1 | -1 = sortDir === "desc" ? -1 : 1;
  // Tiebreaker obbligatorio: nessuno dei campi ordinabili singolarmente è
  // univoco (`instructorLevel` ha due soli valori), e con skip/limit un ordine
  // non totale fa comparire la stessa riga su due pagine diverse.
  return { [sortField]: direction, _id: 1 };
};

/** Parametri di paginazione, con limiti duri: `limit` non è negoziabile dal client. */
export const buildPagination = (
  rawSkip: unknown,
  rawLimit: unknown
): { skip: number; limit: number } => {
  const skip = Math.max(0, Math.trunc(Number(rawSkip)) || 0);
  const parsedLimit = Math.trunc(Number(rawLimit));
  const limit = isNaN(parsedLimit) || parsedLimit <= 0 ? 25 : Math.min(parsedLimit, 100);
  return { skip, limit };
};
