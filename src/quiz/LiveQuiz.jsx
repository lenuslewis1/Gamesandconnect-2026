import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import SEOHead from "@/components/seo/SEOHead";
import { entrantLabel, formatMode, playerToken, playQuiz, useCountdown, useQuizRoom } from "./quizApi";
import { JoinDetails, QuizBrand, QuizMessage, QuizQuestion, QuizScores } from "./QuizViews";
import "./quiz.css";

export default function LiveQuiz({ projector = false }) {
  const { code } = useParams();
  return <>
    <SEOHead title={projector ? "Live Quiz Projector" : "Live Quiz"} description="Join a Games & Connect live quiz." noindex />
    <main className={"lq-public" + (projector ? " lq-projector" : "")}>
      <header className="lq-top"><QuizBrand /><span>{projector ? "Projector" : "Live Quiz"}</span></header>
      <div className="lq-stage">
        {code && /^[A-F0-9]{6}$/i.test(code)
          ? <ConnectedRoom key={code.toUpperCase()} code={code.toUpperCase()} projector={projector} />
          : <JoinCode invalid={Boolean(code)} />}
      </div>
    </main>
  </>;
}

function JoinCode({ invalid }) {
  const [value, setValue] = useState("");
  const navigate = useNavigate();
  return <section className="lq-ticket">
    <h1>Join the quiz</h1>
    <form onSubmit={(event) => {
      event.preventDefault();
      navigate("/quiz/" + value.trim().toUpperCase());
    }}>
      <label>Game code
        <input required autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={6}
          pattern="[A-Fa-f0-9]{6}" value={value} placeholder="6-character code"
          onChange={(event) => setValue(event.target.value.toUpperCase())} />
      </label>
      <button className="lq-btn lq-primary">Find game</button>
      {invalid && <QuizMessage error>Enter the six-character code shown by your host.</QuizMessage>}
    </form>
  </section>;
}

function ConnectedRoom({ code, projector }) {
  const [token, setToken] = useState(() => {
    if (projector) return undefined;
    try { return playerToken(code); } catch { return undefined; }
  });
  const { room, issue, apply } = useQuizRoom(code, playQuiz, token);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const seconds = useCountdown(room);

  async function act(action, args) {
    setBusy(true);
    setMessage("");
    try {
      const identity = token || playerToken(code);
      const snapshot = await playQuiz(action, { ...args, code, token: identity });
      if (!token) setToken(identity);
      apply(snapshot);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  if (!room) return <section className="lq-ticket"><h1>Live Quiz</h1>
    <QuizMessage error={Boolean(issue)}>{issue || "Connecting to the game…"}</QuizMessage>
    {!projector && <Link to="/quiz">Enter another code</Link>}
  </section>;

  const mode = formatMode(room.mode);
  return <div className="lq-room">
    <div className="lq-room-heading"><p className="lq-kicker">{mode} round{room.name ? " / " + room.name : ""}</p>
      <h1>{room.title}</h1>
    </div>
    <QuizMessage error={Boolean(issue || message)}>{message || issue}</QuizMessage>
    {room.phase === "lobby" && projector && <JoinDetails room={room} />}
    {room.phase === "lobby" && !projector && (room.name
      ? <section className="lq-ticket"><h2>You’re in, {room.name}.</h2>
        <p>Waiting for the host to start.</p><p>{entrantLabel(room.mode, room.entrants)} joined</p></section>
      : <section className="lq-ticket"><form onSubmit={(event) => {
        event.preventDefault();
        void act("join", { name });
      }}>
        {room.mode === "team"
          ? <label>Choose your team
            <select required value={name} onChange={(event) => setName(event.target.value)}>
              <option value="">Select an available team</option>
              {room.available.map((team) => <option key={team}>{team}</option>)}
            </select>
          </label>
          : <label>Your display name<input required maxLength={40} value={name} onChange={(event) => setName(event.target.value)} /></label>}
        <button className="lq-btn lq-primary" disabled={busy || (room.mode === "team" && !room.available.length)}>Join game</button>
        {room.mode === "team" && <p>{room.available.length ? "One captain joins for each team." : "All team seats have been claimed."}</p>}
      </form></section>)}
    {!projector && !room.name && room.phase !== "lobby" && <section className="lq-ticket">
      <h2>{room.phase === "finished" ? "This round has ended." : "This round has already started."}</h2>
      <Link to="/quiz">Enter another code</Link>
    </section>}
    {(projector || room.name) && ["question", "reveal"].includes(room.phase) && <>
      <QuizQuestion room={room} seconds={seconds} busy={busy || Boolean(issue)}
        onAnswer={projector ? undefined : (choice) => void act("answer", { choice, number: room.number })} />
      {!projector && room.phase === "question" && <QuizMessage>
        {room.selected != null ? "Answer locked in." : seconds === 0 ? "Time’s up. Waiting for the reveal." : ""}
      </QuizMessage>}
      {!projector && room.phase === "reveal" && <QuizMessage>
        {room.selected == null ? "No answer submitted." : room.selected === room.correct ? "Correct! +100 points." : "Incorrect this time."}
      </QuizMessage>}
      {projector && room.phase === "reveal" && <section className="lq-reveal-scores">
        <h2>Leaderboard</h2><QuizScores room={room} compact />
      </section>}
    </>}
    {(projector || room.name) && room.phase === "finished" && <section className="lq-results">
      <h2>Final standings</h2><QuizScores room={room} compact={projector} />
    </section>}
  </div>;
}
