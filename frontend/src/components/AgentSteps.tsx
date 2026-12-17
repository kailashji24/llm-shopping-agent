import type { ToolCall } from "../types";
import { isRecord } from "../types";

function summary(call: ToolCall) {
  const result = call.result_summary;
  if (isRecord(result.error))
    return typeof result.error.message === "string"
      ? result.error.message
      : "Tool could not complete.";
  if (result.status === "needs_confirmation")
    return "Waiting for your confirmation.";
  if (result.status === "confirmed")
    return `Mock order #${result.id} confirmed.`;
  if (Array.isArray(result.products))
    return `${result.products.length} products returned.`;
  if (Array.isArray(result.items))
    return `${result.items.length} product lines in your bag.`;
  if (typeof result.name === "string") return result.name;
  return "Tool completed. See details below.";
}
export function AgentSteps({ calls }: { calls: ToolCall[] }) {
  if (!calls.length) return null;
  return (
    <details className="agent-steps">
      <summary>
        Agent steps{" "}
        <span>
          {calls.length} {calls.length === 1 ? "tool" : "tools"}
        </span>
      </summary>
      <ol>
        {calls.map((call, index) => (
          <li key={`${index}-${call.name}`}>
            <code>{call.name}</code>
            <p>{summary(call)}</p>
            <div className="argument-label">Arguments</div>
            <pre>{JSON.stringify(call.args, null, 2)}</pre>
          </li>
        ))}
      </ol>
    </details>
  );
}
