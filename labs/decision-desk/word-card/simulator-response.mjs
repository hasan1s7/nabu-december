// The Simulator's per-item pick1 / type1 controls, extracted from the November
// Exercise Simulator. The presenter supplies the displayed order and receives
// the raw response before the evidence layer assesses it.
export function choiceResponse(host, {options, language}, onAnswer) {
  const group = document.createElement('div');
  group.className = 'choices';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Answer choices');
  const buttons = options.map(value => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'choice';
    button.dir = 'auto';
    button.lang = language;
    button.textContent = value;
    button.addEventListener('click', () => {
      if (button.disabled) return;
      disable();
      onAnswer(value);
    });
    group.append(button);
    return button;
  });
  function disable() {
    for (const button of buttons) button.disabled = true;
  }
  host.append(group);
  return {focus: () => buttons[0]?.focus({preventScroll: true}), disable};
}

export function typedResponse(host, {language}, onAnswer) {
  const form = document.createElement('form');
  form.className = 'answer-form';
  const label = document.createElement('label');
  label.textContent = 'Your answer';
  const input = document.createElement('input');
  input.type = 'text';
  input.lang = language;
  input.dir = 'auto';
  input.autocomplete = 'off';
  input.setAttribute('autocapitalize', 'off');
  input.spellcheck = false;
  input.required = true;
  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'primary';
  submit.textContent = 'Check answer';
  function disable() {
    input.readOnly = true;
    submit.disabled = true;
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (submit.disabled || !input.value.trim()) return;
    disable();
    onAnswer(input.value);
  });
  label.append(input);
  form.append(label, submit);
  host.append(form);
  return {focus: () => input.focus({preventScroll: true}), disable};
}
