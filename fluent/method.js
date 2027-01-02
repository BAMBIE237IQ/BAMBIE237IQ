// FLUENT 90 — THE METHOD (January 2027): speaking first.
// Built on what the research supports and on what self-taught learners say worked for them:
//   - sentence machine: many short sentences, out loud, until they come without thinking (pattern practice)
//   - one talk for 3 mornings: first take → corrections → again → faster → live with a partner (task repetition)
//   - the episode heard at midday is said out loud the next morning (listen → shadow → retell)
//   - conversation with a goal almost every day, 3 minutes of real voice a day to keep the streak
//   - old talks come back without preparation every 7 days, so progress is heard and measured
// Loaded before ui.js: everything here runs on click, when $, ic, esc, Player and RUNNERS exist.

const talkIndex = n => blockOf(n) % D.talks.length;
const talkOf = n => D.talks[talkIndex(n)];
const soundOf = n => D.sounds[(Math.ceil(Math.max(1, n) / 7) - 1) % D.sounds.length];
function talkRec(b) { if (!S.talks[b]) S.talks[b] = { rounds: [], fixes: [] }; return S.talks[b]; }
const mmss = s => `${Math.floor(s / 60)}:${pad2(Math.floor(s % 60))}`;
// Recording your own voice while the browser transcribes only works on a computer (one app at a time gets the mic on phones)
const canRecord = () => !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) && !!window.MediaRecorder && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

// ================= SENTENCE MACHINE =================
const PRON = { 'my brother': 'he', 'my friend': 'she', 'my sister': 'she' };
const FORM = {
    pos: 'Make the sentence', neg: 'Make it negative', q: 'Ask the question',
    past: 'It happened yesterday', pastneg: 'It did not happen yesterday', pastq: 'Ask if it happened yesterday',
    cont: 'It is happening right now', contneg: 'It is not happening right now', contq: 'Ask if it is happening right now',
    going: 'It is the plan for tomorrow (going to)', goingneg: 'It is not the plan for tomorrow (going to)', goingq: 'Ask about the plan for tomorrow (going to)',
    will: 'Promise it for tomorrow (will)', willneg: 'Say it will not happen tomorrow (will)', willq: 'Ask about tomorrow (will)',
    perf: 'It is already done (already)', perfneg: 'It is not done yet (yet)', perfq: 'Ask if it is done (yet)',
    why: 'Ask why', when: 'Ask when it happened',
    could: 'Ask someone to do it, politely (could)', should: 'Give the advice (should)', shouldneg: 'Advise against it (should)',
    cond: 'Imagine: if there was more time', condneg: 'You would not do it without a good reason (would)', condq: 'Ask: again? (would)'
};
// All the forms of one base sentence. keys: the words that prove the structure is right.
function buildForms([subj, verb, rest]) {
    const [v3, past, pp, ing] = D.verbs[verb].split(' ');
    const third = !['I', 'we', 'they'].includes(subj), you = subj === 'I' || subj === 'we';
    const cap = s => s[0].toUpperCase() + s.slice(1), Sub = cap(subj), p = PRON[subj] || subj;
    const qs = you ? 'you' : subj, qr = you ? rest.replace(/\b(my|our)\b/g, 'your') : rest;
    const be = subj === 'I' ? 'am' : third ? 'is' : 'are', qbe = you ? 'are' : be;
    const has = third ? 'has' : 'have', does = third ? 'does' : 'do', polite = rest.replace(/\b(my|his|her|our|their)\b/g, 'your');
    const f = (text, ...keys) => ({ text, keys });
    return {
        pos: f(`${Sub} ${third ? v3 : verb} ${rest}.`, third ? v3 : verb),
        neg: f(`${Sub} ${does}n't ${verb} ${rest}.`, does, 'not', verb),
        q: f(`${cap(does)} ${qs} ${verb} ${qr}?`, does, verb),
        past: f(`${Sub} ${past} ${rest} yesterday.`, past),
        pastneg: f(`${Sub} didn't ${verb} ${rest} yesterday.`, 'did', 'not', verb),
        pastq: f(`Did ${qs} ${verb} ${qr} yesterday?`, 'did', verb),
        cont: f(`${Sub} ${be} ${ing} ${rest} right now.`, be, ing),
        contneg: f(`${Sub} ${be} not ${ing} ${rest} right now.`, be, 'not', ing),
        contq: f(`${cap(qbe)} ${qs} ${ing} ${qr} right now?`, qbe, ing),
        going: f(`${Sub} ${be} going to ${verb} ${rest} tomorrow.`, 'going', verb),
        goingneg: f(`${Sub} ${be} not going to ${verb} ${rest} tomorrow.`, 'not', 'going', verb),
        goingq: f(`${cap(qbe)} ${qs} going to ${verb} ${qr} tomorrow?`, qbe, 'going', verb),
        will: f(`${Sub} will ${verb} ${rest} tomorrow.`, 'will', verb),
        willneg: f(`${Sub} won't ${verb} ${rest} tomorrow.`, 'will', 'not', verb),
        willq: f(`Will ${qs} ${verb} ${qr} tomorrow?`, 'will', verb),
        perf: f(`${Sub} ${has} already ${pp} ${rest}.`, has, pp),
        perfneg: f(`${Sub} ${has}n't ${pp} ${rest} yet.`, has, 'not', pp),
        perfq: f(`${cap(you ? 'have' : has)} ${qs} ${pp} ${qr} yet?`, you ? 'have' : has, pp),
        why: f(`Why ${does} ${qs} ${verb} ${qr}?`, 'why', does, verb),
        when: f(`When did ${qs} ${verb} ${qr}?`, 'when', 'did', verb),
        could: f(`Could you ${verb} ${polite}, please?`, 'could', verb),
        should: f(`${Sub} should ${verb} ${rest}.`, 'should', verb),
        shouldneg: f(`${Sub} shouldn't ${verb} ${rest}.`, 'should', 'not', verb),
        cond: f(`If ${subj} had more time, ${p} would ${verb} ${rest}.`, 'had', 'would', verb),
        condneg: f(`${Sub} wouldn't ${verb} ${rest} without a good reason.`, 'would', 'not', verb),
        condq: f(`Would ${qs} ${verb} ${qr} again?`, 'would', verb)
    };
}
// Some sentences sound strange in some forms ("Could you teach maths, please?"): they are left out
function buildRows(forms) {
    const odd = ['the client', 'the company', 'the driver', 'my boss'];
    return D.builds.filter(([subj, , , flags]) => forms.every(k => /^could$/.test(k) ? flags.includes('p') : /^perf/.test(k) ? flags.includes('d') : k === 'cond' ? !odd.includes(subj) : true));
}
// Right = (almost) the whole sentence, with the words that carry the structure
function buildCheck(form, said) {
    const w = words(said);
    return matchScore(form.text, said).pct >= 75 && form.keys.every(k => w.includes(k) || (k === 'has' && w.includes('is')) || (k === 'had' && !w.includes('have') && w.filter(x => x === 'would').length > 1));      // 's = is or has, 'd = had or would
}

