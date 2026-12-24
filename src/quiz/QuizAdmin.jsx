import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Monitor, Play, Plus, Users, UserRound } from "lucide-react";
import { downloadScores, entrantLabel, formatMode, hostQuiz, useCountdown, useQuizRoom } from "./quizApi";
import { JoinDetails, QuizMessage, QuizQuestion, QuizScores } from "./QuizViews";
import "./quiz.css";

const newQuestion = () => ({ prompt: "", options: ["", "", "", ""], correct: 0, seconds: 20 });
const newQuiz = () => ({
  title: "", mode: "team", teams: Array.from({ length: 10 }, (_, index) => "Team " + (index + 1)),
  questions: [newQuestion()],
});

export default function QuizAdmin() {
  const { code } = useParams();
  return <div className="lq-admin">{code ? <HostRoom key={code} code={code} /> : <QuizBuilder />}</div>;
}

function QuizBuilder() {
  const [library, setLibrary] = useState(null);
  const [draft, setDraft] = useState(newQuiz);
  const [teamsText, setTeamsText] = useState(draft.teams.join("\n"));
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    hostQuiz("library").then((result) => { if (active) setLibrary(result); })
      .catch((error) => { if (active) setIssue(error.message); });
    return () => { active = false; };
  }, []);

  function load(quiz) {
    setDraft(quiz);
    setTeamsText(quiz.teams.join("\n") || newQuiz().teams.join("\n"));
    setIssue("");
    setNotice("");
  }

  function change(patch) {
    setNotice("");
    setDraft((previous) => ({ ...previous, ...patch }));
  }

  function changeQuestion(index, patch) {
    setNotice("");
    setDraft((previous) => ({ ...previous, questions: previous.questions.map((question, position) =>
      position === index ? { ...question, ...patch } : question) }));
  }

  async function save(event) {
    event.preventDefault();
    const openRoom = event.nativeEvent.submitter?.value === "open";
    setBusy(true);
    setIssue("");
    setNotice("");
    try {
      const saved = await hostQuiz("save", { ...draft, teams: teamsText.split("\n").map((name) => name.trim()).filter(Boolean) });
      load(saved);
      setLibrary((previous) => ({
        quizzes: [saved, ...(previous?.quizzes ?? []).filter((quiz) => quiz.id !== saved.id)],
        rooms: previous?.rooms ?? [],
      }));
      if (openRoom) {
        const room = await hostQuiz("open", { id: saved.id });
        navigate("/admin/live-quiz/" + room.code);
      } else {
        setNotice("Quiz saved.");
      }
    } catch (error) {
      setIssue(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className="lq-admin-heading"><div><h1>Live Quiz</h1><p>Build a quiz and host a timed round.</p></div>
      <button className="lq-btn" type="button" disabled={busy} onClick={() => load(newQuiz())}><Plus size={17} /> New quiz</button>
    </div>
    <div className="lq-workspace">
      <aside className="lq-library">
        <h2>Saved quizzes</h2>
        {library?.quizzes.map((quiz) => <button className="lq-library-entry" type="button" key={quiz.id}
          aria-current={quiz.id === draft.id ? "true" : undefined} disabled={busy} onClick={() => load(quiz)}>
          <strong>{quiz.title}</strong><span>{formatMode(quiz.mode)} · {quiz.questions.length} questions</span>
        </button>)}
        {library?.quizzes.length === 0 && <p>No saved quizzes yet.</p>}
        {!!library?.rooms.length && <><h2>Recent rooms</h2>{library.rooms.map((room) => (
          <Link className="lq-library-entry" key={room.code} to={"/admin/live-quiz/" + room.code}>
            <strong>{room.title}</strong><span>{room.code} · {room.phase === "finished" ? "Results" : "Resume hosting"}</span>
          </Link>
        ))}</>}
      </aside>
      <form className="lq-builder" onSubmit={save}>
        <fieldset disabled={busy}>
          <label>Quiz title<input required maxLength={100} value={draft.title}
            placeholder="e.g. Roots Connect Trivia" onChange={(event) => change({ title: event.target.value })} /></label>
          <fieldset className="lq-mode"><legend>Who answers?</legend>
            {[["team", Users, "One captain answers for each named team."], ["individual", UserRound, "Each player answers on their own phone."]]
              .map(([value, Icon, description]) => <label className="lq-mode-option" key={value}>
                <input type="radio" name="quiz-mode" value={value} checked={draft.mode === value}
                  onChange={() => change({ mode: value })} />
                <Icon size={20} aria-hidden="true" /><span><strong>{formatMode(value)}</strong><small>{description}</small></span>
              </label>)}
          </fieldset>
          {draft.mode === "team" && <label>Team names <small>One per line. Each team gets one seat.</small>
            <textarea rows={5} required value={teamsText} onChange={(event) => {
              setTeamsText(event.target.value);
              setNotice("");
            }} />
          </label>}
          <div className="lq-section-heading"><h2>Questions</h2><span>{draft.questions.length} / 100</span></div>
          {draft.questions.map((question, index) => <section className="lq-editor" key={index}>
            <div className="lq-section-heading"><h3>Question {index + 1}</h3>
              <div className="lq-actions">
                {index > 0 && <button className="lq-text-button" type="button" onClick={() => {
                  const reordered = [...draft.questions];
                  [reordered[index - 1], reordered[index]] = [reordered[index], reordered[index - 1]];
                  change({ questions: reordered });
                }}>Move up</button>}
                {draft.questions.length > 1 && <button className="lq-text-button" type="button"
                  onClick={() => change({ questions: draft.questions.filter((_, position) => position !== index) })}>Remove</button>}
              </div>
            </div>
            <label>Question text<textarea required maxLength={280} rows={2} value={question.prompt}
              onChange={(event) => changeQuestion(index, { prompt: event.target.value })} /></label>
            <div className="lq-edit-options">{question.options.map((option, position) => (
              <label key={position}>Option {String.fromCharCode(65 + position)}
                <input required maxLength={120} value={option} onChange={(event) =>
                  changeQuestion(index, { options: question.options.map((text, i) => i === position ? event.target.value : text) })} />
              </label>
            ))}</div>
            <div className="lq-edit-options">
              <label>Correct answer<select value={question.correct} onChange={(event) => changeQuestion(index, { correct: Number(event.target.value) })}>
                {question.options.map((_, position) => <option key={position} value={position}>Option {String.fromCharCode(65 + position)}</option>)}
              </select></label>
              <label>Time limit (seconds)<input type="number" min={5} max={120} required value={question.seconds}
                onChange={(event) => changeQuestion(index, { seconds: event.target.value === "" ? "" : Number(event.target.value) })} /></label>
            </div>
          </section>)}
          <button type="button" className="lq-btn" disabled={draft.questions.length >= 100}
            onClick={() => change({ questions: [...draft.questions, newQuestion()] })}><Plus size={17} /> Add question</button>
          <div className="lq-builder-actions">
            <button className="lq-btn" type="submit" value="save">Save quiz</button>
            <button className="lq-btn lq-primary" type="submit" value="open"><Play size={16} /> Open lobby</button>
          </div>
        </fieldset>
        <QuizMessage error={Boolean(issue)}>{issue || notice}</QuizMessage>
      </form>
    </div>
  </>;
}

function HostRoom({ code }) {
  const { room, issue, apply } = useQuizRoom(code, hostQuiz);
  const seconds = useCountdown(room);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirmEnd, setConfirmEnd] = useState(false);

  async function act(action, args = {}) {
    setBusy(true);
    setMessage("");
    try {
      apply(await hostQuiz(action, { code, phase: room.phase, number: room.number, ...args }));
      setConfirmEnd(false);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Link to="/admin/live-quiz" className="lq-back">← Quiz library</Link>
    <QuizMessage error={Boolean(issue || message)}>{message || issue || (!room ? "Connecting to the room…" : "")}</QuizMessage>
    {room && <>
      <div className="lq-admin-heading lq-host-heading">
        <div><p className="lq-kicker">{formatMode(room.mode)} round · {room.code}</p><h1>{room.title}</h1></div>
        <a className="lq-btn" href={"/quiz/" + code + "/screen"} target="_blank" rel="noreferrer"><Monitor size={17} /> Projector view</a>
      </div>
      <div className="lq-host-grid">
        <section className="lq-host-main">
          {room.phase === "lobby" && <JoinDetails room={room} compact />}
          {["question", "reveal"].includes(room.phase) && <QuizQuestion room={room} seconds={seconds} />}
          {room.phase === "finished" && <><h2>Final standings</h2><QuizScores room={room} /></>}
        </section>
        <aside className="lq-host-tools">
          <h2>{room.phase === "finished" ? "Round complete" : "Host controls"}</h2>
          {room.phase === "lobby" && <>
            <p>{entrantLabel(room.mode, room.entrants)} joined</p>
            <ul className="lq-roster">{room.roster.map((name) => <li key={name}>
              <span>{name}</span><button type="button" className="lq-text-button" aria-label={"Remove " + name}
                disabled={busy || Boolean(issue)} onClick={() => void act("remove", { name })}>Remove</button>
            </li>)}</ul>
          </>}
          {["question", "reveal"].includes(room.phase) && <p>{room.answered} / {room.entrants} answers received</p>}
          {room.phase === "reveal" && <QuizScores room={room} />}
          {room.phase === "finished"
            ? <button type="button" className="lq-btn lq-primary" disabled={!room.scores.length} onClick={() => downloadScores(room)}>Download scores</button>
            : <>
              <button type="button" className="lq-btn lq-primary"
                disabled={busy || Boolean(issue) || (room.phase === "lobby" && !room.entrants)}
                onClick={() => void act("advance")}>
                {room.phase === "lobby" ? "Start quiz" : room.phase === "question" ? "Reveal answer" :
                  room.number === room.total ? "Show final standings" : "Next question"}
              </button>
              {confirmEnd ? <div className="lq-end-confirm">
                <p>Close this round and show the scores so far?</p>
                <div className="lq-actions">
                  <button type="button" className="lq-btn" disabled={busy || Boolean(issue)} onClick={() => void act("end")}>End round</button>
                  <button type="button" className="lq-text-button" disabled={busy} onClick={() => setConfirmEnd(false)}>Keep playing</button>
                </div>
              </div> : <button type="button" className="lq-text-button" disabled={busy} onClick={() => setConfirmEnd(true)}>End round early</button>}
            </>}
        </aside>
      </div>
    </>}
  </>;
}
