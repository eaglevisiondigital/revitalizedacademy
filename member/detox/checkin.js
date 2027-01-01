(() => {
  'use strict';

  // Basecamp 10635458537. The stored A/B/C strings use the question order
  // within each pathway. Keep it stable across future wording changes.
  const questions = {
    colon: [
      ["How often do you have a bowel movement?", "2–4 times per day, reliably", "Once per day, or somewhat unpredictable", "I skip days regularly / go less than once per day"],
      ["How long does it typically take to pass a bowel movement?", "Under 3 minutes, with ease", "Up to 10 minutes", "More than 10 minutes, or I have to strain significantly"],
      ["Which best describes the form of your stool most of the time?", "Type 3–4 (smooth, banana/log shape)", "Type 2, 5, or 6 (lumpy, soft blobs, or mushy)", "Type 1 or 7 (hard pellets or watery/skinny pieces)"],
      ["Do you experience straining or pain when having a bowel movement?", "Never or almost never", "Occasionally", "Predictably / almost every time"],
      ["After a bowel movement, how do you usually feel?", "Complete evacuation and lightness", "Incomplete or still somewhat heavy", "Backed-up, heavy, or “not finished”"],
      ["How much bloating or abdominal pressure do you feel after meals?", "Minimal to none", "Mild to moderate, fairly regularly", "Constant or significant bloating / pressure"],
      ["Does your stool typically sink or float?", "Sinks or sinks slowly", "Sometimes floats", "Frequently floats or is hard to flush"],
      ["How much mucus do you notice in your stool?", "None or very little", "Moderate amounts occasionally", "Large amounts regularly"],
    ],
    kidneys: [
      ["What color is your urine most of the day?", "Pale straw / light yellow", "Darker in the morning, lighter later", "Deep yellow or persistently dark"],
      ["How would you describe the odor of your urine?", "Little to no strong odor", "Mild odor at times", "Strong ammonia smell regularly"],
      ["Do you notice swelling in your face, hands, feet, or legs?", "Very little to none", "Mild swelling", "Noticeable or persistent swelling"],
      ["How is the area under your eyes?", "Clear / minimal darkness", "Slight darkness", "Significant under-eye darkness or puffiness"],
      ["Do you experience urgency or frequent nighttime urination?", "No urgency, rare nighttime trips", "Occasional urgency", "Waking between 2–4 a.m. to urinate, or strong urgency"],
      ["Any low-back tension or soreness near the kidneys?", "None", "Mild, occasional", "Persistent soreness on one or both sides"],
    ],
    liver: [
      ["Midsection / right upper quadrant comfort?", "Little to no soreness", "Occasional mild discomfort", "Pain under the right rib cage"],
      ["Stool color and consistency (excluding colorful foods)?", "Consistent medium-brown", "Varies in color", "Pale, clay-colored, greasy, or floating"],
      ["How do you handle moderate amounts of dietary fat?", "No discomfort or nausea", "Mild heaviness or occasional nausea", "Significant discomfort, nausea, or greasy stools"],
      ["Mood stability?", "Consistently stable", "Easily frustrated at times", "Highly irritable or emotionally reactive"],
      ["Morning energy and ease of waking?", "High energy, wakes easily", "Energy dips regularly", "Drained by heat or very low morning energy"],
      ["Skin tone and itching?", "Vibrant and colorful", "Neutral", "Persistent itching without clear rash, or dull tone"],
      ["Hormone-related symptoms during detox?", "Stable or improving", "Mild fluctuations", "Noticeably worsening"],
    ],
    lymph: [
      ["Morning facial puffiness?", "Little to none", "Present most mornings", "Persistent or significant most of the day"],
      ["How do your legs feel by evening?", "Light and normal", "Mild heaviness", "Persistent heavy feeling"],
      ["Do you experience body-wide achiness or tenderness?", "No", "Mild or occasional", "Persistent achiness/tenderness"],
      ["How is your sweating?", "Easy to trigger and stops promptly, feels healthy", "Inconsistent", "Difficult to sweat or accompanied by strong body odor / feeling drained"],
      ["Skin appearance and feel?", "Vibrant, firm, good color", "Dull or lacking color", "Tight, puffy, or showing rashes/itching"],
      ["Congestion or post-nasal drip?", "Rare or none", "Occasional", "Chronic"],
      ["Neck/shoulder tightness or tender lymph nodes?", "None", "Regular mild tightness", "Tender lymph nodes or significant tightness"],
    ],
    brain: [
      ["How clear-headed do you feel upon waking?", "Clear and refreshed", "Slower to “wake up”", "Exhausted most mornings"],
      ["Dream recall?", "Regularly remember dreams", "Inconsistent", "Rarely or never"],
      ["Facial or under-eye puffiness in the morning?", "Little to none", "Mild under-eye puffiness", "Significant swelling or puffiness"],
      ["Brain fog?", "Little to none", "Mild mental fatigue", "Significant brain fog that worsens with detox"],
      ["Emotional stability, especially in the morning?", "Stable", "Mild fluctuations", "Feeling “disconnected,” spaced out, or unstable"],
      ["Headaches or light sensitivity?", "Rare", "Mild headaches or morning light sensitivity", "Pressure headaches or significant sensitivity"],
      ["Nighttime waking (1–3 a.m.)?", "Rare", "Occasional", "Regular"],
    ],
    women: [
      ["Cycle length and regularity?", "Consistent ~28-day cycles", "Somewhat irregular but manageable", "Spotting between cycles or highly irregular"],
      ["Cramping and ovulation pain?", "Minimal to none", "Mild, manageable", "Severe cramps, clotting, or painful ovulation"],
      ["Mood across the cycle?", "Stable, feel like myself", "Unpredictable at times", "Emotions feel intense, significant PMS"],
      ["Other cycle symptoms (bloating, energy, migraines)?", "None or minimal", "Present but manageable", "Hormonal migraines or symptoms that worsen during detox"],
    ],
    men: [
      ["Libido?", "Strong and consistent, sex is enjoyable and wanted", "Fluctuates high and low", "Regularly low"],
      ["Morning erections and erectile function?", "Consistent", "Occasional inconsistency", "Regular inconsistency or difficulty"],
      ["Motivation, energy, and recovery?", "High motivation, recovers easily from exercise", "Occasional energy dips or lower drive", "Low motivation, emotional flatness, or easy soreness"],
      ["Abdominal fat or pain sensitivity?", "Stable", "Mild changes", "Noticeable abdominal fat accumulation or increased pain sensitivity"],
    ],
    lungs: [
      ["How does deep nasal breathing feel?", "Comfortable, no restriction or tightness", "Occasional mild tightness", "Discomfort when breathing deeply"],
      ["How does light cardio or increased heart rate feel?", "Easy, breathing stays nasal and calm", "Occasional mouth breathing or mild effort", "Shortness of breath or chest congestion"],
      ["Throat clearing or congestion?", "Rare", "Mild / occasional", "Chronic throat clearing or chest congestion"],
      ["Breathing under stress?", "Calm nervous system, doesn’t get shaky or jittery easily", "Shallow breathing under stress", "Panic-style breathing under stress"],
    ],
  };

  const titles = {
    colon: 'Colon', kidneys: 'Kidneys', liver: 'Liver and bile', lymph: 'Lymphatic system',
    brain: 'Glymphatic system', women: 'Reproductive system', men: 'Reproductive system', lungs: 'Lungs',
  };
  const focus = {
    colon: 'Bowel movements and digestion', kidneys: 'Liquid waste and filtration',
    liver: 'Metabolic waste and hormones', brain: 'Brain drainage, sleep and clarity',
  };
  // C answers by question number. Colon questions ask about the typical
  // pattern over the whole review period, not a single diary event.
  const flags = {
    colon: [1,2,3,4,5,6,7,8], kidneys: [2,3,5], liver: [1,2,4,7],
    lymph: [5,6,7], brain: [4,5,6,7], women: [2,4], men: [], lungs: [1,2,3,4],
  };
  const reproductive = [
    'Stay consistent with the plan you agreed on with your coach.',
    'Ask your coach about reducing exposure to possible hormone disruptors.',
  ];
  const actions = {
    colon: [
      'Keep up your usual routine for hydration, minerals, fiber and gut health.',
      'Ask your coach about slowing your detox pace, a 4-meal window and short walks after meals.',
    ],
    kidneys: ['Keep up your usual mineral-rich hydration routine.', 'Review how regularly you drink water throughout the day.'],
    liver: ['Keep your current nutrition routine.', 'Ask your coach about simpler whole-food meals and the fats you eat.'],
    lymph: ['Keep moving your whole body regularly.', 'Talk with your coach about daily movement to support lymph flow.'],
    brain: ['Keep a consistent sleep schedule.', 'Reduce stimulation at night and review your sleep schedule.'],
    women: reproductive, men: reproductive,
    lungs: ['Keep up your breathing practice.', 'Practice noticing your breathing throughout the day.'],
  };
  const worsening = 'If reproductive symptoms worsen during detox, speak with a healthcare professional. Ask your coach to review your bile and lymph responses with you.';
  const descriptions = {
    Green: 'Most sections show a steady pattern. Keep up your usual routine.',
    Yellow: 'Most sections are yellow. Take one step at a time and make time for recovery.',
    Red: 'At least one section is red. Contact your coach before increasing detox intensity or changing your plan.',
  };

  function grade(key, answers) {
    if (!questions[key] || typeof answers !== 'string' || answers.length !== questions[key].length || !/^[ABC]+$/.test(answers)) return null;
    const count = letter => answers.split(letter).length - 1;
    const majority = letter => count(letter) > answers.length / 2;
    if (flags[key].some(n => answers[n - 1] === 'C') ||
        (key === 'kidneys' && majority('C')) ||
        (['lymph','women','men'].includes(key) && count('C') >= 2)) return 'Red';
    // The founder specifies three grades. Require a strict A majority for
    // Green and give an inconclusive split the same review as a B majority.
    return majority('A') ? 'Green' : 'Yellow';
  }
  const order = path => ['colon','kidneys','liver','lymph','brain',path,'lungs'];
  function score(answers) {
    if (!answers || (answers.women != null) === (answers.men != null)) return null;
    const path = answers.women != null ? 'women' : 'men';
    const systems = order(path).map(key => ({ key, color: grade(key, answers[key]) }));
    if (systems.some(s => !s.color)) return null;
    const total = color => systems.filter(s => s.color === color).length;
    const color = total('Red') ? 'Red' : total('Green') >= 4 ? 'Green' : 'Yellow';
    return { color, systems };
  }

  function node(tag, text) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function chip(color) {
    const label = node('strong',color);
    label.dataset.grade = color;
    return label;
  }

  function guidance(target, key, color) {
    const red = key === 'colon' ? 'Contact your coach before continuing detox.' : 'Contact your coach.';
    const action = color === 'Red' ? red : actions[key][color === 'Green' ? 0 : 1];
    target.append(chip(color),' ',action);
  }

  function symptomNote() {
    const note = node('p',worsening);
    note.className = 'checkin-note';
    return note;
  }

  function summary(container, checkin) {
    const result = score(checkin?.answers);
    const title = node('h2','Drainage Markers Assessment');
    container.replaceChildren(title);
    if (!result) {
      const key = node('ul');
      key.className = 'checkin-key';
      key.setAttribute('aria-label','What the colors mean');
      for (const [color,meaning] of [
        ['Green','Your pattern looks steady. Keep your routine.'],
        ['Yellow','Your answers suggest sensitivity or an uneven pattern. Review the next steps.'],
        ['Red','A concern needs attention. Contact your coach before continuing.'],
      ]) {
        const row = node('li');
        row.append(chip(color),' ',meaning);
        key.append(row);
      }
      container.append(
        node('p','Take the Drainage Markers Assessment when you join, before detox and again as you go. Review symptoms across seven pathways and see what to discuss with your coach.'),
        node('p','Think about the past 1 to 3 weeks. There are no wrong answers. Answer every question in a section to see its color.'),
        key,
        node('small','Your answers determine these colors. Your daily logging score is separate.')
      );
      return;
    }
    title.append(' ',chip(result.color));
    container.append(node('small','Based on your assessment from ' + checkin.date),
      node('h3','Final reflection and next steps'),node('p',descriptions[result.color]));
    const list = node('dl');
    for (const { key, color } of result.systems) {
      const detail = node('dd');
      guidance(detail,key,color);
      list.append(node('dt',titles[key]),detail);
    }
    container.append(list,symptomNote(),
      node('small','A red flag overrides the other answers in that section. Without a red flag, a section is green if you chose A more than half the time. Mostly B answers or a split count as yellow. Any red section makes the overall result red. Otherwise, the color shared by at least four sections sets the result.'),
      node('h3','Your next coaching session'),
      node('p','Bring these results to discuss your symptoms, review your pace and choose a Holistic Clarity topic with your coach.'),
      node('small','Choose an earlier diary date to review a past assessment. Choose a new date to take it again.')
    );
  }

  function editor(form, existing, save, cancel) {
    const responses = {...existing};
    let step = 0, path = existing?.women ? 'women' : existing?.men ? 'men' : '';
    function render() {
      const key = order(path)[step];
      const heading = node('h3',(step + 1) + ' of 7 · ' + (titles[key] || 'Reproductive system'));
      heading.tabIndex = -1;
      form.replaceChildren(heading,node('p','Choose what best describes the past 1 to 3 weeks.'));
      if (focus[key]) form.append(node('small',focus[key]));
      if (step === 5) {
        const label = node('label','Which set of questions would you like to answer?');
        const select = node('select');
        select.required = true;
        select.name = 'path';
        select.add(new Option('Choose a set',''));
        select.add(new Option('Women','women'));
        select.add(new Option('Men','men'));
        select.value = path;
        select.onchange = () => { keep(); path = select.value; render(); };
        label.append(select);
        form.append(label,symptomNote());
      }
      (questions[key] || []).forEach(([question,...choices], index) => {
        const field = node('fieldset');
        field.append(node('legend',question));
        choices.forEach((choice,i) => {
          const label = node('label');
          const radio = node('input');
          radio.type = 'radio';
          radio.required = true;
          radio.name = 'q' + index;
          radio.value = 'ABC'[i];
          radio.checked = responses[key]?.[index] === radio.value;
          radio.onchange = () => { keep(); updateGrade(); };
          label.append(radio, radio.value + '. ' + choice);
          field.append(label);
        });
        form.append(field);
      });
      const status = node('p');
      status.setAttribute('role','status');
      form.append(status);
      function keep() {
        if (!key) return;
        const values = new FormData(form);
        responses[key] = questions[key].map((_,i) => values.get('q' + i) || ' ').join('');
      }
      function updateGrade() {
        const color = grade(key,responses[key]);
        status.replaceChildren();
        if (color) guidance(status,key,color);
      }
      updateGrade();
      const nav = node('div');
      nav.className = 'marker-actions';
      const next = node('button',step === 6 ? 'Save assessment' : 'Continue');
      next.type = 'submit';
      next.className = 'primary';
      nav.append(next);
      if (step) {
        const back = node('button','Back');
        back.type = 'button';
        back.onclick = () => { keep(); step--; render(); };
        nav.append(back);
      }
      const close = node('button','Cancel');
      close.type = 'button';
      close.onclick = cancel;
      nav.append(close);
      form.append(nav);
      form.onsubmit = event => {
        event.preventDefault();
        if (!key || !form.checkValidity()) return;
        keep();
        if (step < 6) { step++; render(); return; }
        const answers = Object.fromEntries(order(path).map(id => [id,responses[id]]));
        if (score(answers)) save(answers);
      };
      heading.focus();
    }
    render();
  }

  window.RVADetoxCheckin = { editor, summary, score };
})();
