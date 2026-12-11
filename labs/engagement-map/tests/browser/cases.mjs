// This function runs in the page. Keep its helpers self-contained.
export function installChecks() {
  const $ = selector => document.querySelector(selector);
  const all = selector => Array.from(document.querySelectorAll(selector));
  const ids = selector => all(selector).map(el => el.dataset.id);
  const visible = el => el.getClientRects().length > 0;
  const pause = () => new Promise(resolve => setTimeout(resolve, 60));
  const rows = JSON.parse($('#data').textContent).rows;
  const editReason = 'Updated by the offline regression test.';
  const pass = [];
  const check = (name, result) => {
    if (!result) throw new Error(name);
    pass.push(name);
  };
  const state = () => ['position','low','high','coord-x','coord-y','reason'].map(id => $('#'+id).value);
  const set = (id, value) => {
    $('#'+id).value = value;
    $('#'+id).dispatchEvent(new Event('input', {bubbles: true}));
  };
  const click = selector => $(selector).click();
  const importFile = async source => {
    const data = new DataTransfer();
    data.items.add(new File([source], 'exercise-revision.json', {type:'application/json'}));
    $('#import').files = data.files;
    $('#import').dispatchEvent(new Event('change', {bubbles:true}));
    for (let n = 0; n < 50 && $('#import').value; n++) await pause();
    if ($('#import').value) throw new Error('Timed out importing the revision');
  };
  function geometry(selector) {
    const svg = $(selector+' svg');
    const box = svg.viewBox.baseVal;
    const points = all(selector+' .bank-point').map(el => [el.cx.baseVal.value, el.cy.baseVal.value, el.r.baseVal.value]);
    const unique = new Set(points.map(([x,y]) => String(x)+','+y));
    return unique.size === rows.length && points.every(([x,y,r]) =>
      x-r >= box.x && y-r >= box.y && x+r <= box.x+box.width && y+r <= box.y+box.height);
  }
  async function reader() {
    const expected = rows.map(r => r.id).sort().join('|');
    check('The supplied catalogue contains 84 distinct exercises', rows.length === 84 && new Set(rows.map(r=>r.id)).size === 84);
    for (const selector of ['#plane .bank-point', '#spectrum .bank-point', '#catalogue tbody tr[data-id]']) {
      check(selector+' matches all catalogue IDs', ids(selector).sort().join('|') === expected);
    }
    check('All published marks are distinct and in bounds in both views', geometry('#plane') && geometry('#spectrum'));
    const turns = rows.filter(r => !r.positionKind.endsWith('marker')).sort((a,b) => a.position-b.position || a.order-b.order);
    const order = ids('#catalogue tbody tr[data-id]').slice(0, turns.length);
    check('Only scored/example turns precede the unscored catalogue entries in rung order',
      turns.length === 75 && order.join('|') === turns.map(r => r.id).join('|'));
    const body = $('#reader').innerText.toLowerCase();
    check('Endpoints and all four channels are labelled',
      ['consume','produce','reading','listening','writing','speaking'].every(word=>body.includes(word)) && /\b0\b/.test(body) && /\b100\b/.test(body));
    check('Research questions wait in an explicit later phase', all('#questions .qrow[id]').length >= 16 && /v2|version 2/.test(body) && /recall|remember/.test(body));
    check('No dropdowns, data entry or required selections in the reading path',
      visible($('#reader')) && !visible($('#editor')) &&
      all('#reader select,#reader input,#reader textarea').every(el => !visible(el)) &&
      all('#reader button').filter(visible).every(el => el.id === 'open-editor'));
    const initial = JSON.stringify(Object.entries(localStorage));
    const offsets = [];
    for (const fraction of [0.25, 0.6, 1, 0]) {
      scrollTo(0, (document.documentElement.scrollHeight-innerHeight)*fraction);
      await pause();
      offsets.push(scrollY);
    }
    check('Reading through the page creates no learner state', offsets[2] > offsets[1] && offsets[1] > offsets[0] && JSON.stringify(Object.entries(localStorage)) === initial);
  }
  async function editor() {
    $('#open-editor').scrollIntoView({block:'center'});
    const returnY = scrollY;
    click('#open-editor');
    check('The author workspace opens separately', visible($('#editor')) && !visible($('#reader')));
    set('author-id', 'intro_pic');
    const found = all('#matches button[data-id]');
    check('Author search returns the matching stable ID', found.length === 1 && found[0].dataset.id === 'intro_pic');
    found[0].click();
    set('reason', 'Unapplied draft');
    set('author-id', 'dictation');
    click('#matches button[data-id="dictation"]');
    check('Changing exercises preserves an unapplied draft', $('#eid').textContent === 'intro_pic' && $('#reason').value === 'Unapplied draft');
    click('#discard');
    click('#matches button[data-id="dictation"]');
    check('Discard permits selecting the next exercise', $('#eid').textContent === 'dictation');
    const before = state();
    for (const [key,value] of Object.entries({low:0, high:100, position:42, 'coord-x':62, 'coord-y':47, reason:editReason})) set(key,value);
    click('#apply');
    const changed = state();
    check('Position, range, coordinates and reason are applied', changed.join('|') === ['42','0','100','62','47',editReason].join('|'));
    let blob;
    const create = URL.createObjectURL;
    const anchorClick = HTMLAnchorElement.prototype.click;
    try {
      URL.createObjectURL = value => { blob = value; return create.call(URL,value); };
      HTMLAnchorElement.prototype.click = () => {};
      click('#export');
    } finally {
      URL.createObjectURL = create;
      HTMLAnchorElement.prototype.click = anchorClick;
    }
    const source = await blob.text();
    const archive = JSON.parse(source);
    check('The downloadable JSON patch names exactly the edited exercise', archive.schemaVersion === 'nabu.consume-produce.overrides.v1' && archive.edits.length === 1 && archive.edits[0].id === 'dictation');
    click('#undo');
    check('Undo restores every edited field', state().join('|') === before.join('|'));
    await importFile(source);
    check('Reimport restores each exported field', state().join('|') === changed.join('|'));
    const badBatch = {...archive, edits:[{...archive.edits[0],reason:'Invalid partial mutation'}, {id:'unknown-id'}]};
    for (const [name,doc] of [['invalid schema', {...archive,schemaVersion:'wrong'}],['invalid final patch', badBatch]]) {
      await importFile(JSON.stringify(doc));
      check('Atomic rejection of '+name, $('#message').classList.contains('error') && state().join('|') === changed.join('|'));
    }
    click('#leave-editor');
    check('Returning updates the reader and restores its scroll position and focus',
      $('#reader').innerText.includes(editReason) && all('#catalogue tbody tr[data-id]').length === rows.length &&
      document.activeElement === $('#open-editor') && Math.abs(scrollY-returnY)<40);
  }
  async function stress() {
    const doc = JSON.parse($('#data').textContent);
    const edits = rows.filter(r=>!r.positionKind.endsWith('marker')).map(r=>({id:r.id,position:50,range:[50,50],x:50,y:50}));
    await importFile(JSON.stringify({schemaVersion:'nabu.consume-produce.overrides.v1',baseRevision:doc.revision,edits}));
    click('#leave-editor');
    check('All concrete and example exercises can share one rung',
      all('#catalogue tbody .pos').filter(el=>el.textContent==='50').length === edits.length);
    check('All marks stay distinct and visible with a shared plane coordinate and rung', geometry('#plane') && geometry('#spectrum'));
  }
  window.mapChecks = {check, pass, reader, editor, stress, editReason};
}
