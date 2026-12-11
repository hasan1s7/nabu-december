"""Build the V1 catalogue from its included, language-channel-annotated Bank seed.

Run python build_catalog.py to reproduce catalog.json next to this module.
"""
import argparse
import json
from pathlib import Path


MODES = ('reading', 'listening', 'writing', 'speaking')
SCHEMA = 'nabu.consume-produce.v1'
REVISION = '1.0.0'
ANCHORS = [
    (0, 'Take it in', 'The person reads or listens. The material supplies the language.'),
    (15, 'Choose a response', 'The person picks from supplied words, pictures or interpretations.'),
    (35, 'Assemble supplied pieces', 'The pieces are given. The person builds the sequence.'),
    (45, 'Reproduce a model', 'The person says or writes wording supplied by the model.'),
    (65, 'Supply a word', 'The cue specifies the intended item. The person supplies its form.'),
    (85, 'Express a supplied message', 'The message is given. The person composes its wording in the target language.'),
    (100, 'Create a message', 'The person chooses what to communicate and supplies the target-language wording.'),
]

# These points describe the concrete turn named in each row. Original Bank IDs
# are stable keys. A broad interval describes the explicitly named alternative
# implementations, never a standard error or a measure of a person's ability.
# position ; minimum ; maximum ; status ; position kind ; IDs ; rationale
SECTIONS = [
(0,0,0,'defined','task','intro_pic intro_video intro_full intro_slides colour',
 'The learner takes in supplied language and can continue without giving a language response.'),
(0,0,0,'defined','task','knownonly',
 'The learner listens to a sentence and can reveal its text. Both routes supply the language.'),
(0,0,0,'defined','task','reader_text reader_subs',
 'The learner follows the text or subtitles and may open the supplied meaning. Saving the term adds a bookmark.'),
(0,0,0,'defined','task','explain',
 'This turn presents an explanation after an earlier answer. Only the explanation is mapped here.'),
(0,0,0,'conditional','example','intro_na',
 'The described introduction supplies a new word. The exact reading or listening channel awaits a concrete screen.'),
(0,0,0,'defined','task','clip',
 'The person watches or listens to the clip. Their separate confidence rating adds no target-language output.'),
(0,0,0,'support','workflow-marker','textdeck',
 'Building a deck from pasted text is a setup action. A separately authored original passage would have its own point.'),
(0,0,0,'support','workflow-marker','triage_size triage_swipe triage_mute triage_mark swipecards',
 'A size estimate, preference or swipe changes a study setting. Map any language encounter or answer as its own event.'),
(0,0,0,'support','workflow-marker','oneunknown ladder',
 'This screen orders material or updates a level. Map the actual language turn when it occurs.'),
(5,0,5,'conditional','task','flip flip_audio flip_rev cloze_reveal occlusion',
 'The displayed turn presents a cue, then accepts a reveal or self-mark. Private remembering can occur; no spoken or written answer is required.'),
(10,10,10,'defined','task','wordsearch',
 'The learner locates and marks an already supplied form in a grid.'),
(12,12,12,'defined','task','tf_pair arc_swipe',
 'The learner judges whether a supplied pair matches. The response is a choice.'),
(15,15,15,'defined','task','picmatch_cards picmatch_drag pic_w2p pic_p2w mc_w2m mc_m2w pairs_text pairs_audio listenpick audio_meaning arc_pop',
 'All alternatives are supplied; the learner makes or selects the match.'),
(15,15,15,'conditional','example','mc_na drag_na',
 'The exercise specifies choosing or moving a supplied answer. The demonstration instantiates the direction or destination.'),
(15,15,15,'defined','task','pairs_timed sounddrill',
 'The learner chooses a supplied match. The timer or close sound contrast can increase difficulty on the same type of response.'),
(15,0,100,'format-dependent','example','mistakes review firstquiz hard_exam timed_due',
 'The container can host other tasks. Its simulator example uses supplied choices. A different child task takes its own position.'),
(20,20,20,'defined','task','context cloze_pick audio_gap apply syn ant sensyn marktrans tf_dialogue dlg_pick',
 'The learner uses a sentence, situation or lexical relation to choose a supplied interpretation or reply.'),
(20,20,100,'conditional','example','dlg_chatbot',
 'The learner selects a complete reply. The term-specific prompt also invites them to say that supplied line, a separate modeled speaking turn if it occurs. An open reply can use original wording.'),
(5,0,100,'format-dependent','example','cloze_media',
 'The media example presents a gap with optional audio, then accepts a reveal and self-mark. A free-entry implementation requires a separate placement.'),
(0,0,100,'format-dependent','example','dlg_milestone',
 'A single continue button reveals the scripted reply. The learner receives the wording and makes no language choice. A differently authored conversation can ask for original speech.'),
(25,25,35,'conditional','task','tiles_chunks',
 'The learner assembles a target from supplied chunks. How much is already assembled depends on chunk size.'),
(30,25,35,'conditional','task','tiles_letters',
 'The learner orders supplied letters or pinyin pieces. The characters and input units available affect how much must be constructed.'),
(35,35,35,'defined','task','build_text build_audio',
 'All target-language tokens are supplied. The learner constructs the sentence by ordering them.'),
(35,35,65,'conditional','example','trace',
 'The traced glyph is supplied as a guide. A later turn asking for unaided handwriting has a separate position.'),
(45,45,45,'defined','task','dictation',
 'The learner hears a complete model and supplies a written transcription. The wording comes from the audio.'),
(45,45,45,'defined','task','dlg_repeat compare say_asr say_ai',
 'The learner is asked to say the supplied wording. The speaking action and the source of the wording are separately recorded.'),
(50,0,100,'format-dependent','unresolved-marker','timed_na',
 'The source specifies a timed format only. The neutral placeholder is a display convention until a concrete prompt and response are known.'),
(65,15,65,'conditional','example','cloze_type',
 'The free-entry version asks the learner to supply the missing word. A keyboard offering the entire target converts the turn into a supported selection.'),
(65,15,65,'format-dependent','example','cloze_na',
 'The simulator uses typed entry as a stand-in. A supplied-choice version would be closer to the consume end.'),
(65,15,100,'format-dependent','example','hard_nohints',
 'The demonstration requests a typed term from its meaning. Removing hints alone does not define the exercise.'),
(65,0,65,'conditional','example','mnemonic',
 'The point describes the short typed quiz after the story. Reading the story is a separate turn at 0.'),
(65,65,65,'defined','task','type_word type_wk spokencard callresp',
 'A picture, meaning or linguistic cue specifies the item. The learner supplies the requested form or equivalent.'),
(65,15,65,'conditional','example','dlg_blanks',
 'In the typed example the learner supplies a missing word within a supplied dialogue. An options version would require selection.'),
(72,65,75,'conditional','task','tutorqa',
 'The learner says a tightly specified reply to the tutor. The set answer constrains the message and much of its wording.'),
(85,65,90,'conditional','task','freetrans',
 'The source specifies the message. The learner composes an equivalent sentence and can choose wording within that meaning.'),
(100,15,100,'conditional','task','aiconv',
 'For a free turn, the learner chooses a message and its wording in the scene. A turn completed by choosing a suggested reply has its own position.'),
(100,0,100,'conditional','example','peer',
 'An original contribution uses the learner’s own message and wording. Submitting the simulator’s prefilled sample without editing produces no new language.'),
]

