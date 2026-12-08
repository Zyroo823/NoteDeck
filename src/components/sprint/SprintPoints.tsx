import { useEffect, useState } from "react";
import { physics } from "../../lib/sprint/physics";
import type { SprintRun } from "../../lib/sprint/run";
import type { IssuedSprintRound, SprintReceipt } from "../../types/sprint";

function receiptMessage(receipt: SprintReceipt): string {
  if (receipt.reason === "expired") return "This round expired after 30 minutes. No points were awarded.";
  if (receipt.reason === "too_fast") return "The gates were reached sooner than the course allows. No points were awarded.";
  if (receipt.reason === "invalid_answers") return "The submitted answers didn’t match this round’s gates. No points were awarded.";
  if (receipt.distinctCorrect === 0) return "Answer a gate correctly to earn Study Points.";
  const earned = Math.min(30, receipt.distinctCorrect * 3);
  const improvement = Math.max(0, earned - receipt.previousPoints);
  const notes = [];
  if (receipt.distinctCorrect * 3 > 30) notes.push("The reward is capped at 30 points per run.");
  if (receipt.previousPoints > 0) notes.push(`You already earned ${receipt.previousPoints} Sprint points on this set today. Only improvements earn more.`);
  if (receipt.remainingBeforeAward < improvement) notes.push("You reached the daily Study Points limit.");
  return notes.join(" ");
}

export function SprintPoints({ round, result }: { round: IssuedSprintRound; result: SprintRun }) {
  const [receipt, setReceipt] = useState<SprintReceipt | null>(null);
  const [error, setError] = useState("");
  const [retryable, setRetryable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let retryTimer: number | undefined;
    const again = () => setAttempt(n => n + 1);
    async function verify() {
      setError("");
      setRetryable(false);
      const answers = result.answers.slice(0, round.gates.length).map(answer => ({
        gateIndex: answer.gateIndex, choiceId: round.gates[answer.gateIndex].choiceIds[answer.lane + 1],
        clientTimeMs: Math.round(answer.tick * 1000 / physics.stepsPerSecond),
      }));
      let retry = true;
      try {
        const response = await fetch("/api/sprint/rounds/" + round.roundId + "/finish", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answers }), keepalive: true,
        });
        const payload = await response.json();
        if (!active) return;
        if (payload.roundId === round.roundId && typeof payload.points === "number") {
          setReceipt(payload);
          if (payload.points > 0) window.dispatchEvent(new Event("study-wallet-updated"));
          return;
        }
        retry = response.status >= 500 || response.status === 429;
        throw new Error(retry ? "Verification is temporarily unavailable." : payload.error ?? "This round could not be verified.");
      } catch (failure) {
        if (!active) return;
        setError(failure instanceof TypeError ? "Check your connection to verify your Study Points." :
          failure instanceof Error ? failure.message : "Verification is temporarily unavailable.");
        setRetryable(retry);
        if (retry) {
          window.addEventListener("online", again);
          if (attempt === 0) retryTimer = window.setTimeout(again, 2400);
        }
      }
    }
    void verify();
    return () => { active = false; window.clearTimeout(retryTimer); window.removeEventListener("online", again); };
  }, [round, result, attempt]);
  return <div className="sprint-credit">
    <div role="status" aria-live="polite">
      {receipt ? <>
        <strong>{receipt.points > 0 ? `Added to your wallet · +${receipt.points} Study Points` : "0 Study Points"}</strong>
        {receiptMessage(receipt) && <p>{receiptMessage(receipt)}</p>}
      </> : error || "Verifying Study Points…"}
    </div>
    {error && retryable && <button type="button" onClick={() => setAttempt(n => n + 1)}>Retry verification</button>}
  </div>;
}
