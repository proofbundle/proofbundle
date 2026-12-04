import json,hashlib,sys,os,glob
U=sys.argv[1]
def f(prefix):
    p=glob.glob(U+prefix+'-*')[0]; b=open(p,'rb').read()
    return {'name':os.path.basename(p)[9:],'sha256':hashlib.sha256(b).hexdigest(),'bytes':len(b)}
T={k:f(v) for k,v in dict(ev0204='c1046dfe',e04a='2301e756',exp0204='9b5b35dc',e02='88459c20',e03='d59ac73c',vec='c4232f74',dig='6b28b36c',ev01='a370d409',rem='939b6fb1',r1='e5cd4ce8',r2='6ce7fcae',r3='dac0ace1',k1024='de1cf348',k768='54691275').items()}
q=lambda t,n,s:{'file':T[t],'line':n,'text':s}
E=[
 dict(id='C-01',kind='ERROR_IN_RECORD',severity='high',
  claim=q('ev0204',18,'E04 VERDICT: DETECTED via 7 consumers'),
  finding='Not a detection. The harness exited 0 on the corrupted ground-truths.json. The script printed DETECTED because a grep found seven files that mention the filename; none of them was executed and none failed. As recorded, nothing detected the corruption (prediction P3 holds).',
  basis=[q('ev0204',10,'E04a (vector harness) exit=0'),q('e04a',1,'verify-vectors: 265 pass, 0 fail'),
         q('exp0204',59,'''[ "$consumers" -eq 0 ] && echo 'E04 VERDICT: NOT DETECTED — zero non-self consumers; corruption is invisible to every default suite (P3 confirmed)' >> "$OUT" || echo "E04 VERDICT: DETECTED via $consumers consumers" >> "$OUT"''')],
  corrected_statement='E04 VERDICT: NOT DETECTED by any executed check. Seven files reference ground-truths.json; whether any of them detects the corruption when run is untested.'),
 dict(id='C-02',kind='LIMITATION_NOT_STATED',severity='medium',
  claim=q('e02',1,'verify-vectors: 256 pass, 9 fail'),
  finding='With SHA-256 corrupted, only the 9 VERIFIED vectors failed. The 9 DIGEST_MISMATCH vectors passed, so the harness does not compare its computed digest with the recorded recomputed_digest_hex. Those 9 vectors pass under almost any hash function and give no evidence that SHA-256 is correct.',
  basis=[{'file':T['vec'],'check':'json_count','where':'entries having key recomputed_digest_hex','expect':9},{'file':T['vec'],'check':'json_count','where':'entries having key expected_digest_hex','expect':9}],
  corrected_statement='Of the 18 SHA-256 vectors, 9 test the digest. 9 test only that a mismatch is reported.'),
 dict(id='C-03',kind='LIMITATION_NOT_STATED',severity='medium',
  claim=q('rem',31,'attackB external exit=1 (1 = FALSIFIED = DETECTED)'),
  finding='The external witness file is stored under the same work tree the attacker in this scenario rewrites. Detection is shown only for an attacker who leaves that file untouched. No anchoring of the witness outside that tree is recorded here.',
  basis=[q('rem',27,'bca9891faf7de76878f7dfa275e67e3a505bcac453acb6f576ce6655a28f8f76  /mnt/pb-work/agent-tmp/cline/2026-11-23_AVPS-build/evidence/CHAIN-M.external-root.json')],
  corrected_statement='Attack B is detected if and only if the witness root is held where the attacker cannot write. That condition is not established by this record.'),
 dict(id='C-04',kind='UNEXPLAINED_IN_RECORD',severity='low',
  claim=q('rem',23,'== ATTACK B final attempt (prerequisites verified first) =='),
  finding='Two earlier attempts in the same file did not run as designed: both report no chain file, the second ends with the post-restore check still failing, and the attacker-rebuilt chain root differs between the first attempt and the final one for the same described attack. Only the third attempt supports the claim.',
  basis=[q('rem',9,'INCONCLUSIVE: no chain file'),q('rem',17,'INCONCLUSIVE: no chain file'),q('rem',20,'post-restore chain verify exit=1'),
         q('rem',7,'ADMISIBLE: vector dir matches published chain root 36fa27f534de08e2... (15 leaves, all three digests verified)'),
         q('rem',28,'ADMISIBLE: vector dir matches published chain root a0dafd8aad26aac8... (15 leaves, all three digests verified)')],
  corrected_statement='One of three attempts demonstrates the remediation. The differing attacker roots are unexplained.'),
 dict(id='C-05',kind='CONTRADICTION',severity='medium',
  claim=q('r3',32,'impl/combiner/quintuple.test.mjs (20 checks, 3 independent same-model lanes,'),
  finding='Round 1 concluded the three lanes are one logical witness and must not be counted as independent. The round 3 surviving proposition calls them independent.',
  basis=[q('r1',35,'three signing identities, one logical witness. Lanes on one model/host/provider'),q('r1',36,'MUST NOT be counted as independent by AVPS §10.4 quorum.')],
  corrected_statement='20 checks, 3 same-model lanes that are not independent (one logical witness).'),
 dict(id='C-06',kind='CONTRADICTION',severity='low',
  claim=q('r2',2,'Date: 2026-11-23T12:51-12:52Z. Same three lanes, blinded (no cross-visibility).'),
  finding='Round 1 defines the same condition (lanes cannot see each other) as not blinding. Round 2 calls it blinded.',
  basis=[q('r1',10,'below), blinding NOT achievable this round — disclosed.')],
  corrected_statement='Same three lanes, no cross-visibility; not blinded in the round 1 sense.'),
 dict(id='C-07',kind='ERROR_IN_RECORD',severity='low',
  claim={'file':T['k1024'],'check':'json_hostile','name':'dk_bitflip@3072_rho','fields':{'expected_verdict':'REJECT (dk input check, FIPS 203 §7.3)','verdict_changed_from':'IMPLICIT_REJECTION','expected_shared_secret':'99b26a15df344b8deac6b189793bf618385553f4fff1a74009cd9aaf041b5534','adversarial_property':'rho corrupted inside dk: re-encryption matrix differs, ct mismatch, implicit rejection J(z||ct)'}},
  finding='The verdict was changed to REJECT, and an independent FIPS 203 library (kyber-py 1.2.0) does reject this dk. The entry still carries an expected_shared_secret and an adversarial_property describing implicit rejection. A rejected input has no shared secret.',
  basis=[],corrected_statement='expected_verdict REJECT; no expected_shared_secret; property: rho corrupted inside dk fails the decapsulation key check.'),
 dict(id='C-08',kind='DEFECT_IN_RELEASED_BUILD',severity='high',
  claim={'file':{'name':'conformance/pb-1.0.0/definition_2026-11-02_17822-cases.json','sha256':'256de0b9fa36d8e0e56ffc52a836a56caa4bc265dba89dd78642e5b5e83d177f','bytes':77536059},'check':'json_max_depth','expect':605},
  finding='The 17,822-case definition contains a value nested 605 levels deep. The client that embeds it (public build v12, sha256 df9e143bb23ea6eeb37648be98564602d89a96d023acb7f5427c7978295ab007) parses it with a limit of 512 and fails: "canonical-json parse error at offset 77367572: maximum nesting depth exceeded (limit 512)". The Test suite dropdown stays at "loading the definition…" and no case runs. Observed 2026-12-02 in headless Chromium by calling pb_conformance_load(); one browser only. Not caused by the v13 path-map change: observed on the unmodified v12 bytes.',
  basis=[],corrected_statement='Client v12 cannot run its embedded 17,822-case definition. No in-browser pass count exists for that definition on v12 or v13.'),
]
V=[
 dict(id='V-01',result='MATCH',what='sha-256.json.pristine is the file named in the evidence',check={'file':T['vec'],'check':'sha256_quoted_in','in':q('ev0204',20,'ef4ab9009e2bc88989cdc3fb13d64e90193ad0e61586a3798c2fda15a492a2b9  vectors/digest/sha-256.json')}),
 dict(id='V-02',result='MATCH',what='digest.mjs.pristine is the file named in the evidence',check={'file':T['dig'],'check':'sha256_quoted_in','in':q('ev0204',21,'313d112adc1100f2ca1ef63e46e99d82c4c62dcc2417ca7e84c258fafa4748a5  src/digest/digest.mjs')}),
 dict(id='V-03',result='MATCH',what='All 9 expected SHA-256 digests equal Python hashlib output; all 9 mismatch cases record the true digest and a different claimed digest',check={'file':T['vec'],'check':'sha256_vectors'}),
 dict(id='V-04',result='MATCH',what='Each of the 9 E02 failure lines is the true digest with bit 0 of byte 0 flipped',check={'file':T['e02'],'check':'e02_lines','vectors':T['vec']}),
 dict(id='V-05',result='MATCH',what='ML-KEM-768 corrected vectors: ek, dk, ct, ss re-derived from d,z,m by kyber-py 1.2.0 match 6/6; 12/12 hostile expected secrets match; 3 length cases rejected; ek_wrong_size_1183 has no bytes and was not run',check={'file':T['k768'],'check':'external','tool':'kyber-py 1.2.0, key_derive / _encaps_internal / decaps'}),
 dict(id='V-06',result='MATCH',what='ML-KEM-1024 corrected vectors: 6/6 on ek, dk, ct, ss; 13/13 hostile expected secrets match; dk_bitflip@3072_rho rejected (see C-07)',check={'file':T['k1024'],'check':'external','tool':'kyber-py 1.2.0'}),
]
N=[dict(id='N-01',what='Not checked: the nine lane COMMIT hashes in council rounds 1-3. The verdict JSON they commit to was not supplied.'),
   dict(id='N-02',what='Not checked: impl/combiner/quintuple.mjs, its tests, and scripts/verify-vectors.mjs. Only their outputs were supplied.'),
   dict(id='N-03',what='Not repeated: the OpenSSL 3.5.5 comparison. The OpenSSL available was 3.0.13, which has no ML-KEM.'),
   dict(id='N-04',what='This record is unsigned. No verifier key was available to its author.')]
head=dict(schema='PB-CORRECTION-RECORD-DRAFT-1',date='2026-12-02',prepared_by='Claude, for FalseAlias',
  rule='Originals are not altered. Each entry names its target by SHA-256 and quotes the exact line it concerns. verify.py reports MATCH or MISMATCH per quoted line against the bytes it is given.')
with open('CORRECTIONS.jsonl','w',encoding='utf8') as o:
    for r in [head]+E+V+N: o.write(json.dumps(r,ensure_ascii=False,sort_keys=True)+'\n')
print(len(E),'corrections',len(V),'verifications',len(N),'not-checked notes')