# Use the concrete demo where the old workbench only knew that a wrapper exists.
# Supplied pictures and physical controls remain in the rationale rather than
# being relabeled as linguistic input/output.
ROLE_OVERRIDES = {
    'intro_na': ({}, {}),
    'review': ({'reading': 0.7, 'listening': 0.3}, {}),
    'firstquiz': ({'reading': 1}, {}),
    'mistakes': ({'reading': 1}, {}),
    'timed_due': ({'reading': 1}, {}),
    'hard_exam': ({'reading': 1}, {}),
    'hard_nohints': ({'reading': 1}, {'writing': 1}),
    'cloze_na': ({'reading': 1}, {'writing': 1}),
    'dlg_milestone': ({'reading': 1}, {}),
    'timed_na': ({}, {}),
    'clip': ({'listening': 1}, {}),
    'intro_video': ({'listening': 0.75, 'reading': 0.25}, {}),
}

TERM_SPECIFIC = frozenset('picmatch_cards pairs_audio tiles_letters trace sounddrill cloze_pick audio_gap cloze_type say_asr context dictation build_text dlg_chatbot'.split())

def build(seed):
    if seed.get('schemaVersion')!='nabu.bank-source.v1':
        raise ValueError('Unrecognized Bank seed')
    bank = seed['rows']
    indexed = {r['id']:r for r in bank}
    rows = []
    seen = set()
    for pos,low,high,status,kind,ids,reason in SECTIONS:
        for key in ids.split():
            if key in seen: raise ValueError('Duplicate mapping '+key)
            seen.add(key)
            item = indexed[key]
            cue,response = ROLE_OVERRIDES.get(key,(item['cueRoles'], item['responseRoles']))
            # New concrete roles on formerly unknown wrappers need concrete positions.
            if key in ROLE_OVERRIDES:
                alpha = (0.35 if cue and response else 1 if cue else 0)
                weights = {m:alpha*cue.get(m,0)+(1-alpha)*response.get(m,0) for m in MODES}
                anchors = seed['modeAxes']
                if sum(weights.values())>0:
                    xy = [round(sum(weights[m]*anchors[m]['anchor'][a] for m in MODES),2) for a in ('x','y')]
                else: xy = [50,50]
            else: xy = [item['semanticX'], item['semanticY']]
            rows.append({
                'id':key, 'label':item['label'],'family':item['family'], 'description':item['description'],
                'position':pos,'range':[low,high],'status':status,'positionKind':kind,'order':0,
                'reason':reason,'cueRoles':cue,'responseRoles':response,'x':xy[0],'y':xy[1],
                'termSpecific':key in TERM_SPECIFIC, 'implementation':item['implementation'],
            })
    if seen != set(indexed) or len(seen)!=len(bank):
        raise ValueError('The catalogue must map every input ID exactly once: '+str(set(indexed)^seen))
    # Stable author order breaks ties at a coordinate. Workflow/unknown markers
    # share the picture but appear after true language turns in the reading list.
    rows.sort(key=lambda r:(r['positionKind'] in ('workflow-marker','unresolved-marker'),r['position']))
    for i,r in enumerate(rows,1): r['order']=i
    return {
      'schemaVersion':SCHEMA,'revision':REVISION,
      'axis':{'min':0,'max':100,'start':'Consume','end':'Produce',
              'anchors':[dict(position=p,label=l,description=d) for p,l,d in ANCHORS],
              'meaning':'Editorial position for what the learner is asked to contribute in one language turn. Distances have no calibrated units.',
              'rangeMeaning':'An editorial span of plausible configurations. It is not a confidence interval.',
              'support':'A workflow marker at the origin identifies a support action that supplies no language response.',
              'unresolved':'A neutral marker at 50 keeps a wholly unspecified format findable. Its location has no estimate of language demand.'},
      'modeAxes':{m:seed['modeAxes'][m] for m in MODES},
      'source':{'catalogue':'Supplied Exercise Simulator, D array','variantCount':len(bank),
                'familyCount':len(set(r['family'] for r in rows)),'termSpecificCount':len(TERM_SPECIFIC),
                'tableSHA256':seed['source']['tableSHA256']},
      'rows':rows,
    }

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    root=Path(__file__).resolve().parent
    parser.add_argument('--source',type=Path,default=root/'source-bank.json')
    parser.add_argument('--out',type=Path,default=root/'catalog.json')
    args=parser.parse_args()
    result=build(json.loads(args.source.read_text(encoding='utf-8')))
    args.out.write_text(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False)+'\n',encoding='utf-8')

if __name__=='__main__': main()
