import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Timer } from "lucide-react";
import { entrantLabel } from "./quizApi";

export function QuizBrand() {
  return <span className="lq-brand">games <span>&amp;</span> connect</span>;
}

export function QuizMessage({ children, error = false }) {
  if (!children) return null;
  return <p className={error ? "lq-alert" : "lq-note"} role={error ? "alert" : "status"}>{children}</p>;
}

export function QuizQuestion({ room, seconds, onAnswer, busy = false }) {
  const revealed = room.phase === "reveal";
  return (
    <section className="lq-question" key={room.number}>
      <div className="lq-round-meta">
        <p className="lq-kicker">Question {room.number} / {room.total}</p>
        {!revealed && <span className="lq-timer"><Timer size={18} aria-hidden="true" />{seconds}s</span>}
      </div>
      <h2>{room.prompt}</h2>
      <div className="lq-options">
        {room.options.map((option, index) => {
          const correct = revealed && index === room.correct;
          const selected = index === room.selected;
          const className = "lq-option" + (correct ? " is-correct" : "") + (selected ? " is-selected" : "");
          const content = <><span className="lq-letter">{String.fromCharCode(65 + index)}</span>
            <span>{option}</span>{(correct || selected) && <Check size={21} aria-label={correct ? "Correct answer" : "Your answer"} />}</>;
          return onAnswer && !revealed
            ? <button type="button" className={className} key={index} aria-pressed={selected}
                disabled={busy || seconds === 0 || room.selected != null} onClick={() => onAnswer(index)}>{content}</button>
            : <div className={className} key={index}>{content}</div>;
        })}
      </div>
    </section>
  );
}

export function QuizScores({ room, compact = false }) {
  const scores = room.scores ?? [];
  if (!scores.length) return <QuizMessage>There are no recorded scores.</QuizMessage>;
  const shown = compact ? scores.slice(0, 10) : scores;
  return <><ol className="lq-scores" aria-label="Standings">
    {shown.map(({ name, rank, points }) => (
      <li key={name}><span>{rank}</span><strong>{name}</strong><span>{points.toLocaleString()} pts</span></li>
    ))}
  </ol>{shown.length < scores.length && <p className="lq-score-count">Showing {shown.length} of {scores.length}</p>}</>;
}

export function JoinDetails({ room, compact = false }) {
  const [image, setImage] = useState("");
  const [copied, setCopied] = useState(false);
  const url = new URL("/quiz/" + room.code, window.location.origin).href;
  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(url, { margin: 2, width: 320, errorCorrectionLevel: "M" })
      .then((result) => { if (active) setImage(result); })
      .catch(() => { if (active) setImage(""); });
    return () => { active = false; };
  }, [url]);
  return <div className={"lq-join-details" + (compact ? " is-compact" : "")}>
    <div>
      <p className="lq-kicker">Game code</p>
      <strong className="lq-code">{room.code}</strong>
      <p>{entrantLabel(room.mode, room.entrants)} joined</p>
      {compact && <div className="lq-actions">
        <a href={url} target="_blank" rel="noreferrer">Open player link</a>
        {navigator.clipboard && <button type="button" className="lq-text-button" onClick={async () => {
          try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setCopied(false); }
        }}>{copied ? "Link copied" : "Copy link"}</button>}
      </div>}
    </div>
    {image && <img src={image} width="320" height="320" alt="Scan to join the quiz" />}
    {!compact && <p className="lq-join-url">{new URL("/quiz", url).host}/quiz</p>}
  </div>;
}