const METHOD_RUNNERS = {};
METHOD_RUNNERS.build = (body, ctx) => {
    const b = blockOf(ctx.n) % D.patterns.length, forms = D.patterns[b];
    const seed = ctx.n * 19 + (ctx.daily ? 0 : Date.now() % 997);
    const [model, ...rows] = pickN(buildRows(forms), (ctx.phase === 1 ? 5 : 6) + 1, seed);
    const queue = [];
    rows.forEach(r => { const all = buildForms(r); forms.forEach(k => queue.push({ r, k, all, form: all[k] })); });
    const total = queue.length, ex = buildForms(model);
    let done = 0, good = 0, spoken = 0;
    body.innerHTML = `<p class="eyebrow">Pattern of the day</p>
        <div class="pattern">${forms.map(k => `<div><small>${esc(FORM[k])}</small><b>${esc(ex[k].text)}</b></div>`).join('')}</div>
        <div data-a></div>
        <p class="muted small">${total} short sentences, out loud. Don't think about grammar: copy the pattern. The ones you miss come back at the end.</p>
        <div class="row"><button class="btn primary" data-start>${ic('ph-microphone')} Start</button></div>`;
    $('[data-a]', body).appendChild(audioBar(forms.map(k => ex[k].text).join(' '), { device: true }));
    const end = () => { body.innerHTML = ''; ctx.finish({ score: good / total, title: spoken ? `${spoken} sentences said` : 'Sentences done', html: `<p>Right the first time: <b>${good}/${total}</b>. Since day 1 you said <b>${Math.round(totalDev('said'))}</b> sentences out loud.</p>` }); };
    const step = autoMic => {
        const it = queue[0];
        if (!it) return end();
        const first = it.form.text.split(' ').slice(0, 2).join(' ');
        body.innerHTML = `<div class="progress-line"><div style="width:${done * 100 / total}%"></div></div>
            <p class="eyebrow">${it.again ? 'Once more' : `Sentence ${done + 1} of ${total}`}</p>
            <div class="situation">${it.k === 'pos' ? esc([it.r[0], it.r[1], it.r[2]].join(' / ')) : esc(it.all.pos.text)}</div>
            <p class="ask">${esc(FORM[it.k])}</p>
            ${ctx.phase === 1 && it.k !== 'pos' ? `<p class="muted small">Starts with “${esc(first)}…”</p>` : ''}
            <div class="row">${Mic.ok ? micButton('Say it') : ''}<button class="btn" data-show>${Mic.ok ? "I can't" : 'I said it: show me'}</button></div>
            ${Mic.ok ? `<details class="typeit"><summary>Can't speak here? Type it</summary><div class="chat-input"><input class="input" data-in autocomplete="off" placeholder="Your sentence…"><button class="btn" data-go>Check</button></div></details>` : ''}
            <div data-res></div>`;
        const res = $('[data-res]', body), mic = $('[data-mic]', body);
        const result = (ok, said) => {
            if (!it.again) { done++; if (ok) good++; if (!ok) queue.push(Object.assign({}, it, { again: true })); }
            queue.shift();
            save({ silent: true });
            $$('[data-mic],[data-show],.typeit', body).forEach(x => x.remove());
            res.innerHTML = `<div class="model ${ok ? 'ok' : ''}"><small>${ok ? `${ic('ph-check-circle')} Right` : said ? `You said: ${esc(said)}` : 'The sentence'}</small><p>${esc(it.form.text)}</p>
                <div class="row"><button class="btn primary" data-next>${queue.length ? `Next ${ic('ph-arrow-right')}` : 'Finish'}</button><button class="btn small" data-say>${ic('ph-speaker-high')} Listen</button></div></div>`;
            TTS.speak(it.form.text, { whole: true, device: true });
            $('[data-say]', res).addEventListener('click', () => TTS.speak(it.form.text, { whole: true, device: true }));
            $('[data-next]', res).addEventListener('click', () => { TTS.stop(); step(Mic.ok && said != null); });
        };
        const show = $('[data-show]', body);
        show.addEventListener('click', () => {
            if (Mic.ok) return result(false, '');
            // No speech recognition: the learner says it, sees the answer and is honest
            addDev('said', 1); addDev('voice', 4); spoken++;
            show.remove();
            res.innerHTML = `<div class="model"><small>The sentence</small><p>${esc(it.form.text)}</p><div class="row"><button class="btn primary" data-y>I said this</button><button class="btn" data-n>Not exactly</button></div></div>`;
            TTS.speak(it.form.text, { whole: true, device: true });
            $('[data-y]', res).addEventListener('click', () => result(true, null)); $('[data-n]', res).addEventListener('click', () => result(false, null));
        });
        const go = $('[data-go]', body), inp = $('[data-in]', body);
        if (go) { const chk = () => { if (inp.value.trim()) result(buildCheck(it.form, inp.value), inp.value.trim()); }; go.addEventListener('click', chk); inp.addEventListener('keydown', e => { if (e.key === 'Enter') chk(); }); }
        if (!mic) return;
        const listen = () => {
            if (mic.classList.contains('rec')) return;
            TTS.stop(); mic.classList.add('rec'); $('span', mic).textContent = 'Listening…';
            const c = Mic.listen({ onText: t => { res.innerHTML = `<p class="live">${esc(t)}</p>`; }, onEnd: r => {
                if (!mic.isConnected) return;
                mic.classList.remove('rec'); $('span', mic).textContent = 'Say it';
                if (micBlocked(r)) { $('.typeit', body).open = true; return; }
                if (!r.text) { res.innerHTML = '<p class="muted small">I heard nothing. Tap and say it a bit louder.</p>'; return; }
                addDev('said', 1); spoken++;
                result(buildCheck(it.form, r.text), r.text);
            } });
            ctx.cleanup(() => c.stop());
        };
        mic.addEventListener('click', listen);
        if (autoMic) listen();
    };
    $('[data-start]', body).addEventListener('click', () => { TTS.stop(); step(Mic.ok); });
};
function micBlocked(r) { const no = !!r.error && /not-allowed|audio-capture/.test(r.error); if (no) toast('Microphone blocked. Allow it in the browser settings.', 'bad'); return no; }

// One short sentence to say: listen, say, see if it was understood
function sayRow(box, sentence, ctx) {
    const row = document.createElement('div');
    row.className = 'say-row';
    row.innerHTML = `<button class="icon-btn" data-l aria-label="Listen">${ic('ph-speaker-high')}</button><b>${esc(sentence)}</b><span data-ok></span>${Mic.ok ? `<button class="icon-btn mic-btn" data-m aria-label="Say it">${ic('ph-microphone')}</button>` : ''}`;
    $('[data-l]', row).addEventListener('click', () => TTS.speak(sentence, { whole: true }));
    const m = $('[data-m]', row);
    if (m) m.addEventListener('click', () => {
        if (m.classList.contains('rec')) return;
        TTS.stop(); m.classList.add('rec');
        const c = Mic.listen({ onEnd: r => {
            m.classList.remove('rec');
            if (micBlocked(r) || !r.text) return;
            addDev('said', 1);
            const pct = matchScore(sentence, r.text).pct;
            $('[data-ok]', row).innerHTML = `<span class="tag ${pct >= 75 ? 'ok' : ''}">${pct >= 75 ? 'understood' : `${pct}%, again`}</span>`;
        } });
        ctx.cleanup(() => c.stop());
    });
    box.appendChild(row);
}

// ================= THE TALK (3 mornings) =================
function compareTable(rows) {
    return `<table class="cmp"><tr><th></th><th>Words</th><th>Words/min</th><th>Pauses</th></tr>${rows.map(([name, m]) => `<tr><td>${esc(name)}</td><td>${m.words}</td><td>${m.wpm}</td><td>${m.pauses}</td></tr>`).join('')}</table>`;
}
// The coach's corrections as a block; resolves with the answer (or null)
async function coachFeedback(container, { kind, text, extra = '' }) {
    if (!AI.hasKey() || countWords(text) < 8) return null;
    const box = document.createElement('div');
    box.className = 'ai-box';
    box.innerHTML = `<div class="ai-load">${ic('ph-chat-text')} Your coach is reading what you said…</div>`;
    container.appendChild(box);
    try {
        const j = await Brain.run('speak', { kind, text, extra });
        logMistakes(j.fixes, kind); save({ silent: true });
        box.innerHTML = `<div class="ai-head">Coach</div>${scoresHTML(j.scores)}
            ${j.win ? `<p class="good">${ic('ph-thumbs-up')} ${esc(j.win)}</p>` : ''}${fixesHTML(j.fixes)}
            ${j.better ? `<div class="better"><small>Say it like this</small><p>${esc(j.better)}</p><button class="btn small" data-say>${ic('ph-speaker-high')} Listen</button></div>` : ''}
            ${j.tip ? `<p class="tip">${ic('ph-lightbulb')} ${esc(j.tip)}</p>` : ''}`;
        const say = $('[data-say]', box); if (say) say.addEventListener('click', () => TTS.speak(j.better));
        return j;
    } catch (e) { box.innerHTML = `<p class="muted small">${ic('ph-cloud-warning')} Coach unavailable: ${esc(e.message)}. Go on with the next round.</p>`; return null; }
}
const aiScore = j => j && j.scores ? avg(Object.values(j.scores).map(Number).filter(x => x >= 0)) / 10 : null;

// Rounds of the same talk. Corrections arrive after round 1, while they are still useful.
function runTalk(body, ctx, { b, durs, step }) {
    const T = D.talks[b], rec = talkRec(b), rounds = [], before = rec.rounds.slice();
    const firstTake = before.find(x => x.step === 0 && x.r === 0);
    let r = 0, fb = null, fixes = [];
    const plan2 = ctx.daily && S.method === 2;
    const old = step > 0 ? (rec.fixes || []) : [];
    body.innerHTML = `<p class="eyebrow">${plan2 ? `Talk ${b + 1} of ${D.talks.length} · ${step === 0 ? 'morning 1, first take' : 'morning 2, faster'}` : 'Free talk, three rounds'}</p>
        <div class="situation">${esc(T.t)}</div>
        <ul class="pts">${T.pts.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        ${old.length ? `<p class="small"><b>${plan2 ? "Use yesterday's corrections today:" : 'Your corrections from last time:'}</b></p>${fixesHTML(old)}` : ''}
        <p class="muted small mt">${step === 0 ? 'Take one minute to find three ideas. Ideas, not full sentences. You will give this talk twice, with corrections in between.' : 'The same talk, three times, with less time each round. Same ideas, faster and smoother.'} If a word is missing, explain it with other words.</p>
        <div data-box></div>`;
    const box = $('[data-box]', body);
    const round = () => {
        box.innerHTML = `<p class="eyebrow mt">Round ${r + 1} of ${durs.length}</p><div data-in></div>`;
        if (r > 0) $('.pts', body).hidden = ctx.phase > 1;
        const inner = $('[data-in]', box);
        const sr = speakingRound(inner, { seconds: durs[r], label: `Start round ${r + 1}`, record: true, onDone: res => {
            const m = speechMetrics(res.text, res.sec || durs[r], res.pauses);
            rounds.push(Object.assign({ text: res.text }, m));
            if (m.words >= 10) rec.rounds = rec.rounds.concat({ d: today(), at: Date.now(), step, r, words: m.words, wpm: m.wpm, pauses: m.pauses }).slice(-24);
            if (r === 0) pushSpeak(m, step ? '432' : 'talk');
            save({ silent: true });
            r++;
            const last = r >= durs.length;
            inner.innerHTML = `${Mic.ok ? metricsHTML(m) : ''}${res.audio ? `<audio controls src="${res.audio}"></audio>` : ''}<div data-fb></div>
                ${last ? '' : `<div class="row"><button class="btn primary" data-n>Round ${r + 1} (${mmss(durs[r])}) ${ic('ph-arrow-right')}</button></div>`}`;
            if (last) return end(inner);
            $('[data-n]', inner).addEventListener('click', round);
            if (r > 1) return;
            const slot = $('[data-fb]', inner);
            if (!AI.hasKey() || m.words < 8) {
                slot.innerHTML = `<ul class="pts"><li>Did you give one example? Add one.</li><li>Did you link your ideas? Use so, because, but, then.</li><li>Where did you stop? Prepare that sentence now.</li></ul>`;
                return;
            }
            fb = coachFeedback(slot, { kind: step ? 'speak432' : 'talk', text: res.text, extra: `Topic: ${T.t}` }).then(j => {
                if (!j) return null;
                fixes = j.fixes || [];
                rec.fixes = fixes.length ? fixes.map(f => ({ wrong: f.wrong, right: f.right, why: f.why })) : rec.fixes; save({ silent: true });
                if (fixes.length && slot.isConnected) {
                    const d = document.createElement('div'); d.className = 'mt';
                    d.innerHTML = `<p class="small"><b>Say these once, then use them in round ${r + 1}:</b></p>`;
                    fixes.forEach(f => sayRow(d, f.right, ctx)); slot.appendChild(d);
                }
                return j;
            });
        } });
        ctx.cleanup(sr.cleanup);
    };
    const end = async inner => {
        const lastText = (rounds[rounds.length - 1] || {}).text || '', slot = $('[data-fb]', inner);
        const names = rounds.map((m, k) => [`Round ${k + 1}`, m]);
        if (step > 0 && firstTake) names.unshift(['First take', firstTake]);
        slot.innerHTML = Mic.ok ? compareTable(names) : '';
        const j = fb ? await Promise.race([fb, new Promise(ok => setTimeout(() => ok(null), 8000))]) : null;
        const used = fixes.filter(f => appears(lastText, f.right, 0.7)).length, a = aiScore(j);
        const target = durs.reduce((x, y) => x + y, 0) * 0.6;       // 36 words a minute, a beginner's pace
        const score = !Mic.ok ? undefined : a == null ? Math.min(1, rounds.reduce((x, m) => x + m.words, 0) / target) : fixes.length ? 0.7 * a + 0.3 * used / fixes.length : a;
        const gain = rounds.length > 1 && Mic.ok ? rounds[rounds.length - 1].wpm - (step > 0 && firstTake ? firstTake.wpm : rounds[0].wpm) : 0;
        ctx.finish({ score, title: step ? 'Three rounds done' : 'First talk done', html: `${gain > 0 ? `<p><b>+${gain} words/min</b> ${step > 0 && firstTake ? 'since your first take' : 'between the first and the last round'}.</p>` : ''}${fixes.length ? `<p>Corrections used in the last round: <b>${used}/${fixes.length}</b>.</p>` : ''}${plan2 ? `<p class="muted">${step ? 'Tomorrow: the same talk, live, with someone who asks questions.' : 'Tomorrow: the same talk, faster.'}</p>` : ''}` });
    };
    round();
}
function pushSpeak(m, kind) {
    if (m.words < 15) return;
    S.metrics.speak.push({ d: today(), kind, words: m.words, distinct: m.distinct, wpm: m.wpm, fillers: m.fillers, pauses: m.pauses, dur: m.dur });
    S.metrics.speak = S.metrics.speak.slice(-120);
    checkMiles();
}
METHOD_RUNNERS.talk = (body, ctx) => runTalk(body, ctx, { b: ctx.opts.talk != null ? ctx.opts.talk : talkIndex(ctx.n), step: 0, durs: [[60, 60], [90, 90], [120, 120]][ctx.phase - 1] });
METHOD_RUNNERS.speak432 = (body, ctx) => runTalk(body, ctx, { b: ctx.daily && S.method === 2 ? talkIndex(ctx.n) : Math.floor(rng(ctx.daily ? ctx.n * 3 : Date.now() % 997)() * D.talks.length), step: 1, durs: [[75, 60, 45], [120, 90, 60], [180, 120, 90]][ctx.phase - 1] });
// The third morning: the talk becomes a conversation
function liveScenario(n) { const T = talkOf(n); return { id: 'live', t: 'Same talk, live', role: `${T.who}. You want a real conversation about: "${T.t}". React to what they say and ask follow-up questions about it.`, goal: `Keep a real conversation going: ${T.t.replace(/[.]$/, "")}`, open: T.open }; }

// ----- Weekly voice check: an older talk, without preparation -----
METHOD_RUNNERS.voicecheck = (body, ctx) => {
    const done = Object.keys(S.talks).map(Number).filter(b => (S.talks[b].rounds || []).length);
    const b = ctx.daily ? Math.max(0, blockOf(ctx.n) - 2) % D.talks.length : done.length ? done[Math.floor(Math.random() * done.length)] : talkIndex(ctx.n);
    const T = D.talks[b], rec = talkRec(b), sec = [60, 75, 90][ctx.phase - 1];
    const first = rec.rounds.find(x => x.step === 0 && x.r === 0) || rec.rounds[0];
    body.innerHTML = `<p class="eyebrow">Weekly voice check · no preparation</p><div class="situation">${esc(T.t)}</div>
        <p class="muted small">${first ? `You gave this talk on ${esc(niceDate(first.d))}. Give it again now, and see what stayed.` : 'Talk about it without preparing anything.'}</p><div data-box></div>`;
    const box = $('[data-box]', body);
    const sr = speakingRound(box, { seconds: sec, record: true, onDone: res => {
        const m = speechMetrics(res.text, res.sec || sec, res.pauses);
        if (m.words >= 10) rec.rounds = rec.rounds.concat({ d: today(), at: Date.now(), step: 3, r: 0, words: m.words, wpm: m.wpm, pauses: m.pauses }).slice(-24);
        pushSpeak(m, 'check');
        box.innerHTML = `${Mic.ok ? compareTable((first ? [['First take', first]] : []).concat([['Today', m]])) : ''}${res.audio ? `<audio controls src="${res.audio}"></audio>` : ''}`;
        aiFeedbackBlock(box, { kind: 'voicecheck', text: res.text, extra: `Topic: ${T.t}` });
        const gain = first && Mic.ok ? m.wpm - first.wpm : 0;
        ctx.finish({ score: Mic.ok ? Math.min(1, m.words / (sec * 0.6)) : undefined, title: 'Voice checked', html: gain > 0 ? `<p><b>+${gain} words/min</b> since your first take, without preparation.</p>` : '<p class="muted">This talk comes back another week.</p>' });
    } });
    ctx.cleanup(sr.cleanup);
};

// ----- Interview: a conversation without AI (no key, no network, or limit reached) -----
function runInterview(body, ctx) {
    const T = ctx.opts.talk != null ? D.talks[ctx.opts.talk] : talkOf(ctx.n);
    const qs = [T.open].concat(T.pts.slice(0, 2), pickN(D.followUps, 2, ctx.n * 5)), got = [];
    let i = 0;
    const step = () => {
        if (i >= qs.length) {
            const ok = got.filter(m => m.words >= 6).length;
            S.metrics.convo = S.metrics.convo.concat({ d: today(), turns: ok, kind: 'interview' }).slice(-120); checkMiles();
            return ctx.finish({ score: Mic.ok ? ok / qs.length : undefined, title: 'Interview done', html: `<p>Full answers: <b>${Mic.ok ? ok : qs.length}/${qs.length}</b>.</p>` });
        }
        body.innerHTML = `<div class="progress-line"><div style="width:${i * 100 / qs.length}%"></div></div><p class="eyebrow">Question ${i + 1} of ${qs.length}</p>
            <div class="situation">${esc(qs[i])}</div><p class="muted small">Answer with two or three sentences, and one example.</p><div data-box></div>`;
        TTS.speak(qs[i], { whole: true });
        const box = $('[data-box]', body);
        const sr = speakingRound(box, { seconds: 40, label: 'Answer', onDone: res => {
            const m = speechMetrics(res.text, res.sec || 40, res.pauses); got.push(m);
            box.innerHTML = `${res.text ? `<p class="live">${esc(res.text)}</p>` : ''}<div class="row"><button class="btn primary" data-n>${i + 1 < qs.length ? 'Next question' : 'Finish'} ${ic('ph-arrow-right')}</button></div>`;
            $('[data-n]', box).addEventListener('click', () => { i++; step(); });
        } });
        ctx.cleanup(sr.cleanup);
    };
    TTS.stop(); step();
}

// ----- One minute of voice, to save the streak -----
METHOD_RUNNERS.quick = (body, ctx) => {
    const T = D.talks[Math.floor(Math.random() * (talkIndex(ctx.n) + 1))], q = T.pts[Math.floor(Math.random() * T.pts.length)];
    body.innerHTML = `<p class="eyebrow">One minute, any words</p><div class="situation">${esc(q)}</div><div data-box></div>`;
    const box = $('[data-box]', body);
    const sr = speakingRound(box, { seconds: 60, onDone: res => {
        const m = speechMetrics(res.text, res.sec || 60, res.pauses);
        box.innerHTML = Mic.ok ? metricsHTML(m) : '';
        ctx.finish({ score: Mic.ok ? Math.min(1, m.words / 36) : undefined, title: 'Voice counted', html: `<p>Voice today: <b>${mmss(voiceSec())}</b> of ${mmss(VOICE_NEED)}.</p>` });
    } });
    ctx.cleanup(sr.cleanup);
};

// ================= LISTENING BONUS =================
function logListening(min, sentence) {
    min = Math.min(120, Math.round(min));
    addMinutes(min, false); addDev('listen', min); S.xp += Math.min(40, min * 2);
    if (sentence) S.notebook.unshift({ id: 'n' + Date.now().toString(36), en: sentence, note: `Listening log · ${min} min`, date: today(), src: 'listening' });
    save();
    toast(`${ic('ph-check')} ${min} minutes of listening logged`, 'good');
}
function listenLogHTML() {
    return `<div class="links">${D.resources[phaseOf(Math.max(1, dayNum()))].map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${ic('ph-arrow-square-out')} ${esc(t)}</a>`).join('')}</div>
        <div class="log-row"><input class="input" data-min type="number" min="5" max="120" placeholder="Minutes" aria-label="Minutes"><input class="input" data-sum placeholder="In one sentence (in English): what was it about?" aria-label="What was it about?"><button class="btn primary" data-log>Log</button></div>`;
}
function bindListenLog(el, after) {
    $('[data-log]', el).addEventListener('click', () => {
        const m = parseInt($('[data-min]', el).value, 10), s = $('[data-sum]', el).value.trim();
        if (!(m >= 5) || countWords(s) < 5) return toast('Minutes (5+) and one sentence of at least 5 words, in English.', 'bad');
        logListening(m, s); if (after) after();
    });
}
function openListenSheet() {
    const body = $('#sheetBody');
    body.innerHTML = `<div class="sheet-head"><h2>Bonus listening</h2><button class="icon-btn" data-x aria-label="Close">${ic('ph-x')}</button></div>
        <p class="muted small">While you walk, cook or take a taxi. Choose something you understand almost completely: if you are lost, take an easier one.</p>${listenLogHTML()}
        <p class="small mt">No data left? Play the episodes you already know, one after the other.</p><button class="btn mt" data-radio>${ic('ph-radio')} Episode radio</button>`;
    $('#sheet').hidden = false;
    const close = () => { $('#sheet').hidden = true; renderView(); };
    $('[data-x]', body).addEventListener('click', close);
    bindListenLog(body, close);
    $('[data-radio]', body).addEventListener('click', () => { $('#sheet').hidden = true; openTask(Object.assign({ id: 'free-radio', type: 'radio' }, TASKS.radio), { daily: false }); });
}
METHOD_RUNNERS.radio = (body, ctx) => {
    const max = Math.max(1, Math.min(30, dayNum() || 1)), list = Array.from({ length: max }, (_, i) => i + 1).reverse();
    let k = 0, on = false, t0 = 0, sec = 0, lock = null, closed = false;
    const tick = () => { if (on && t0) { sec += (Date.now() - t0) / 1000; } t0 = Date.now(); };
    const draw = () => {
        const th = D.themes[list[k] - 1];
        body.innerHTML = `<p class="eyebrow">Episode ${list[k]} · ${k + 1} of ${list.length}</p><div class="situation">${esc(th.s.t)}</div>
            <div class="row"><button class="btn primary" data-pp>${ic(on ? 'ph-pause' : 'ph-play')} ${on ? 'Pause' : 'Play'}</button><button class="btn" data-nx>Next episode</button></div>
            <p class="muted small mt">Keep the screen on: phones stop the voice when they lock. Minutes are added to your bonus listening when you close.</p><div class="transcript mt" data-tr></div>`;
        $('[data-pp]', body).addEventListener('click', () => { if (on) { tick(); on = false; TTS.stop(); draw(); } else play(); });
        $('[data-nx]', body).addEventListener('click', () => { tick(); k = (k + 1) % list.length; on ? play() : draw(); });
    };
    const play = () => {
        if (!on) t0 = Date.now(); on = true; draw();
        const th = D.themes[list[k] - 1], sents = sentences(th.s.x), from = Date.now();
        TTS.speak(th.s.x, { device: true, rate: S.settings.playRate || 1, onsentence: i => { const tr = $('[data-tr]', body); if (tr) tr.textContent = sents[i] || ''; }, onend: () => {
            if (closed || !on) return;
            tick();
            // An episode takes more than a minute: if it ends at once, this device has no working voice
            if (Date.now() - from < 5000) { on = false; draw(); return toast('The voice of this device does not play. Choose another one in Settings.', 'bad'); }
            k = (k + 1) % list.length; play();
        } });
        if (navigator.wakeLock && !lock) navigator.wakeLock.request('screen').then(l => { lock = l; l.addEventListener('release', () => { lock = null; }); }).catch(() => {});
    };
    ctx.cleanup(() => { closed = true; tick(); on = false; if (lock) lock.release().catch(() => {}); const m = Math.round(sec / 60); if (m >= 1) { addDev('listen', m); save({ silent: true }); } });
    draw();
};

// ================= TODAY =================
// What is still missing for the streak, in words
function streakNeeds(p, t) {
    const out = [];
    p.drops.slice(0, 2).forEach(d => { const left = d.tasks.filter(x => x.core && !taskDone(t, x.id)).length; if (left) out.push(`${d.title.toLowerCase()} (${left} left)`); });
    const v = VOICE_NEED - voiceSec(t); if (v > 0) out.push(`${mmss(v)} of voice`);
    return out;
}
function voiceCardHTML(t) {
    const v = voiceSec(t), l = Math.round(sumDev(t, 'listen'));
    const bar = (pct, ok) => `<div class="bar ${ok ? 'ok' : ''}"><div style="width:${Math.min(100, pct)}%"></div></div>`;
    return `<section class="card meters">
        <div class="meter"><div class="meter-top"><b>Your voice today</b><span>${mmss(v)} / ${mmss(VOICE_NEED)}</span></div>${bar(v * 100 / VOICE_NEED, v >= VOICE_NEED)}
            <div class="meter-foot"><small>Needed for your streak. Only the words the app hears count.</small>${v < VOICE_NEED ? `<button class="btn small" data-quick>${ic('ph-microphone')} Talk for 1 minute</button>` : ''}</div></div>
        <div class="meter"><div class="meter-top"><b>Bonus listening</b><span>${l} / ${LISTEN_GOAL} min</span></div>${bar(l * 100 / LISTEN_GOAL, l >= LISTEN_GOAL)}
            <div class="meter-foot"><small>While you do something else. Not needed for the streak.</small><button class="btn small" data-listen>${ic('ph-headphones')} Listen or log</button></div></div>
    </section>`;
}
function talkCardHTML(n) {
    const b = talkIndex(n), T = D.talks[b], step = stepOf(n), rounds = (S.talks[b] || {}).rounds || [];
    const first = rounds.find(x => x.step === 0 && x.r === 0), last = rounds[rounds.length - 1];
    return `<section class="card"><div class="card-head"><h3>${ic('ph-microphone-stage')} Your talk</h3><span class="tag">morning ${step + 1} of 3</span></div>
        <p class="talk-t">${esc(T.t)}</p>
        <ol class="steps3">${['First take, corrected', 'Faster, three rounds', 'Live conversation'].map((x, i) => `<li class="${i < step ? 'past' : i === step ? 'now' : ''}">${x}</li>`).join('')}</ol>
        ${first && last && last !== first ? `<p class="muted small">First take ${first.wpm} words/min, last round <b>${last.wpm}</b>.</p>` : ''}</section>`;
}
function bindMethodCards(el) {
    const q = $('[data-quick]', el); if (q) q.addEventListener('click', () => openTask(Object.assign({ id: 'free-quick', type: 'quick' }, TASKS.quick), { daily: false }));
    const l = $('[data-listen]', el); if (l) l.addEventListener('click', openListenSheet);
}

// ----- From the first method to this one -----
function switchCardHTML() {
    return `<section class="card glow switch"><h2>The new method is ready</h2>
        <p class="muted">You speak every morning, out loud. The same talk for three mornings, with your corrections. Your streak now needs 3 minutes of voice.</p>
        <p class="small">You chose to start again from zero. This erases your days, streak, XP, cards, notebook, mistakes, level and voice recordings on <b>all your devices</b>. It cannot be undone. Your settings, Google account, Gemini key and reminders stay.</p>
        <div class="row"><button class="btn primary" data-erase>Erase and start again</button><button class="btn" data-copy>${ic('ph-download-simple')} Save a copy first</button></div>
        <p class="muted small mt">Until you press the button, your current program goes on as before.</p></section>`;
}
function downloadCopy() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }));
    a.download = `fluent90-copy-${today()}.json`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function bindSwitchCard(el) {
    const e = $('[data-erase]', el); if (!e) return;
    $('[data-copy]', el).addEventListener('click', downloadCopy);
    e.addEventListener('click', () => {
        if (!confirm('Erase all your progress on all your devices and start the new method? This cannot be undone.')) return;
        if (S.method === 1) eraseAll(1);
        show('today');
    });
}

