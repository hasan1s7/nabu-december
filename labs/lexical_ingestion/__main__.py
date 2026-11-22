"""Local-only command interface for licensed lexical-export staging."""
import argparse
import json
from .ingest import ingest, audit, lookup

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest='command',required=True)
    load=sub.add_parser('ingest');load.add_argument('manifest');load.add_argument('rows');load.add_argument('destination');load.add_argument('--purpose',default='index')
    report=sub.add_parser('audit');report.add_argument('database')
    query=sub.add_parser('lookup');query.add_argument('database')
    for key in ('language','variety','pos','lemma'):query.add_argument('--'+key,required=True)
    query.add_argument('--limit',type=int,default=20);query.add_argument('--after-id',default='')
    args=parser.parse_args()
    try:
        if args.command=='ingest':result=ingest(args.manifest,args.rows,args.destination,args.purpose)
        elif args.command=='audit':result=audit(args.database)
        else:result=lookup(args.database,language=args.language,variety=args.variety,pos=args.pos,lemma=args.lemma,limit=args.limit,after_id=args.after_id)
    except (ValueError,OSError) as exc:
        parser.exit(2,str(exc)+'\n')
    print(json.dumps(result,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
