// Lab export for the Observatory Lab view (data/lab.json): the emergence suite (every test x seed, test against its
// control, with verdicts from tools/emerge/rules.mjs) and the lab notebook (docs/LAB-NOTEBOOK.md, every attempt,
// failures included). Node only; reads files, never touches the simulation.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { scoreAll } from '../tools/emerge/rules.mjs';

const r = (x, d = 4) => (Number.isFinite(x) ? +x.toFixed(d) : null);
export const TESTS = {
  E2: ['Communication', 'Does a colour display come to carry information, so that receivers act on it?', 'receivers that change behaviour on seeing a display', 'receivers see displays shuffled between senders: same cost, no information'],
  E3: ['Schooling', 'Do prey evolve to group when predators are present?', 'share of prey with 3 or more schoolmates', 'all predators removed'],
  E4: ['Warning colours', 'Do toxic species evolve to be conspicuous (aposematism)?', 'correlation across species of toxicity and conspicuousness', 'predators cannot learn to avoid toxic prey'],
  E5: ['Cleaning symbiosis', 'Do some animals become cleaners that eat other animals\' parasites?', 'animals that have cleaned others', 'no parasites in the tank'],
  E6: ['Shelter in stinging hosts', 'Do guests evolve the mucus that lets them live among stinging hosts unharmed?', 'share of mobile animals whose mucus a host tolerates', 'hosts do not sting'],
  E7: ['Alarm signals', 'Do kin-rich groups evolve alarm calls?', 'alarm signalling', 'offspring scattered at birth, so neighbours are not kin'],
  E8: ['Territoriality', 'Does defending a nest or grazing patch evolve when it pays?', 'rise in the aggression gene since day 0', 'territorial defence switched off'],
  E9: ['Parental care', 'Does guarding eggs evolve when eggs are eaten?', 'egg-guarding gene', 'no egg predation'],
  E10: ['Sensory drive', 'Does the colour of the water steer the evolution of body colour?', 'hue divergence, tea-coloured vs clear water', 'clear water (and the drift between clear-water seeds)'],
  E11: ['Electroreception', 'Does a sense of electric fields spread when it carries information? (both arms start with the same 15 % of carriers)', 'share of animals with ampullae wired to a neuron', 'the same carriers, fed another animal\'s reading (no information)'],
};
const thin = (rows, k, n = 60) => { const a = rows.filter(o => o[k] != null), s = Math.max(1, a.length / n), out = []; for (let i = 0; i < a.length; i += s) out.push([r(a[Math.floor(i)].day, 2), r(a[Math.floor(i)][k])]); if (a.length) out.push([r(a[a.length - 1].day, 2), r(a[a.length - 1][k])]); return out; };

function emerge(root) {
  const dir = join(root, 'data/emerge'), runs = {};
  if (existsSync(dir)) for (const f of readdirSync(dir)) if (f.endsWith('.json')) { try { const o = JSON.parse(readFileSync(join(dir, f), 'utf8')); (runs[o.TEST] ||= {})[o.SEED] ||= {}; runs[o.TEST][o.SEED][o.COND] = o; } catch { /* partial write */ } }
  return scoreAll(runs).map(t => ({
    T: t.T, name: TESTS[t.T]?.[0], q: TESTS[t.T]?.[1], stat: TESTS[t.T]?.[2], ctrl: TESTS[t.T]?.[3], k: t.k, pass: t.pass, done: t.done, verdict: t.verdict, drift: r(t.drift),
    seeds: t.seeds.map(s => ({ seed: s.seed, finished: s.finished, a: r(s.a), b: r(s.b), pass: s.pass ?? null,
      test: s.test ? thin(s.test.rows, t.k) : [], ctl: s.ctrl ? thin(s.ctrl.rows, t.k) : [], wall: r(((s.test?.wallMin || 0) + (s.ctrl?.wallMin || 0)), 0) })),
  }));
}

// Notebook entries: "**N. Title.** body"; updates "**N (update). Title.**" stay separate entries, in order.
const VERD = [['ABANDONED', 'abandoned'], ['BUG FOUND', 'bug'], ['PARTIAL', 'partial'], ['FAIL', 'fail'], ['PASS', 'pass']];
const kindOf = w => /^(finding|problem)/i.test(w) ? 'finding' : /^(open|in progress)/i.test(w) || !w ? 'open' : (VERD.find(([k]) => w.includes(k)) || [0, 'finding'])[1];
function notebook(root) {
  const f = join(root, 'docs/LAB-NOTEBOOK.md'); if (!existsSync(f)) return [];
  const out = []; let date = null;
  for (const block of readFileSync(f, 'utf8').split(/\n\s*\n/)) {
    const b = block.trim(), d = b.match(/^## (\d{4}-\d{2}-\d{2})/); if (d) { date = d[1]; continue; }
    const m = b.match(/^\*\*(\d+)( \(update\))?\. (.+?)\*\*\s*([\s\S]*)$/); if (!m) continue;
    const body = m[4].replace(/\s+/g, ' ').trim(), v = (body.match(/Verdict\**:?\**\s*\**([^.]*)/) || [])[1] || '';
    const word = v.replace(/\*/g, '').trim(), kind = kindOf(word);
    out.push({ n: +m[1], upd: !!m[2], date, title: m[3].replace(/\.$/, ''), verdict: word, kind, text: body });
  }
  return out;
}

export function labExport(root) { return { v: 1, at: Date.now(), tests: emerge(root), notebook: notebook(root) }; }
