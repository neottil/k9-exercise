// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import type { Express } from "express";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { connectTestDb, disconnectTestDb, clearCollections } from "../helpers/db.js";
import { createExercise } from "../helpers/fixtures.js";
import { loginAs } from "../helpers/authClient.js";

let app: Express;

beforeAll(async () => {
  const uri = await connectTestDb();
  app = createApp({ mongoUri: uri });
});

afterEach(clearCollections);
afterAll(disconnectTestDb);

const typesOf = (body: { rows: { type: string }[] }) => body.rows.map((e) => e.type);

// Serializza un GridFilterModel come lo manda il client (query param `filter`).
const filterParam = (
  items: { field: string; operator: string; value?: unknown }[],
  logicOperator: "and" | "or" = "and"
) => encodeURIComponent(JSON.stringify({ items, logicOperator }));

describe("GET /api/exercises", () => {
  it("ordina per tipologia, poi difficoltà, poi variante, e nasconde gli esercizi CTS a un utente BSS", async () => {
    await createExercise({ type: "Zeta", variant: "B", difficultyLevel: 1, instructorLevel: "BSS" });
    await createExercise({ type: "Alfa", variant: "B", difficultyLevel: 2, instructorLevel: "BSS" });
    await createExercise({ type: "Alfa", variant: "A", difficultyLevel: 2, instructorLevel: "BSS" });
    // Esercizio CTS: deve sparire per un utente BSS.
    await createExercise({ type: "Alfa", variant: "Zulu", difficultyLevel: 1, instructorLevel: "CTS" });
    // Non ancora approvato: non deve mai comparire nella lista pubblica.
    await createExercise({ type: "Alfa", variant: "Yankee", difficultyLevel: 1, instructorLevel: "BSS", state: "TO_APPROVE" });

    const { agent } = await loginAs(app, { instructorLevel: "BSS" });
    const res = await agent.get("/api/exercises");

    expect(res.status).toBe(200);
    expect(res.body.rows.map((e: { type: string; difficultyLevel: number; variant: string }) => [e.type, e.difficultyLevel, e.variant])).toEqual([
      ["Alfa", 2, "A"],
      ["Alfa", 2, "B"],
      ["Zeta", 1, "B"],
    ]);
    expect(res.body.total).toBe(3);
  });

  it("un utente CTS vede anche gli esercizi riservati a CTS", async () => {
    await createExercise({ type: "Alfa", variant: "A", difficultyLevel: 1, instructorLevel: "CTS" });
    await createExercise({ type: "Beta", variant: "B", difficultyLevel: 1, instructorLevel: "BSS" });

    const { agent } = await loginAs(app, { instructorLevel: "CTS" });
    const res = await agent.get("/api/exercises");

    expect(res.status).toBe(200);
    expect(res.body.rows).toHaveLength(2);
  });

  it("richiede autenticazione", async () => {
    const res = await request(app).get("/api/exercises");
    expect(res.status).toBe(401);
  });
});

describe("GET /api/exercises — paginazione", () => {
  const seed = async (count: number) => {
    for (let i = 0; i < count; i++) {
      await createExercise({ type: `Tipo ${String(i).padStart(2, "0")}`, variant: "A" });
    }
  };

  it("restituisce la sola pagina richiesta ma il totale complessivo", async () => {
    await seed(5);
    const { agent } = await loginAs(app);

    const res = await agent.get("/api/exercises?skip=2&limit=2");

    expect(res.status).toBe(200);
    expect(typesOf(res.body)).toEqual(["Tipo 02", "Tipo 03"]);
    // Il totale è quello dei risultati filtrati, non della pagina: è il dato su
    // cui il DataGrid disegna il footer.
    expect(res.body.total).toBe(5);
  });

  it("non restituisce mai righe duplicate tra pagine consecutive", async () => {
    await seed(6);
    const { agent } = await loginAs(app);

    // Ordinamento per livello: due soli valori distinti, quindi la chiave non è
    // univoca. Senza il tiebreaker su _id, skip/limit può ripetere una riga su
    // due pagine e saltarne un'altra.
    const first = await agent.get("/api/exercises?skip=0&limit=3&sortField=instructorLevel&sortDir=asc");
    const second = await agent.get("/api/exercises?skip=3&limit=3&sortField=instructorLevel&sortDir=asc");

    const ids = [...first.body.rows, ...second.body.rows].map((e: { id: string }) => e.id);
    expect(new Set(ids).size).toBe(6);
  });

});

