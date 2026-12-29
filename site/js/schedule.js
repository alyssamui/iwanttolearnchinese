// Spaced repetition for sentences: each "Got it" waits longer before the next review.
const DAY = 24 * 60;
const STEPS = [10, DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY, 90 * DAY]; // minutes

export const now = () => Math.floor(Date.now() / 60000);

/** @returns {[number, number]} step and due minute after an answer */
export function answer(state, gotIt, time = now()) {
  const step = gotIt ? Math.min((state?.[0] ?? 0) + 1, STEPS.length - 1) : 0;
  return [step, time + STEPS[step]];
}

/** Longest-overdue review first, then a random new sentence; null when there is neither. */
export function pick(sentences, states, { skip, time = now(), random = Math.random } = {}) {
  let due = null;
  const fresh = [];
  for (const s of sentences) {
    if (s.id === skip) continue;
    const st = states[s.id];
    if (!st) fresh.push(s);
    else if (st[1] <= time && (!due || st[1] < states[due.id][1])) due = s;
  }
  return due ?? fresh[Math.floor(random() * fresh.length)] ?? null;
}
