"use client";

import { useState } from "react";
import { modes, type Mode } from "../lib/modes";

type Options = Record<Mode, { topic: string; difficulty: string }[]>;

export function GenerateForm({ initialMode, options, liveEnabled, liveAvailable, requestId, sessionReady, unlockHistory, agentLabels }: {
  initialMode: Mode; options: Options; liveEnabled: boolean; liveAvailable: Record<Mode, boolean>; requestId: string; sessionReady: boolean; unlockHistory: boolean; agentLabels?: Record<Mode, string>;
}) {
  const [mode, setMode] = useState(initialMode);
  const [topic, setTopic] = useState("");
  const liveForMode = liveAvailable[mode];
  const [submitting, setSubmitting] = useState(false);
  const [difficulty, setDifficulty] = useState("");
  const topics = [...new Set(options[mode].map(item => item.topic))].sort();
  const difficulties = ["Beginner", "Intermediate", "Advanced"].filter(level =>
    options[mode].some(item => item.difficulty === level && (!topic || item.topic === topic)));
  const selectedDifficulty = difficulties.includes(difficulty) ? difficulty : "";

  return (
    <form action="/api/tickets" method="post" className="generator" onSubmit={() => setSubmitting(true)}>
      <h2>Generate a ticket</h2>
      <input type="hidden" name="requestId" value={requestId} />
      <div className="generator-fields">
        <label>Lab mode
          <select name="mode" value={mode} onChange={event => {
            setMode(event.target.value as Mode);
            setTopic("");
            setDifficulty("");
          }}>
            {Object.entries(modes).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
          </select>
        </label>
        <label>Problem type
          <select name="topic" value={topic} onChange={event => {
            setTopic(event.target.value);
            setDifficulty("");
          }}>
            <option value="">Random topic</option>
            {topics.map(item => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label>Difficulty
          <select name="difficulty" value={selectedDifficulty} onChange={event => setDifficulty(event.target.value)}>
            <option value="">Random difficulty</option>
            {difficulties.map(item => <option key={item}>{item}</option>)}
          </select>
        </label>
        <button className="primary" disabled={!sessionReady} formNoValidate={!liveForMode} aria-disabled={submitting} name="action" value={liveForMode ? "generate-live" : "generate"}>
          {submitting ? "Submitting…" : liveForMode ? "Generate lab ticket" : "Generate sample"}
        </button>
      </div>
      {!liveEnabled && (liveForMode || unlockHistory && Object.values(liveAvailable).some(Boolean)) && <div className="generator-access">
        <label>Live access code
          <input name="code" type="password" required autoComplete="current-password" />
        </label>
        {unlockHistory && <button disabled={!sessionReady} type="submit" name="action" value="unlock-live">Unlock live history</button>}
        {liveForMode && <button disabled={!sessionReady} type="submit" name="action" value="generate" formNoValidate>Generate sample</button>}
      </div>}
      {(liveForMode || !agentLabels) && <p className="agent-route">Agent for this mode <strong>{agentLabels?.[mode] ?? modes[mode].agent}</strong></p>}
    </form>
  );
}