describe("GET /api/exercises — filtri di colonna", () => {
  it("traduce contains in una ricerca case-insensitive", async () => {
    await createExercise({ type: "Nose touch", variant: "A" });
    await createExercise({ type: "Paw target", variant: "A" });
    const { agent } = await loginAs(app);

    const res = await agent.get(
      `/api/exercises?filter=${filterParam([{ field: "type", operator: "contains", value: "NOSE" }])}`
    );

    expect(typesOf(res.body)).toEqual(["Nose touch"]);
    expect(res.body.total).toBe(1);
  });

  it("filtra i campi array sui singoli elementi", async () => {
    await createExercise({ type: "Alfa", variant: "A", tools: ["Balance disc", "Cavaletti"] });
    await createExercise({ type: "Beta", variant: "A", tools: ["Cavaletti"] });
    const { agent } = await loginAs(app);

    const res = await agent.get(
      `/api/exercises?filter=${filterParam([{ field: "tools", operator: "equals", value: "Balance disc" }])}`
    );

    expect(typesOf(res.body)).toEqual(["Alfa"]);
  });

  it("ignora i filtri su campi o operatori fuori whitelist invece di fallire", async () => {
    await createExercise({ type: "Alfa", variant: "A" });
    const { agent } = await loginAs(app);

    const res = await agent.get(
      `/api/exercises?filter=${filterParam([
        { field: "user", operator: "equals", value: "tester" },       // campo non filtrabile
        { field: "type", operator: "endsWith", value: "fa" },          // operatore non mappato
      ])}`
    );

    // Nessun 400: la griglia deve continuare a funzionare, semplicemente il
    // filtro non applicabile non restringe nulla.
    expect(res.status).toBe(200);
    expect(typesOf(res.body)).toEqual(["Alfa"]);
  });

  it("non permette a un utente BSS di vedere esercizi CTS filtrando per livello", async () => {
    await createExercise({ type: "Alfa", variant: "A", instructorLevel: "CTS" });
    await createExercise({ type: "Beta", variant: "A", instructorLevel: "BSS" });
    const { agent } = await loginAs(app, { instructorLevel: "BSS" });

    // logicOperator "or": se il filtro di colonna finisse in $or accanto al
    // filtro di visibilità invece che dentro l'$and, il livello riservato
    // diventerebbe visibile.
    const res = await agent.get(
      `/api/exercises?filter=${filterParam(
        [{ field: "instructorLevel", operator: "isAnyOf", value: ["BSS", "CTS"] }],
        "or"
      )}`
    );

    expect(typesOf(res.body)).toEqual(["Beta"]);
  });

  it("permette a un utente CTS di filtrare per livello", async () => {
    await createExercise({ type: "Alfa", variant: "A", instructorLevel: "CTS" });
    await createExercise({ type: "Beta", variant: "A", instructorLevel: "BSS" });
    const { agent } = await loginAs(app, { instructorLevel: "CTS" });

    const res = await agent.get(
      `/api/exercises?filter=${filterParam([{ field: "instructorLevel", operator: "isAnyOf", value: ["CTS"] }])}`
    );

    expect(typesOf(res.body)).toEqual(["Alfa"]);
  });

  it("compone il filtro di colonna con quelli di area target", async () => {
    await createExercise({ type: "Alfa", variant: "A", workingArea: { mental: 4 } });
    await createExercise({ type: "Alfa", variant: "B", workingArea: { mental: 1 } });
    const { agent } = await loginAs(app);

    const res = await agent.get(
      `/api/exercises?workingArea.mental.value=3&workingArea.mental.operation=gte` +
        `&filter=${filterParam([{ field: "type", operator: "equals", value: "Alfa" }])}`
    );

    expect(res.body.rows.map((e: { variant: string }) => e.variant)).toEqual(["A"]);
  });
});
