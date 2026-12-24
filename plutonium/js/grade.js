import { matchAnswer } from "./matcher.js?v=20261223b";
import { scoreRound } from "./board.js?v=20261223b";

export function typedAnswer(raw) {
  return String(raw || "").trim();
}

export function timeoutAnswer(inputValue) {
  return typedAnswer(inputValue);
}

export function resolveAnswer({ raw, skipped = false, timedOut = false, question, wager }) {
  const typed = typedAnswer(raw);
  const unanswered = Boolean(skipped) || !typed;
  const match = unanswered ? { correct: false, fuzzy: false } : matchAnswer(typed, question);
  const delta = scoreRound({
    wager,
    correct: match.correct,
  });
  return {
    typed,
    recorded: typed || (timedOut ? "(timeout)" : "(skipped)"),
    correct: match.correct,
    fuzzy: Boolean(match.fuzzy),
    delta,
    unanswered,
  };
}
