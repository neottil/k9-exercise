// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.
//
// La traduzione GridFilterModel → Mongo è l'unico punto in cui una struttura
// annidata arrivata dal client diventa una query: i test qui coprono soprattutto
// ciò che NON deve passare.

import { describe, it, expect } from "vitest";
import { buildGridFilter, buildSort, buildPagination } from "../../src/utils/gridQuery.js";

const model = (
  items: { field: string; operator: string; value?: unknown }[],
  logicOperator: "and" | "or" = "and"
) => JSON.stringify({ items, logicOperator });

describe("buildGridFilter", () => {
  it("mette in escape i metacaratteri regex del valore cercato", () => {
    const filter = buildGridFilter(model([{ field: "type", operator: "contains", value: "a.*b" }]));
    expect(filter).toEqual({ $and: [{ type: { $regex: "a\\.\\*b", $options: "i" } }] });
  });

  it("scarta campi fuori whitelist", () => {
    // "user" non è filtrabile: nessuna condizione deve finire nella query.
    expect(buildGridFilter(model([{ field: "user", operator: "equals", value: "x" }]))).toEqual({});
    expect(buildGridFilter(model([{ field: "$where", operator: "equals", value: "1" }]))).toEqual({});
  });

  it("scarta operatori non mappati sul campo", () => {
    expect(buildGridFilter(model([{ field: "type", operator: "startsWith", value: "x" }]))).toEqual({});
    // movementPlan ammette il solo isAnyOf
    expect(buildGridFilter(model([{ field: "movementPlan", operator: "contains", value: "x" }]))).toEqual({});
  });

  it("scarta i valori non ammessi di un campo enum", () => {
    expect(
      buildGridFilter(model([{ field: "instructorLevel", operator: "isAnyOf", value: ["BSS", "ROOT"] }]))
    ).toEqual({ $and: [{ instructorLevel: { $in: ["BSS"] } }] });
    expect(
      buildGridFilter(model([{ field: "instructorLevel", operator: "isAnyOf", value: ["ROOT"] }]))
    ).toEqual({});
  });

  it("coercizza i campi numerici e scarta i non numeri", () => {
    expect(buildGridFilter(model([{ field: "difficultyLevel", operator: ">=", value: "3" }])))
      .toEqual({ $and: [{ difficultyLevel: { $gte: 3 } }] });
    // Un oggetto al posto del numero è il tentativo classico di iniezione
    // (?difficultyLevel[$gt]=0): parseFloat lo neutralizza.
    expect(buildGridFilter(model([{ field: "difficultyLevel", operator: "=", value: { $gt: 0 } }])))
      .toEqual({});
  });

  it("rispetta excludeFields", () => {
    const raw = model([{ field: "instructorLevel", operator: "isAnyOf", value: ["CTS"] }]);
    expect(buildGridFilter(raw, ["instructorLevel"])).toEqual({});
  });

  it("usa $or solo quando richiesto, senza mai restituire chiavi a livello radice", () => {
    const raw = model(
      [
        { field: "type", operator: "equals", value: "Alfa" },
        { field: "variant", operator: "equals", value: "B" },
      ],
      "or"
    );
    expect(buildGridFilter(raw)).toEqual({ $or: [{ type: "Alfa" }, { variant: "B" }] });
  });

  it("ignora un JSON malformato o assente", () => {
    expect(buildGridFilter("{non-json")).toEqual({});
    expect(buildGridFilter(undefined)).toEqual({});
    expect(buildGridFilter({ items: [] })).toEqual({});
  });
});

describe("buildSort", () => {
  it("usa l'ordinamento di default, senza tiebreaker, per i campi non ordinabili", () => {
    // Il default { type, difficultyLevel, variant } è già un ordine totale e
    // deve restare coperto dall'indice: aggiungere _id lo renderebbe un sort
    // in memoria.
    expect(buildSort("description", "asc")).toEqual({ type: 1, difficultyLevel: 1, variant: 1 });
    expect(buildSort(undefined, undefined)).toEqual({ type: 1, difficultyLevel: 1, variant: 1 });
  });

  it("aggiunge il tiebreaker su _id agli ordinamenti scelti dall'utente", () => {
    expect(buildSort("instructorLevel", "desc")).toEqual({ instructorLevel: -1, _id: 1 });
    expect(buildSort("type", "asc")).toEqual({ type: 1, _id: 1 });
  });
});

describe("buildPagination", () => {
  it("applica i default e i limiti", () => {
    expect(buildPagination(undefined, undefined)).toEqual({ skip: 0, limit: 25 });
    expect(buildPagination("40", "10")).toEqual({ skip: 40, limit: 10 });
    expect(buildPagination("-5", "0")).toEqual({ skip: 0, limit: 25 });
    // Il client non può chiedere l'intero catalogo in un colpo solo.
    expect(buildPagination("0", "5000")).toEqual({ skip: 0, limit: 100 });
  });
});
