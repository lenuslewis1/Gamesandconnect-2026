import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

async function request(rpc, action, args) {
  const { data, error } = await supabase.rpc(rpc, { action, args });
  if (error) {
    throw new Error(error.code === "P0001" ? error.message : "Could not reach the quiz service. Try again.");
  }
  return data;
}

export const hostQuiz = (action, args = {}) => request("live_quiz_host", action, args);
export const playQuiz = (action, args) => request("live_quiz_play", action, args);
export const formatMode = (mode) => mode === "team" ? "Team" : "Individual";
export const entrantLabel = (mode, count) => {
  const noun = mode === "team" ? "team" : "player";
  return count + " " + noun + (count === 1 ? "" : "s");
};

export function playerToken(code) {
  const key = "gc-live-quiz-" + code;
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const token = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
  localStorage.setItem(key, token);
  return token;
}

export function useQuizRoom(code, client, token) {
  const [room, setRoom] = useState(null);
  const [issue, setIssue] = useState("");
  const version = useRef(0);
  const finished = room?.phase === "finished";

  function apply(snapshot) {
    version.current += 1;
    setRoom({ ...snapshot, received: Date.now() });
    setIssue("");
  }

  useEffect(() => {
    if (!code || finished) return;
    let active = true;
    let nextPoll;
    async function refresh() {
      const requestedAt = version.current;
      try {
        const snapshot = await client("state", { code, token });
        if (active && requestedAt === version.current) apply(snapshot);
      } catch (error) {
        if (active && requestedAt === version.current) setIssue(error.message);
      } finally {
        if (active) nextPoll = setTimeout(refresh, 1200 + Math.random() * 400);
      }
    }
    void refresh();
    return () => {
      active = false;
      clearTimeout(nextPoll);
    };
  }, [client, code, finished, token]);

  return { room, issue, apply };
}

export function useCountdown(room) {
  const [time, setTime] = useState(Date.now);
  const running = room?.phase === "question";
  const deadline = room?.deadline;
  useEffect(() => {
    if (!running || !deadline) return;
    setTime(Date.now());
    const interval = setInterval(() => setTime(Date.now()), 150);
    return () => clearInterval(interval);
  }, [running, deadline]);
  if (!running || !deadline) return 0;
  const serverTime = Date.parse(room.now) + Math.max(0, time - room.received);
  return Math.max(0, Math.ceil((Date.parse(deadline) - serverTime) / 1000));
}

export function downloadScores(room) {
  const csvCell = (value) => {
    const text = String(value);
    return '"' + (/^[=+\-@\t\r]/.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"';
  };
  const rows = [["Rank", room.mode === "team" ? "Team" : "Player", "Points"],
    ...room.scores.map(({ rank, name, points }) => [rank, name, points])];
  const blob = new Blob([rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "quiz-" + room.code.toLowerCase() + "-scores.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
