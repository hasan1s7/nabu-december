"""Optional local dictionary availability is distinct from verified installation."""
import hashlib
import json
from pathlib import Path
import sqlite3
import zlib

import pytest

import lexama.lexicon as lexicon
from lexama.open_dictionary import OpenDictionary, shard_number

ORIGINAL = Path(lexicon.__file__).parent


@pytest.fixture(autouse=True)
def isolated_dictionary_cache(monkeypatch):
    monkeypatch.delenv('NABU_LEXAMA_DICTIONARY', raising=False)
    lexicon.bundled.cache_clear()
    yield
    lexicon.bundled.cache_clear()


@pytest.fixture
def package(tmp_path,monkeypatch):
    root=tmp_path/'lexama';data=root/'data';data.mkdir(parents=True)
    (root/'pilot-lexicon.json').write_bytes((ORIGINAL/'pilot-lexicon.json').read_bytes())
    (data/'manifest.json').write_bytes((ORIGINAL/'data/manifest.json').read_bytes())
    monkeypatch.setattr(lexicon,'__file__',str(root/'lexicon.py'))
    return root,data


def test_missing_optional_shards_use_labeled_pilot_without_claiming_general_dictionary(package):
    _,data=package
    assert not list(data.glob('*.lexdb'))
    value=lexicon.bundled()
    assert isinstance(value,lexicon.Lexicon)
    assert value.availability=={'status':'fallback','reason':'optional-dictionary-not-installed',
                                'source':'bundled-original-pilot','generalDictionaryAvailable':False}
    assert value.lookup('كَتَبَ','verb','msa','')
    assert not hasattr(value,'lookup_language')
    assert lexicon.bundled() is value


@pytest.mark.parametrize('kind',['missing','invalid-json','invalid-license','invalid-schema'])
def test_explicitly_configured_pack_remains_strict_instead_of_falling_back(tmp_path,monkeypatch,kind):
    path=tmp_path/'configured.json'
    if kind=='invalid-json':path.write_text('{not-json')
    elif kind in ('invalid-license','invalid-schema'):
        payload=json.loads((ORIGINAL/'pilot-lexicon.json').read_text())
        if kind=='invalid-license':payload['source'].pop('license')
        else:payload['schemaVersion']=999
        path.write_text(json.dumps(payload))
    monkeypatch.setenv('NABU_LEXAMA_DICTIONARY',str(path))
    with pytest.raises((FileNotFoundError,ValueError)):
        lexicon.bundled()


def test_corrupt_default_manifest_is_not_reclassified_as_missing_assets(package):
    _,data=package
    (data/'manifest.json').write_text('{bad manifest')
    with pytest.raises(ValueError):lexicon.bundled()


def test_present_but_corrupt_shard_fails_integrity_instead_of_using_pilot(package):
    _,data=package
    manifest=json.loads((data/'manifest.json').read_text())
    for name in manifest['files']:(data/name).write_bytes(b'corrupt')
    value=lexicon.bundled()
    assert isinstance(value,OpenDictionary)
    with pytest.raises(ValueError,match='size differs|hash differs'):
        value.lookup_language('en','book')
    assert not hasattr(value,'availability')


def test_complete_small_synthetic_pack_uses_verified_database_path(package):
    _,data=package
    manifest=json.loads((data/'manifest.json').read_text())
    manifest.update(version='synthetic-test',source={'id':'synthetic','title':'Synthetic test dictionary',
                    'version':'1','license':'CC0','permissionBasis':'authored test records'})
    manifest['files']={}
    for n in range(16):
        path=data/f'words-{n:02d}.lexdb'
        with sqlite3.connect(path) as conn:
            conn.execute('CREATE TABLE entries(lang TEXT,key TEXT,id TEXT,body BLOB)')
            if n==shard_number('en','book'):
                entry={'word':'book','pos':'noun','canonicalForms':['book'],'forms':[],
                       'languageName':'English','senses':[{'id':'synthetic-book','definition':'synthetic definition'}]}
                conn.execute('INSERT INTO entries VALUES(?,?,?,?)',('en','book','synthetic-book',zlib.compress(json.dumps(entry).encode())))
    redirects=data/'redirects.lexdb'
    with sqlite3.connect(redirects) as conn:
        conn.execute('CREATE TABLE links(lang TEXT,key TEXT,target TEXT,sourceWord TEXT,kind TEXT)')
    for path in data.glob('*.lexdb'):
        raw=path.read_bytes();manifest['files'][path.name]={'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
    (data/'manifest.json').write_text(json.dumps(manifest))
    value=lexicon.bundled()
    assert isinstance(value,OpenDictionary)
    senses=value.lookup_language('en','book')
    assert len(senses)==1 and senses[0]['id']=='synthetic-book'
    assert senses[0]['source']['title']=='Synthetic test dictionary'
    assert senses[0]['definition']=='synthetic definition'
    assert value.lookup_language('en','missing')==[]
    assert not hasattr(value,'availability')
