import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = new URL("../supabase/migrations/20261129105646_live_quiz.sql", import.meta.url);
const owner = { sub: randomUUID(), email: "gamesandconnectgh@gmail.com" };
const otherAdmin = { sub: randomUUID(), email: "tunde@ryamchouu.com" };

const questions = [
  { prompt: "Which city is Ghana’s capital?", options: ["Accra", "Kumasi"], correct: 0, seconds: 20 },
  { prompt: "How many sides does a triangle have?", options: ["Three", "Four"], correct: 0, seconds: 20 },
];

test("live quiz roles, round transitions, and answering in both modes", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.jwt() returns jsonb language sql
      as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql
      as $$ select (auth.jwt()->>'sub')::uuid $$;
  `);
  await db.exec(await readFile(migration, "utf8"));

  async function rpc(side, action, args = {}, claims = side === "host" ? owner : null) {
    const fn = side === "host" ? "public.live_quiz_host" : "public.live_quiz_play";
    return db.transaction(async (tx) => {
      await tx.exec(claims ? "set local role authenticated" : "set local role anon");
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims || {})]);
      const result = await tx.query("select " + fn + "($1, $2::jsonb) as data", [action, args]);
      return result.rows[0].data;
    });
  }

  const host = (...params) => rpc("host", ...params);
  const play = (...params) => rpc("play", ...params);
  await assert.rejects(host("library", {}, null), /permission denied/);
  await assert.rejects(host("library", {}, { sub: randomUUID(), email: "player@example.com" }), /admin account/);
  await assert.rejects(db.transaction(async (tx) => {
    await tx.exec("set local role anon");
    return tx.query("select questions from live_quiz.rooms");
  }), /permission denied/);

  for (const mode of ["team", "individual"]) {
    await t.test(mode, async () => {
      const teams = ["Forest", "Lime"];
      const entrant = mode === "team" ? teams[0] : "Abena";
      const otherEntrant = mode === "team" ? teams[1] : "Kwame";
      const token = randomUUID();
      const otherToken = randomUUID();
      const saved = await host("save", { title: "Quiz rehearsal", mode, teams, questions });
      const { code } = await host("open", { id: saved.id });
      assert.equal((await host("library")).quizzes[0].id, saved.id);
      await assert.rejects(host("state", { code }, otherAdmin), /Room unavailable/);

      const lobby = await play("state", { code });
      assert.equal(lobby.phase, "lobby");
      assert.equal(lobby.mode, mode);
      assert.deepEqual(lobby.available, mode === "team" ? teams : []);
      assert.equal(lobby.roster, undefined);
      assert.equal(lobby.correct, undefined);
      if (mode === "team") {
        await assert.rejects(play("join", { code, token, name: "Different team" }), /Choose a team/);
      }
      await assert.rejects(host("advance", { code, phase: "lobby", number: 0 }), /Wait for at least one/);
      assert.equal((await play("join", { code, token, name: entrant })).name, entrant);
      await assert.rejects(play("join", { code, token: otherToken, name: entrant }), /already joined/);
      await play("join", { code, token: otherToken, name: otherEntrant });
      await host("remove", { code, name: otherEntrant });
      assert.equal((await play("state", { code, token: otherToken })).name, null);
      await play("join", { code, token: otherToken, name: otherEntrant });
      assert.equal((await host("state", { code })).roster.length, 2);

      // Saved edits are used by later rooms. The open room keeps its original questions.
      await host("save", { ...saved, title: "Next event quiz" });
      const question = await host("advance", { code, phase: "lobby", number: 0 });
      assert.equal(question.title, "Quiz rehearsal");
      assert.ok(Date.parse(question.deadline) > Date.parse(question.now));
      await assert.rejects(host("advance", { code, phase: "lobby", number: 0 }), /already moved on/);
      await assert.rejects(play("join", { code, token: randomUUID(), name: "Late player" }), /already started/);
      assert.equal((await play("state", { code })).correct, undefined);
      await assert.rejects(play("answer", { code, number: 1, choice: 0 }), /Join the game/);
      assert.equal((await play("answer", { code, token, number: 1, choice: 0 })).selected, 0);
      assert.equal((await play("answer", { code, token, number: 1, choice: 1 })).selected, 0);
      assert.equal((await play("state", { code, token })).selected, 0);
      assert.equal((await play("state", { code, token: otherToken })).selected, null);

      const reveal = await host("advance", { code, phase: "question", number: 1 });
      assert.equal(reveal.correct, 0);
      assert.deepEqual(reveal.scores.map((row) => row.points), [100, 0]);
      await host("advance", { code, phase: "reveal", number: 1 });
      await assert.rejects(play("answer", { code, token, number: 1, choice: 0 }), /closed/);
      await db.query("update live_quiz.rooms set deadline = now() - interval '1 second' where code = $1", [code]);
      await assert.rejects(play("answer", { code, token: otherToken, number: 2, choice: 0 }), /closed/);
      await host("advance", { code, phase: "question", number: 2 });
      assert.equal((await host("advance", { code, phase: "reveal", number: 2 })).phase, "finished");
      assert.equal((await play("state", { code })).scores[0].name, entrant);
    });
  }
});
