#!/usr/bin/env python3
"""Writes firebase/database.rules.json and firebase/seed.json.
Edit ALLOWED_EMAIL_ENDINGS (and domains-source.json), then run:  python3 tools/make_rules.py"""
import json, os
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'..','firebase')
ALLOWED_EMAIL_ENDINGS=['ac.ke','strathmore.edu','aku.edu','cuea.edu']   # a person's email must end with one of these (after an @ or a dot)

EM="auth.token.email.toLowerCase()"
dom=" || ".join(f"{EM}.matches(/.*[.@]{e.replace('.','[.]')}$/)" for e in ALLOWED_EMAIL_ENDINGS)
OK=f"auth != null && auth.token.email_verified === true && (({dom}) || root.child('allow').child(auth.uid).val() === true)"
ADMIN="root.child('admins').child(auth.uid).val() === true"
ROOMOK="$room.matches(/^[a-z0-9_-]{1,48}$/)"
ROLE=lambda n: f"({n}.val() === 'student' || {n}.val() === 'lecturer' || {n}.val() === 'staff')"
ROLENEW=ROLE("newData.child('role')")
LEN={"$field":{".validate":"!newData.isString() || newData.val().length <= 2000"}}

def generic():
    return {".read":OK,".indexOn":["ts","by"],
      "$id":{".write":f"{OK} && ({ADMIN} || (!data.exists() && newData.child('by').val() === auth.uid) || (data.exists() && data.child('by').val() === auth.uid))",
             ".validate":"newData.hasChildren(['by', 'ts']) && newData.child('by').val() === (data.exists() ? data.child('by').val() : auth.uid)",
             **LEN}}
docs={c:generic() for c in ['posts','lines','lectures','research','slots','endorse','qa','mentor','projects']}
docs['resp']={".read":OK,".indexOn":["ts","by"],
  "$id":{".write":f"{OK} && ($id.endsWith('__' + auth.uid) || ({ADMIN} && !newData.exists()))",
         ".validate":"newData.hasChildren(['by', 'ts']) && newData.child('by').val() === auth.uid",**LEN}}
docs['verified']={".read":OK,".indexOn":["ts","by"],
  "$uid":{".write":f"{OK} && ({ADMIN} || (!newData.exists() && $uid === auth.uid) || ($uid === auth.uid && newData.child('role').val() === 'student' && root.child('users').child(auth.uid).child('student').val() === true && newData.child('uni').val() === root.child('users').child(auth.uid).child('uni').val()))",
          ".validate":f"newData.hasChildren(['role', 'uni', 'ts']) && {ROLENEW}",**LEN}}
docs['claims']={".read":f"{OK} && {ADMIN}",".indexOn":["ts","by"],
  "$uid":{".read":f"{OK} && ($uid === auth.uid || {ADMIN})",".write":f"{OK} && ($uid === auth.uid || {ADMIN})",
          ".validate":f"newData.hasChildren(['role', 'uni', 'proof', 'ts']) && {ROLENEW} && newData.child('proof').isString() && newData.child('proof').val().length <= 400",**LEN}}

rules={"rules":{
 ".read":False,".write":False,
 "domains":{".read":"auth != null",".write":False},
 "admins":{".read":"auth != null",".write":False},
 "allow":{".read":False,".write":False},
 "users":{"$uid":{".read":OK,".write":f"{OK} && $uid === auth.uid",
   ".validate":"newData.hasChildren(['name'])",
   "name":{".validate":"newData.isString() && newData.val().length >= 2 && newData.val().length <= 60"},
   "uni":{".validate":"newData.isString() && root.child('domains').child(newData.parent().child('domkey').val()).child('uni').val() === newData.val()"},
   "dom":{".validate":f"newData.isString() && root.child('domains').child(newData.parent().child('domkey').val()).child('dom').val() === newData.val() && ({EM}.endsWith('@' + newData.val()) || {EM}.endsWith('.' + newData.val()))"},
   "domkey":{".validate":"newData.isString()"},
   "student":{".validate":f"newData.val() === true && {EM}.matches(/.*@(students?|stud|std|stu|learners?)[.].*/)"},
   "$other":{".validate":False}}},
 "docs":docs,
 "presence":{".read":OK,"$room":{"$peer":{".write":f"{OK} && {ROOMOK} && $peer.beginsWith(auth.uid + '_')",
    ".validate":"!newData.exists() || (newData.hasChildren(['by', 'ts']) && newData.child('by').val() === auth.uid)"}}},
 "chat":{"$room":{".read":OK,".indexOn":["ts"],"$msg":{
    ".write":f"{OK} && {ROOMOK} && ((!data.exists() && newData.child('by').val() === auth.uid && newData.child('peer').val().beginsWith(auth.uid + '_')) || (data.exists() && !newData.exists() && data.child('ts').val() < now - 3600000))",
    ".validate":"newData.hasChildren(['by', 'peer', 'topic', 'data', 'ts']) && newData.child('topic').val() === 'chat'",
    "data":{"$k":{".validate":"!newData.isString() || newData.val().length <= 800"}}}}},
 "signals":{"$peer":{".read":"auth != null && $peer.beginsWith(auth.uid + '_')",
    ".write":"auth != null && $peer.beginsWith(auth.uid + '_') && !newData.exists()",
    "$msg":{".write":f"{OK} && ((!data.exists() && newData.child('by').val() === auth.uid) || (data.exists() && $peer.beginsWith(auth.uid + '_')))",
            ".validate":"newData.hasChildren(['from', 'room', 'by', 'data', 'ts'])"}}}
}}
os.makedirs(OUT,exist_ok=True)
json.dump(rules,open(os.path.join(OUT,'database.rules.json'),'w'),indent=2)
src=json.load(open(os.path.join(OUT,'domains-source.json')))
seed={"domains":{k.replace('.',','):{"dom":k,"uni":v} for k,v in src.items() if not k.startswith('_')}}
json.dump(seed,open(os.path.join(OUT,'seed.json'),'w'),indent=2)
print('rules',len(json.dumps(rules)),'bytes;',len(seed['domains']),'domains')