// ================= GOAL AND MILESTONES =================
const GOALS = ['I can sell my apps to clients in other countries.', 'I can travel and live abroad without stress.', 'I can make friends and create content in English.'];
function goalStepHTML() {
    return `<div class="start-step goal ${S.goal ? 'ok' : ''}"><span class="num">${S.goal ? ic('ph-check') : '2'}</span>
        <div><b>My goal</b><p class="muted small">“I want to speak English so that…” Write it in English or in French. You will see it every day.</p>
        <div class="starters">${GOALS.map((g, i) => `<button class="chip-btn" data-goal="${i}">${esc(g)}</button>`).join('')}</div>
        <div class="chat-input"><input class="input" data-gin maxlength="200" value="${esc(S.goal ? S.goal.text : '')}" placeholder="…I can" aria-label="My goal"><button class="btn" data-gok>Save</button></div></div></div>`;
}
function bindGoalStep(el) {
    const i = $('[data-gin]', el); if (!i) return;
    $$('[data-goal]', el).forEach(b => b.addEventListener('click', () => { i.value = GOALS[+b.dataset.goal]; }));
    $('[data-gok]', el).addEventListener('click', () => { const t = i.value.trim(); if (countWords(t) < 3) return toast('Write at least 3 words.', 'bad'); S.goal = { text: t, date: today() }; save(); });
}
const MILES = [
    [30, 'Talk for one minute without a long stop', () => S.metrics.speak.find(m => m.dur >= 55 && m.words >= 50 && (m.pauses || 0) <= 1)],
    [60, 'Hold a conversation of 8 answers', () => S.metrics.convo.find(m => m.turns >= 8)],
    [90, 'Talk for two minutes at 90 words a minute', () => S.metrics.speak.find(m => m.dur >= 110 && m.wpm >= 90)]
];
function checkMiles() { MILES.forEach(([d, , hit]) => { if (!S.miles[d]) { const m = hit(); if (m) S.miles[d] = m.d; } }); }
function milesHTML() {
    return `<section class="card mt"><div class="card-head"><h3>${ic('ph-flag')} Three things you will be able to do</h3></div>
        ${S.goal ? `<p class="muted small">So that ${esc(S.goal.text)}</p>` : ''}
        <ul class="miles">${MILES.map(([d, t]) => `<li class="${S.miles[d] ? 'ok' : ''}"><span>${S.miles[d] ? ic('ph-check-circle') : `Day ${d}`}</span><b>${esc(t)}</b><small>${S.miles[d] ? `Done on ${esc(niceDate(S.miles[d]))}` : 'The app checks it by itself.'}</small></li>`).join('')}</ul></section>`;
}
function talksHTML() {
    const list = Object.entries(S.talks).map(([b, t]) => [+b, (t.rounds || [])]).filter(([, r]) => r.length).sort((a, b) => b[0] - a[0]);
    return `<section class="card mt"><div class="card-head"><h3>${ic('ph-microphone-stage')} Your talks</h3><span class="muted small">${Math.round(totalDev('voice') / 60)} min of voice · ${Math.round(totalDev('said'))} sentences</span></div>
        ${list.length ? `<div class="talks">${list.map(([b, r]) => { const f = r.find(x => x.step === 0) || r[0], best = Math.max(...r.map(x => x.wpm)); return `<div><b>${esc(D.talks[b].t)}</b><span>${f.wpm} → <b>${best}</b> words/min</span></div>`; }).join('')}</div>` : '<p class="muted small">Your first talk is waiting in the morning session. Here you will see its speed grow.</p>'}</section>`;
}
