import { type Account, type Plan, type Tsum, acceptsSkillTickets, maxCopies } from "./model.ts";

function logChoose(n: number, k: number) {
  let result = 0;
  for (let i = 1; i <= Math.min(k, n - k); i++) result += Math.log(n - i + 1) - Math.log(i);
  return result;
}

export function binomialTail(draws: number, needed: number, p: number): number {
  if (needed <= 0) return 1;
  if (draws < needed || p <= 0) return 0;
  if (p >= 1) return 1;
  // Use the shorter stable tail. Master limits keep needed small even for large budgets.
  const logOther = Math.log1p(-p);
  const logP = Math.log(p);
  if (needed <= draws * p) {
    let term = draws * logOther;
    let sum = Math.exp(term);
    for (let i = 1; i < needed; i++) {
      term += Math.log(draws - i + 1) - Math.log(i) + logP - logOther;
      sum += Math.exp(term);
    }
    return Math.max(0, 1 - sum);
  }
  let term = logChoose(draws, needed) + needed * logP + (draws - needed) * logOther;
  let sum = 0;
  for (let i = needed; i <= draws; i++) {
    const probability = Math.exp(term);
    sum += probability;
    if (probability <= sum * 1e-15) break;
    term += Math.log(draws - i) - Math.log(i + 1) + logP - logOther;
  }
  return Math.min(1, sum);
}

export function pickupTail(stock: number, target: number, draws: number, needed: number): number {
  if (needed <= 0) return 1;
  const n = Math.min(stock, draws);
  const start = Math.max(needed, n - stock + target);
  const end = Math.min(n, target);
  if (start > end) return 0;
  const denominator = logChoose(stock, n);
  let probability = 0;
  for (let i = start; i <= end; i++) {
    probability += Math.exp(logChoose(target, i) + logChoose(stock - target, n - i) - denominator);
  }
  return Math.min(1, probability);
}

function minDraws(tail: (draws: number) => number, limit: number, threshold: number) {
  if (tail(0) >= threshold) return 0;
  if (tail(limit) < threshold) return null;
  let low = 0, high = limit;
  while (high - low > 1) {
    const midpoint = Math.floor((low + high) / 2);
    if (tail(midpoint) >= threshold) high = midpoint;
    else low = midpoint;
  }
  return high;
}

export function evaluate(plan: Plan, account: Account, catalog: Map<string, Tsum>, tickets: number) {
  const copies = account.progress[plan.target]?.copies;
  const targetTsum = catalog.get(plan.target);
  const targetMax = maxCopies(targetTsum?.steps ?? null);
  if (copies == null || targetMax === null || !plan.price || !plan.goal || plan.goal > targetMax) return null;
  const used = acceptsSkillTickets(targetTsum) ? Math.min(tickets, account.wallet.tickets, Math.max(0, plan.goal - Math.max(1, copies))) : 0;
  const needed = Math.max(0, plan.goal - copies - used);
  const draws = Math.floor(plan.budget / plan.price);
  const finite = plan.kind === "pickup";
  const active = finite || !plan.excludes_max ? plan.members : plan.members.filter(member => {
    const max = maxCopies(catalog.get(member.id)?.steps ?? null);
    return max === null || account.progress[member.id]?.copies !== max;
  });
  const unknown = !finite && plan.excludes_max && active.some(member =>
    account.progress[member.id]?.copies == null || maxCopies(catalog.get(member.id)?.steps ?? null) === null);
  const weight = (member: Plan["members"][number]) => plan.model === "equal" ? 1 : member.weight ?? 0;
  const target = active.find(member => member.id === plan.target);
  const total = active.reduce((sum, member) => sum + (finite ? member.stock : weight(member)), 0);
  const quantity = target ? finite ? target.stock : weight(target) : 0;
  const probability = total ? quantity / total : 0;
  const missingWeight = !finite && plan.model === "weighted" && active.some(member => member.weight === null);
  const tail = finite ? (n: number) => pickupTail(total, quantity, n, needed) :
    (n: number) => binomialTail(n, needed, probability);
  const limit = finite ? total : Math.floor(1e12 / plan.price);
  const isKnown = !needed || (!missingWeight && total > 0);
  const effectiveDraws = finite ? Math.min(draws, total) : draws;
  return {
    used, needed, draws: effectiveDraws, entries: active.length, probability, unknown, finite, excluded: plan.members.length - active.length,
    expected: isKnown ? effectiveDraws * probability : null,
    chance: isKnown ? tail(effectiveDraws) : null,
    average: !needed ? 0 : isKnown && quantity > 0 && (!finite || needed <= quantity)
      ? (finite ? needed * (total + 1) / (quantity + 1) : needed / probability) * plan.price : null,
    budgets: [0.5, 0.8, 0.9].map(threshold => {
      const count = isKnown ? minDraws(tail, limit, threshold) : null;
      return count === null ? null : count * plan.price;
    }),
  };
}

export function simulateExclusions(plan: Plan, account: Account, catalog: Map<string, Tsum>, random = Math.random) {
  const estimate = evaluate(plan, account, catalog, plan.tickets);
  if (!estimate || plan.kind === "pickup" || !plan.excludes_max || !plan.members.length || estimate.unknown ||
    (plan.model === "weighted" && plan.members.some(m => m.weight === null))) return null;
  const trials = 2000;
  const initial = plan.members.map(member => ({
    id: member.id,
    weight: plan.model === "weighted" ? member.weight ?? 0 : 1,
    copies: Math.max(0, (maxCopies(catalog.get(member.id)?.steps ?? null) ?? 0) -
      (account.progress[member.id]?.copies ?? 0) - (member.id === plan.target ? estimate.used : 0)),
  }));
  const maxDraws = initial.reduce((sum, entry) => sum + entry.copies, 0);
  const draws = Math.min(estimate.draws, maxDraws);
  if (initial.length * draws > 18000) return null;
  let successes = 0;
  for (let trial = 0; trial < trials; trial++) {
    const stock = initial.map(entry => entry.copies);
    let total = initial.reduce((sum, entry, i) => sum + (stock[i] > 0 ? entry.weight : 0), 0);
    let needed = estimate.needed;
    for (let pull = 0; pull < draws && total > 1e-12 && needed > 0; pull++) {
      let ticket = random() * total;
      const index = initial.findIndex((entry, i) => {
        if (!stock[i]) return false;
        ticket -= entry.weight;
        return ticket < 0;
      });
      if (index < 0) break;
      if (--stock[index] === 0) total -= initial[index].weight;
      if (initial[index].id === plan.target) needed--;
    }
    if (!needed) successes++;
  }
  return { trials, successes, draws };
}
