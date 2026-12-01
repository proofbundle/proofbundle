# AI Act basis (PB-AI-ACT-BASIS-1)

Rendered from `AI_ACT_BASIS.json` (sha256 `115bd47cfad2147179e2d6082ae35954fc437477a6ccddf3e46c7aafbc5e2d73`, 914191 bytes). The JSON was produced by the 2026-11-15 generator (claude-fable-5-2 (lane fable-20261115-catchup)), re-run on 2026-12-01 against byte-identical inputs.

## Source

| field | value |
|---|---|
| CELEX | 02024R1689-20260727 |
| consolidated XHTML sha256 | `5e7719f77e8a606b257dc25958ee3222c4383300a5a34270a5b850a2ce8b8715` |
| fetch | `curl -L -H 'Accept: application/xhtml+xml' -H 'Accept-Language: eng' https://publications.europa.eu/resource/celex/02024R1689-20260727` |
| note | consolidated text, a documentation tool without legal effect; the authentic texts are OJ L 2024/1689 and OJ L 2026/1744 |
| client build sha256 (witness checks) | `7602f2aa101cb1e6cbe6239b48cf9be340f2b4f2144e42670cbaf674f66e5623` |
| repository ref | proofbundle/proofbundle main ce1fbc430c0afc18c18b85fe3a140f22a6d813b2 |

## Model

U is the set of text units of the consolidated text (one row per text-bearing leaf block of an article or annex). Each u in U receives exactly one class c(u); the builder stops if any unit has none. For c(u) in the operator classes {DUTY, PROHIBITION, REQUIREMENT, CONTENT, OPTION} the row also carries an addressee a(u), a guard g(u), a propositional formula over the finite fact set F, and an evidence family f(u). A scenario S is an assignment F to {0,1}; u binds in S when c(u) is an operator class and g(u) evaluates true under S. For a family f with record witnesses W_f and binding fields B_f: sat(f) holds when W_f is non-empty and every witness is found in the client source; bind(f) holds when every field in B_f is emitted as a key in the client source; status(f) = COVERED if sat and bind, PARTIAL if exactly one holds, OPEN otherwise. Every operator row inherits the status of its family. The dependency relation over articles is checked acyclic and given below in topological order.

F (38 facts): `AIS`, `BIO`, `FIN`, `HR`, `HR3_exempt`, `PUBLIC`, `RWT`, `T50_1`, `T50_2`, `T50_3`, `T50_4a`, `T50_4b`, `authorised_rep`, `bias_special_data`, `credit_or_insurance`, `decision_on_person`, `deployer`, `deviates_from_common_specification`, `distributor`, `gpai`, `gpai_sr`, `importer`, `information_requested`, `law_enforcement`, `meets_systemic_threshold`, `notified_body_route`, `placed_before_20250802`, `placed_before_20260802`, `provider`, `public_service`, `reclassified_by_authority`, `risk_notified`, `sandbox`, `sme`, `system_taken_over_by_new_provider`, `third_country`, `third_party_supplier`, `uses_training`

## Counts

Units: 1466. Operator-facing units: 482. Units amended by Regulation (EU) 2026/1744: 220.

| class | units |
|---|---|
| SCOPE | 39 |
| DEFINITION | 82 |
| DUTY | 227 |
| AUTHORITY | 451 |
| OPTION | 34 |
| PROHIBITION | 16 |
| RULE | 47 |
| REQUIREMENT | 81 |
| EMPOWERMENT | 12 |
| NOTIFIED_BODY | 106 |
| PENALTY | 79 |
| RIGHT | 9 |
| AMENDS_OTHER_ACT | 33 |
| TRANSITIONAL | 12 |
| LIST | 114 |
| CONTENT | 124 |

| family (operator units) | units |
|---|---|
| ORG | 4 |
| DOC | 229 |
| ABSTAIN | 16 |
| DESIGN | 40 |
| LOG | 19 |
| NOTICE | 11 |
| CONF | 76 |
| ACT | 72 |
| COOP | 13 |
| MARK | 2 |

| status (operator units) | units |
|---|---|
| OPEN | 31 |
| PARTIAL | 451 |

| addressee (operator units) | units |
|---|---|
| provider\|deployer | 26 |
| deployer | 39 |
| provider | 289 |
| provider\|authorised_rep | 11 |
| importer | 11 |
| distributor | 6 |
| provider\|third_party_supplier | 1 |
| provider\|authorised_rep\|deployer | 35 |
| gpai_provider | 52 |
| gpai_provider\|authorised_rep | 10 |
| operator | 1 |
| provider\|operator | 1 |

## Families

| family | record | record witnesses | binding fields | status | what is necessary |
|---|---|---|---|---|---|
| DOC | sealed, versioned copy of the document | seal, chain, anchor | legal_ref, doc_version, retention_until, signer | PARTIAL | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| LOG | append-only signed event stream | seal, chain, anchor | event_class, system_version, retention_until, actor | PARTIAL | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| MARK | PB-EUAIA-A50-1 marking manifest | a50 | regulation, ai_generated, content_commitment, provider, model_version, carrier | PARTIAL | a carrier that puts or references the mark in the output itself, a lookup path from content to manifest, a refusal to sign with placeholder provider or system names, and a registered provider key |
| NOTICE | signed record that a notice was shown |  | legal_ref, recipient_class, notice_digest | OPEN | a notice record type; none exists |
| ACT | sealed copy of the filing and of the acknowledgement | seal, anchor | legal_ref, authority, filed_at | PARTIAL | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| CONF | sealed declaration or certificate, checked by the certificate verifier | seal, cert | declaration_sha256, signer, legal_ref | PARTIAL | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| ORG | attestation signed by a named natural person |  | signer, legal_ref | OPEN | a person-signature record type distinct from agent and recorder keys |
| DESIGN | sealed test report carrying its metrics | seal, anchor | metric_id, metric_value, threshold, signer | PARTIAL | metric fields in the sealed report and a named signer for the report |
| COOP | selective-disclosure export checkable offline | seal, disclosure | request_ref | PARTIAL | a field tying the export to the authority request it answers |
| ABSTAIN | signed screening record against the prohibited practices |  | legal_ref, screening_result, signer | OPEN | a screening record type; none exists |

| witness | found in client | what |
|---|---|---|
| seal | True | sealed bundle: per-chunk digests, Merkle root, signature, verified by verify_bundle |
| chain | True | sequence and previous-record link in sealed records |
| anchor | True | OpenTimestamps anchoring of a digest |
| a50 | True | PB-EUAIA-A50-1 marking manifest with salted content commitment and signature |
| disclosure | True | selective disclosure of parts of a sealed record |
| cert | True | PB-COMPLIANCE-CERT-1 certificate verifier (no issuer in the build) |
| control_map | True | embedded clause-to-evidence control map (rows present, evidence set empty) |
| aibom | True | AIBOM record for a model or agent identity |

| binding field | emitted in client |
|---|---|
| legal_ref | False |
| regulation | True |
| event_class | False |
| retention_until | False |
| retention_class | False |
| doc_version | False |
| signer | True |
| signed_at | False |
| system_version | False |
| model_version | True |
| ai_generated | True |
| content_commitment | True |
| carrier | False |
| recipient_class | False |
| notice_digest | False |
| authority | True |
| filed_at | False |
| declaration_sha256 | False |
| metric_id | False |
| metric_value | False |
| threshold | False |
| request_ref | False |
| screening_result | False |
| provider | True |
| actor | True |
| access_ref | False |

## Scenarios

### S0

the sealing and verification client as built: it contains no model and performs no inference. Facts true: none. Binding units: 0.

by_class: none.

by_family: none.

by_instrument_status: none.

Articles and annexes: none.

### S1

an agent-lane client offered in the Union by its maker: an AI system that talks to people and generates text, also used by its maker. Facts true: AIS, T50_1, T50_2, deployer, provider. Binding units: 17.

by_class: DUTY 4, PROHIBITION 12, OPTION 1.

by_family: ORG 1, ABSTAIN 12, NOTICE 2, MARK 1, DOC 1.

by_instrument_status: OPEN 15, PARTIAL 2.

Articles and annexes: Article 4, Article 5, Article 50, Article 95.

### S2

a customer that is the provider of an Annex III high-risk system trained on data, assessed by internal control. Facts true: AIS, HR, provider, uses_training. Binding units: 244.

by_class: DUTY 91, PROHIBITION 12, REQUIREMENT 74, CONTENT 67.

by_family: ORG 1, ABSTAIN 12, DOC 93, DESIGN 34, LOG 11, NOTICE 1, CONF 40, ACT 49, COOP 3.

by_instrument_status: OPEN 14, PARTIAL 230.

Articles and annexes: Article 4, Article 5, Article 8, Article 9, Article 10, Article 11, Article 12, Article 13, Article 14, Article 15, Article 16, Article 17, Article 18, Article 19, Article 20, Article 21, Article 25, Article 43, Article 47, Article 48, Article 49, Article 72, Article 73, ANNEX IV, ANNEX V, ANNEX VI, ANNEX VIII.

### S3

a customer that deploys that high-risk system and takes decisions on persons with it. Facts true: AIS, HR, decision_on_person, deployer. Binding units: 62.

by_class: DUTY 22, PROHIBITION 12, CONTENT 28.

by_family: ORG 4, ABSTAIN 12, ACT 37, LOG 2, NOTICE 5, DOC 1, COOP 1.

by_instrument_status: OPEN 21, PARTIAL 41.

Articles and annexes: Article 4, Article 5, Article 26, Article 49, Article 86, ANNEX VIII.

### S4

a customer that provides a general-purpose AI model without systemic risk. Facts true: gpai. Binding units: 42.

by_class: DUTY 9, OPTION 1, CONTENT 32.

by_family: DOC 41, COOP 1.

by_instrument_status: PARTIAL 42.

Articles and annexes: Article 53, ANNEX XI, ANNEX XII.

### S5

a customer that provides a generative system placed on the market before 2 August 2026. Facts true: AIS, T50_2, placed_before_20260802, provider. Binding units: 16.

by_class: DUTY 3, PROHIBITION 12, OPTION 1.

by_family: ORG 1, ABSTAIN 12, MARK 2, DOC 1.

by_instrument_status: OPEN 13, PARTIAL 3.

Articles and annexes: Article 4, Article 5, Article 50, Article 95, Article 111.

## Dependency order

Article 6 → Article 9 → Article 10 → Article 12 → Article 14 → Article 15 → Article 13 → Article 72 → Article 11 → Article 73 → Article 17 → Article 43 → Article 47 → Article 18 → Article 19 → Article 26 → Article 48 → Article 49 → Article 16 → Article 27 → Article 86 → Article 20 → Article 21

| article | presupposes |
|---|---|
| Article 11 | Article 9, Article 10, Article 12, Article 13, Article 14, Article 15, Article 72 |
| Article 13 | Article 9, Article 14, Article 15, Article 12 |
| Article 9 | Article 6 |
| Article 15 | Article 9 |
| Article 14 | Article 9 |
| Article 17 | Article 9, Article 10, Article 72, Article 73 |
| Article 18 | Article 11, Article 17, Article 47 |
| Article 19 | Article 12 |
| Article 26 | Article 13, Article 12 |
| Article 72 | Article 12 |
| Article 73 | Article 72 |
| Article 43 | Article 9, Article 10, Article 11, Article 12, Article 13, Article 14, Article 15, Article 17 |
| Article 47 | Article 43 |
| Article 48 | Article 47 |
| Article 49 | Article 47 |
| Article 16 | Article 43, Article 47, Article 48, Article 49, Article 17, Article 18, Article 19 |
| Article 27 | Article 13 |
| Article 86 | Article 26 |
| Article 20 | Article 72 |
| Article 21 | Article 18, Article 19 |

## Units (1466)

| uid | container | kind | class | addressee | guard | family | status | applies from | amended | words | scenarios | text sha256 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Art 1(1) | Article 1 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 63 |  | 61052d02dfbc5b15efe3f8132180249abd7b1733eb1cb8307b5f33e687e1a188 |
| Art 1(2) | Article 1 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 4 |  | c8119689a8f5da63a34ca89097244ea7d84c80bd7d90762d8c7464f5a9f3834d |
| Art 1(2)(a) | Article 1 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 21 |  | 191e1ebbe19e7a18f8633049859a60b95e290aa7d6472a79aa9e8805c8fb452d |
| Art 1(2)(b) | Article 1 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 5 |  | 16e00071ba5529e5df9751d41bb7bcba276767df3533db06f3432f23db82fa6a |
| Art 1(2)(c) | Article 1 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 13 |  | 362be57efe677e8a0aaa70ad2a5bce7d313e3e6e867c4f8860f60484a537a7be |
| Art 1(2)(d) | Article 1 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 7 |  | 4b099c09a1876168268c891df6367b9d03d8f442e59a25e46c41e1eee3cfad89 |
| Art 1(2)(e) | Article 1 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 12 |  | b21abfc4129368c2e894f5fa9ab01e44b68da72c99ddc683d19d131fe752012a |
| Art 1(2)(f) | Article 1 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 9 |  | 446051eae23cf7ddadfdc50593aee455ca99e7332a8322d21d2017d8265fcaad |
| Art 1(2)(g) | Article 1 | text | SCOPE |  |  |  |  | 2026-07-27 | yes | 21 |  | 6c3c683784c50ea1ad2b77eabf0f87bedbc9f52f79530895178e0437a97093fc |
| Art 2(1) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 4 |  | 97868c8586b785fe947441de025ed1b5a46cd857b097ca1ba8283acbb3b544d5 |
| Art 2(1)(a) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 39 |  | 3d599ffce358df19dbd2611998cf839796214928c3d87cfde1e033e726d8609a |
| Art 2(1)(b) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 16 |  | f36bce002513b18bff30b106f6c0297be55b97dbebf878d0bc92e34b9c076ddd |
| Art 2(1)(c) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 32 |  | c45dd3dad5f5f457c484ed9e66a5eeb737f16aea1f48b278015a6452c36ad5d9 |
| Art 2(1)(d) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 6 |  | c8739b4f4fe7ab778163a7c4cf35bf87110ddcd6273997bb8ddbfd73e082e959 |
| Art 2(1)(e) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 24 |  | 7877723181722c764098edada2a0a459b1c584f1ed00bda461c6f52f57f3403c |
| Art 2(1)(f) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 11 |  | c3d488d963ec8a9fc1f09e60fcb7ae29f9d9d24e272c1c53aee3adccbe418043 |
| Art 2(1)(g) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 8 |  | babad6eae055f75f8dd71baf0c698747b7766654c30f33deb6a9b5aeccd30bde |
| Art 2(2) | Article 2 | text | SCOPE |  |  |  |  | 2026-07-27 | yes | 70 |  | fe22385adfcc075a7ac67d710c33f1e23cbf6ce443dee901a168024e466e2d2b |
| Art 2(3) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 49 |  | 066a7cc7e5b990791f4f9469212c58f4ddbac29cf31edf067d1cc1c27a0d2c8a |
| Art 2(3) ¶2 | Article 2 | subparagraph | SCOPE |  |  |  |  | 2025-02-02 |  | 46 |  | a55ef75366364791568e35816ad577444d354f09f7dfcf155147b6683ad83557 |
| Art 2(3) ¶3 | Article 2 | subparagraph | SCOPE |  |  |  |  | 2025-02-02 |  | 48 |  | 33bcff3f9677d7fc419e9dcedfc2fc302ae3c1ef5e9723fff348c3d16deb9830 |
| Art 2(4) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 82 |  | 65bc31dc267d6f8c7c0aad0939634435c391f0272623555a6ce2856e1a0839d9 |
| Art 2(5) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 28 |  | 594b8c03e20efdabecaec28b49fa932ab140e4f43787257ad00742d7a5ad1ab2 |
| Art 2(6) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 29 |  | b4fe38de51a4efa107f4f779bba3b705daf59b5806b435f33816bde538839849 |
| Art 2(7) | Article 2 | text | SCOPE |  |  |  |  | 2026-07-27 | yes | 58 |  | d976d4002bd36de1f1f3ef17ec9c92d699ac29d66454f574c36b12c1d1ef5636 |
| Art 2(8) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 53 |  | 797ec9da25e20ce0e61d140a857654b8208a8814112765197ddc24c629f3f14c |
| Art 2(9) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 22 |  | 08ddaed31786ba5eb85bf51ad365e65d384445b4d2529d90dd9591bb3df09c81 |
| Art 2(10) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 25 |  | abaa419b5efb0704f700afc95bd35545179413798bb0768ebe286c579006a900 |
| Art 2(11) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 57 |  | df2ccda39d42a32a794b68d2c42f5bab53474efe067a117486afea2eb7fa3d9f |
| Art 2(12) | Article 2 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 41 |  | 856902df919a3cf23319eaebc7a8ec1c16212da4e408b94bc70598c40ce39774 |
| Art 2(13) | Article 2 | text | SCOPE |  |  |  |  | 2026-07-27 | yes | 36 |  | cba42a1a76ab0b5cece821c4f0b52f8aa22fcf114ae72464783b3fd38ebf0247 |
| Art 2(13)(a) | Article 2 | text | SCOPE |  |  |  |  | 2026-07-27 | yes | 36 |  | 2279f6e270f4d63f3ea5d3c5e858fda3419f49247defdf3596af54c4ba663727 |
| Art 2(13)(b) | Article 2 | text | SCOPE |  |  |  |  | 2026-07-27 | yes | 15 |  | c9d04a184d51000d2d3189e75ceab2e3793029dc8dbbddbea0c6c8f81877b44d |
| Art 2(13) ¶2 | Article 2 | subparagraph | SCOPE |  |  |  |  | 2026-07-27 | yes | 49 |  | a67aad0aeb3c6897ce3f6c0f7d3f3b8e466c9af23cc3cc4b77406e9db8967d1a |
| Art 3 | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 10 |  | 0723438f356a686ac6642bd53712699c26b66d7d49f21c40024ca985bbb144d0 |
| Art 3(1) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 54 |  | c10c2da20e20ca9e48d566f676f466519241d24f6657f33bf647753a76fc005d |
| Art 3(2) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 18 |  | f389841bcd76bfa577c2a644e6ab8ab1d4e73ab3615935f88c9903f887ef5732 |
| Art 3(3) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 61 |  | 7a58571c4645ec488115f72928d6a34a2e373df5a292ce7683141e39db09cc53 |
| Art 3(4) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 35 |  | b6b9816351e3556c3e3da11f3c77ee319d1c732202e36d955e8cd5fb8f6b0889 |
| Art 3(5) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 51 |  | 62184ceaa8057ec4072acef7840334f1a33411d97c9fdda694c6f86c4bde04e9 |
| Art 3(6) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 38 |  | 14d9d886acdb867ccf0d7d02dc7a49078cbedbeb36340f8a926ad1f68f7213b2 |
| Art 3(7) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 28 |  | 71cbc935578d086c0e0a175a7b7b504a71d5d8636ccd1cec642db820f722b224 |
| Art 3(8) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 12 |  | c089760b99a9296a28f681b1c76389b81a440a298f6f31b2489f6f259cedade7 |
| Art 3(9) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 22 |  | ed44d74d0f3fc1d2b936b62514425e12ff7ee0862eec941177a7afc1d783e82c |
| Art 3(10) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 41 |  | f055c6401e7c20d65875a3d03bab411bd4c9a0fbfc1c0651fec70e3fef9e9034 |
| Art 3(11) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 28 |  | e44366ebc1b8654af94bf8454f273227993ae908cdf88816ba2003ad5f1a6563 |
| Art 3(12) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 50 |  | 6d8b9bbc9d25a998f45685f422712915c07e6cb49716dfd532d68e29c4843754 |
| Art 3(13) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 40 |  | 6e243f49f7ef44165bcf2494599756f832798e7797328ad698d3a28644262dfb |
| Art 3(14) | Article 3 | text | DEFINITION |  |  |  |  | 2026-07-27 | yes | 70 |  | 62e1689bd552370a7b4a59d6cfa0b5d62d757ca280c4d89d043d53a42fa14217 |
| Art 3(14a) | Article 3 | text | DEFINITION |  |  |  |  | 2026-07-27 | yes | 25 |  | f4152b8ddf812adfe19e7d74478cf13fd7685853893c4d109550bd6f62ad595b |
| Art 3(14b) | Article 3 | text | DEFINITION |  |  |  |  | 2026-07-27 | yes | 22 |  | b4c98d73d9e5e6e6c9e7cc2f47b0153eeab6e5320870091ce68dc8c46398e39f |
| Art 3(15) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 25 |  | 7c915574f496884445e2697c7f2172f647687090a25ea916730edb1831bd453c |
| Art 3(16) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 33 |  | 28b8296352b37dde0e19381a9c80353a891444b98fff1d782259aff61d14dd0a |
| Art 3(17) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 24 |  | 4181fe6f1a28ed01a79db362a4db38e0f5750e3218a99581bf87281e70b58f7d |
| Art 3(18) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 17 |  | dff8c9ea3c497a7ad622e21d1c3ec26fc4fed074e21c58481bd1c8af52b706de |
| Art 3(19) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 30 |  | a879ed96fcd071eb2949479b34bbe16fe35201ef1ccd981e249a68253b23e4b5 |
| Art 3(20) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 26 |  | 109b1e2bc38105466e79d7c4c3b09f9092207dd7e1215946580d0dcdc9f297e3 |
| Art 3(21) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 17 |  | cd4e60ce3b4550933ddc3fdf338a4f16a884f2d7a87204a2478d66e5c7c82fa1 |
| Art 3(22) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 19 |  | fbfc853eafa7861004d8da3f453b4f0c73d542b752cfb87d120ac62bcc0bfa32 |
| Art 3(23) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 76 |  | fcf5b26aa4e4246e99609e2d82316a639746b756cf96f995f689993532e7e3bf |
| Art 3(24) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 37 |  | 564890a4cda13b9011f398124350ef6ac44c20b2c4aaf1899eea2b36dee18e10 |
| Art 3(25) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 50 |  | 6cb920148ed8e0c6db17a5360d07be7cc78c36d608412c301b02b11ed2294570 |
| Art 3(26) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 20 |  | f6d88c6a15f7a6d69c6898a0f8b4d29b2f6437fa82237dfe7c26ea6ced838b2a |
| Art 3(27) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 18 |  | 650a2b08bc973e35e1f3e7eaee542d1e4bc5add945162364f455204dc8f46704 |
| Art 3(28) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 31 |  | a85d10070305ecec148bf23814a565ac8a80b96292b7ae20505335cd4a9f4188 |
| Art 3(29) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 15 |  | 4fbb4e1dbe8dc5afadafb3025994a901b6637cc0e94ae051b4437a708181f810 |
| Art 3(30) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 33 |  | daf36e3f9963e788246f1ef279bcca728d0370e3fe72a5728ba99b84f29dc5ae |
| Art 3(31) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 22 |  | fa02485d7a57630d51ccf2fc53e4c4f26359f2eae32f13e38e2a3eb10d349b23 |
| Art 3(32) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 34 |  | d6032b8dbb2a92d0c9f5e72808ef9c32160eabe73d2008a54d594c163dbb4d87 |
| Art 3(33) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 23 |  | 9e40f495a2e326dbc5954de491cc8296c6660ff51d85e9a0624be18336519ee7 |
| Art 3(34) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 29 |  | d3a55bf109c149d8017584c2193260612e8c8fe6035355db52ee81c0c8cedd2b |
| Art 3(35) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 41 |  | df8f0fc36a43a7b2b1e6c20a044ab18b8b34aa48fecca9e94a05d75186103910 |
| Art 3(36) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 25 |  | f8780a188f98f21c3e9e2d8520118bf05ab4bc5abdff45eaf89787d02288f694 |
| Art 3(37) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 33 |  | a41cbd0530d2ae5c4f0fc8cd186fddf0b37eb6e229cbbe6c05ba4aebab499de7 |
| Art 3(38) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 29 |  | 16d4ae1932e0cdc8fad9ace5ce062fff42dd7004f1c205965412713966b3fb39 |
| Art 3(39) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 27 |  | 08c2c81499a43967dc8a99bcaff14e7aa5a756ee4281b2759960aa563c6c4bb8 |
| Art 3(40) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 39 |  | ba0127f247e2158714ef52b39b0da043fb5725f6693e5427b050b3ec025fa6b2 |
| Art 3(41) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 40 |  | b6e33010a162b6a8f0fe2b5dbef3f0674e59b408b762c71c0206e9f84c2a03ec |
| Art 3(42) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 43 |  | 2b990a3d9ed5ac957c950b03f79c0d385c1340ef3c5e54c5b9715bad1b16a867 |
| Art 3(43) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 18 |  | 42d42433ed31358a984f4bfff1f46e5d01e7eff7cb13aec2d148aa788746478f |
| Art 3(44) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 35 |  | a7dcb78cbab31293bf7b034e2855b7f93284a2fc8d45e9124fb60cea99dfa371 |
| Art 3(45) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 4 |  | a770e6453c63e6bcfebd5b8608a71f7b4f738ea3bd11da6e85556eb2248f97bc |
| Art 3(45)(a) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 33 |  | 39526b6492e9614874f9ac317b2967bbf553db39c4cfcc86d10392c91bdb2213 |
| Art 3(45)(b) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 48 |  | e9695a722187198bde68ddd9fe5499cd3c8b5ef055ba0dbff564095fdfe0936f |
| Art 3(46) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 39 |  | b4c20d70c33b044f279614039c8aeeda62ea6d1f3034f157dcc93852f43d1066 |
| Art 3(47) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 49 |  | d742f4481243a9ba0b8894020d5c23220a2cfa48e10e71fe938a2c12e91a57fb |
| Art 3(48) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 51 |  | 44b203c07d1d3ed192187e278b5ce4899c1d8840ab47136617a03c7d49c5c859 |
| Art 3(49) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 21 |  | d677c861463f21dbbd94d66c73c1a9ed0d6830292d60531b1bb9fc44c365a4b2 |
| Art 3(49)(a) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 12 |  | 547d16967e821d106c9fd1b11528754b7a3d3ed9aad4f7959eb4510f142b3bde |
| Art 3(49)(b) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 13 |  | 60f0e9bdb10ef3577a6af33e7f4dfb2b1aee8b217f8e107401164dd07b55c69f |
| Art 3(49)(c) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 12 |  | 91575bb8f76a45bf0dba28fb6c86a2767397028db62e1b9231dac20864830391 |
| Art 3(49)(d) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 7 |  | 80c8397d2d7045e7b6a6e67e362ae5e1784452cd31b788da6f67bebbe38a906b |
| Art 3(50) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 16 |  | cd5b9f8e4bfa54c9b29d427d5c4d4fa64cb3abd07c450ea0f4255702a174e728 |
| Art 3(51) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 19 |  | e0e9d6c5441d80eecd2dc7225cf212d74f0c4a65d8ef8ec81d5dc9a7c5625a45 |
| Art 3(52) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 14 |  | 4407952003a9cee5c45bb6898e86829fcd9be4b4bd1c925eaa31e180ff2e91b0 |
| Art 3(53) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 25 |  | f23e1e0c618ca5f291adaa10ef60613bad36dab5f71010284b0e8168b9f75e43 |
| Art 3(54) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 30 |  | d557bebee28d8d60cb505a65820b088fd5ad17babbc11f4113580100bb28d79a |
| Art 3(55) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 51 |  | 179eb2614fffdb7395b931b1e802c94859859701183e8f55b603b98b15ed8d28 |
| Art 3(56) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 55 |  | 8e3db450b71ec11c33c4acb24238efc490031fc1b7af70a6a73d6222649e0a4a |
| Art 3(57) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 90 |  | 5b94edf9af89be5c8170b78c401657981c2a968ea0c386b943cd708c171fe812 |
| Art 3(58) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 18 |  | 357bcd9a7a7a47cd000105a51219510e82d61331e1c660b8798d9a3757e8a610 |
| Art 3(59) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 45 |  | c062d1775b90ad97bac586d928b20ae97802e45e12fbe812b01742024ed24997 |
| Art 3(60) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 32 |  | a678ce073c74e70439b23db7cbdc0d5b7ad972527668d4636143d8d3b2a83857 |
| Art 3(61) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 17 |  | 419b50a2cf604709efc2966607a7b2e897f7220682a160340a461b46a773037c |
| Art 3(61)(a) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 26 |  | b8680ec2a6d36034db90cfa2272c7ae5c4c0d6c9710a07a6ecc4d2be4ba5418c |
| Art 3(61)(a)(i) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 8 |  | a65f601f5eaf0ba03be725b2fc15a1c68bc5f52849faa75d680f865fb4b6f6a9 |
| Art 3(61)(a)(ii) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 14 |  | e532dc41c9708639b51076e8bab73f6f51d70eb053b066d327d9ee58f942d7ec |
| Art 3(61)(a)(iii) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 12 |  | 162a07d20624310fda699bffde9f1d24dbf6cd4e495965291c2841ea2e92234f |
| Art 3(61)(b) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 45 |  | d7ff0770da290464a0a4d7e442425a9e61277b84072bdb127c1b45d0c2d5fcaf |
| Art 3(62) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 16 |  | c57d3c3a73224dc60435250695d73005f623aa7a433d3fd09256f32a85196bd3 |
| Art 3(63) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 84 |  | ce0c9a895e96574cdd1f42f8c81d62c0077bce7a3dfe3aa79e8c74a9b20d237d |
| Art 3(64) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 18 |  | a6341c6cdad5ea758d6da643bfbf5a90d4361863d7343ea98f5a68599751bd4e |
| Art 3(65) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 61 |  | 1e7b68a0c789c92b0c058b373be886f3d7f5bb2d904c70ee71947edc6c6d98cd |
| Art 3(66) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 39 |  | 6bf30c6fdd1040eeaa025b7be1489a362cfa247eb8eea1a57b1b172fedd0b719 |
| Art 3(67) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 38 |  | 10c6f5f8e01897fdd467d4934d6e9659b52d83839199cdca45dce2af2c07cb05 |
| Art 3(68) | Article 3 | text | DEFINITION |  |  |  |  | 2025-02-02 |  | 41 |  | 96a05467f0a329b0b9c94486bbb185839982c3af1bf5ab0f109b12718bcc4cc7 |
| Art 4(1) | Article 4 | text | DUTY | provider\|deployer | AIS and (provider or deployer) | ORG | OPEN | 2026-07-27 | yes | 91 | S1,S2,S3,S5 | 0f46d9de54ad2006cb52b251f0b739e97e35a42b596590c462674024be7281dd |
| Art 4(2) | Article 4 | text | AUTHORITY |  |  |  |  | 2026-07-27 | yes | 60 |  | 84ba7667499f6cb0d3bd14339982b586e3801ee17bcc03dd1836d2facc01ad10 |
| Art 4(3) | Article 4 | text | AUTHORITY |  |  |  |  | 2026-07-27 | yes | 34 |  | 2d2823ae2a5c832adbab288d9609fc721001043f0a448a0f7b59073ac3226dcf |
| Art 4a(1) | Article 4a | text | OPTION | provider\|deployer | HR and (provider or deployer) and bias_special_data | DOC | PARTIAL | 2026-07-27 | yes | 88 |  | a4a4d00f0b4893c88d39735ad1b99674bc5324c4c83ad580cdb742ebf9611eaf |
| Art 4a(1)(a) | Article 4a | text | OPTION | provider\|deployer | HR and (provider or deployer) and bias_special_data | DOC | PARTIAL | 2026-07-27 | yes | 18 |  | 4b57ff28e02e257e5890a99b5e4a35d363879f9b03bceda31061ff98eecea1ed |
| Art 4a(1)(b) | Article 4a | text | OPTION | provider\|deployer | HR and (provider or deployer) and bias_special_data | DOC | PARTIAL | 2026-07-27 | yes | 25 |  | 25eff180313bb7322534382b9d4c8a44fa6ef5a7de99856c754194a8f1243418 |
| Art 4a(1)(c) | Article 4a | text | OPTION | provider\|deployer | HR and (provider or deployer) and bias_special_data | DOC | PARTIAL | 2026-07-27 | yes | 53 |  | 2fb94ff8e79435103e2dfe50baa3c7b47a2fc6223ff3af22de7839e0645af224 |
| Art 4a(1)(d) | Article 4a | text | OPTION | provider\|deployer | HR and (provider or deployer) and bias_special_data | DOC | PARTIAL | 2026-07-27 | yes | 16 |  | eb01da7b9e07362bcc4c4bab61287b59baaadaa77e03cd415083182d6fdf16c0 |
| Art 4a(1)(e) | Article 4a | text | OPTION | provider\|deployer | HR and (provider or deployer) and bias_special_data | DOC | PARTIAL | 2026-07-27 | yes | 30 |  | bde59a1f9c629c423b070011bdd34d95266ca5ea896e60f254602198d9f3cb19 |
| Art 4a(1)(f) | Article 4a | text | OPTION | provider\|deployer | HR and (provider or deployer) and bias_special_data | DOC | PARTIAL | 2026-07-27 | yes | 49 |  | 11492a297ea6815faf5a76fdeae28f8bd229a49f19a5f72c52a7e388068d1066 |
| Art 4a(2) | Article 4a | text | OPTION | provider\|deployer | HR and (provider or deployer) and bias_special_data | DOC | PARTIAL | 2026-07-27 | yes | 27 |  | 5252f62b8789046f3f734eda9c8da182aef6573e0b10baed4eb233e7d5b986b2 |
| Art 4a(2)(a) | Article 4a | text | OPTION | provider\|deployer | HR and (provider or deployer) and bias_special_data | DOC | PARTIAL | 2026-07-27 | yes | 53 |  | c9fe907852ef7c0fd0cab48f10f2b1e200db6a8a8f5bc72b2c2a96fe93e46aed |
| Art 4a(2)(b) | Article 4a | text | OPTION | provider\|deployer | HR and (provider or deployer) and bias_special_data | DOC | PARTIAL | 2026-07-27 | yes | 13 |  | cea7e35513d26d4fb2acc1c00c822289b7f4b719ec648f3badf1967a632e272e |
| Art 4a(2) ¶2 | Article 4a | subparagraph | OPTION | provider\|deployer | HR and (provider or deployer) and bias_special_data | DOC | PARTIAL | 2026-07-27 | yes | 14 |  | cc4ce4dcc582cdd6f8a6fa849a3cf3506d279a3d73cc12bdf8e02c3a67f3cdd2 |
| Art 5(1) | Article 5 | text | PROHIBITION | provider\|deployer | AIS and (provider or deployer) | ABSTAIN | OPEN | 2025-02-02 |  | 7 | S1,S2,S3,S5 | cc2a64babef1c471dc9210edae87da5adc1fc0fe92ec3343e661ee6291ceff2d |
| Art 5(1)(a) | Article 5 | text | PROHIBITION | provider\|deployer | AIS and (provider or deployer) | ABSTAIN | OPEN | 2025-02-02 |  | 94 | S1,S2,S3,S5 | c5b6ef863edbc8674225f32c1fb6cd3aaae03143b6c68402fe9d1d5598a84904 |
| Art 5(1)(b) | Article 5 | text | PROHIBITION | provider\|deployer | AIS and (provider or deployer) | ABSTAIN | OPEN | 2025-02-02 |  | 83 | S1,S2,S3,S5 | 81a24275f81abb9e37241c50ea754011d1c37ed81e903f52de95c746a2219d9d |
| Art 5(1)(ba) | Article 5 | text | PROHIBITION | provider\|deployer | AIS and (provider or deployer) | ABSTAIN | OPEN | 2026-12-02 | yes | 60 | S1,S2,S3,S5 | bbd0b209fc8b7fe69886829e89338136e8db71ded2ff79b7192a391657573b41 |
| Art 5(1)(bb) | Article 5 | text | PROHIBITION | provider\|deployer | AIS and (provider or deployer) | ABSTAIN | OPEN | 2026-12-02 | yes | 46 | S1,S2,S3,S5 | 36570842ff8c0850baa1602d9cf52b45b9ae575d01ae95265405a216e2f1312d |
| Art 5(1)(c) | Article 5 | text | PROHIBITION | provider\|deployer | AIS and (provider or deployer) | ABSTAIN | OPEN | 2025-02-02 |  | 59 | S1,S2,S3,S5 | 6865e8e5057a0127851ae875afcb1d6a3c9774843685e04eadbebfa6ea345c51 |
| Art 5(1)(c)(i) | Article 5 | text | PROHIBITION | provider\|deployer | AIS and (provider or deployer) | ABSTAIN | OPEN | 2025-02-02 |  | 30 | S1,S2,S3,S5 | ab5def51d3339925a9efd91eaca5a71246541e4b26a606100ad5b9c1fee4796d |
| Art 5(1)(c)(ii) | Article 5 | text | PROHIBITION | provider\|deployer | AIS and (provider or deployer) | ABSTAIN | OPEN | 2025-02-02 |  | 24 | S1,S2,S3,S5 | d46e0bae21cda644997fffa43900169ff06f692a7dcfc77e070dd8bb730e0cc7 |
| Art 5(1)(d) | Article 5 | text | PROHIBITION | provider\|deployer | AIS and (provider or deployer) | ABSTAIN | OPEN | 2025-02-02 |  | 99 | S1,S2,S3,S5 | e471b1122fb2d974c922d57fe041b28c6d533cac8c8e810d4aaf21690dfaf19a |
| Art 5(1)(e) | Article 5 | text | PROHIBITION | provider\|deployer | AIS and (provider or deployer) | ABSTAIN | OPEN | 2025-02-02 |  | 39 | S1,S2,S3,S5 | df2edc411d708303e8937e5d0090fedee3c0f62fb4a19b8b427aa56c27e3a726 |
| Art 5(1)(f) | Article 5 | text | PROHIBITION | provider\|deployer | AIS and (provider or deployer) | ABSTAIN | OPEN | 2025-02-02 |  | 58 | S1,S2,S3,S5 | 9b3f18d397e19f68154401e4f92d8e026f103118c692b93c88241c48244b11c1 |
| Art 5(1)(g) | Article 5 | text | PROHIBITION | provider\|deployer | AIS and (provider or deployer) | ABSTAIN | OPEN | 2025-02-02 |  | 82 | S1,S2,S3,S5 | 7eee497e588a56c3cad1082415ff95aeee1df1b1fe2fa1ae1a5f2779c40d3814 |
| Art 5(1)(h) | Article 5 | text | PROHIBITION | deployer | AIS and deployer and law_enforcement | ABSTAIN | OPEN | 2025-02-02 |  | 35 |  | b53b58d1bbb373b89a6dff34be5025d02f2d109666e220baa146066a1c88b0d4 |
| Art 5(1)(h)(i) | Article 5 | text | PROHIBITION | deployer | AIS and deployer and law_enforcement | ABSTAIN | OPEN | 2025-02-02 |  | 26 |  | 7335aa7a622da7b311af41cb799340b7b20bd2a5d1235e862d853bf8d2d9e690 |
| Art 5(1)(h)(ii) | Article 5 | text | PROHIBITION | deployer | AIS and deployer and law_enforcement | ABSTAIN | OPEN | 2025-02-02 |  | 32 |  | eef38e38b58ccd58c8cb62eca4b1e650f62784f9d82df81e83dfef24124d5d17 |
| Art 5(1)(h)(iii) | Article 5 | text | PROHIBITION | deployer | AIS and deployer and law_enforcement | ABSTAIN | OPEN | 2025-02-02 |  | 60 |  | 9792ae5f3940d8601952bc7391bbdf1a48c3a53aeb4f3cc27e559253145e6066 |
| Art 5(1) ¶2 | Article 5 | subparagraph | SCOPE |  |  |  |  | 2025-02-02 |  | 28 |  | 60def32e6ce649e074b417a01d37661e04058b30cbda43722796e5282c6c9c07 |
| Art 5(1a) | Article 5 | text | RULE |  |  |  |  | 2026-12-02 | yes | 12 |  | 6e432108251ea9b408331d025d73584be9aee1c4f259aad96cd53e1a650a3c02 |
| Art 5(1a)(a) | Article 5 | text | RULE |  |  |  |  | 2026-12-02 | yes | 36 |  | 9ca76afb73381fca1c4b70defa1c67e460260b700394d6112b02137046f35666 |
| Art 5(1a)(a)(i) | Article 5 | text | RULE |  |  |  |  | 2026-12-02 | yes | 13 |  | 68fc4912bc6eb2480593af5b605a3ccc00ab99f9d3b0b9dad49e64c181b81cd0 |
| Art 5(1a)(a)(ii) | Article 5 | text | RULE |  |  |  |  | 2026-12-02 | yes | 60 |  | fb7df78bee197b9e79ac0db545e775f12aaeafe50c1383e2cae268c071c49931 |
| Art 5(1a)(b) | Article 5 | text | RULE |  |  |  |  | 2026-12-02 | yes | 45 |  | 29cfa48c4d7c344338d856a9e7a9a57ee48d35dfa7df8b5a6a393cc52ff6badf |
| Art 5(1b) | Article 5 | text | RULE |  |  |  |  | 2026-12-02 | yes | 44 |  | 8ac25bc722f336c5f9dd6df290b5ce21c886e64a7cc3e39d09337932ca24eae2 |
| Art 5(2) | Article 5 | text | AUTHORITY |  |  |  |  | 2025-02-02 |  | 62 |  | 259b409ae5988507e29de1f8f70b1e3f5eee1cc83602cbfcbcfd93d1618fabf6 |
| Art 5(2)(a) | Article 5 | text | AUTHORITY |  |  |  |  | 2025-02-02 |  | 31 |  | e7526c4697a2f181abf19afd5c31731392ed28f6c937b3d192acd4694f7b8258 |
| Art 5(2)(b) | Article 5 | text | AUTHORITY |  |  |  |  | 2025-02-02 |  | 27 |  | 35e8697d49cc8daeac22da95189ddb780276ca923f879ce6b51347fad22442c6 |
| Art 5(2) ¶2 | Article 5 | subparagraph | AUTHORITY |  |  |  |  | 2025-02-02 |  | 150 |  | 65b9fd625e4f242aa5d60a8096b6f6f4e28997ecb204f89208a1c02f2c3ffe98 |
| Art 5(3) | Article 5 | text | AUTHORITY |  |  |  |  | 2025-02-02 |  | 152 |  | 8dfd785cb58e5bc88228f0674aceb17b2c922a00d5f83b0db36c616af22f6b48 |
| Art 5(3) ¶2 | Article 5 | subparagraph | AUTHORITY |  |  |  |  | 2025-02-02 |  | 136 |  | 96b0718abd69b08b92e095d1e72bafb317711d5cf0a7538c489ac5fd36aff0b6 |
| Art 5(4) | Article 5 | text | AUTHORITY |  |  |  |  | 2025-02-02 |  | 68 |  | 86f495a50dfc909978b6a0e7c21ccd9a52deb529170d1f60e39ee9be6655902a |
| Art 5(5) | Article 5 | text | AUTHORITY |  |  |  |  | 2025-02-02 |  | 175 |  | a34dd4af33df3abfcf7db30b1432a61deb38b988dc6d8ad4ab39a4347fd2e238 |
| Art 5(6) | Article 5 | text | AUTHORITY |  |  |  |  | 2025-02-02 |  | 102 |  | 638b15078d04292e0f14c387f49490addf62dd582050dbf43848b6312fceaf96 |
| Art 5(7) | Article 5 | text | AUTHORITY |  |  |  |  | 2025-02-02 |  | 57 |  | 3aca883ca79457085abe7a3dd9d38554e369c4c80c8df25dfbe345ffdbea9188 |
| Art 5(8) | Article 5 | text | SCOPE |  |  |  |  | 2025-02-02 |  | 17 |  | 54b65c56d929432fd43029b153d3a8d8a1d15e8c02fba515ba1b37f62f38c7a4 |
| Art 6(1) | Article 6 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 43 |  | 937b7a07b58c6e5de088cbdcff76cdabc4c45fb8c5df15e6bf3cc80dc9827fa6 |
| Art 6(1)(a) | Article 6 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 33 |  | 25c2f6520bdf5c95323839bd01adeb6eec5cee0c4ada94a425c1e1b0e2eb3c88 |
| Art 6(1)(b) | Article 6 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 56 |  | a0b233e3cba199334f7849e319bb04c837b64130eb2e6372e7a724eec92ae36b |
| Art 6(1a) | Article 6 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 41 |  | c1d7dac3f6eb5406c916347971e46998547e600de10aaaf189e86453757b7032 |
| Art 6(1b) | Article 6 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 21 |  | 3d85c2697468a47de68edbcd0eb06b55e46a77c69a5de7101bdcd9ea4ea432d3 |
| Art 6(1c) | Article 6 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 55 |  | 388079a0607dbba6386aefd1b0a043966a879ef6d29c9442676fc04dd48b493f |
| Art 6(2) | Article 6 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 25 |  | 17f500c4676631b568780fc06be89fbdff5a927b58c7333b74274f9c36609cc8 |
| Art 6(3) | Article 6 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 50 |  | 2ed704e94fbd210a3e4d66618e4a4c675b12b729c5fc23c8a4d6f3fa304f2f98 |
| Art 6(3) ¶2 | Article 6 | subparagraph | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 13 |  | 4a6ea031f76b3ff34579095ed1b0c2a8088e30766970c0819bf7483867e0d25a |
| Art 6(3) ¶2(a) | Article 6 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 11 |  | 62a9dcdfb8518508765fb7c2f92ac0f76c02b6da8074248a7dbc5e5ee285decc |
| Art 6(3) ¶2(b) | Article 6 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 15 |  | 229c4c7bf0486f41e55ea5a7888ae74cdb4f8a0637022189d4008763714bcd88 |
| Art 6(3) ¶2(c) | Article 6 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 33 |  | 7d5986b4a88fc8a7d4d61c54b18c83c3c259f3998800846a88d8a836738b7625 |
| Art 6(3) ¶2(d) | Article 6 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 25 |  | 662819335952e3d2f45dc194f7c7197a5cbd0da1974b5686051a154405b7a8e8 |
| Art 6(3) ¶3 | Article 6 | subparagraph | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 28 |  | 83978dfb9d62f72305e89d8727180a99a9e98fd8f3afe79a41d99db9e0ebe637 |
| Art 6(4) | Article 6 | text | DUTY | provider | provider and HR3_exempt | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 61 |  | 96425693b48c2de1bc37212b0d18a9a945fcd23f0a6e83b849771a9094eeb74d |
| Art 6(5) | Article 6 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 53 |  | 01dced2ef3edf1c2d7729856ac5ca505b0f6965e9b38b4de1bca3fd180bf7df3 |
| Art 6(6) | Article 6 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 77 |  | 479d38554ce5abc0c352199a83e7b573cce6aeb1c96c68cc6a0ef7b5523f61cc |
| Art 6(7) | Article 6 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 59 |  | 18a5161e230477b993636d26ff8127b525a54d4835a5108ff54593e2760bc0b5 |
| Art 6(8) | Article 6 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 63 |  | be7235aa4292778685529d32627c472aaf16c00f97f1809d56b91861c59c4d09 |
| Art 7(1) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 34 |  | 4bfb5525fa02333b10071da7aa65286356e2b6cbc6b1a7dd6eca5f368445e7b3 |
| Art 7(1)(a) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 17 |  | e428c6dfe0c9ffa899dbd8cc20927934e710817094d6d9e4122da3dbd79ef336 |
| Art 7(1)(b) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 48 |  | a0e2ab3ffda9d34745c790e328c1344233212c5648a362e5308b2b1c66d58aa2 |
| Art 7(2) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 18 |  | 9ac8be6d789f1a442ef1c4f99e9ab693c06113b3b9b076669d47d13d53c47fdb |
| Art 7(2)(a) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 7 |  | 1b4f916e4d6e44648d34964dd8dc0df4d24f6303047ec42aa11d673881daa901 |
| Art 7(2)(b) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 16 |  | baa275a8968564392e24535e021143cbac421f45fdcfffd229514b99596eeb2a |
| Art 7(2)(c) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 24 |  | 776aa2bee10d1e59b7bea3bdef0811164d27879dcb4fc7a584932e3616d83a21 |
| Art 7(2)(d) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 27 |  | c2a8881e07b01a231b349d088c43ecb085d192869635ab853154eaf1bff030cd |
| Art 7(2)(e) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 64 |  | a7d829ace99b9bd2f3ea64523f4c81f1e95fe8e33a5d649e65e2394f71ff8352 |
| Art 7(2)(f) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 33 |  | bb46fa74d2f359c197ee89e45e13679e566d32003f32a404d3159b8a77342f7f |
| Art 7(2)(g) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 42 |  | 16fa081f3115cbfdccb82295cd9c93165e4477c7bb311b99d1bd5d29b0d62907 |
| Art 7(2)(h) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 49 |  | c699d19233e79c2de8a6904d970e65ac025075b204714bf219f70659561aa5c1 |
| Art 7(2)(i) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 50 |  | 88a249de5766cbe4c82a087d1574b7ea98c349b394c62969bcfd134162f3a963 |
| Art 7(2)(j) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 26 |  | 3f33fcf30a565fedef414c83a7759f118f0d5e81fdfa1302576ff2f777be97a0 |
| Art 7(2)(k) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 9 |  | 097139958f8e5eb1f4ed3609a8bf9eb4a0488e6ada4781b9b9b29969d642fff7 |
| Art 7(2)(k)(i) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 21 |  | dff9a25a75beb23620a445ca811abc9ba19bbc99a1f5372d793d0b5b845559a9 |
| Art 7(2)(k)(ii) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 9 |  | afba92348d3ae4fb1796005aecf88fb4e28d60388814b1f46c7209149125f50a |
| Art 7(3) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 33 |  | 1a49db562cdfaee0536b2064d1f84908edc5aa74b9ed1321abfeae03e9cf5f65 |
| Art 7(3)(a) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 26 |  | e0ca91099bd34cb52fa05854c94017343eca48efd71e1185552e5b703abbdaf5 |
| Art 7(3)(b) | Article 7 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 19 |  | 9e4fcba76cb03a00cf0b6ceab1ed2a50619c5edc507feefe647901aa7f9f5b07 |
| Art 8(1) | Article 8 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 54 | S2 | 3a79e905994c434e0a21cdb79229f74c676dac2e603d5e81138d4c703787219c |
| Art 8(2) | Article 8 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 132 | S2 | c1975dbd05330de2524e5128904e20e01ce817593e8c13fa295243b0de28f104 |
| Art 9(1) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 17 | S2 | 16ca6720bcfee73b79290ce2fc195ceb809d568bb08132c4bf6e21257bd547d4 |
| Art 9(2) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 36 | S2 | 8131bf6f5681baf02496009f1a867573eeb1f71a0c8162dd911ae71390aba7f8 |
| Art 9(2)(a) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 38 | S2 | a3c85c03477866c511f182a753fbe8ae203660bbf1229a4369f5c09a71c89d63 |
| Art 9(2)(b) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 30 | S2 | 271e3953af5241d8cca70c3c46fcaed919c8ebee5adffe7586bcaa7d94a46fde |
| Art 9(2)(c) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 24 | S2 | efb64ca6638c954d13c3b47a58a6d48ed8d76755b7f6e8dbfa9094264e3d064a |
| Art 9(2)(d) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 19 | S2 | d689cee28d7ded464621d921bb669d8408e57b1c6dff22bf25ee8aa4976c7ce7 |
| Art 9(3) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 35 | S2 | 466bb7986e3b88a9db75d1cd58286c3c8e071ed91a63137ed7311022023c0cfc |
| Art 9(4) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 55 | S2 | 0261fa13128e32da9e693922e3e5af3ac85e9baa9bb2b6ae2e98243c4c7a9d61 |
| Art 9(5) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 40 | S2 | ad6931d2106b172ef4a9d07d4d06a7c6aac52f947db078670512cebcb3c9e61e |
| Art 9(5) ¶2 | Article 9 | subparagraph | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 13 | S2 | 3ca7bf87b281c5f7de6b3a253c1d4e52b3139fa7dab21c20ed878b9d4a865c64 |
| Art 9(5) ¶2(a) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 28 | S2 | 1f568160ffc5baf49e9c7e37d681ec195ef3c4ef95a07f339fb7bb1f3e175587 |
| Art 9(5) ¶2(b) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 15 | S2 | 67ed2bfe3b6f5f9349cbcb15dc25554da1ee7a060db07a9b6bf175d236f0780b |
| Art 9(5) ¶2(c) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 14 | S2 | a6813e7b0c0feec0d3d4d48ec169be620bf28a4fd5754bf87632beb7ac405b62 |
| Art 9(5) ¶3 | Article 9 | subparagraph | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 49 | S2 | b224b67c2b84b9f356ecc7502410bbdbc0894f88ea5691fb16b264e169f0f59c |
| Art 9(6) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 46 | S2 | f6db4a947d36fc9ef9b4a6acb94b026a173fae6862d38fc9d42357c337b28d08 |
| Art 9(7) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 13 | S2 | 2935539cdad06cfc10f2c4cf1af457132609d70ee38ee4e872ec1231857a95cf |
| Art 9(8) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 58 | S2 | 52788cb99fa56c7b91d53f0578bf571c41e04b695d2ec08ddb99c106c7fcc770 |
| Art 9(9) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 50 | S2 | 8f129d99812c3ecae1984927510b5859b99d253f2fa67775cc309ee8a433486a |
| Art 9(10) | Article 9 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 47 | S2 | 224cc1c807df78fbbc374b7e4029228264a620ac795a3bccbf0b40153ca618cf |
| Art 10(1) | Article 10 | text | REQUIREMENT | provider | provider and HR and uses_training | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 55 | S2 | 8ae257c8beef35d0c3f3cd7161c169dd5dd5a2940ee28f6c9dd46050a7f0715f |
| Art 10(2) | Article 10 | text | REQUIREMENT | provider | provider and HR and uses_training | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 31 | S2 | e48b370a52365220a5aaef9add15f475e7b7477bd28343182c05c6c646e806e8 |
| Art 10(2)(a) | Article 10 | text | REQUIREMENT | provider | provider and HR and uses_training | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 4 | S2 | 136cf73159d8dbee3c2a97808ff0297d38523160f757c05d4ad6bc23e731c5a5 |
| Art 10(2)(b) | Article 10 | text | REQUIREMENT | provider | provider and HR and uses_training | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 22 | S2 | 4a9202ece725dfe6a6ffefbdadd39d2abd15d62d0a4a2d2229795f674f671c70 |
| Art 10(2)(c) | Article 10 | text | REQUIREMENT | provider | provider and HR and uses_training | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 13 | S2 | a0d767e6085a16564dfaeb007006edef983a12935a6f6d81141a4c87dfc2894e |
| Art 10(2)(d) | Article 10 | text | REQUIREMENT | provider | provider and HR and uses_training | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 20 | S2 | 8652de129e23592a99aaeb058b886d5449f83132787a11d1c590c923f5a5ffab |
| Art 10(2)(e) | Article 10 | text | REQUIREMENT | provider | provider and HR and uses_training | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 15 | S2 | 3ceb005699742ff776705f72f1b379e96cb512834bbf057cddde6caa0ef1a854 |
| Art 10(2)(f) | Article 10 | text | REQUIREMENT | provider | provider and HR and uses_training | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 41 | S2 | 7ceeaff294e023fa3833d3f790fe59b810b17fb760bdb9af4e66e1f1959fa010 |
| Art 10(2)(g) | Article 10 | text | REQUIREMENT | provider | provider and HR and uses_training | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 14 | S2 | 6461f84744853921fa4ea29633b3d78a99393dc5570f4543808fef7a1d8b6b78 |
| Art 10(2)(h) | Article 10 | text | REQUIREMENT | provider | provider and HR and uses_training | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 23 | S2 | b74cc941fc8fd11a40628ad36feb4fd8b085ed252f7545fd872240b37de65e94 |
| Art 10(3) | Article 10 | text | REQUIREMENT | provider | provider and HR and uses_training | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 83 | S2 | 67167a2d5e160cca7a9e77ed3853d9ca18eb7ed07b17b63af9edd8a7936af783 |
| Art 10(4) | Article 10 | text | REQUIREMENT | provider | provider and HR and uses_training | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 41 | S2 | 65f7bcf5d71bced5b2aba687397a9c01c43199f58138372e0a0827a95d2d7114 |
| Art 10(6) | Article 10 | text | REQUIREMENT | provider | provider and HR and uses_training | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 35 | S2 | 8d7b8a0927a186300fa1f5881290293162fa64dc84edaeed1410c78341a7b471 |
| Art 11(1) | Article 11 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 30 | S2 | e672dc7b61cfd7764b610156c0419bf92f884e7535b06a20ded4639c1398dd3c |
| Art 11(1) ¶2 | Article 11 | subparagraph | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 159 | S2 | 97c3fc77b523547b5f6a634de31ca40617afa6b24fb6e55dec31296bdb0e1316 |
| Art 11(2) | Article 11 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 60 | S2 | ed80d0da5a4a88d6e3f6f519a38c8b5148a81c02adb032a03e0a1dbc3739f01f |
| Art 11(3) | Article 11 | text | EMPOWERMENT |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 52 |  | 8d952c9d3b2e53ca7946c75d069b9d9d13648f7b1d3155e028d6366afee3efea |
| Art 12(1) | Article 12 | text | REQUIREMENT | provider | provider and HR | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 19 | S2 | 8eb4185b42293d8613397435b7f1646b9f1512924b0fa8fe39c7342742d47d09 |
| Art 12(2) | Article 12 | text | REQUIREMENT | provider | provider and HR | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 36 | S2 | a50bdd589b7c92179f2376a88c9b39613ea9b649ef4b24894c656f3252bc4786 |
| Art 12(2)(a) | Article 12 | text | REQUIREMENT | provider | provider and HR | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 24 | S2 | 4c8061b72d5d395fe9d39370a0bbaf02c8ff01b8b4dde349461c0364decb9712 |
| Art 12(2)(b) | Article 12 | text | REQUIREMENT | provider | provider and HR | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 10 | S2 | 38183aa2a9a401ce0ad684633f48d2c5dce4d2d4669877b5815ba8926f2f668b |
| Art 12(2)(c) | Article 12 | text | REQUIREMENT | provider | provider and HR | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 12 | S2 | c037844a5c658215b26f16c51e974e2fff71831e5d3f40cb2ec0555204cc82ef |
| Art 12(3) | Article 12 | text | REQUIREMENT | provider | provider and HR and BIO | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 21 |  | cadbc8b1a07380ad6fc188791121a872f699d66a9484b8429af1b547aa136b19 |
| Art 12(3)(a) | Article 12 | text | REQUIREMENT | provider | provider and HR and BIO | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 22 |  | 4c094ceeae5551783ce5c4d9a0811c30dc9edc5658e5b0cfaf2cfedb7c025842 |
| Art 12(3)(b) | Article 12 | text | REQUIREMENT | provider | provider and HR and BIO | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 13 |  | 0711e0591c69ee8ba523309c92ad568226feff08c8485eb442fe7ea8311fba31 |
| Art 12(3)(c) | Article 12 | text | REQUIREMENT | provider | provider and HR and BIO | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 12 |  | 89178db11bd0ef0797fe605f7da5173662f5683bf1f8cbf030af92e21ed52752 |
| Art 12(3)(d) | Article 12 | text | REQUIREMENT | provider | provider and HR and BIO | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 19 |  | 336925a2134b3f8f5dd198f47874e1b1cb38524c63ebf1ec0ecc2ab87a641099 |
| Art 13(1) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 63 | S2 | 2c88211d991590fcccd33681f8736d70b121cd4dafe13123b444dca815d54ee8 |
| Art 13(2) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 33 | S2 | f5d0cf2be9379a99f6ad1bbababa0e7b419736071dd1780f892f505a9b94203d |
| Art 13(3) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 11 | S2 | 678f79388b5643b85955cc40a1d39e2f7381a4fff30c1ab3af03fbd5823b3774 |
| Art 13(3)(a) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 16 | S2 | db92285e9c9071b2ebe017486e97152627671ef24c900d6f642a95dc0d6e6e73 |
| Art 13(3)(b) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 13 | S2 | 54d3294696d38935ed3539b3d0cf2add66e0f5a52cfefe8f829d345387686866 |
| Art 13(3)(b)(i) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 3 | S2 | e56a0113e7766227df584352bdd88d2862cf7b635c6d25469481feb13e2c0365 |
| Art 13(3)(b)(ii) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 51 | S2 | ae614c93833f69bd129fe1d7f8d7820b423dad30b8d63cef2527384915e43497 |
| Art 13(3)(b)(iii) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 45 | S2 | cbd0a56e6da6601807ecb8a5aa0828d8d4b075144e6ced9cb505f104ed79de05 |
| Art 13(3)(b)(iv) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 22 | S2 | 8530c45397da24278e595d47dc44da44cbaa192686caaced63376b35114115a2 |
| Art 13(3)(b)(v) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 20 | S2 | a24ed4e6897a6bb952ae0a176e6a5a1d2102222e11648ef667f2299d4414600e |
| Art 13(3)(b)(vi) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 34 | S2 | 3873814f65e9fe9dbba936d084c730db4b24466395c21a8be244781450bcfb2c |
| Art 13(3)(b)(vii) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 19 | S2 | d48dab8c8fbc7275ae55783b83ba73e57bf22a1d25c4febc433230e66f7e5fd7 |
| Art 13(3)(c) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 27 | S2 | c2f376463939185d4916fe43ea7cf9e649c8bf678353e20907c87919059b2265 |
| Art 13(3)(d) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 31 | S2 | 96d5d2a1952a7b2f75a24f1554275bf54e3a092fdbf93a3c999a389e8a5caf92 |
| Art 13(3)(e) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 38 | S2 | a533a3833b452ca6a6a0ccf021445c9051a00723ad6647db2f1a976460381b38 |
| Art 13(3)(f) | Article 13 | text | REQUIREMENT | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 29 | S2 | 3cfb8376fcf60dc3eced5da5846b08d679947bf594c944bbae59ca24021b10b3 |
| Art 14(1) | Article 14 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 36 | S2 | 0f58d9de45d9d2e06806d0dc0c58053c37bf2a2d4bdd4157a992b6870f8b6831 |
| Art 14(2) | Article 14 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 56 | S2 | 7b0d4d5e796d1a0fed1ae58484a8c737b9fdbfea0e1d28ab9aa021df87325406 |
| Art 14(3) | Article 14 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 36 | S2 | 7af52ab5ff1d4aa48f989f05256df04d42e59fe658c4a478935f882ac6715fb5 |
| Art 14(3)(a) | Article 14 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 26 | S2 | 4087b4cb57edc9e74fbc3d45224ca6eb161a8777a60f28471386fea343ce24b2 |
| Art 14(3)(b) | Article 14 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 29 | S2 | e62752e78d5ba49168a4e630bfae2ee7c7f8f364cbbaf6075d13faf4af6a1d99 |
| Art 14(4) | Article 14 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 39 | S2 | 73d1ecc781e6c26e5b307acc1624cc754d21c93a1366e8baabc31cf4219123c8 |
| Art 14(4)(a) | Article 14 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 33 | S2 | 817910f3c428c4e0feca7dc5e953d8596e4f29e172a1d9fd9d7881f21547d30d |
| Art 14(4)(b) | Article 14 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 43 | S2 | 6dbe341ec053a0c23cde59d9ebf3c628bdcb8fcf21a8be10acdb506fd44ff6b5 |
| Art 14(4)(c) | Article 14 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 19 | S2 | 507f59c40d52486b78ab48d01bf8a9d0584ae5b651fe44cd2856155145e4131f |
| Art 14(4)(d) | Article 14 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 27 | S2 | f8e4a6712ef289e1dd97063739b497fee2e6f0a04500bb057448481daa48214f |
| Art 14(4)(e) | Article 14 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 35 | S2 | 8651e5e566ad1c5bd4a7b6595fd5c6edf0e4d6310e958c6a328ec7684e043969 |
| Art 14(5) | Article 14 | text | REQUIREMENT | provider | provider and HR and BIO | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 72 |  | 740a1183769d938f4da392c505ea950984ecb5415cd4d11ceeb81ae3882daf36 |
| Art 14(5) ¶2 | Article 14 | subparagraph | REQUIREMENT | provider | provider and HR and BIO | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 45 |  | 3f394e75cf7bcd02430e40d8a498614a67ff3ce5b671f73f3ddbeebf69cc8e84 |
| Art 15(1) | Article 15 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 34 | S2 | 82e34276ca8fcc7e5b78957ef0d0a871289b066df7a17a9eee03fa66dbcd3aaa |
| Art 15(2) | Article 15 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 53 |  | 8924018738486331d0ed2824624f3c4c80d72068d16dc6b6a7eb7d21d5261cb4 |
| Art 15(3) | Article 15 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 22 | S2 | dd49cba65a76c35868478e3e63fc227f2923d14fa61b3c17b82e501ea7293cdd |
| Art 15(4) | Article 15 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 50 | S2 | b8802d5d736eba6074e2a31762bd505182dadc2d0c2ec729e7a084616109b313 |
| Art 15(4) ¶2 | Article 15 | subparagraph | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 20 | S2 | 6c3bc41deb3ef65e2c6733ed975f451ccd0a9e20ca8c549a13b6fa18c1520b2e |
| Art 15(4) ¶3 | Article 15 | subparagraph | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 62 | S2 | 2bbd00ae70d6cfe8b96161bafa2541a76a47e16204e948a3d2494551ddfaba28 |
| Art 15(5) | Article 15 | text | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 23 | S2 | 2d0522ceb0485262b5efcb28e9b9a92630625b2422bff72c81d5a57e6a038af9 |
| Art 15(5) ¶2 | Article 15 | subparagraph | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 22 | S2 | ab9bc37abdcf25b9e4901ce9c5ea881d46bfc24ee8e7a16aff7720abae73c693 |
| Art 15(5) ¶3 | Article 15 | subparagraph | REQUIREMENT | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 61 | S2 | d949eba511aabd98ac6730bc110e8f1fbd99635ce6fbbad6ea17e04cad1664ef |
| Art 16 | Article 16 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 6 | S2 | 4443be397b5f4b19a814bd28c7028a8652ae5e974940cf290a9966de95c3c6be |
| Art 16(a) | Article 16 | text | DUTY | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 16 | S2 | bb2516654f2ffb5ff4c340988de588fc81153a6bef172063328484986b6e0a05 |
| Art 16(b) | Article 16 | text | DUTY | provider | provider and HR | NOTICE | OPEN | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 38 | S2 | 61538015da56c895d507e70970b907df14601e6e27a533ce1213f2fa5dd6e413 |
| Art 16(c) | Article 16 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 12 | S2 | 8632841a48ba17d57d0e95babf04aa550453b697121074ff7d5041a98beafb87 |
| Art 16(d) | Article 16 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 8 | S2 | 17d19be837190a16b782dc5746e55f74de96dd8ace0aee4e88d29bae96f9d471 |
| Art 16(e) | Article 16 | text | DUTY | provider | provider and HR | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 20 | S2 | fbed51a678ed943d9b595d37c773e1f27c93e578a1756558b3a3883ce1a8b751 |
| Art 16(f) | Article 16 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 30 | S2 | 243f81485dfc67c10ccc77d77e7446350f758db28143cce6c4c43efbe9567af9 |
| Art 16(g) | Article 16 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 12 | S2 | 39a68682d5be9fc43ec92642b9a3055132c77b3f5a0ccfd915eb380650486635 |
| Art 16(h) | Article 16 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 33 | S2 | bd805460182cec1916e0aa22c5de605e70c6f9d5cc4de0a33b9993aaa5039100 |
| Art 16(i) | Article 16 | text | DUTY | provider | provider and HR | ACT | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 10 | S2 | 0babe6245660ac7e77a74660dc49c65284530f26423b4a9e1b435a36c929a07d |
| Art 16(j) | Article 16 | text | DUTY | provider | provider and HR | ACT | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 13 | S2 | 1565b15a402321ea4c332f27bc3e149c0de189fa58ed35ee59cc70dc7806ac70 |
| Art 16(k) | Article 16 | text | DUTY | provider | provider and HR | COOP | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 25 | S2 | 2d5a672f32cebbd0f18a03119d0c1117583dfe124dda55c24721505cd2804ab1 |
| Art 16(l) | Article 16 | text | DUTY | provider | provider and HR | DESIGN | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 19 | S2 | 87b10b5e927ee552b8153824c7da5c9c40fbf5190d5fafa420c731ce93e7da22 |
| Art 17(1) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 47 | S2 | 42ac71b44aa3b1aac06cad8be8a1cd1ee7365c13a6e605765aaaf017a744aca2 |
| Art 17(1)(a) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 23 | S2 | 949a3056d3aa2a649d053715b39d4ff07e4dda2fbb5b201343dacf3f25f6584c |
| Art 17(1)(b) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 21 | S2 | cf218a5fc8655c9ac446fefe051fa45706fc4cb66d0dd60f6fc94b2708110183 |
| Art 17(1)(c) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 21 | S2 | 362589a0d9dd2233d900cb017cc0fd68882646d04f7f64d6312267ed9c89c96d |
| Art 17(1)(d) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 31 | S2 | 571586626b532c05b09f64f8b6b52f1ecddfecc7fa44ccfe8c3aef0b752dc53c |
| Art 17(1)(e) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 48 | S2 | 09312dce0010242d2db233a4be6bfa23c4d5c8c1ebadad7f2c3d8f40d40fe4b8 |
| Art 17(1)(f) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 55 | S2 | 181d148dd2040c2da6caff97f9a00962f3552c940b864732c5732b354ac9198e |
| Art 17(1)(g) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 9 | S2 | 44fd9474b3001d5f1786a86a9818b0f0f9452b5e5fe2a8427e69c1c5bab6b9f6 |
| Art 17(1)(h) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 15 | S2 | 6666e6c6c303ffc7e8461c06d469d3928ddff9b2f79025038d89b33d5e8f0c60 |
| Art 17(1)(i) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 14 | S2 | 83a0efeb4196c4ee3a3edabfb73866d0f3969ad8ca4d99fc43ad8230f08cf7b1 |
| Art 17(1)(j) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 29 | S2 | 4a8edb5a9893f8fe970cebe1884037830a44607b53dc2f5438cb7ebd7f0b0008 |
| Art 17(1)(k) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 11 | S2 | 51ff840293f0a49b4646ec05a9161fa239e2bdb8c6817d01860214b60479de2d |
| Art 17(1)(l) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 6 | S2 | bc18fb2905147950af3b16bb40e82833cbd5a27019361f598fa937a31646cb87 |
| Art 17(1)(m) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 23 | S2 | 583305e2c6191eacea4fc359bb440651788b9b1757dcc629ba29db1f7de0c44b |
| Art 17(2) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 62 | S2 | 278ef2f5a93c14c17b6304bbf298dfb9af20e85fd7044c43b33c7a62bb3c0654 |
| Art 17(3) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 42 | S2 | 5bd42e504082c62319d9173ae965e3bd02879c38acbd6229f25adb1e8430521a |
| Art 17(4) | Article 17 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 86 | S2 | 96efd2c140c1960f5be0d304107c5a52c757a73c45f574877262edd5f0b25eae |
| Art 18(1) | Article 18 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 33 | S2 | 18ce59e07f2263d55e3e7e740a9eb5b2531967adb5954f90cf0fa67f53028f42 |
| Art 18(1)(a) | Article 18 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 8 | S2 | ce055170dd3f1ef78528ad33969c008efa26d5a3e9b8e7379559ee811dc70b3f |
| Art 18(1)(b) | Article 18 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 12 | S2 | 085eec967c60d32d310c15e391626cd4891fdc3fd99411d4a645aa9bb2bc9194 |
| Art 18(1)(c) | Article 18 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 11 | S2 | ede2715042a4ce28fe1848007b00ec1e5b43d9de73694568153b92be27ee9172 |
| Art 18(1)(d) | Article 18 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 12 | S2 | f1f5436828a5ff56031dce9e265cc9aad90d8767bae58914bedd9722b4c80dc6 |
| Art 18(1)(e) | Article 18 | text | DUTY | provider | provider and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 10 | S2 | 7d851fafac571e48ea8feba0e0493d23675c82425f3e783308c29188527d2176 |
| Art 18(2) | Article 18 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 58 |  | 85709929da0adb0f81169c398f57d220a9e82948f81ed82197d44d8abb800be3 |
| Art 18(3) | Article 18 | text | DUTY | provider | provider and HR and FIN | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 38 |  | 6cdd546653f9d53cf798fade9c4062430885bbddacaa0141facbbcd126cc32cb |
| Art 19(1) | Article 19 | text | DUTY | provider | provider and HR | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 82 | S2 | e0e7ddc126ef21ed686e01585f9a1a88bdf30c981ea226a51d0fecf35c050d6b |
| Art 19(2) | Article 19 | text | DUTY | provider | provider and HR and FIN | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 43 |  | d3831d955e495ec8df587fb513e275dc448aed5cbcf4be0aa6541113103d9505 |
| Art 20(1) | Article 20 | text | DUTY | provider | provider and HR | ACT | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 82 | S2 | 4e5c5f33f1589378de628003b04ac076ab946c9228f63ed6cac09c862ca3a157 |
| Art 20(2) | Article 20 | text | DUTY | provider | provider and HR | ACT | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 84 | S2 | 2d60cfb0620ee1e8c76b22b2357451c4ffee104269b83a37a0f0f54677c10981 |
| Art 21(1) | Article 21 | text | DUTY | provider | provider and HR | COOP | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 70 | S2 | a3f364a6aed26bf59e4d14ec900a9018d43b79e3f4b9b27a0a5453aa598f8342 |
| Art 21(2) | Article 21 | text | DUTY | provider | provider and HR | COOP | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 43 | S2 | cde3a8855bf4c9701efb43bf1752a3ff375643e94753d1683f862eeee9f5ce3b |
| Art 21(3) | Article 21 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 25 |  | b333697f31e04f9b55384fb0cb923a0f61638d3c1bbe52494d200deb0e7869bd |
| Art 22(1) | Article 22 | text | DUTY | provider\|authorised_rep | (provider or authorised_rep) and HR and third_country | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 31 |  | bbf98a4ab04d48c96b2789e47ef903874049b5435e9a6d799c9cb3573574766d |
| Art 22(2) | Article 22 | text | DUTY | provider\|authorised_rep | (provider or authorised_rep) and HR and third_country | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 19 |  | 9e642bd51c924ea86e0bbbe4a2ea270493da18fb2a6cdf97527b23e5471ea40f |
| Art 22(3) | Article 22 | text | DUTY | provider\|authorised_rep | (provider or authorised_rep) and HR and third_country | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 67 |  | d1a241e2b50f9dabe58ddad83d4ab188e9bb43dbb757810b7b19de9ac1362772 |
| Art 22(3)(a) | Article 22 | text | DUTY | provider\|authorised_rep | (provider or authorised_rep) and HR and third_country | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 39 |  | 8aa71fa2e981a51a8bdc41259a491bedc59499e65ac64a32b7b4350ce3da9210 |
| Art 22(3)(b) | Article 22 | text | DUTY | provider\|authorised_rep | (provider or authorised_rep) and HR and third_country | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 76 |  | 4f95d772f798f923ba8171f6a3f9bc9f26acee4ba7bc40d5debf0f79ef723b24 |
| Art 22(3)(c) | Article 22 | text | DUTY | provider\|authorised_rep | (provider or authorised_rep) and HR and third_country | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 72 |  | 509c1c284fdb2bdf2bcd92f388be8cd4bea96b4d9a139ac3d0ecd0e132c1ebf6 |
| Art 22(3)(d) | Article 22 | text | DUTY | provider\|authorised_rep | (provider or authorised_rep) and HR and third_country | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 35 |  | 52395e0a4f042d1afc7016d77746b0000112fc3b4bcaf3733556455013f3a150 |
| Art 22(3)(e) | Article 22 | text | DUTY | provider\|authorised_rep | (provider or authorised_rep) and HR and third_country | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 40 |  | 0929f380759844080e86860dbfd184386b8adf84d2eddd2942135f0f79cab963 |
| Art 22(3) ¶2 | Article 22 | subparagraph | DUTY | provider\|authorised_rep | (provider or authorised_rep) and HR and third_country | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 32 |  | 2ea358f696aa69ee16f2a2b35b8e57283bb4a97ca48be214d964bdef272bc7da |
| Art 22(4) | Article 22 | text | DUTY | provider\|authorised_rep | (provider or authorised_rep) and HR and third_country | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 60 |  | 8b2194c96e64b7a773e02cffc51a7edaf43ddbe07aeabefe23e2b05bf1325460 |
| Art 23(1) | Article 23 | text | DUTY | importer | importer and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 24 |  | a85f3804fb5a600bce1e124e2b400ae0e9ed01955a9ee4a3d4557d31bb23c714 |
| Art 23(1)(a) | Article 23 | text | DUTY | importer | importer and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 22 |  | 6a3bbf0efb7cf4b98afe75bf85edc1333345baf8a0cb70b35825d4b82b6832bd |
| Art 23(1)(b) | Article 23 | text | DUTY | importer | importer and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 16 |  | 48ed8704b97e9cabac01c6d4e0c62560d7d02e5cc87a3c51563c6186eb93a724 |
| Art 23(1)(c) | Article 23 | text | DUTY | importer | importer and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 25 |  | f8dfaba6344d63802eed50b608dc5f84879f4e0e75b67f576287632e9af35aeb |
| Art 23(1)(d) | Article 23 | text | DUTY | importer | importer and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 12 |  | 7d9db5af48033f1cfec65b3798a30624b92c8b9d89f275b40007d941aa8b81d6 |
| Art 23(2) | Article 23 | text | DUTY | importer | importer and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 78 |  | 0613cf08b48a9b296cc5fc4a6786fef069012d991a492d383283e359dd5bb704 |
| Art 23(3) | Article 23 | text | DUTY | importer | importer and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 36 |  | f69bf37e9676f7964f7387d9f41f4770f9db223e47639bad14aeb90cd8b2ca66 |
| Art 23(4) | Article 23 | text | DUTY | importer | importer and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 32 |  | 12c2745957c91ea36198f5da70612c597ecd2870123dde3b882d2c7d11058993 |
| Art 23(5) | Article 23 | text | DUTY | importer | importer and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 53 |  | 936185d205c7aa02113ed7ccc57cde57e75ee9a2dc17dc2d00c523b57ef323df |
| Art 23(6) | Article 23 | text | DUTY | importer | importer and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 70 |  | 4738094994f055a7d22f930cd212ef4dc51fcd8940c3607d52f83a8d2de03f0c |
| Art 23(7) | Article 23 | text | DUTY | importer | importer and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 39 |  | 2ff3ee1faf734677ae5267e1e8009d755eae12372accaafd9a1cf4d350383203 |
| Art 24(1) | Article 24 | text | DUTY | distributor | distributor and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 73 |  | 58adfd54d223cc46192bf14454393ba27c5109dae6c331dab94dd6a6705c6f21 |
| Art 24(2) | Article 24 | text | DUTY | distributor | distributor and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 90 |  | 2bf5addad13fe8d419d43eb81f6b20d297087bf70e63a3126467674a3df4b68e |
| Art 24(3) | Article 24 | text | DUTY | distributor | distributor and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 35 |  | 61f9fb8f0181bedfa7ba6af2cdf9a5e18c6b5ea81a6c2f58f308c3c85c98bffd |
| Art 24(4) | Article 24 | text | DUTY | distributor | distributor and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 131 |  | 516cfaa1349bd786cb31b9e71b3b4dd288e51d7fc62acbaf0264799a6d30cc2c |
| Art 24(5) | Article 24 | text | DUTY | distributor | distributor and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 50 |  | cb352bb3e120391fea3fb4bc8b8d03f6d3d96cdce60e0107c7bdd7b743e37978 |
| Art 24(6) | Article 24 | text | DUTY | distributor | distributor and HR | CONF | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 40 |  | 5c3ec386388380ec7138831f82dfa9b6520d7df19437d552aa82b01a4017ee61 |
| Art 25(1) | Article 25 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 44 |  | 92e6eb8af61e3da1cc1d259d537986849def775fe6d73fb4b501ebb6b2e6170a |
| Art 25(1)(a) | Article 25 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 32 |  | cc743810e8b050814c1eca83ef1962ab201bd97a621cceceef247b98d86821ba |
| Art 25(1)(b) | Article 25 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 40 |  | 97736a2c64e11817b25dc8a55644de0f0d43289177892ab47ce5a40c5721d677 |
| Art 25(1)(c) | Article 25 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 52 |  | e5ffb8334917865c7dc45f8a3d13c32ea2fc95d07a1ac444b91c77f0e4179e97 |
| Art 25(2) | Article 25 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 45 |  | 58279b7d85d9fd7e2646f8a9808339ba681a8541f5b48a82306bf04520d6e3ed |
| Art 25(2) ¶2 | Article 25 | subparagraph | DUTY | provider | provider and HR and system_taken_over_by_new_provider | COOP | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 54 |  | cd142f6028512b50fac1e725128f4a06f8ccd04d347947ca1d7a4d220235f0b1 |
| Art 25(2) ¶3 | Article 25 | subparagraph | DUTY | provider | provider and HR and system_taken_over_by_new_provider | COOP | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 21 |  | 489b884b5df95ce91539d50d4a8f5d8e0bc9d1b441a5c2d370cfe06bddfa80ba |
| Art 25(2) ¶3(a) | Article 25 | text | DUTY | provider | provider and HR and system_taken_over_by_new_provider | COOP | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 17 |  | c808daca5824e8bae9237f2553d79bd571c16dfbaa96bc736cfc3c84792fb771 |
| Art 25(2) ¶3(b) | Article 25 | text | DUTY | provider | provider and HR and system_taken_over_by_new_provider | COOP | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 11 |  | 9aea61fb6a7e8460b77a6077b2f122646eef9cd56893feeea6900eb90412768a |
| Art 25(2) ¶3(c) | Article 25 | text | DUTY | provider | provider and HR and system_taken_over_by_new_provider | COOP | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 13 |  | bb15ecb1290ebf2b4d6fb217aaa499c41761c56cd5d5441e14e485fc542a5b45 |
| Art 25(2) ¶4 | Article 25 | subparagraph | DUTY | provider | provider and HR and system_taken_over_by_new_provider | COOP | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 47 |  | 8c83f734a2b0d1b9185bca2a9ab3a329f01b1e21b1bb2f599b639e5e43456e2a |
| Art 25(3) | Article 25 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 57 |  | c5e53a8afacf843183bd056049426d59aa61d46124827e4e311ab52d8f6a2281 |
| Art 25(3)(a) | Article 25 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 22 |  | 30a3a7049cd211423c768d4740ad40f0dde35be28e2394078ae80ffb038dc0c1 |
| Art 25(3)(b) | Article 25 | text | RULE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 26 |  | 68fef7ed1e707f972dd3a43ac4b6d9612ac12c40f94d1ea4f1a97299bb7d789a |
| Art 25(4) | Article 25 | text | DUTY | provider\|third_party_supplier | HR and (provider or third_party_supplier) | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 107 | S2 | 43ea06b3ea166ea3c876294a8457da0ca8dd2540e70cf28d65a5dc796ebaf324 |
| Art 25(4) ¶2 | Article 25 | subparagraph | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 80 |  | 0e638c1d4289157761fd0048cc8c452655b8b558099cdfd0b1fcc29ec732b765 |
| Art 25(5) | Article 25 | text | SCOPE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 30 |  | 720c0f0f3735746d079d12e94d08a6104992586fc11e251e2c2d5a2240b037b4 |
| Art 26(1) | Article 26 | text | DUTY | deployer | deployer and HR | ORG | OPEN | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 34 | S3 | 90156ac5f3975d377afa371867d81dac7dff275ce46bfbb753da2c10ad246280 |
| Art 26(2) | Article 26 | text | DUTY | deployer | deployer and HR | ORG | OPEN | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 22 | S3 | ec6fcc70732e1560c1429e896d72052ae7542d36564311576e474a9e40518d47 |
| Art 26(3) | Article 26 | text | SCOPE |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 46 |  | b0776d57b287f0d6b80c1dafa288e15e874998a1bbc40f1d65d9dc560f0712ef |
| Art 26(4) | Article 26 | text | DUTY | deployer | deployer and HR | ORG | OPEN | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 41 | S3 | dbd302457f1c08348693bb6401613a26f5cf896e8b5da159029eb2d070c4d261 |
| Art 26(5) | Article 26 | text | DUTY | deployer | deployer and HR | ACT | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 150 | S3 | 661f8b850297233576d642cf707e5ef39b1f8253bcb69e1e626e2f4d81c148ea |
| Art 26(5) ¶2 | Article 26 | subparagraph | DUTY | deployer | deployer and HR | ACT | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 55 | S3 | b351a439e59059ff51a82fbd641f75d7e4959598cb215fd179cd44218f7c2f01 |
| Art 26(6) | Article 26 | text | DUTY | deployer | deployer and HR | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 63 | S3 | ec4d0d240715a64fd5863c17e36f8b56a5af20b37ac7704e6ec18146ff87f6a2 |
| Art 26(6) ¶2 | Article 26 | subparagraph | DUTY | deployer | deployer and HR | LOG | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 38 | S3 | 277ccefe4f86f19f91150be1607f7908e9bde6457dc7cbe9ae00dfc3633325ba |
| Art 26(7) | Article 26 | text | DUTY | deployer | deployer and HR | NOTICE | OPEN | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 68 | S3 | 036b140423a53a7f25ab62a22589c4fadea756d649ac5eeb117d7f6c7ab0e8c6 |
| Art 26(8) | Article 26 | text | DUTY | deployer | deployer and HR and PUBLIC | ACT | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 67 |  | 1c9031fb4dd1e9d92326dd0450f1f91dd7321d4f9770e278e62b80099afd9dd9 |
| Art 26(9) | Article 26 | text | DUTY | deployer | deployer and HR | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 45 | S3 | 259cdc777bd55c3fe5586e75460652c4fe5daf37ab9f380e5538b79eccf5b7a0 |
| Art 26(10) | Article 26 | text | DUTY | deployer | deployer and HR and BIO | ACT | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 120 |  | c7ffdae316212fe636cdd255caeb3517cf65f4331ca09086d57474e07be5bc09 |
| Art 26(10) ¶2 | Article 26 | subparagraph | DUTY | deployer | deployer and HR and BIO | ACT | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 52 |  | 691b7b0d31006a44d38bd99ced01172e5d37aea5c7aa3da934c04e2a8de70dd3 |
| Art 26(10) ¶3 | Article 26 | subparagraph | DUTY | deployer | deployer and HR and BIO | ACT | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 88 |  | cdf25f819254b1443fcaede0e1cd4ed3f9259b3e1bba2eab5acd876794c6b1b8 |
| Art 26(10) ¶4 | Article 26 | subparagraph | DUTY | deployer | deployer and HR and BIO | ACT | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 25 |  | f73dc3d4866714d4464be81de36c561e861e8ab74bf05256d4d5383fa542ea73 |
| Art 26(10) ¶5 | Article 26 | subparagraph | DUTY | deployer | deployer and HR and BIO | ACT | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 68 |  | 4ce5f08047e8bf1f4e95f3da809b495fa5e54e2c020bbae8efce2125629e0c22 |
| Art 26(10) ¶6 | Article 26 | subparagraph | DUTY | deployer | deployer and HR and BIO | ACT | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 45 |  | b518f9442c9bf6dd1666f832c25d7ada0df8584c1ee4c042975391571c8d0068 |
| Art 26(10) ¶7 | Article 26 | subparagraph | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 20 |  | 89a51a92df3658df48da23f7b26167b7761058d8d8ef56087ce7b6e8527ae329 |
| Art 26(11) | Article 26 | text | DUTY | deployer | deployer and HR | NOTICE | OPEN | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 64 | S3 | c01c7ffb0c641ed2afb87dfe4210a543d441eae363bc7208f8aede59776a8a1f |
| Art 26(12) | Article 26 | text | DUTY | deployer | deployer and HR | COOP | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 27 | S3 | dd4b24f9a77a6a28cf26747f773a38499c3448abe977128874f6df859d4639f8 |
| Art 27(1) | Article 27 | text | DUTY | deployer | deployer and HR and (PUBLIC or public_service or credit_or_insurance) | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 93 |  | 627308cc18b641b89c73b9060089d85bd90440580a8d042e279bb34d58849dd9 |
| Art 27(1)(a) | Article 27 | text | DUTY | deployer | deployer and HR and (PUBLIC or public_service or credit_or_insurance) | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 21 |  | 155ec86f57069cb1dcab8dd0be2ef435d52a2c001e999f4a18996f3c5919e002 |
| Art 27(1)(b) | Article 27 | text | DUTY | deployer | deployer and HR and (PUBLIC or public_service or credit_or_insurance) | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 23 |  | 92379cd05435c19d2642f61a7b1fcc57053a81c50b3286197104806fcd3d645a |
| Art 27(1)(c) | Article 27 | text | DUTY | deployer | deployer and HR and (PUBLIC or public_service or credit_or_insurance) | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 18 |  | ecee2981d813ea43519fd8c104173210384a4622e264bda0974e8b0b3bd0bfbd |
| Art 27(1)(d) | Article 27 | text | DUTY | deployer | deployer and HR and (PUBLIC or public_service or credit_or_insurance) | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 41 |  | 41acbf4aee5a89550616824d0676a99b822576b81ceedd1767a41665c6c46e50 |
| Art 27(1)(e) | Article 27 | text | DUTY | deployer | deployer and HR and (PUBLIC or public_service or credit_or_insurance) | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 15 |  | 8ac567802cb76ea2341b94b5a67acc19b5fd9e8961a0bbfe04f60f3ac1d7692f |
| Art 27(1)(f) | Article 27 | text | DUTY | deployer | deployer and HR and (PUBLIC or public_service or credit_or_insurance) | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 23 |  | 18d45f7969108ee6e5c380e7d31dd5a6c017881978914c5c7ba3824b68db1f35 |
| Art 27(2) | Article 27 | text | DUTY | deployer | deployer and HR and (PUBLIC or public_service or credit_or_insurance) | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 80 |  | 305e144a40c363553d27a46da24f64bfe26af8a494a6940271874d07b5216872 |
| Art 27(3) | Article 27 | text | DUTY | deployer | deployer and HR and (PUBLIC or public_service or credit_or_insurance) | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) |  | 59 |  | 0c3bf1e76a5d5bcc88349413e74907abe663a500e0b9e7bde4e3608304992db3 |
| Art 27(4) | Article 27 | text | DUTY | deployer | deployer and HR and (PUBLIC or public_service or credit_or_insurance) | DOC | PARTIAL | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 76 |  | ee51ee5fbfb2d688868e241808e1945b488f6c2b2b296d588f9cb2bd56022fa2 |
| Art 27(5) | Article 27 | text | AUTHORITY |  |  |  |  | 2027-12-02 (Annex III) / 2028-08-02 (Annex I) | yes | 67 |  | 357d793a5558d58290a4b15d8accac343b76ad764e225ed3529816311b4ec429 |
| Art 28(1) | Article 28 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 51 |  | 87efd042abc15019b450f315a7b6082043dc2b9285d927ff43c9088b977ed785 |
| Art 28(2) | Article 28 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 36 |  | dc877e3ac78a28df5ce0224d80d41696bcb43e53111b23c0a9e60612ac52d051 |
| Art 28(3) | Article 28 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 33 |  | 02a823f4a5423786a6d62a0a17b59a370fd2a9710c34971622c51d5333da03cd |
| Art 28(4) | Article 28 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 35 |  | 2359bd46c55da3fad4810308f7da72e1bda6589e5357797b009472d194108cda |
| Art 28(5) | Article 28 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 24 |  | bee5ee8e2efd524ead6688b66cf5dd8f045cec16b39ac85f73f9cc50c1cf4c14 |
| Art 28(6) | Article 28 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 17 |  | 4129923e09a3ea21bf1a8ab30b0d5118d50a383b40fe26599b1231a8f9686332 |
| Art 28(7) | Article 28 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 47 |  | cfd71bae7dd5d6f229eccdd24b0a9fb7187d69250a2c636e394b810309577963 |
| Art 28(8) | Article 28 | text | NOTIFIED_BODY |  |  |  |  | 2026-07-27 | yes | 134 |  | 2cacf98721b9887cf170bc2551f9485452d6a20bc1cbc71482f1459918d9509c |
| Art 28(8) ¶2 | Article 28 | subparagraph | NOTIFIED_BODY |  |  |  |  | 2026-07-27 | yes | 59 |  | 1f4f1fe97e6b3f988c5ba2f6dadfe30d3e77aee876ea57415eb8db35954e6e97 |
| Art 28(8) ¶3 | Article 28 | subparagraph | NOTIFIED_BODY |  |  |  |  | 2026-07-27 | yes | 66 |  | 66d71659de9c23448113ab89da79cbdab57ebc5d2282fe27732826b0a3b9f820 |
| Art 28(8) ¶4 | Article 28 | subparagraph | NOTIFIED_BODY |  |  |  |  | 2026-07-27 | yes | 56 |  | ecb8e6e3383c7f11eb47ad2a00208b84c8f5963a8f8b0080af3bbaba9b85565e |
| Art 28(9) | Article 28 | text | NOTIFIED_BODY |  |  |  |  | 2026-07-27 | yes | 52 |  | c18a84dbcf49a2760a131738a004b73c0a8b33667d8570f9687bdc3bce827e33 |
| Art 29(1) | Article 29 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 22 |  | 7dc80f74f91bf296e52d1a0263d47cd1e12bdacf910bc2cb957d67126e0c93fb |
| Art 29(2) | Article 29 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 67 |  | 2083ad4e328033cadad6a7b3d13461e239b770a61de2c8aa57db2edda2de85d0 |
| Art 29(2) ¶2 | Article 29 | subparagraph | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 21 |  | e9bf4ec6b0763f285be72fe78679e4b3a1fb7be9ee994aa552c0efd9e0836014 |
| Art 29(3) | Article 29 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 41 |  | 29ab240d4923757e97f098f495f364dfbee09e8f4c1c9cdfe90d69cf9aa848ec |
| Art 29(4) | Article 29 | text | NOTIFIED_BODY |  |  |  |  | 2026-07-27 | yes | 36 |  | 420992beae54b7cd4f68131a16b572409fc9596d87699bd9e093ccf7af621335 |
| Art 29(4) ¶2 | Article 29 | subparagraph | NOTIFIED_BODY |  |  |  |  | 2026-07-27 | yes | 50 |  | 8f3f9c7b4d8f1730dd9689e6b440ef5c186a7eeda5e24c68991692971516fc1a |
| Art 29(4) ¶3 | Article 29 | subparagraph | NOTIFIED_BODY |  |  |  |  | 2026-07-27 | yes | 46 |  | 39cbefce6fe2e1b1dd8b1ef45324fe89ac860ba642b7c38f910539b399e937f3 |
| Art 30(1) | Article 30 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 18 |  | a0ede72193b4adae65dd7677d808b58a8d3c281900f8286b208e66f0fa84bb9f |
| Art 30(2) | Article 30 | text | NOTIFIED_BODY |  |  |  |  | 2026-07-27 | yes | 51 |  | 6b095bed06fa8e98d00cccff5fe8abe62e126d879c6c03ee639add0efdd34930 |
| Art 30(2) ¶2 | Article 30 | subparagraph | NOTIFIED_BODY |  |  |  |  | 2026-07-27 | yes | 84 |  | 2e30206a6c9be46ed4d9c6ec713c7b70ae842c15c9212e347547fc79426c174c |
| Art 30(3) | Article 30 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 105 |  | 3682b0c172f2c4199a3af5af3a9c7a1e168ada189e3808e705bc8c05c321a8dc |
| Art 30(4) | Article 30 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 69 |  | 5a22cb1f6ee0b14d36c4841d19b18c29964d3a7c5a2776cf4d2a24002cce605c |
| Art 30(5) | Article 30 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 52 |  | 89904453899c36657fb94fec9b9ad1fca684f83a2797b386979b99b45682e08d |
| Art 31(1) | Article 31 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 19 |  | 2fed06107c38e14f200dae948fbfdcb3dc70045d63c5587924e502b22e4f0afa |
| Art 31(2) | Article 31 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 25 |  | cf133f8f45f21655cb9295cb29d3ab283a4632d9e11c1b78533c09357a6e54e4 |
| Art 31(3) | Article 31 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 33 |  | 07fbdf2fefd0bd54568570d21c145cee274b3dffa4c0800c80cca42e23afe161 |
| Art 31(4) | Article 31 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 83 |  | d8a2e7f3aea107a0d4f0c63753d73b3ab9908024e4750167c195e549b142108b |
| Art 31(5) | Article 31 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 80 |  | acad7553a49edc3fd3ecd9c03c8c4a1867cd9846cbb55b36d06efb3859265077 |
| Art 31(6) | Article 31 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 48 |  | 8295df38cf39cc9a4cab40ab9673916643c7155dc01af849a014fec654663f92 |
| Art 31(7) | Article 31 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 99 |  | 452a1d32134dd34d377fcefbc47196279eff1eecc566f0158cc1c810e905c373 |
| Art 31(8) | Article 31 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 38 |  | 4eb256c7eb72ac605729ebabe8baef54be57da1f70a1ca7dd8cacfbe2b45e821 |
| Art 31(9) | Article 31 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 43 |  | acc4e84c4269d7c689a1f49bfe973036795cd5b7995131ceec513b8bbda95178 |
| Art 31(10) | Article 31 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 47 |  | 497292d7d352e756588975f71a87c60865ba8bfa622483ee407018f0d1fb0228 |
| Art 31(11) | Article 31 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 64 |  | 6be9a4df8e5d404e8dcf8ceddd79470097e64dc84d873c064c0516ca08537b41 |
| Art 31(12) | Article 31 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 41 |  | 00af5d20cba6ebbfe9c05ef07bdbab005b2c32784e5e540f9496f06875536369 |
| Art 32 | Article 32 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 61 |  | 84acf63882b5ec434a8fe1ce157308b77901f7ba99ba7dc83f60c952818cfcbf |
| Art 33(1) | Article 33 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 42 |  | e4d9f8dd2a88012f3911093e2c1d5e60502bf4dcc689f810e63dc59ce8d997df |
| Art 33(2) | Article 33 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 15 |  | 7ef39fb375fff8953edd0655a9f7261efcfd43504a58f70681e205dffcba780b |
| Art 33(3) | Article 33 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 28 |  | 8789bd6c13eaa5a3b7062182786fc71d6cd26ff7f590a6259158e3a9ce123a39 |
| Art 33(4) | Article 33 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 48 |  | a0b3b126cced2ec046859d0d67b6d363ee4c268f7d5ef56521f6b4cb9447dc3e |
| Art 34(1) | Article 34 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 22 |  | eb7580cffb4547ccadd32d3e15e3e17a7593c64d8654f25ffd2d8546bf5703d5 |
| Art 34(2) | Article 34 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 93 |  | 063a8992fd8e382abe43620537a323f29266c5304c7a561634dddd05fb621c8e |
| Art 34(3) | Article 34 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 47 |  | 1e6534f194f98b016c538ac5c82e6900676573046b6143f47b41ad1938be65b0 |
| Art 35(1) | Article 35 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 24 |  | 62d594087382f902935a160f98fb66f78ac8ed6de9401427e0a818f5e948f344 |
| Art 35(2) | Article 35 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 40 |  | b71110809bacf8564068bc68fd220ea6edcf088059961c210e00254404102de5 |
| Art 36(1) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 33 |  | 42a99dc86349c695584ed48b909fc1f0525ef96f5345f23af093009771aa95fc |
| Art 36(2) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 19 |  | 5d4a9ce5989c0303a98e58c4e6691bc6122d821527cc952ecac344fb3bfb3571 |
| Art 36(2) ¶2 | Article 36 | subparagraph | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 22 |  | a31127fa03ce3cd0757ad202c24e292ea129a6f31671f0f507c143547a481ef4 |
| Art 36(3) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 130 |  | 7a196b96f50490bccc63cfdc3371d1976af091fed10519fb9b560eacf6fadc2d |
| Art 36(4) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 137 |  | 5fe26cac7d0f41f6e302230b5bbea4d2f322c77a3c455dce2807e4824fc29620 |
| Art 36(5) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 23 |  | 7072f889f7de4fc21602364c101b8d167f0a2364173e8f0d1e4c30c9f916b6d4 |
| Art 36(6) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 51 |  | 4f1d66f7cc1b6873147bf52fcc0e5c86b98fe9ccef9efc3dbc1a346e82a31b6f |
| Art 36(7) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 16 |  | 85d984b2914d6faefbb2c460ecb3bbb5edd644cb0229bc1d44803f9d7c46d5b6 |
| Art 36(7)(a) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 11 |  | ab15f561d8411ab903b4a741dc86b3742c3cc2c0a9171cf065ede8777c31bc1d |
| Art 36(7)(b) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 25 |  | 2fd0c3988a4b3495515b0dc4b3d9a4c0a950033e44f0095c35bd517fd194831f |
| Art 36(7)(c) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 38 |  | 27294d0e56651b216a7a073067dadd48114bec0ace39299a36797d33196cd7f5 |
| Art 36(7)(d) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 18 |  | 7159b1d507aed2b25631df105b6acc3a88133e60d6a615f28056358d84619040 |
| Art 36(7)(e) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 55 |  | 44e15084f82fb71d631098920af20446910f79c65953235f7d92e11606027737 |
| Art 36(8) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 27 |  | 33180048873541dbcd1b23571e7db3ce4bc545845c34763c124bf22444dc703a |
| Art 36(8)(a) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 51 |  | bdbefd0837596ff9b28eb20263980003be6cd9b84b75e09d66844d50f026fa25 |
| Art 36(8)(b) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 144 |  | dda6eef08a4e9e7710520755a22471d0327e98a1e33e4be7f097fc05531281ae |
| Art 36(9) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 29 |  | e27f7123d819d32b360e468446c78e187948bbb1c4e48ec17d2746f6ed02fcae |
| Art 36(9)(a) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 48 |  | b4aa66139d06d55f4066a6d0ed913a5daa7de819df44462ef22ce594e9cf4994 |
| Art 36(9)(b) | Article 36 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 30 |  | 6b475116f97783af8f1a8d55d327608aa488491128f9d90f073d6d1eecdc6549 |
| Art 36(9) ¶2 | Article 36 | subparagraph | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 55 |  | be65954978b17b8f42f9ad474de3523c0e8a6da86bb2fbb216ab2138f5ae8055 |
| Art 36(9) ¶3 | Article 36 | subparagraph | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 36 |  | 19455e36aa5bd480a18e21ff4fd563dd762522e2c3e6bef4d128090edc8815a6 |
| Art 37(1) | Article 37 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 41 |  | a743e31796df7727d530ef6f69bb015b5a073bae2201b46fcf44af8a08fd58e8 |
| Art 37(2) | Article 37 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 28 |  | f094187d0bdb4674a3ade15087eb26e449bcff8fa1de25e9300ce7a6532dfb8f |
| Art 37(3) | Article 37 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 27 |  | 701dae80a10538b1e727fd7843f3c839634ae225cec400966a0f54fd91ab1d91 |
| Art 37(4) | Article 37 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 90 |  | 2f296252b4e993f8c9d428b0c1e05d4600a6506d507df16f11d4a035f0f92d30 |
| Art 38(1) | Article 38 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 45 |  | 2d0827b604b2388bb4790c1e2808791c5864d6d7f9bf05a60a632584bee7fb96 |
| Art 38(2) | Article 38 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 28 |  | 4e8d4af714c2ae3ad743bdc56910c0d07a5ea2c1a1cd233ef2da15e73ad10a88 |
| Art 38(3) | Article 38 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 15 |  | 573f125137c57797bfcf8d41a70069c470e2cfb66a97e38f51fb7f4e579888c6 |
| Art 39 | Article 39 | text | NOTIFIED_BODY |  |  |  |  | 2025-08-02 |  | 52 |  | c116269b4315bd28c03187c50ef134484f237b06dd18e43238317479dc342147 |
| Art 40(1) | Article 40 | text | RULE |  |  |  |  | 2026-08-02 |  | 87 |  | 3a2b8bd596e4bb194b378fee4932488cce66779eb5af0e1c52512e0f7539e110 |
| Art 40(2) | Article 40 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 112 |  | 9c73bb56a7b189f8a3fe34d00b987974405bd45442bd8673d10900b69bb8b7f2 |
| Art 40(2) ¶2 | Article 40 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 |  | 76 |  | 0d84140c7f11b073285acf722e58eb1d05437eec010539eeb1901532170e65fb |
| Art 40(2) ¶3 | Article 40 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 |  | 41 |  | 5bcfd22fe3ae797ee0cb7add6abec6db356809a27ca145931ce7be31d899f20c |
| Art 40(2) ¶4 | Article 40 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 85 |  | e206baf78952ecdc6815527260a665067496e4d1766de5c0a4183054cfd27591 |
| Art 40(3) | Article 40 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 93 |  | 570e7263af0db40cfde737ea9c8661b0d26cffafc93035beb8e60eb163c50cb2 |
| Art 41(1) | Article 41 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 43 |  | ea76c05a804085a9187cf41e3ede1b9c64de696e520d754db52e3943588396b9 |
| Art 41(1)(a) | Article 41 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 52 |  | 60753c2501be2a25347680e56168c85917c170611771a8892a27ab3539764888 |
| Art 41(1)(a)(i) | Article 41 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 14 |  | d923d486c8cc5c3e4c30753662f5889c9ee4173b4b85a7ae14a483940d42bce7 |
| Art 41(1)(a)(ii) | Article 41 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 24 |  | 08a666fc6c8e77f2ce3945655d8d930d1ab49f3cac0d4cb102fdc40ca7dda9f6 |
| Art 41(1)(a)(iii) | Article 41 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 10 |  | 690b331c154c8a45132f60028c46e8967516b790bf6a1a1c82c605d75c5218ae |
| Art 41(1)(a)(iv) | Article 41 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 10 |  | 648245564838d9b3d0eddc0fd151d958bc7ebd73e983237c57b65981f740bcdf |
| Art 41(1)(b) | Article 41 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 62 |  | 3d7117f71927f9793ab7ca24f15af3c2a7e4e09bce4fa59f4ebb242ee102ab87 |
| Art 41(1) ¶2 | Article 41 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 |  | 17 |  | b36d1b2ffbbc7b3ebfd530628431ca8a4eed5fb8d8f4e924d6d738f26678a8b7 |
| Art 41(1) ¶3 | Article 41 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 |  | 26 |  | 7954954ed3b02485507c9bbb21b16aeed35aa1c80621c80b0a3acb04599e321d |
| Art 41(2) | Article 41 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 38 |  | 9e4dce37aa1561850533ef5dec777847d253562ba1fe10866d7d1b2f26d1c7dc |
| Art 41(3) | Article 41 | text | RULE |  |  |  |  | 2026-08-02 |  | 73 |  | 0cff0bfd30ba4c7cf88b9fb08ab586189ee4ebdfc2ea119734420509601ea88b |
| Art 41(4) | Article 41 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 104 |  | 4aefe01f52a0acd9475396887070e3e7834e96d1815c2d8d37c92123989a05c6 |
| Art 41(5) | Article 41 | text | DUTY | provider | provider and HR and deviates_from_common_specification | DOC | PARTIAL | 2026-08-02 |  | 68 |  | e953a6425284f9bc8103ac43dac1f39dcb180821ee5c821ffe67092eed8e2e1f |
| Art 41(6) | Article 41 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 64 |  | 9bee22a81e600c49001672255d502412b4337ba7dcd61865ba8d1d04cd8070b5 |
| Art 42(1) | Article 42 | text | RULE |  |  |  |  | 2026-08-02 |  | 42 |  | f2f3ab1af0644a32d267f48c664d07a572f180018a481dfc3327a48fef0daad0 |
| Art 42(2) | Article 42 | text | RULE |  |  |  |  | 2026-08-02 |  | 76 |  | 032410df002b84b0b1ee8efb8ffa85a811f0d6ae43aba4dfd3db231dd60f0409 |
| Art 42(3) | Article 42 | text | RULE |  |  |  |  | 2026-08-02 | yes | 44 |  | 4383fcdd2af1825ae901e54cce95c7d4c7a8b697f722d8d1475165bbd613ff39 |
| Art 43(1) | Article 43 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 64 | S2 | 285b13ca95f25dbf1dcef25f1b73acfe2912f374b159c7a8e6580d32b5975d51 |
| Art 43(1)(a) | Article 43 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 9 | S2 | 713a1d346e00f1f817060f81da7fad09efe3984bc7d0306c3bea9d1a5a9317e1 |
| Art 43(1)(b) | Article 43 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 26 | S2 | 1965cdd9c89a6edf6b358fa28e3bfc3ddcb5963e66c91fb6c598072173f6839e |
| Art 43(1) ¶2 | Article 43 | subparagraph | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 31 | S2 | 6c9f652676838d40fc349af3f40341636a4d8fa1244bce6f308b405aae3ec62c |
| Art 43(1) ¶2(a) | Article 43 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 21 | S2 | 12d6d2050f7a7295b1f41606fdff395523db9604a2d8bf30ecd0609df882787e |
| Art 43(1) ¶2(b) | Article 43 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 14 | S2 | dce91833037d90602258a371f2beb53cd99423199033a4beeef17228b27fd945 |
| Art 43(1) ¶2(c) | Article 43 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 16 | S2 | cab7919488dbee2222ac3aff0912327a0f03c7a2519deb086dd21e4bc05dc2a6 |
| Art 43(1) ¶2(d) | Article 43 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 29 | S2 | 9e4ad4f9efe2a0cfa69af1359653857610a40364203ab6c9c7e0af4d9f5978b2 |
| Art 43(1) ¶3 | Article 43 | subparagraph | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 69 | S2 | 492356b963b5debfc03b0e107cb15b59022ff726ea50b132b2292f80e56028c4 |
| Art 43(2) | Article 43 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 42 | S2 | a78c7a21948751a59745eefbccb68ac41abaa5a743a0aeddfb90ff95b6967452 |
| Art 43(3) | Article 43 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 | yes | 99 | S2 | a4b461250c3eca9d68f4963bc10f54ea62651f7f0b83664d8c41601235a15698 |
| Art 43(3) ¶2 | Article 43 | subparagraph | NOTIFIED_BODY |  |  |  |  | 2026-08-02 | yes | 137 |  | 6fb22178032f098f7bb251712f39f3679185e9fa60fdfb6fc5bafdb4fcddb4db |
| Art 43(3) ¶3 | Article 43 | subparagraph | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 | yes | 182 | S2 | 87c7928bf12ea5f7869de0a59a4305d8b3e354fd094c724475ff2bac72b11035 |
| Art 43(3) ¶4 | Article 43 | subparagraph | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 | yes | 60 | S2 | 15eaca5891b0ef93a4164576f4a8d4b39a993a426aaf2d1b5795cb60c1ee9969 |
| Art 43(4) | Article 43 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 48 | S2 | 2cd0d274aec6db6e6c1692a489454c699d02351fad042fcf0a2a51995549ab11 |
| Art 43(4) ¶2 | Article 43 | subparagraph | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 67 | S2 | b818cc3a20d4e377a01a4542d3fe05cb56d05d10471d2675f144e9f5a0f1d955 |
| Art 43(5) | Article 43 | text | EMPOWERMENT |  |  |  |  | 2026-08-02 |  | 29 |  | f5917a1f8624fef2e5f2da4d9c57d3d06c24bab158bfcc50e9f8b563ba3932e2 |
| Art 43(6) | Article 43 | text | EMPOWERMENT |  |  |  |  | 2026-08-02 |  | 112 |  | 6c6a2ad0c96cf820c56d71fa4c5637ce80f26a9ce238d28fa6c7baa6a241814d |
| Art 44(1) | Article 44 | text | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 36 |  | 533aa5fa7ea6733bbbc28c11b94142a7c7d5adcebfbfaacb088f60e3c50bf2a5 |
| Art 44(2) | Article 44 | text | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 100 |  | 3216d2559de4810ebf387f9452392449612fa45e2dfa81777e2ebc58604662d8 |
| Art 44(3) | Article 44 | text | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 75 |  | 8b8b1c37905e8ab8ed0ebfc507e7dd9529f9ef9477a231f0e33e259eedc0c608 |
| Art 44(3) ¶2 | Article 44 | subparagraph | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 17 |  | 61c6c6d24e0f3406db801997d447ed150dcbda8b09b42723bca837ae95b5a0fa |
| Art 45(1) | Article 45 | text | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 10 |  | afff88fa42e45b2a87259fa9ca881f7424f211fbec8c93e32e99750578323cb6 |
| Art 45(1)(a) | Article 45 | text | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 26 |  | 75886a5ad97c0ecd012dc7d88f9a27df760c37761631f944eae549f386f3898f |
| Art 45(1)(b) | Article 45 | text | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 28 |  | 59162393f4ea834ebaf05d6793243269fe2d1fa54cc4f5d0b7a60c7ffb53909a |
| Art 45(1)(c) | Article 45 | text | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 10 |  | 6884ac715cc6502f58afd7a139d9b7f279fd7cadbce69265d3ef372fd412b0f1 |
| Art 45(1)(d) | Article 45 | text | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 16 |  | 6a0e8ef66705a871d5b9dae544103e101d7aa63f42c14868cf096800e5729c73 |
| Art 45(1)(e) | Article 45 | text | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 22 |  | fe5968b212bc600e3c3abcaac3241250dc8cd2c02bbf1ce703832180be7f281c |
| Art 45(2) | Article 45 | text | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 10 |  | 4e0c7a5685ccba21813be17b155fea8efd312d860641b4caed7372d26edcbddf |
| Art 45(2)(a) | Article 45 | text | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 22 |  | 722872f540ea7380300f6c6f85adfa36632af99172a6234365985b0f6a8bf890 |
| Art 45(2)(b) | Article 45 | text | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 31 |  | 7c89e4ac6f60636e00cd49e611367355ce80d3338ecb0816b64b2c18d0a57ce5 |
| Art 45(3) | Article 45 | text | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 37 |  | f3f38b6805c915fdcda53a1a5b7e810fe926a3076b7b5c0dc55b9e749ae5151a |
| Art 45(4) | Article 45 | text | NOTIFIED_BODY |  |  |  |  | 2026-08-02 |  | 17 |  | 2ac9d6cd86368450d307b157126156c7091203232a750a221b9876b6951f94d7 |
| Art 46(1) | Article 46 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 106 |  | 6d2e5ae595ea94ad9508a1b0993241b836ecced73eeac7e0eef2979301a2f78e |
| Art 46(2) | Article 46 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 105 |  | ffff0af2a128871a21d35fcb3399ca2c4b902e0c9675f441b98661b2bcf03efa |
| Art 46(3) | Article 46 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 68 |  | f0c3cc9476fcbd96f849fc9112f947d6468ddb4425616853eb06d64af1adb196 |
| Art 46(4) | Article 46 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 54 |  | 2f3bfc8479fd64ac6a4504908ed5d6d1f22efed1009be6f7a055a4d66717acef |
| Art 46(5) | Article 46 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 125 |  | c6fae7fd490599562a1916ece429747583c188f0491b8241bd6ac0afa3775b6e |
| Art 46(6) | Article 46 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 21 |  | 44c182edcf59f10348f2ea1aea42a0f6cc7cacf215625eaf792a5d26596efdbc |
| Art 46(7) | Article 46 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 34 |  | b8b240cabc6cf1e5579a06c16e447fe5b27395eb735c2a7dad85c838fdee69b9 |
| Art 47(1) | Article 47 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 88 | S2 | dce3526efc503d14971c1e009e684a15c81e590d016158e4f91bef798d90b629 |
| Art 47(2) | Article 47 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 70 | S2 | 6689ebae9f88560516e6f04382638209a0a2dc2ac24fc8f63ceda60ff281ea4d |
| Art 47(3) | Article 47 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 60 | S2 | 2dbe4944c7d8098c55df0f36663d0a59b5eb0c0c7d9331fcf9e0bad5b1a3e922 |
| Art 47(4) | Article 47 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 35 | S2 | cc8c9cd3046b9e49de115bf41c2a0802bff0fab88fce57451d336888e1f7b8ff |
| Art 47(5) | Article 47 | text | EMPOWERMENT |  |  |  |  | 2026-08-02 |  | 47 |  | 1cbd810d7503afcd9c5c0be7c4731f7ef91a5459ea4888ba67adabab28cf56de |
| Art 48(1) | Article 48 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 20 | S2 | ea342989e6977e6bb8ae1a31904c989ef18a9991e984bee5e0bfe15246b09c52 |
| Art 48(2) | Article 48 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 40 | S2 | cecd1fab901b0d0d646ce49150e1240b0da9e082c026ce16994e502953d3231f |
| Art 48(3) | Article 48 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 46 | S2 | 27958c14bdf4ad8be5433cb2099c7ac6ed36ee9ee28296db8682c89b2aa55e3c |
| Art 48(4) | Article 48 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 78 | S2 | 70cd16a9ed2e1739702e6d68945a09b7c48d9f0d08abb4f869e9393aca9438ab |
| Art 48(5) | Article 48 | text | DUTY | provider | provider and HR | CONF | PARTIAL | 2026-08-02 |  | 38 | S2 | d09476dc3cdd9dee5cee1d58cf82f5f9e29667981bfd81ee11392dee087a894b |
| Art 49(1) | Article 49 | text | DUTY | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL | 2026-08-02 |  | 55 | S2,S3 | 6def58bcb8e3f9773f8bc94247db20c7db50c7a1c01ba9a093876da4c7ed0843 |
| Art 49(2) | Article 49 | text | DUTY | provider\|authorised_rep | (provider or authorised_rep) and HR3_exempt | ACT | PARTIAL | 2026-08-02 |  | 50 |  | 26d08c6594f534bfdeb9d07dafcaf9e4aaf80d51b8d11c4979c3cad65386fe8c |
| Art 49(3) | Article 49 | text | DUTY | deployer | deployer and HR and PUBLIC | ACT | PARTIAL | 2026-08-02 |  | 64 |  | 2d40228da1f626168226e895c6c7e571d6e91546074880840a673f93e30e02a9 |
| Art 49(4) | Article 49 | text | DUTY | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL | 2026-08-02 |  | 68 | S2,S3 | 2cecb4aabd10bbb1cbca763767e42470cb5ac48051c3241cad187bca2886b0c8 |
| Art 49(4)(a) | Article 49 | text | DUTY | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL | 2026-08-02 |  | 18 | S2,S3 | ee91f784f73262210fe02356c6fe8d8c7f689aeb4ca5a7f47aace8f214b9e66d |
| Art 49(4)(b) | Article 49 | text | DUTY | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL | 2026-08-02 |  | 14 | S2,S3 | 100e345834feabc115a1973343e4fb18d66bd78cfb4d6802e6ede6eb609b8065 |
| Art 49(4)(c) | Article 49 | text | DUTY | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL | 2026-08-02 |  | 9 | S2,S3 | c08881e07c931ed8e7b1602256288edb9eae1205e479e55782e09d7e336d5f47 |
| Art 49(4)(d) | Article 49 | text | DUTY | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL | 2026-08-02 |  | 9 | S2,S3 | 2ac10077046cbfee9451600bd74401731dda19a202c92858ef40878b78bf3b74 |
| Art 49(4) ¶2 | Article 49 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 |  | 31 |  | 499956744c538680153fef540569da5cb83b7e49378cd54473b668b385f535b6 |
| Art 49(5) | Article 49 | text | DUTY | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL | 2026-08-02 |  | 17 | S2,S3 | c3419f9f1b6a723fc1c090cac4ca5ed2986ed81cbf75b622b9c26fc30c90f9e2 |
| Art 50(1) | Article 50 | text | DUTY | provider | provider and T50_1 | NOTICE | OPEN | 2026-08-02 |  | 110 | S1 | 13e33c1ce1f4351bf61e14c66d490ef707f3562c59022f7fca469f200dab6dbc |
| Art 50(2) | Article 50 | text | DUTY | provider | provider and T50_2 | MARK | PARTIAL | 2026-08-02 |  | 136 | S1,S5 | 8696851c078196b8c8bdbe6d0436336a58ae0df6eeafc6ec85abda71866264eb |
| Art 50(3) | Article 50 | text | DUTY | deployer | deployer and T50_3 | NOTICE | OPEN | 2026-08-02 |  | 90 |  | b726a362dbecf158c07692aa95726563b473ca384006decd200d11361d29f440 |
| Art 50(4) | Article 50 | text | DUTY | deployer | deployer and T50_4a | NOTICE | OPEN | 2026-08-02 |  | 102 |  | b69cd8cddcc1516b95bb5f8bbfd4b6b3b755b63f8d122aacee783419b271f0f4 |
| Art 50(4) ¶2 | Article 50 | subparagraph | DUTY | deployer | deployer and T50_4a | NOTICE | OPEN | 2026-08-02 |  | 87 |  | 514cab264b5fc4ace1f644b12d9313c49a577032a6c8f6e59e6ab058592c3881 |
| Art 50(5) | Article 50 | text | DUTY | provider\|deployer | (provider and T50_1) or (deployer and (T50_3 or T50_4a or T50_4b)) | NOTICE | OPEN | 2026-08-02 |  | 44 | S1 | e59081b95d6dc86e62321c1ee030daa0cc9b88d9892b0ed839bccb961e62fce8 |
| Art 50(6) | Article 50 | text | SCOPE |  |  |  |  | 2026-08-02 |  | 37 |  | 8d1384467b8806ee90d7ab605a4742f64cfaa2b4c896ca8c7f8b2fb14cce2c09 |
| Art 50(7) | Article 50 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 121 |  | 9a220ab2ec2551852b7c13893126386632a598bb8b920f56afcd25c72e73f737 |
| Art 51(1) | Article 51 | text | RULE |  |  |  |  | 2025-08-02 |  | 23 |  | 4cd5f97bce707699dc3726d65448aa37b97a400a753a1f65898a00020fc7c9cb |
| Art 51(1)(a) | Article 51 | text | RULE |  |  |  |  | 2025-08-02 |  | 19 |  | bf7143be738cd6567291b9b728eca526b01e644cbf1a924a8ffd712b127222d2 |
| Art 51(1)(b) | Article 51 | text | RULE |  |  |  |  | 2025-08-02 |  | 42 |  | b3b92137ae91c88abfe8c07f0e6dcb93b6fe7c9fd5e39cdb2cc553e77e8b8e72 |
| Art 51(2) | Article 51 | text | RULE |  |  |  |  | 2025-08-02 |  | 37 |  | 0a81bcca1f0909e2324e6d0c81ef117db613a04c441d3d87570915cd56638e08 |
| Art 51(3) | Article 51 | text | RULE |  |  |  |  | 2025-08-02 |  | 58 |  | 6b642235cbede9ec6a404dba4950fbc3e8196c7a297226426daa34b5e2b2ef3e |
| Art 52(1) | Article 52 | text | DUTY | gpai_provider | gpai and meets_systemic_threshold | ACT | PARTIAL | 2025-08-02 |  | 93 |  | cf3c848d23747dd5d6e5305464f6b0ad9f2ee9174b7f5fd4b3738f70781c88fa |
| Art 52(2) | Article 52 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 63 |  | 4996e0cca5f82f7ab56f6d2004ce7baefb4ad6d07cecc31debc2f30bad1446ea |
| Art 52(3) | Article 52 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 62 |  | 062e543da8a2ee0bb7e0ff4adf01dad329d12f459ad29a772c1d516a148aa7b5 |
| Art 52(4) | Article 52 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 39 |  | c20e904c14c2413e3fbf6cb7ea24d8b3ccd1278dde0d73101c4c7cd1e70a6e06 |
| Art 52(4) ¶2 | Article 52 | subparagraph | AUTHORITY |  |  |  |  | 2025-08-02 |  | 30 |  | 8f798229be22e03aa5ad344bb44cbb442af0a5444e9130b0e8d25db312113c04 |
| Art 52(5) | Article 52 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 122 |  | dab1fbee7320c54c41a82ceb4338fcc4f75fa6bc010cc0821e38c82058e05428 |
| Art 52(6) | Article 52 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 50 |  | 8ae1b8d0dc0d38e24f2be452918b71313d2dd547fec09f88e61b92d6d4e50231 |
| Art 53(1) | Article 53 | text | DUTY | gpai_provider | gpai | DOC | PARTIAL | 2025-08-02 |  | 6 | S4 | 841d433f4dec4a6a6b91926355301765ed6211852d964331728851973a3ca164 |
| Art 53(1)(a) | Article 53 | text | DUTY | gpai_provider | gpai | DOC | PARTIAL | 2025-08-02 |  | 53 | S4 | 0101b7b55177edc152a905f7efe578bcf5b25eea55bc506443806fb66ac4c32c |
| Art 53(1)(b) | Article 53 | text | DUTY | gpai_provider | gpai | DOC | PARTIAL | 2025-08-02 |  | 58 | S4 | 2bce53d0d9b0f25c11c61f91f2f4a050128b944e67d2c2f18dfbbde0491f48a7 |
| Art 53(1)(b)(i) | Article 53 | text | DUTY | gpai_provider | gpai | DOC | PARTIAL | 2025-08-02 |  | 31 | S4 | 88ec2ab813c134057fa01d5a6293163f49e4b6c7d37a5ad3bbbbfeed22ad1fb8 |
| Art 53(1)(b)(ii) | Article 53 | text | DUTY | gpai_provider | gpai | DOC | PARTIAL | 2025-08-02 |  | 11 | S4 | 6f0f441cbc6814ba1c169e419957c98df109f4dfb207f875182e2974c8c4c58d |
| Art 53(1)(c) | Article 53 | text | DUTY | gpai_provider | gpai | DOC | PARTIAL | 2025-08-02 |  | 40 | S4 | 7d752ee5f417a5e58dd6a2078d6d8505e961d75421b8a87eae639153bd0e4db6 |
| Art 53(1)(d) | Article 53 | text | DUTY | gpai_provider | gpai | DOC | PARTIAL | 2025-08-02 |  | 30 | S4 | 1632b4fcf65d91903b28959b5c6f4eff1fe04a5fa5488eab936fa42de4baff62 |
| Art 53(2) | Article 53 | text | DUTY | gpai_provider | gpai | DOC | PARTIAL | 2025-08-02 |  | 74 | S4 | b38d7df5baef71c284acb9e4c2bce0a947a9e744de8fb8a0b8b5bfd060ba16b8 |
| Art 53(3) | Article 53 | text | DUTY | gpai_provider | gpai | COOP | PARTIAL | 2025-08-02 |  | 29 | S4 | 85c1750a7f087641c80a76b291c11105719060a5dbddab65c52678d7d2dd4b6a |
| Art 53(4) | Article 53 | text | OPTION | gpai_provider | gpai | DOC | PARTIAL | 2025-08-02 |  | 93 | S4 | f6ad71e4bea7c3079c3f47cfc018f0bec9e4de6a65ca9ae66f17d3f0af583f43 |
| Art 53(5) | Article 53 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 46 |  | f60cb0fff85e0d27460da1c13c8d8c76c75a104a930f469c9a01c6ab6a0fc7d5 |
| Art 53(6) | Article 53 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 25 |  | 337e36bd183e7ea4ee2482bdf5234c35ed88676948efa63d662668f8c253db5e |
| Art 53(7) | Article 53 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 26 |  | b00b8fdd22d3aa1fa43d777736bd5130e3d6517199c3d0c68c1ff6e3148cc38a |
| Art 54(1) | Article 54 | text | DUTY | gpai_provider\|authorised_rep | gpai and third_country | DOC | PARTIAL | 2025-08-02 |  | 30 |  | a71cb8c2c6a243e0b7cd2c323d4e6115858caf104b1ef217b0008f60b0696fe3 |
| Art 54(2) | Article 54 | text | DUTY | gpai_provider\|authorised_rep | gpai and third_country | DOC | PARTIAL | 2025-08-02 |  | 19 |  | 9e642bd51c924ea86e0bbbe4a2ea270493da18fb2a6cdf97527b23e5471ea40f |
| Art 54(3) | Article 54 | text | DUTY | gpai_provider\|authorised_rep | gpai and third_country | DOC | PARTIAL | 2025-08-02 |  | 60 |  | 78dd323280db239ea92801d5c390d4e2ffd7c35591c74da0f9529b14a32aa7aa |
| Art 54(3)(a) | Article 54 | text | DUTY | gpai_provider\|authorised_rep | gpai and third_country | DOC | PARTIAL | 2025-08-02 |  | 32 |  | 280267bc0c1202aebccdaa0d16957b9e51bc1b7ffb5731aee34c1f65d50337c2 |
| Art 54(3)(b) | Article 54 | text | DUTY | gpai_provider\|authorised_rep | gpai and third_country | DOC | PARTIAL | 2025-08-02 |  | 51 |  | aa2a7f1b9413851aff4121f64ec24228158f239e3a7135e4553102a3a57ada24 |
| Art 54(3)(c) | Article 54 | text | DUTY | gpai_provider\|authorised_rep | gpai and third_country | DOC | PARTIAL | 2025-08-02 |  | 31 |  | 4c57481691f19ac28ffa41b78ab39e70cd9ddd846e148480e18f1597867a486e |
| Art 54(3)(d) | Article 54 | text | DUTY | gpai_provider\|authorised_rep | gpai and third_country | DOC | PARTIAL | 2025-08-02 |  | 44 |  | 0e4b265f5deed93ffd69c5a66cdb85ab5ddf6bc2275697293c56dca01e53f2df |
| Art 54(4) | Article 54 | text | DUTY | gpai_provider\|authorised_rep | gpai and third_country | DOC | PARTIAL | 2025-08-02 |  | 36 |  | e16c753fb403c2102ff7d62382d14c684346b8910a2eb03a4bcfe933aec9daa8 |
| Art 54(5) | Article 54 | text | DUTY | gpai_provider\|authorised_rep | gpai and third_country | DOC | PARTIAL | 2025-08-02 |  | 50 |  | 12903225b6b541b700280a7805bd385e9e5f96f2a321a170afe65be83b2ee8ea |
| Art 54(6) | Article 54 | text | DUTY | gpai_provider\|authorised_rep | gpai and third_country | DOC | PARTIAL | 2025-08-02 |  | 67 |  | 11cffeda787a66e15b868f3e4aeef63036529a40c6c3fa4c3ac5204fd55aac12 |
| Art 55(1) | Article 55 | text | DUTY | gpai_provider | gpai and gpai_sr | DESIGN | PARTIAL | 2025-08-02 |  | 20 |  | aaf55b8240aa34333f5e3e1bf17bca6a9196fd2ee0655d7fcd9f949896ee26ba |
| Art 55(1)(a) | Article 55 | text | DUTY | gpai_provider | gpai and gpai_sr | DESIGN | PARTIAL | 2025-08-02 |  | 34 |  | 86defe8b667d0912e299139557249ca6881df60ebfb29300892e2822e4628474 |
| Art 55(1)(b) | Article 55 | text | DUTY | gpai_provider | gpai and gpai_sr | DESIGN | PARTIAL | 2025-08-02 |  | 33 |  | 847ce296a5698a483c82712754a259fe014b5417095da7e4e8ff2dbff3fe88ed |
| Art 55(1)(c) | Article 55 | text | DUTY | gpai_provider | gpai and gpai_sr | ACT | PARTIAL | 2025-08-02 |  | 32 |  | 1c3afb657c97c87921ea145a445ce67aa7d6eed4d45789bd5054f500a05502b2 |
| Art 55(1)(d) | Article 55 | text | DUTY | gpai_provider | gpai and gpai_sr | DESIGN | PARTIAL | 2025-08-02 |  | 22 |  | 0be01297d3cc458e466408ca90868a55088537c05cd78449ddecab9e2a22edf6 |
| Art 55(2) | Article 55 | text | OPTION | gpai_provider | gpai and gpai_sr | DOC | PARTIAL | 2025-08-02 |  | 99 |  | 04d3e61e3e08997aa343f791133baf6d83d377d9c3c3091bea6d7f83d9ef8085 |
| Art 55(3) | Article 55 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 26 |  | b00b8fdd22d3aa1fa43d777736bd5130e3d6517199c3d0c68c1ff6e3148cc38a |
| Art 56(1) | Article 56 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 33 |  | 932f3a3340db2351a8247687210e3d3a124c1f7b5720b5a1033511112b0f9707 |
| Art 56(2) | Article 56 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 31 |  | a5129a4da828ffbc1ffd5492f2243945091eb813d15a557187cfc7c0fe4cdf46 |
| Art 56(2)(a) | Article 56 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 28 |  | de58af71ae341f5f68ed61e5a7fcba49e9d23df49ca79cfe0676426f23140af7 |
| Art 56(2)(b) | Article 56 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 14 |  | dbcc71c27323a484fecc512dc188e0fd5a97cc97da513c08f08ebc45469b8842 |
| Art 56(2)(c) | Article 56 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 19 |  | c55678b48d91cd4c0f398c88c1ec60e928a8b3fcb698cde310db24ed7c2bba8b |
| Art 56(2)(d) | Article 56 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 65 |  | 0ff68c8a89aa414a26cb3296f0f8d622ca5d990c4d220e8e0198aa6d1bd2a5da |
| Art 56(3) | Article 56 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 47 |  | e91a4611cd5f4c5e5d247f26f0aef38edb9b65816316f93a0a236290284c3461 |
| Art 56(4) | Article 56 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 60 |  | afb9b5a60b394bce680ff4926f6dd6aa582ad45abc668926e11a5fc69d7d4ed9 |
| Art 56(5) | Article 56 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 59 |  | b0625e4dd00cc5b374edb259de452b58963c2971536b3f3017d1c2d87abc5390 |
| Art 56(6) | Article 56 | text | AUTHORITY |  |  |  |  | 2026-07-27 | yes | 86 |  | 9c19ed629d5bdd2dcb7fb1b963a09f18069f85ac989e4509632c29c88432f9f9 |
| Art 56(7) | Article 56 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 52 |  | 9827ad8819398d600f69fd325cc8424029998b4697f9506dfc215be516305ba4 |
| Art 56(8) | Article 56 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 37 |  | a7d7aecf09793bc4976d29f93f60d8362af3a4b25f06bd7dc873a384822907bd |
| Art 56(9) | Article 56 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 28 |  | 1c3aa8ec05abebb2b1f54a1b5fde346f097b75ff0600faaa2a071d8aaff02f50 |
| Art 56(9) ¶2 | Article 56 | subparagraph | AUTHORITY |  |  |  |  | 2025-08-02 |  | 83 |  | c93fb2710ed5d72578e0b69e1b4a6395c4adfa4fed17b0799e0cd9b947b377ad |
| Art 57(1) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 59 |  | c2f85b127c34702c05dc4ac29c6662cb9ddc97861bbaa2d15e33e13ac67f3f99 |
| Art 57(1) ¶2 | Article 57 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 |  | 34 |  | 89bd6544f1a84a92f3309173dbe50971f965a729028d594f80429e3b162ff9ed |
| Art 57(2) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 24 |  | 5596fa424f4879832ee0d309729869272c7b633536d5e642346106d00ad6c1da |
| Art 57(3) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 40 |  | 7cb5ad6890140e41c730e8b8399f14b177210eb54007ad182a59dcfc30a3ca8a |
| Art 57(3a) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 84 |  | 43398775a2de4c68b74b13d436b7c242dfa60cb758e533fa65f71f340ca50f75 |
| Art 57(3a) ¶2 | Article 57 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 36 |  | 32e0f45708f88b2ac84186bc3898b07ebad6881d8c27b9646fb07d3542a30c29 |
| Art 57(4) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 88 |  | 16417da6614f73e5ed3dbcf65699ccd443467c0b7fd6391574ad9871630d9c8a |
| Art 57(5) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 96 |  | 02f73a290b396ff41a8ff622e5874644869457c8f396fb430061c98d876cec00 |
| Art 57(6) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 57 |  | 2b8b1fe19c10406ca9f74bd6780126147622da92f81d62d5546c8f44455ad7fd |
| Art 57(7) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 32 |  | b4ca25967b04afb4bbd10c435be40c3ef76aea117f9328284703e1b12c3dd16b |
| Art 57(7) ¶2 | Article 57 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 |  | 116 |  | cddd5dde13d4cdd883bd83ed8253f1b311952a97d0410e355a51292bd173182e |
| Art 57(8) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 78 |  | b906494dd66a33bba4109828605f3b4916fbb40b5f939d5b07eb967d5f4a50d2 |
| Art 57(9) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 14 |  | c99fd3e991c0f80483d339c36cf3b85150ebaa4f41a90b8d5c264f93fdf1b7ff |
| Art 57(9)(a) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 19 |  | 669e18fa4b203ec9848dd2179d261d0f6b112438bbd52fd59a4bf1440a0c43d7 |
| Art 57(9)(b) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 17 |  | dd2c4b5d8b60c15089ab6379525da7564060deb314c5d3bc4529f8f0852e0db1 |
| Art 57(9)(c) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 12 |  | 0ab19a9ca3839ddc25fb3b5cd5244a9af244f7b365550178987f0d80d8defb04 |
| Art 57(9)(d) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 5 |  | c762ab2555c1e5c9ad8684d7074a1c60520b39cb3e6a3798324be9d0cabb90fe |
| Art 57(9)(e) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 21 |  | 64907deeae54aa0ef2c996a2287e8f515283d5d3380c901ef5458c395ddc22f6 |
| Art 57(10) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 78 |  | 15124cb4dffff2c97e7200e472b2a4d27e149a987b4aaf609221f97a0a876ec2 |
| Art 57(11) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 130 |  | be7c41f8bdbfcf1e49bd12e26008207cb6456e67476e943b52686f0f51574c47 |
| Art 57(12) | Article 57 | text | RULE |  |  |  |  | 2026-08-02 |  | 121 |  | 538c38431c567ba94ce9703e89db8791f556a51ffdf9a21d1c54feaa963826bb |
| Art 57(13) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 24 |  | 247e63883ed6544b275df026ab42eabf9005b38e9bd0a4a30adf21fb9e33992c |
| Art 57(14) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 54 |  | a23555c8ba84a52fcf911e449897875d9b4faa8528af36b130d0c57b1290f688 |
| Art 57(15) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 59 |  | ff8fbe185ece80e6a3bdda2926f1d019622313e1ec02dbe49355c54d6470434d |
| Art 57(16) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 133 |  | 5849c283b4016392f546c558b554f1870a880d34e0d60df27d40bcadcfcdb663 |
| Art 57(17) | Article 57 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 69 |  | 72c0f8c123d3c039c82e282f6ad42bc76b879e99097830ae5dd885c07773aff5 |
| Art 58(1) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 43 |  | 1c5029abcdc8cd1de6cdf4a5916a05f4d164b81080f92b13c3b6b61b14076777 |
| Art 58(1)(a) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 11 |  | d9cd5d12b1d798b43a1164e94eb05012012aa37048483b45a03a2355dd6d585a |
| Art 58(1)(b) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 23 |  | 44d25b0340993c77ca95bce4c4a40cb827cc5ee070fd7190e5d91e26c020fa1e |
| Art 58(1)(c) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 8 |  | 4311e0fa1b359101fb12472598472bcac039f747e50954b1761ce917594b0aa0 |
| Art 58(1)(d) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 42 |  | 205b778462e764bb76ca1548dd6ca87e77b739a9f37589b7e12f712f8000ae20 |
| Art 58(1) ¶2 | Article 58 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 |  | 17 |  | c46222765c3d0c26ba22fbc93500af9df9389b9a36ae8b9c1d3272d8c545e5d8 |
| Art 58(2) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 10 |  | bf6271256ad763793c0ac500377ff7e1796fa1a7ca958da25d5f913e35955bb4 |
| Art 58(2)(a) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 45 |  | e3e8275e07a16b33bd25e1afe29602f0bd0ff0aa800fe72a800082395db5cb96 |
| Art 58(2)(b) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 33 |  | 6d25c4426ac6111e04421bbb3770fde51816722bafd40db98cbbc6965a807955 |
| Art 58(2)(c) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 30 |  | 78c9dd8543078eaf2eed9e010a3357e0738bb53a5bf7d214810bdc83b0fe2b58 |
| Art 58(2)(d) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 32 |  | 594a134b5a6ce4750abfd4e97d66a5ac93231b2fa231225d0123e432aa78b98b |
| Art 58(2)(e) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 41 |  | fe57bb63efa96ffe62c96f86f8f72e5c37fb56a6d122d5825a8fe1fb93079bc5 |
| Art 58(2)(f) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 58 |  | 7326e7d18b7db200846fd181c6b12d25f45187c23567c150bd8267a45a8fccbc |
| Art 58(2)(g) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 84 |  | c0bb0ea251a8d4aeff042277a448aa8ca2df9098708638a9dea77c3ce2a989e1 |
| Art 58(2)(h) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 33 |  | c6835822f5a7c46ff3ee2bd7aad2eafd8dadb16f9759cfa0048ee66fbbcd3b70 |
| Art 58(2)(i) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 45 |  | aed21b992c367f6466fefdb0bb36fbabe9269cc685fbdfacd13bb79318965366 |
| Art 58(3) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 53 |  | ab732262dcf7a5643493304a7ff1f6e26b729c4e9becb9e7894900067f71e468 |
| Art 58(4) | Article 58 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 76 |  | 455aeafdac899ee042b89f56f0371a20dc2564bb4325f44e4c6b2248bf2be4c7 |
| Art 59(1) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 38 |  | 95e9295d2e89fd6e6768431c067e3b55265e4876ce2ef735bbebd329549d0fe4 |
| Art 59(1)(a) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 29 |  | 58cff238bc3a97ebe578021e308074912f989c0d0322446d69eebe546783b790 |
| Art 59(1)(a)(i) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 19 |  | c141aeca05087e79b67700b361b08b9ea5244774eb011a024b85fb1270ce9c01 |
| Art 59(1)(a)(ii) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 28 |  | 5ba58c181f7b12089f67a2a13b1fb5e36038f0e8060ee2190d540f3ab2839535 |
| Art 59(1)(a)(iii) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 2 |  | 1c3aa3c5be2fd234b60179142bf5ea7f525032be6a1cd9d9ea62ae46168e8130 |
| Art 59(1)(a)(iv) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 12 |  | 427902495ca2ae3ff96a399a82408541d85875e31f1158bf3c8c754436e11048 |
| Art 59(1)(a)(v) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 9 |  | e2dc0a02556845ccf03b989e9269d839f940b9196b9a259e4d87fb81fc610b90 |
| Art 59(1)(b) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 36 |  | 374d9cd74ec398daba0acce596e5a2857dca0b06ce77f7f9f39c5fc6c6940f8f |
| Art 59(1)(c) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 60 |  | 0777d79ac9621b30302f4fbb62a242b25103dee9db1f7a389c482f953165e886 |
| Art 59(1)(d) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 39 |  | 311f5178c09069e336b6c82c9024796f9b75f0d9bd7d265c3ee9a306d0f2a56a |
| Art 59(1)(e) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 29 |  | 14c7c9e700c83c7b6a1dff8222b60654e87bd0c87435bb73f3ed6ece26f1067d |
| Art 59(1)(f) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 41 |  | 2f82ac6b603d54b738d6c3b99137209a5184cfc614c9780f4cd480b26958fad5 |
| Art 59(1)(g) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 42 |  | 4a7966778eae3e911cdf5fa88d9477323b32913a2fae495fd073035b6672b289 |
| Art 59(1)(h) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 33 |  | ba6250de6a60807456ed8e896ba67414381acb431918b7a20a9371debc9de18d |
| Art 59(1)(i) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 38 |  | 906dd6c4d0f468b66ce7f55f1d4049f9b8ff115037784a10fb765e5834f40aa2 |
| Art 59(1)(j) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 47 |  | 1a4fccbb552c10743a4033eddb1f473a05b359f6c592880b1b77b1f9efbce02f |
| Art 59(2) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 69 |  | 770861d1ab823155b375fb995cff6217b1a33a11ec4255b6b6ae8c564c9f40f5 |
| Art 59(3) | Article 59 | text | OPTION | provider | sandbox | DOC | PARTIAL | 2026-08-02 |  | 75 |  | f96e6782bc817c365516ce0f1359fa8e716ab5b954673dca4b9a2660ec85ae78 |
| Art 60(1) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 | yes | 65 |  | 27881b890374e2dcba5ceb8d501ec27e2a8bdf8bc63d2f646821b663bddfd97e |
| Art 60(1) ¶2 | Article 60 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 |  | 34 |  | 902739c464a81d866018be8c028ea977383e33b23b2bf07c464c36d1499779a8 |
| Art 60(1) ¶3 | Article 60 | subparagraph | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 34 |  | da469bad27f1c45a76584083ea25b133b4bca77aa5a2c24e5d4fe6abd6d31ee6 |
| Art 60(2) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 | yes | 66 |  | 63003ed9269a1a422aebcb25a7976ae5b4bec76ff3ac33e5c9f0c5c29ecb7545 |
| Art 60(3) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 29 |  | 97725150cf3fccdca29b08a558f93e532120a7c3486a34d23884a5f0bdc40766 |
| Art 60(4) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 21 |  | cd688a99fbdaf349eb5bc29d3ae880c84a621156a9b1644965dbb57ad8e02ad7 |
| Art 60(4)(a) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 35 |  | 9ff156107f042593ded0c8a9aee5bff092919458d12a1348beebce4b0c7aaa1f |
| Art 60(4)(b) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 85 |  | 659f645481b8b46e263a51f981b43f401fbba659c17304ef893767dd3c6e7552 |
| Art 60(4)(c) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 176 |  | ef37b35e2b01e4371d01da43adec20b5913fe489b88ec4caa407ac4a1285ae42 |
| Art 60(4)(d) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 29 |  | d62952442269802e3092c2d86146a975cb9e6aa7c18864a28dc22a6fb510cf9d |
| Art 60(4)(e) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 32 |  | 050a551d86f8b99dc73307dbbd2fc1eb0c9eae218a03bab19c67028f0de3e9d8 |
| Art 60(4)(f) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 62 |  | 2cfd3dbfe8a39dcd59d9a6b3db7f9a7bc8f1823b02e7c2acfd2b2f53ede2a0dd |
| Art 60(4)(g) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 25 |  | ac1a07407383582c814635e609ad1b62f152691b6af38d412dae13f4f5f43d9b |
| Art 60(4)(h) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 104 |  | 2309fe91b46ddf18efd1ee45436c270863d1f2c0ee2fc41dc0b8ab53d537fb60 |
| Art 60(4)(i) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 74 |  | f671e6ecbe03672060bc8eba1ceaf8c5df55df7e3c42a81ed98e111d5d9db2a6 |
| Art 60(4)(j) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 45 |  | 707014e4032485631409d8e58b53a2750e37ebc76bec035f0ad4cec8652e13b9 |
| Art 60(4)(k) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 15 |  | 0efdf805b1eb31ecf615d13359631d3fbca0439b1822ca4004fdae9a543adbdc |
| Art 60(5) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 66 |  | 38f5bc590eb00a0256a1ba9ec1edea5b4986379d1c4fe20b49a3fdda982adf4a |
| Art 60(6) | Article 60 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 71 |  | 4af750b3bd5c1feabc621d2b7511014ee4a45da73afbf27a12c71fa45d96eee7 |
| Art 60(7) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 85 |  | 432eb48b9727593ce1d4a1ca054b8edbbc0278055d54c2a5014461761faaf71a |
| Art 60(8) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 43 |  | f95cc23473a9651866e8d7f633c33848903c21160660e864c3eecdec3914b0b6 |
| Art 60(9) | Article 60 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 29 |  | 21a3e1abc844a9e06893d219db40e8cb53816765fcdd578798ecf7340aedd596 |
| Art 60a(1) | Article 60a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 67 |  | bf554e4315e72853d2e79c9b8f143f4c39ac70ed40748481902bdee5c41beca4 |
| Art 60a(2) | Article 60a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 22 |  | 36c59a53e0575592c6faf035f733dd44837186fdb72e31719ace524ab4cb6124 |
| Art 60a(3) | Article 60a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 38 |  | 0c5efaa650be965fe86180a922ba61032ca3230718959a9b016eb10b70d1a086 |
| Art 60a(4) | Article 60a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 93 |  | 27e60d67d5bfb8d5b45be8c99140cc3c9f5a5d3e53f4a45ed19b20f96fdfac70 |
| Art 60a(5) | Article 60a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 21 |  | beea324cf0032a077a5ae373e5203e016e8ef562859521f04cde7799a0499b58 |
| Art 60a(5)(a) | Article 60a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 40 |  | 12dff10f60e8db7ba7b60228d6b6b0b7868a23fc5ad68c99d3b6062d5358ed21 |
| Art 60a(5)(b) | Article 60a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 54 |  | a260b716df4c68ab1ed895d184aec02ff342213124daf75cf6be0de2d5c90dad |
| Art 60a(5)(c) | Article 60a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 6 |  | 7fde37cc2b1be79677113b57b246b97328493f5b1ba785ee223f791d18486eb5 |
| Art 60a(5)(d) | Article 60a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 12 |  | 0616e059d27113b5d301dc953ce1d227afd04b8a4fee328d9766062bdf51f3d9 |
| Art 60a(6) | Article 60a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 51 |  | 45b1c58af46c1b59c75ee1b1ba46b2e95f6678c3dc443db66554d23414f09fdd |
| Art 61(1) | Article 61 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 45 |  | 3396104ca37dc9cacebac15a2c93dde2070c67380d4aa5662e8496a502bf1f1a |
| Art 61(1)(a) | Article 61 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 22 |  | 4b54b0262177c3e835859350ba878eebabc84cfe87dc7cd388f4e894315e8a43 |
| Art 61(1)(b) | Article 61 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 24 |  | 157109a2e169271232ab9eb9e6254e9ecdd6e1eb9d8faf80eaae58bb49e0232c |
| Art 61(1)(c) | Article 61 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 42 |  | 9cdf23b6599be0ef52d742970b20794e18aaf98e4dc0521acbf02ff4e345dc59 |
| Art 61(1)(d) | Article 61 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 19 |  | 846459fe53a2d2df7fb5a989152164829b85eb93457caf2eef987198b30c35b4 |
| Art 61(1)(e) | Article 61 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 38 |  | 77a9877bb81b7e5ec2653dafe50f5220204123ff3b1bc226e1349ce7e6bcfe37 |
| Art 61(2) | Article 61 | text | DUTY | provider | RWT and provider | DOC | PARTIAL | 2026-08-02 |  | 23 |  | b6d1378218cab320a409ee04379df7c83f57e39411e35343201c4071c7f3c3ad |
| Art 62(1) | Article 62 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 7 |  | e7f83791d2f64547da09f1109d7a23899a22dcc9cf66fae3a071b04099915e93 |
| Art 62(1)(a) | Article 62 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 70 |  | b75141ee1ba82e3a683b4f3e6e31da4220b43111fbeafeb82b2c840e7a45168b |
| Art 62(1)(b) | Article 62 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 28 |  | bb839411ab4881c5337a933c5e7e5c9776a44206caae9bdaf46296887f54a47d |
| Art 62(1)(c) | Article 62 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 46 |  | 6e3321cb263738fdb1e7bdaf9987b5c45d7881c7fa2e5b2f22a5e60073d34f8f |
| Art 62(1)(d) | Article 62 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 14 |  | 2a864edc84f0f13ae8a2305e16ff9f3eef51f738d7767256d554618daf318eaa |
| Art 62(2) | Article 62 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 39 |  | 340510bb71bc15caca8c88d09440958840faf842e25b4d0ffcd5df8aa5c4b775 |
| Art 62(3) | Article 62 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 8 |  | 79df28b07195da1cb72955124656ef757f48ae3cb619675d6f6465d7e769a8b3 |
| Art 62(3)(a) | Article 62 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 17 |  | a4908d4ab64b96e2535babda1ffaf9e953d1ee1a6333ff508aae9937e7b09a80 |
| Art 62(3)(b) | Article 62 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 23 |  | f9e9ee0601ac8f85e181abc7f719ceef7c12f83e5644e4d81bc31ab403c109d0 |
| Art 62(3)(c) | Article 62 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 14 |  | 04e172fc3e66decf3d76c64d10319a5128f19853dc29805d6e1fde08ac7103b0 |
| Art 62(3)(d) | Article 62 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 17 |  | 17156ff4366e70500f8305d82f7e5a014731be92ca6fd66aba98ef48a2bb155c |
| Art 63(1) | Article 63 | text | OPTION | provider | provider and HR and sme | DOC | PARTIAL | 2026-08-02 | yes | 88 |  | 8048451d109139414e07324022e9c388cd256cedac56f71673b0e7fe3e6a30d4 |
| Art 63(2) | Article 63 | text | OPTION | provider | provider and HR and sme | DOC | PARTIAL | 2026-08-02 |  | 40 |  | e96009cefa45086cb3decfb834df84c72249b324ab58dfabfc08551cf9566623 |
| Art 64(1) | Article 64 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 17 |  | 8471200ba12c3f5ac9f2c0df9debf07a4be1f2c1ec41d87d736534575b615291 |
| Art 64(2) | Article 64 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 16 |  | 8e2ccf5a40408547df8f2f4f6094353d54fadbddb756fd547fe4d318b658148a |
| Art 64(3) | Article 64 | text | AUTHORITY |  |  |  |  | 2026-07-27 | yes | 31 |  | cbb665692becf97370b38f9cd508d6f805483b8dd7f44b74ee2a334579d56fc2 |
| Art 65(1) | Article 65 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 10 |  | 034f3a4d3a8c00564cb494adc06415c88e013e414b1d679328d2ea41efbbfb58 |
| Art 65(2) | Article 65 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 67 |  | a22d72c66c8faf8389248b434e4ec80df9164ddfb174c654ced6861b574298f6 |
| Art 65(3) | Article 65 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 17 |  | 2d39d4d1a18325d0c64b0b70d1b967192109fdccd77875bf9ddf9777f85b5301 |
| Art 65(4) | Article 65 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 10 |  | 817526a7c9fb6d09090523b1149414012b68283320b9587d78b58b565f8e1e7c |
| Art 65(4)(a) | Article 65 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 27 |  | 4869671d715ca530beb360ccbe906df5afb022e8474f8053054a2d01f67bae2c |
| Art 65(4)(b) | Article 65 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 26 |  | ea436dd3256d2de5de99feaafe8d1e7bc8ee80301525281387a9386367e14992 |
| Art 65(4)(c) | Article 65 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 41 |  | 24bb25cbc7dc43105be75d1b3b0943020d47b1086baf01dbe31abf0978318626 |
| Art 65(5) | Article 65 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 62 |  | 9355f0d34030f2e588dafbb226e28c45df0193c4424e1f9493d088bbd9970d0a |
| Art 65(6) | Article 65 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 32 |  | f8c1e47d6b6b60fc0ac7cf7ea8bbca63f82c7a61aac1e6cf8ab61cbca89dfb4b |
| Art 65(6) ¶2 | Article 65 | subparagraph | AUTHORITY |  |  |  |  | 2025-08-02 |  | 27 |  | ff4c6d887aa2fd7c8528d934f4e30322b3c006f3ea5a31c9f83bd0bd2d2c4f8c |
| Art 65(6) ¶3 | Article 65 | subparagraph | AUTHORITY |  |  |  |  | 2025-08-02 |  | 45 |  | 31e950e5a1a0c83f95516f56cc7e9f84f9f044f8bbc0d316b4dfc2f86f1e04c9 |
| Art 65(7) | Article 65 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 18 |  | 5d7117e8b813f842d428e73aa1da4f2bc7e9647c473c4518277410a325514c65 |
| Art 65(8) | Article 65 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 53 |  | 2eb523b25b06bc088974c1ed44780294543d4cc9bdf6e40f28df6ff38ffaa7a9 |
| Art 66 | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 32 |  | 0fac4bf6491ba2df9ef583854a46a47c362f90af3e6804fe27213608ac207665 |
| Art 66(a) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 42 |  | 507a8af49ca0ef0376f90db2ec140ddf0e3a70af510e838d63d8fb203832bbfa |
| Art 66(b) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 13 |  | 475ca7678a9204de17dae503c24d30d1fb1b5d1ead508185a5a9feafadd92760 |
| Art 66(c) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 20 |  | 68829cee3986c23523db7346049574c0a156ef0aa0ed7929727a6185ac78fe82 |
| Art 66(d) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 47 |  | e9f8c8a8aae343013d480c1afc680aa4f45eb46d80b5c25932b9c8190ae52fff |
| Art 66(e) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 35 |  | d16b0797e21ab441dfb72124869b4daabcff969d11aff2b87100d67ad3ef09c7 |
| Art 66(e)(i) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 24 |  | 70e1ff25bc5deef65b8d77f5fb5a332d6b4effc7a9f3fad9a4c21c27be85f4da |
| Art 66(e)(ii) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 60 |  | fe39cc125cc0ce74825af0e1928485e01918ce2ff1f9e3569602112a7391d126 |
| Art 66(e)(iii) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 16 |  | 76fef6cf8cbad3be2607bdd5a7855b875a7fabf24bf1bf4c4d44950f0147f36e |
| Art 66(e)(iv) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 16 |  | 1c2a813aa97747e4e45571db118c31fe94146b5d2c34381ad5344747c048162e |
| Art 66(e)(v) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 21 |  | 08a0c78f7e1895e578b6dde5e3c687fca834d2751a0a86c94e98f3dc07b23c9c |
| Art 66(e)(vi) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 19 |  | 5f975644ab7e930bb824f639b6f40a790d448abb880ebc67dd6a29203313966b |
| Art 66(e)(vii) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 41 |  | 0d1126af2b55a9367748d4ae7c00c422a24323ce22300fbb2ae899550aac3197 |
| Art 66(f) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 28 |  | 8a0b1da5e7903937d43e43dfc14308e8215f323eff6d3a6fd506b0ce0b8c0701 |
| Art 66(g) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 33 |  | d43c1d71413517f36c283e5b0fa60903d1535a26d2743daa0a67a810ecf52574 |
| Art 66(h) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 43 |  | 66f168941452aa2aea2f3c087d2f4edaa30c7cfb9d6ba6f625136803c96df127 |
| Art 66(i) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 15 |  | 5aa6fc03584a8b7cba48b3bcdbf54e432483bcc2cf08d8130039551576c336ce |
| Art 66(j) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 40 |  | 6806c9028f5384e1bb9d5cada87d12ffe435e243651d96e64983ab602a575ea0 |
| Art 66(k) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 27 |  | e3646203340ea28b832a46c4e371a2ac50c05a511999c4ee2d3b47ca6286b55c |
| Art 66(l) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 12 |  | f1cf6e6176399b8bcb1d7fda416c292b6661163565032a1da966a8d3f303cc6d |
| Art 66(m) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 10 |  | f53909ff3f640ce1fd83a34021fe215ce8a9748f44fec66355a13578102cda8f |
| Art 66(n) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 13 |  | dcbb10086f28827d1a6c6892802ea19c5daff62c25e745ac53d697c2962e07ac |
| Art 66(o) | Article 66 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 35 |  | 01919838b728908d1ac51f2b1659fe837ff16fc4bac0bd88baa111dda24138f5 |
| Art 67(1) | Article 67 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 26 |  | 44475e5cdf5a292858d4a3caec3e65e1fdee07189b6fef0ae06c494d3f36422b |
| Art 67(2) | Article 67 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 51 |  | 051002e419e7bad1e0d4fa7f08f4785598b0d390cbe44bc29756726a235ae49e |
| Art 67(3) | Article 67 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 31 |  | f4f51e8f403efeec2fba79af942a93e746c211211b1a62f32ef8ab050efa6d50 |
| Art 67(4) | Article 67 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 27 |  | 3efd1fc2fac1e88018134f6277ff5978995bfa1727307c35dd1fb1cd92dc11f9 |
| Art 67(5) | Article 67 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 33 |  | 3264434f23207e519640a31b51c56c1d91ac06ad18aa877f39dcbc5cdeb65ab3 |
| Art 67(6) | Article 67 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 41 |  | 4060727f7bd38bee076953112fb112fa58d784aca0a2c01f28bf17bef9f1d9a0 |
| Art 67(7) | Article 67 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 23 |  | 13b58946f0ec0ce562a813e0ad096d921d0f581e2e2ecdbd97d845d9eed80d38 |
| Art 67(8) | Article 67 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 19 |  | b295fb220811f572dd83b4ef8c71238bfde88dcda856b80eaaecbc77c8a12c3f |
| Art 67(9) | Article 67 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 25 |  | 88fdb118e8ea31d0e3249b3c3ab917eb7c225ef3e859dea292e531081184aa50 |
| Art 67(10) | Article 67 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 18 |  | 19919d17e7ea522b25e3a16f5006f8de2fdf95604462b58c89e97d55b5a7f575 |
| Art 68(1) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 50 |  | d70dc5b9b53b7fadebfa7f24650de93c670d6391dab472665b9f58d72220f793 |
| Art 68(2) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 46 |  | 74eac046576f3dacce5d87393e71f631efab4e85b2735304e49b053995a1fe24 |
| Art 68(2)(a) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 15 |  | f96fe4a35ac0db0bd033b2cecfd545d3edf0a6eb437368381a964978afa231ca |
| Art 68(2)(b) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 11 |  | ad3c40f3aaceb3320c4f1f6a9d758cb25cf51158799e3e1b8ec29341b258d883 |
| Art 68(2)(c) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 10 |  | 571f964118af7ec9f7df0cf44d936556c7f8c0fd026f391d7858b0534ddd9068 |
| Art 68(2) ¶2 | Article 68 | subparagraph | AUTHORITY |  |  |  |  | 2025-08-02 |  | 30 |  | 976a187fec791867d5cc372ef7d5ce3c1786e33360a6cea3c672675da38809cd |
| Art 68(3) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 18 |  | b94fcc5b90f668157b8e224a714dc8278061cd6710e6efb95b0e0b3b0db71209 |
| Art 68(3)(a) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 18 |  | 99aa41c1fbe5cb95fff87713f04e0f65dfb7b824a4a0c3e6b377e28f9d05702d |
| Art 68(3)(a)(i) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 20 |  | 6e1fc5033e5fc992a85b4e88c39f1791d6e1d9594c467580d20a3817dc3b181a |
| Art 68(3)(a)(ii) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 20 |  | 5cef3fec7d0ab4dcb71d1ebc267832dea1ae80e33a48dc9a8e0f3f696b1995b5 |
| Art 68(3)(a)(iii) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 12 |  | 873a7f1e4c7053109fbcf4e2e02b9d76e538f3017d66225ffe5efc40fff41599 |
| Art 68(3)(a)(iv) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 12 |  | d383e3968fe25a9067a02356fd9fd343b63d7fd13fad17c87432f9d1bd6b56b6 |
| Art 68(3)(a)(v) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 8 |  | 971149eaff69b9eb18231778498bdc76457208e38379d0ad4d6b1d2de1b2dff1 |
| Art 68(3)(b) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 10 |  | b0d608682397a9d43f7fb01160a95540a1ed25c4e89de43f37ff021500fa0760 |
| Art 68(3)(c) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 20 |  | 8f6a702ad80616fcf4a38230775879173acc5b12185738948000ae142d1acaaa |
| Art 68(3)(d) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 21 |  | 0e0fc2ed626b93e564e103e0f35302020097c53ffd33e7b726e3cc64791df812 |
| Art 68(4) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 79 |  | e1cadfc26b86a547e00218b34035cb50b3e0be7f099fa9ec423db5960e2f977b |
| Art 68(5) | Article 68 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 47 |  | 8f71b6d2240bb61f11a9956ce9a97805f870d092f94b980c30c5e7179a3589f7 |
| Art 69(1) | Article 69 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 18 |  | 75e2d1f12dff04f7a2064c85169acb88938da599ba99ee12156ed591cf6244e0 |
| Art 69(2) | Article 69 | text | AUTHORITY |  |  |  |  | 2026-07-27 | yes | 40 |  | f5911410e8c2b69ae202e8c42749a63c93ddaef7ae2e76bf05c4ac9eb2cba8d0 |
| Art 69(3) | Article 69 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 50 |  | 1760e6b913169430cabf7809436409a74aca3358b08836eb180e20c0db5abb70 |
| Art 70(1) | Article 70 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 106 |  | 6f0a5da0d5b11a903e7d0ffc020db2241760aa22de00723b7559cfc864affb7d |
| Art 70(2) | Article 70 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 105 |  | ca05aa3075d6b4410dac3a5f64a42c5937e35160537a45e66aa1becf1a705acf |
| Art 70(3) | Article 70 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 99 |  | 7842ddf5ea9010fe8f6c2c93f354df19fea890e16941d1e980a13426e4d0e209 |
| Art 70(4) | Article 70 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 14 |  | 57871294dc1a76bd140d251b975d52138b447aca04e9c5c4a31f21bc817d39ee |
| Art 70(5) | Article 70 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 21 |  | 7df6bcc0c579bfb1f642dc00461c2ac947226ec50669407ecf65d5bb534a571d |
| Art 70(6) | Article 70 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 51 |  | 81dd9895918f62ffdc63f01210cf8efca2884708985fe88947c057b527ea8b8c |
| Art 70(7) | Article 70 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 12 |  | 5ef2c50f23c70f95536e1d8087e395117062d00d1d4b94a90711a66e3d84b16f |
| Art 70(8) | Article 70 | text | AUTHORITY |  |  |  |  | 2026-07-27 | yes | 73 |  | 82d4c4cf61242b20b142a18e7ddef656fe26e9b11abe29bb02c64c8718d982c6 |
| Art 70(9) | Article 70 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 28 |  | 6c7fb543ce678d169b4d53c0a1909c0d773f6ef627d5a384be622b59b2b8d161 |
| Art 71(1) | Article 71 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 102 |  | aaf109c1abf3313c4db7f91279c533f8ff5022031ac3bd9cd0cce6f70ce9322c |
| Art 71(2) | Article 71 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 28 |  | 8e4cb3d6760bcf1b9221adcead27406a38a254d7874da589257b8737fc5f9284 |
| Art 71(3) | Article 71 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 40 |  | 622d6df3cfdd13a8d91f32dc3beff1d62d32f026afd95157268f4271e1ca7867 |
| Art 71(4) | Article 71 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 83 |  | d76bd8501554dbac7dd768a535b1bba681fe38e5a2b68f5dd95e2962bda3d284 |
| Art 71(5) | Article 71 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 56 |  | 39dddf036cd55c48b4033208b1cd8f5a73b39bec3383a75e10224197cb2518b6 |
| Art 71(6) | Article 71 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 35 |  | b89d34ea344c2e9da3c25a9b1ff8ef2e68687945c536e713fa7ebecb4a2e2333 |
| Art 72(1) | Article 72 | text | DUTY | provider | provider and HR | LOG | PARTIAL | 2026-08-02 |  | 30 | S2 | f12eec3f73948dd60dcd9e27c4526d08158b34106ecefff44476bff180a5f167 |
| Art 72(2) | Article 72 | text | DUTY | provider | provider and HR | LOG | PARTIAL | 2026-08-02 |  | 90 | S2 | 8002fbeec4ec2e9c73d34546ba8269e688755c8bc099b7dccb6b7fe915f34308 |
| Art 72(3) | Article 72 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 54 |  | 566dcd6c38e7c7de425ca7b448c5c27fb783255b584720c61593910564893ae6 |
| Art 72(4) | Article 72 | text | DUTY | provider | provider and HR | LOG | PARTIAL | 2026-08-02 |  | 85 | S2 | d0c2c49a8acb96a7805fd7f21c71c332db0a89c3aa00e137fac17917044ab81d |
| Art 72(4) ¶2 | Article 72 | subparagraph | DUTY | provider | provider and HR | LOG | PARTIAL | 2026-08-02 |  | 49 | S2 | 91fecc60d81fdd21076e9fd6ba8038df81a0fd6bbde335f86f1ac278c2c0d0c0 |
| Art 73(1) | Article 73 | text | DUTY | provider | provider and HR | ACT | PARTIAL | 2026-08-02 |  | 28 | S2 | 909b88c3f334c0798bda72c5df9e57aec2aa0d519eaf4d1f667be262d969359f |
| Art 73(2) | Article 73 | text | DUTY | provider | provider and HR | ACT | PARTIAL | 2026-08-02 |  | 58 | S2 | c12e2c65e50ce0c02f8188f1ba87724c51f8c7f57377b483f657cebabed00399 |
| Art 73(2) ¶2 | Article 73 | subparagraph | DUTY | provider | provider and HR | ACT | PARTIAL | 2026-08-02 |  | 21 | S2 | c989e784323285b82f8fb583f09b0e2c986e3af1e957b9a9b20e2c2eae6b5f10 |
| Art 73(3) | Article 73 | text | DUTY | provider | provider and HR | ACT | PARTIAL | 2026-08-02 |  | 57 | S2 | 0448b55561983f86e1d52d0a41ec7bcbd265b38a7a028f235557cfe1cc9b131f |
| Art 73(4) | Article 73 | text | DUTY | provider | provider and HR | ACT | PARTIAL | 2026-08-02 |  | 68 | S2 | ed3273e95f2b2d1c2077cef76d67f52d25abcb5668658f48bed50546e94ce972 |
| Art 73(5) | Article 73 | text | DUTY | provider | provider and HR | ACT | PARTIAL | 2026-08-02 |  | 26 | S2 | f6b9270f8d7346252c46872b24527a7a0b545d0740a6806faea69f10d11087a7 |
| Art 73(6) | Article 73 | text | DUTY | provider | provider and HR | ACT | PARTIAL | 2026-08-02 |  | 43 | S2 | 50856852e2ca83cfeefeadc7d582ab0a0e97114d5d1ad09de8a60de429554625 |
| Art 73(6) ¶2 | Article 73 | subparagraph | DUTY | provider | provider and HR | ACT | PARTIAL | 2026-08-02 |  | 62 | S2 | fbea6bfb6f4851567c48b591a22101b68f54e2da0c2cc4b9ea1fbbbe1e6d85e3 |
| Art 73(7) | Article 73 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 68 |  | ec96e2e2decd3be12f405684fab566223a92c58c05fbe005fa2a7a7fe0a6e9e5 |
| Art 73(8) | Article 73 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 47 |  | 895e55bf20a6c1c45c8a284706e736b02ce78c3f7f1ffa4b9e200fba5a4042b9 |
| Art 73(9) | Article 73 | text | DUTY | provider | provider and HR | ACT | PARTIAL | 2026-08-02 |  | 57 | S2 | e3c97634aadd77cb4d865ea9a38d6fa1585edd2e179fc7753744d73302a6e523 |
| Art 73(10) | Article 73 | text | DUTY | provider | provider and HR | ACT | PARTIAL | 2026-08-02 |  | 63 | S2 | 8d9aa6236f6c173d819b4174f5fd782f0fa6eab34fcf8aa0da48c1469a45d5e5 |
| Art 73(11) | Article 73 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 30 |  | cea6056e2ad83ba1b3b63223ab7d894b6c11dbc705bd96d541fbd68e7e94e03d |
| Art 74(1) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 22 |  | 693c2bbb9c02126eaffe79f3f97163b7edf9ab1f41dad100b6b3d074f14a1a2f |
| Art 74(1)(a) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 24 |  | f0e999f40cd4247b93fe9c5751db61f8d80ec5a8500ccfa261e58b5ef173e16d |
| Art 74(1)(b) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 24 |  | 641b2a2421b111ee62f5c4d0489ecd99746ea8ef21316b3b3a63d4f0416d6a70 |
| Art 74(2) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 77 |  | c2f9b3c75da660b43481d962fe0b659674233a1092d0bd84ed078ce12f0b55e0 |
| Art 74(3) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 44 |  | d39797e1cb8d4d84d894bd6f9aeefc261b7b4140f72a32896dd7ac265d1bdf52 |
| Art 74(3) ¶2 | Article 74 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 |  | 48 |  | f671b6d8da3bd888332542a31cb59757233b8e6a59c1a3cd6e78cd954376fbf2 |
| Art 74(4) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 63 |  | ea6430df0526def0ac961368c6aac6569a69545a8c8b615d22082152eec11545 |
| Art 74(5) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 49 |  | 2ea51340567850bf21eca5a4d1d82037b7827a19cd1c7a4bc68b78f2ce800ccb |
| Art 74(6) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 79 |  | 07bae6c97c7c9c599807410b9fef4035dee7568d32c8f9932f9353ebdd529210 |
| Art 74(7) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 36 |  | 18cc673e307ea837be899f45073e00f4c7322db35233d0403f0d6862c31b7ce2 |
| Art 74(7) ¶2 | Article 74 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 |  | 66 |  | 703258632858715943e011b814685b24b9283474fd7b08e9eac624c95eabd5c8 |
| Art 74(8) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 125 |  | 5fc8fcd9ea9f7d86692fdc62f6236fc37073f1dbadee3864862fb0e732d270a2 |
| Art 74(9) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 43 |  | c46f9c7cbb845c5b15bd7286380994c0b4d1a97ae255fb6f008f7f2ca4089cc9 |
| Art 74(10) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 51 |  | a7fd3f2bf8ae2392ca4e6603a8ff9e63233155fa92b101a3f606ebffea8771fc |
| Art 74(11) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 93 |  | 97660b42d6fec93851be019ff79b9436f1de3b9aae63b2b7a0982ed3f0e2e768 |
| Art 74(12) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 79 |  | ff608159366b447769684ad882f39b04425f46b0f451514012ae82d427552b88 |
| Art 74(13) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 30 |  | 453099fb46f6881acaa03a26c955ba27124d8ced4ad89a3c373c198d8bd17daf |
| Art 74(13)(a) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 26 |  | 07e65e27c8f358f630cc69ec528ce5ac708af6d8878146d1a5c3bf37a2c84267 |
| Art 74(13)(b) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 22 |  | 99c5b96494b6f98edeaa253699c0cf9df6f0efe66e8e49d076b78ef589173a86 |
| Art 74(14) | Article 74 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 23 |  | addb338781ef784a847ef06b8bcd755f0776c2d9f5e09ca87bc66c42cb6cad00 |
| Art 75(1) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 25 |  | aa49d4fe4a39a38c9962cdbc53467d109731218a82fd962ed32955e1fc859c51 |
| Art 75(1)(a) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 35 |  | 78dc27a14880e1b4172d1bef03427ecc0fafe8be3074ab6e26e924ebfd2538b3 |
| Art 75(1)(a)(i) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 15 |  | ddbf84b84f3792bdaf1eeae13b5e4a1e70c984c6d06116abb3320f408001b74e |
| Art 75(1)(a)(ii) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 10 |  | 0660e73af4f3121e6eb4870ebd6088675bd3d27a1e641c12d92cb7e22aa8a9ba |
| Art 75(1)(a)(iii) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 23 |  | f640af175bdd72fb60c97656326cd510666bd00785374ae854bd8af0f1932661 |
| Art 75(1)(a)(iv) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 16 |  | 26a66abd876e6fe2ccdd487e5da5c10f6c2965304136d66912ca6da08c53ee14 |
| Art 75(1)(b) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 27 |  | 6dfd618491c3c18008391f570c9b1c46bf6734e31c72891da0b35eb9b39c0379 |
| Art 75(1) ¶2 | Article 75 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 43 |  | dee01e2cd5901533b1238ec3d71574817b57f40d3cfbfc681f19aaca1bedd370 |
| Art 75(1a) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 76 |  | e0918d2a7db2b33ff1f84379376876fcbdb8ea7416c9d05dffd51862d09734a2 |
| Art 75(1b) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 92 |  | 84e76e1e8b79d611d17b70e017135e50d6c5f519fa827bd5dad1770aafead01a |
| Art 75(1c) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 36 |  | f0ec5701fb862d7e19b4b186119f7e97206e6ddc9986a07d86dcbf5e9f54e948 |
| Art 75(1d) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 92 |  | 96cad20696020b8dfd3880e92ab6d04dd1ed4189e435d41f0a1100ecfeb083fb |
| Art 75(1e) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 149 |  | c6fa48c21bf0696d5bd3ef0a4e1647855567bff185bb5aecc692ece7210d3184 |
| Art 75(1e) ¶2 | Article 75 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 57 |  | a8344f5334169c9f42afd389bdcbabefaee233419b6d430c47f0e8bce9f79572 |
| Art 75(2) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 69 |  | 7a61b8b569d2bc8e01135104ba5a3964dfba1ea520946c809c2313b3cb0dffcf |
| Art 75(2a) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 86 |  | 27a9f0bbbb16bcdeb7157fa1753c782cce680911143369975f5539ea9546e598 |
| Art 75(2a)(a) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 9 |  | fe69fcba5618418aa6cafdb7b70191ce522b6deb71be3721ba2e2f6dac5c88cf |
| Art 75(2a)(b) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 39 |  | f3802e85095e7e89d0faec9dca77c7c370bb4dd9f067a30c01eed6f1fe529bab |
| Art 75(2a)(c) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 7 |  | 2f27a19fbb86ac1c84973a8d3419fe5f767cf2b3a481554e37d7bc8d80c19dba |
| Art 75(2a) ¶2 | Article 75 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 37 |  | a2f45239cb9036ae9c7165bbcc9c9b6819c363dfba8c574bb87dcd63708c5a1e |
| Art 75(2a) ¶3 | Article 75 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 88 |  | 58ae9fe757da85dcec2d429e2c0c449a49738594e3fadf7366c93b6551994b73 |
| Art 75(3) | Article 75 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 137 |  | ffd5e23909c40affa560232c2950cc8cabb0c6d9da81e33a2c48b1ccade5dc84 |
| Art 75a(1) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 101 |  | aa86970bcd666353a69dbc56c5deecf5988a6852f02052c60d4bda839ad79bf0 |
| Art 75a(2) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 117 |  | ac82340527a75da727f3ec11919f692549ee1a10a6a83e3ea9c62859b69b0311 |
| Art 75a(2) ¶2 | Article 75a | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 41 |  | 4581190751ff281c97b5c2f6eb9e0b86d5adcfd0528621d520fd5a215cbce3ab |
| Art 75a(3) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 34 |  | bff9ae83f60f4b0c5df50d4aa73cf75bdd5ba9dcb7f527207dad32a8fbc6ad01 |
| Art 75a(3) ¶2 | Article 75a | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 166 |  | c98ce717dd1d06c9d013153ddba1850a34ac817540574f911208e533826d2fcf |
| Art 75a(4) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 127 |  | 73525846357875061d15f12903a7097a6c920a0a9c3ecc0619e6282444fd69db |
| Art 75a(4) ¶2 | Article 75a | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 14 |  | 6c04540c3e09db1a1b3d3ba3d31c764891114c0af1a2dcdca72bcc64728b4c92 |
| Art 75a(4) ¶2(a) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 17 |  | 37bd1dda1528ceee6da8bcb5a7f6795b6deb319cdb58f1d60ca3209c50f97481 |
| Art 75a(4) ¶2(b) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 23 |  | d5326b7ee7161990294bcac8960c083466cfe146a7313f606578999faae82317 |
| Art 75a(4) ¶2(c) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 16 |  | e3dd42983c0d6cbd4c7d56986ef41d1aa0a663e84bdcb1ee10caaaaed80b6702 |
| Art 75a(4) ¶2(d) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 38 |  | 9d6403e51b867d4b2fe16f3a0adad1404c6952a8829690dde1d7c7d8b50e8203 |
| Art 75a(4) ¶2(e) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 20 |  | 1f900231c40d1660f4b0b08d9948ebd559b8292424fafeea66ca4b647b06ae5b |
| Art 75a(4) ¶3 | Article 75a | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 52 |  | 648a74c3983d9d2fc6cdcb2327060a5628445b5e485f3e73815d8b7d8508440d |
| Art 75a(4) ¶4 | Article 75a | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 207 |  | b936966c3b0f439e1ecb7de5ece7addc4e60179faf1c6cfd024b3eda8261c4c4 |
| Art 75a(5) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 93 |  | 0f4c58dd90d49038acaa8b2728761bc89e26ca1b6bd70f4284ab86c4aee20588 |
| Art 75a(6) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 28 |  | 747bbd5e4db237972ac1406762f37e39c59b4c568faccd9a8c6719451be6ce43 |
| Art 75a(6)(a) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 13 |  | bcd7f7e885430635e36311a7ad94c8f717d44b58c272ddfb67c188c4d144fc25 |
| Art 75a(6)(b) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 29 |  | 17c8d25f0cd8a2e582292ba50f4e3b861230e1c4868de8858c810d25b2a64d96 |
| Art 75a(7) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 87 |  | 707195acd6f9cddfa54f61a93a39baface92f51f5cda75266d18a9b271ab6e79 |
| Art 75a(8) | Article 75a | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 16 |  | bccb82672c9a311841f960f0fb439bccb00b1e502fc802bd098160c60a1d4cd3 |
| Art 75b | Article 75b | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 60 |  | 93f701ead132686e9b7052080f74fb3726581971e130b542e10d45a1bc6a79b0 |
| Art 75b(a) | Article 75b | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 17 |  | 2e602e58d325020536738c92273d00d13a4f7d53dc0e8a85bd37c4c841093107 |
| Art 75b(b) | Article 75b | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 8 |  | da0946973e7ff10abe752c63ca14022c7f0cb3c8917a998d6be80498db011428 |
| Art 75b(c) | Article 75b | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 15 |  | b403a76e3c0eac9905a02fba9083884adb3262693d4dec65e885a7bfb9b87889 |
| Art 75b ¶2 | Article 75b | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 39 |  | 232b0986757d743297ff4187c0c086bec585fdae718d84af6f1639cc30858c01 |
| Art 75c(1) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 42 |  | 4a9d99a82309c3630541f67e715aaade180e087af1d585020d913b1357eae0cb |
| Art 75c(2) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 54 |  | 187ed6140bd71cdfa88b51523d78043378649b45824e95a499310e53cb5cc507 |
| Art 75c(3) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 121 |  | f6d609ab3d413efb949362b68356b37e38c0276baeec58391f0cfbaa271965e6 |
| Art 75c(4) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 49 |  | 02974fadba630bf9fa13707c4e2e1a66df345655ad93fc459dcc456c06e508c0 |
| Art 75c(4) ¶2 | Article 75c | subparagraph | PENALTY |  |  |  |  | 2026-08-02 | yes | 16 |  | 13992fbf5bccbf9bbdd09895989769a26cec55e0403582a70699ad118df0d5ef |
| Art 75c(4) ¶2(a) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 15 |  | 0e86220916741a8f42553fbcc0b3920c3728cef9901a3b8e90d6dff53e4409f4 |
| Art 75c(4) ¶2(b) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 34 |  | 0f2b12671e41e9f5b22ab67eb3ede11abe5845e03e24306d2ab46eddfc99cb43 |
| Art 75c(4) ¶2(c) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 15 |  | a6e5da4f1c703260ed95ef627b2052bb934955b08eba2c99413bb85fffb6a00b |
| Art 75c(4) ¶3 | Article 75c | subparagraph | PENALTY |  |  |  |  | 2026-08-02 | yes | 29 |  | 13b250b689f48f1f5abd52c149f3b809a5a44156c83b29c0fc9c0d6c7a5efb8d |
| Art 75c(5) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 26 |  | c710781a832947a46ef434eb4dbd449138e7e846a4b5c26203128adc4520ac8d |
| Art 75c(5)(a) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 5 |  | 500424e9507097210deea18e6b9987d30bb260ab73582298dbc62696a97447ec |
| Art 75c(5)(b) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 14 |  | a1c0f361852ffe9cbe95ad30110241ee91056f6aeddb7990723d5c61592cf326 |
| Art 75c(5)(c) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 13 |  | cc781e75254c123479bfa8b3f7739a8e1a7e741a656007cd85d58ab1544ee0da |
| Art 75c(5)(d) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 22 |  | 3aa70517cf4a1214940aca01604c6eabaf4ec8b764c118291d02857808a6a5c3 |
| Art 75c(5)(e) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 18 |  | 181791e7b38a03eb50da451b52a14df3f93f84328b1bab838b9f928cb820f7e4 |
| Art 75c(5)(f) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 15 |  | 86c5b9938035d77a9672d9ff01a67e4706b04d05ee8f7767cbeaf670043a6e56 |
| Art 75c(5)(g) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 13 |  | 430570daa4f939ffb2e05ff7319e574dd8a3cb5a7139d0085780b26b4f106a4a |
| Art 75c(5) ¶2 | Article 75c | subparagraph | PENALTY |  |  |  |  | 2026-08-02 | yes | 40 |  | 48a471eae6eba029e9f13b626ceeb3eb5853055cec95a62b7c0023835149bd16 |
| Art 75c(6) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 43 |  | 23ef4bd003dbb3ac8da1a399c9138b7e1ba8ce27c6f564849737499cbcbb27f1 |
| Art 75c(7) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 24 |  | e643ce4e08b7ac23498201885b9195a86b7d036a5db02e9f1df6c7b2eb4cc233 |
| Art 75c(8) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 60 |  | 72df037e78e8244a4f0613c095b684194e5d816795cdc30c996981114207ab9c |
| Art 75c(8) ¶2 | Article 75c | subparagraph | PENALTY |  |  |  |  | 2026-08-02 | yes | 40 |  | 6da946d6e95171d4b2a175032fdf36d35b64a333ce1c56d93c540afdd0cc695e |
| Art 75c(8) ¶3 | Article 75c | subparagraph | PENALTY |  |  |  |  | 2026-08-02 | yes | 29 |  | 18e2f4beb1299916e195fc8371e55228d2dd06c97984923a055a25faa21697f9 |
| Art 75c(9) | Article 75c | text | PENALTY |  |  |  |  | 2026-08-02 | yes | 31 |  | 6f4782ee5d8853100e660f823b8170d09c882d504a96d0f7506a3d81c14a3e72 |
| Art 75d(1) | Article 75d | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 37 |  | bdb32ce5b1d68c825ddd5a171eb5321e42e3d16f7aab2db3c8ab26b759b37da0 |
| Art 75d(2) | Article 75d | text | RIGHT |  |  |  |  | 2026-08-02 | yes | 173 |  | 60aa3c293ace29c8c04f4f51e9ce42a1c0fcbd126f964b8aef7702e4021d4734 |
| Art 75d(3) | Article 75d | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 26 |  | f394fcf6b92b9513c4abdf77dfce15a2bcefa7447dc8b58203d48d14a0474610 |
| Art 75d(4) | Article 75d | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 57 |  | 38a6be172cebb988ebc92082336bac82a1055ca6d6989a95817bc0ba4b379da2 |
| Art 76(1) | Article 76 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 22 |  | 9ea784eb072c05048fad4dfbc25c180ae30d1f6f92eb6c60ce6533ce48a1bc5f |
| Art 76(1) ¶2 | Article 76 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 62 |  | 78f7dde29231dce5a7b59d71a06b59b3417d178ab39087dfe2025926eaf0c799 |
| Art 76(2) | Article 76 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 79 |  | 1a544d14b3fcb2a854a97d2956b66cc3f3b3c994a57044c72c823823b053b3b7 |
| Art 76(3) | Article 76 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 54 |  | 82a2a0d537faaa82675cfbcd62602a284503b251ed80c5a22e7a5d47302d66fb |
| Art 76(3)(a) | Article 76 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 10 |  | 668a3b72017607019bbe68ec70d73daf2595fec68242005dcfff936a66b9985b |
| Art 76(3)(b) | Article 76 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 24 |  | 8876b4b8f11d1c2c954c2bc1d4a9b2c9672d890b3743dee19b213929cbd1f576 |
| Art 76(4) | Article 76 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 53 |  | 45da82a4bd7e4aeeea3ad74fd5ecde7ce6e80d6675b0dac85021640dc9c348a4 |
| Art 76(5) | Article 76 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 45 |  | b384d2099edcf983e1168d0b44a20c2c0869731bcbbda155e8e4a82621df664c |
| Art 77(1) | Article 77 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 101 |  | 88ac82dc95d6b45208de944eb50ff630517e599d895cdddfa6baf74a7fed042c |
| Art 77(1a) | Article 77 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 50 |  | 4a9fa6e88d246cb5938ce9cd8a97c954575eb1e8f3287afef3b70b369817b03e |
| Art 77(1b) | Article 77 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 84 |  | 14c07cfd099387e345bf4cacde07334daa13bc8d01d7fa04994883862cff75d5 |
| Art 77(2) | Article 77 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 50 |  | 6bd289afe836cf22f10a5e220a901f1ec5230beb091196fdddbd2c384d569c52 |
| Art 77(3) | Article 77 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 82 |  | 0b8daddaf69b6df02374556dbdb986e1f5f561eaff2c33a1c98afe728654bad7 |
| Art 77(4) | Article 77 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 38 |  | 2d4adcee32422ddfba9888cbc334cf5c8a67d4a6a9dc85e48c120453694f08e7 |
| Art 78(1) | Article 78 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 54 |  | bbb119413d5e5364f56da945887dfeb2dd7d605337ef1fe562cfe2c293e617a3 |
| Art 78(1)(a) | Article 78 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 44 |  | 61169e719e42cfb4e2ad761e2a6252db2a54c7bd4b9331f7fa50e8ff8270b6cd |
| Art 78(1)(b) | Article 78 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 16 |  | a0807f97c3536c295a9f066e58e423080eb73744779dc2e6dcd1bf2d075f8bd3 |
| Art 78(1)(c) | Article 78 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 5 |  | f07cdc2c83d58b1495324b8251dec14d8e483509bc3b40fb9b98a5e8ec059da0 |
| Art 78(1)(d) | Article 78 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 7 |  | 8468293033bb1c0e35605dc94bee470ae25155bc9e288b7be591bcf7a2a5adc8 |
| Art 78(1)(e) | Article 78 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 8 |  | 947076b01da6556a9155bf240e4d179e93d11474bad77b6cee3c6ca8214fcecc |
| Art 78(2) | Article 78 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 100 |  | 8cea02c77f366f93ef8ea827c646ad7eec58aa2eeb76f60a110e126d09da1f64 |
| Art 78(3) | Article 78 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 103 |  | 45452f8f4de4b418d777c416205e5a253d265e1fb7da0993e5e9e99266044016 |
| Art 78(3) ¶2 | Article 78 | subparagraph | AUTHORITY |  |  |  |  | 2025-08-02 |  | 96 |  | 98b8eab57a8449de2576e1a3e7d24c26e2db1d5c770ca72004a1e9237a7e2a8a |
| Art 78(4) | Article 78 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 67 |  | 8c6868ec4b7d07db300de121bbdfbf93441d4c02a8025da11cc4c98d53457ee2 |
| Art 78(5) | Article 78 | text | AUTHORITY |  |  |  |  | 2025-08-02 |  | 44 |  | 3a9e4ef3b3c66d4a57005802b437c910a62618ec8a1a8f69c8efceb27879c771 |
| Art 79(1) | Article 79 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 43 |  | 95f1d2ccf2870b825d9720db85ad6d45c40abbb4406bdd25821f1b6cc2d8d682 |
| Art 79(2) | Article 79 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 127 |  | 0cf3d620c0eab4c800aad91635064734cceda962f86a939823009d4974a5ef4a |
| Art 79(2) ¶2 | Article 79 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 |  | 112 |  | 3bb93623bc561c7cf76d64eaccbfe1848394dbded07a4882d7821b9c1c77cf91 |
| Art 79(2) ¶3 | Article 79 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 |  | 31 |  | 3d03efc2f9d7317159515441bec393524185ded42f3102ea15c63600dfb71e4d |
| Art 79(3) | Article 79 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 47 |  | e8c1e924edbdefd55470b08f2ecb5f67d44816a18a5dd00583f7b469404b670c |
| Art 79(4) | Article 79 | text | DUTY | operator | AIS and risk_notified | ACT | PARTIAL | 2026-08-02 |  | 28 |  | af5b6971ad6bb9053c6edcde3ce39ce52f90d86a0a6b094b6bbad79360eadab3 |
| Art 79(5) | Article 79 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 82 |  | 2329d4137bbe37c8ebb55b9f7c7182da13e335b302a0ea11db9106be7d848211 |
| Art 79(6) | Article 79 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 83 |  | 90c0ac871de0254ec3a9fb473f866eba86dcdd671b6cc329f50db92455694f1b |
| Art 79(6)(a) | Article 79 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 13 |  | 8f33502ce2bb9c2bee88fd26ce3b1c27ece7210d23b22cd5d3ec26c8ed97a0eb |
| Art 79(6)(b) | Article 79 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 17 |  | 9b4f5babb6e5268f3e39c77bf053eca34fb4a02af36030ff6868ee0cdbcf43c3 |
| Art 79(6)(c) | Article 79 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 20 |  | 5ee9b32c8f3de81c66ad02841f0f42a66141f3139e4f7a5dd7170c10a1eecdf0 |
| Art 79(6)(d) | Article 79 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 4 |  | 6cedcf2a161202b33d37ae63c88829c92d58b60a4b71e4e5b1543ff9501a8c84 |
| Art 79(7) | Article 79 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 64 |  | fefc59620634fad5296a86a816d97916e9e04ffaded71687fc6ef5a84c484e57 |
| Art 79(8) | Article 79 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 114 |  | 984ce058a855e52dac89bcd8a7002baf5eba0ad0ff5216d4c0365b3971bd58ec |
| Art 79(9) | Article 79 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 38 |  | 6b3904c773ceaec460cc68db7ecda334060159e3c3f6f4665126d2f1fe97121c |
| Art 80(1) | Article 80 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 64 |  | 5871ce5145e4002622d0fe692d6160944a899e4e4b95b3d1bc90535e4870450c |
| Art 80(2) | Article 80 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 66 |  | 522071589707a03361ee4eb6dbb88a9c41c9baf33f2075ebf308d6522b2d2b6f |
| Art 80(3) | Article 80 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 52 |  | 4b78f70c4a9616179f71ae86535f8f81d2e23d3316bbb410d339b7739a540bd0 |
| Art 80(4) | Article 80 | text | DUTY | provider | provider and reclassified_by_authority | ACT | PARTIAL | 2026-08-02 |  | 71 |  | 8e1b4a773b6292d574a1f7565f8d8fa5defd95eaff5d2246c379d989eafdae2b |
| Art 80(5) | Article 80 | text | DUTY | provider | provider and reclassified_by_authority | ACT | PARTIAL | 2026-08-02 |  | 28 |  | 58613a909ffe246a4450b3e9401af8cd429aadca1a25f1a0e9d41b7e6ac29778 |
| Art 80(6) | Article 80 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 31 |  | 7604db14ab75e671a7f4de5968c867c62151ae03a779ec716b6f1f90df27b320 |
| Art 80(7) | Article 80 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 55 |  | 31b3f277e6c0a5205a11c881b0162fd1b796611c172e411dc1cec4f8a4c7097e |
| Art 80(8) | Article 80 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 47 |  | d545bc77a9b610c56f6f8a244bcc0a61afae26afb78447482c366a8490164520 |
| Art 81(1) | Article 81 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 179 |  | 1390d967544bc98a1511e9803acb651d2d3bca23d5e2fc814105bcf07457a6ee |
| Art 81(2) | Article 81 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 78 |  | a027379af7169b3d9e13154a61ad99e5fbcf0f396561f78a17cf603f241e8670 |
| Art 81(3) | Article 81 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 51 |  | 262ad870495c2ea39f6ac610ecbc4fdf7f5a3886a1ec6866e9b7bc06201219ce |
| Art 82(1) | Article 82 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 103 |  | 1f911d74efaf72b8200ae638bd17964acbb52d9c7e9ce7d8bce667bde57d857e |
| Art 82(2) | Article 82 | text | DUTY | provider\|operator | AIS and risk_notified | ACT | PARTIAL | 2026-08-02 |  | 48 |  | 55689a1fa27084fee4e47f80770d5207924d499db5f643a0cda76102d8dc400a |
| Art 82(3) | Article 82 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 65 |  | 57db3c7e6f8b81cf84df3acb94d678c0159212e5bce7117aaac00fc707cd54d7 |
| Art 82(4) | Article 82 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 50 |  | 532367393d3fc6dbada7db879c9fb944ed9fbe93ccbabf73f29d1a8db4d44ebe |
| Art 82(5) | Article 82 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 25 |  | 3fdc0de3b587fdd8d65479b4e35b687f4f7c346ac4ac5cd4c4a451ec73b48115 |
| Art 83(1) | Article 83 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 35 |  | 7880c73884586c1aed15e7c274287ef26e53c492926192b605000cc7e1ecb025 |
| Art 83(1)(a) | Article 83 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 11 |  | 3bd1c647ae95775f18e0df826f52a975c7939ec0740ab009b02fc48173fbfda3 |
| Art 83(1)(b) | Article 83 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 7 |  | 05a0761aa9b9bafe5b2ba60f4157d09212c5586eda91229293e2141722522ddd |
| Art 83(1)(c) | Article 83 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 15 |  | 2a141561ce83995d89a10c79adc969fd188f1512345ed486f454a22b150c1a23 |
| Art 83(1)(d) | Article 83 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 16 |  | d3ccad85c2361f6472fef6913087c4781346e2fbb16510b11ac15640ba432a32 |
| Art 83(1)(e) | Article 83 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 16 |  | bc39103ed0675b20b4679a76ddde72873d392e82d6f691c2ed281044c517f5c9 |
| Art 83(1)(f) | Article 83 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 8 |  | b790760ff2ef16c18f1edd536f7886a109e00b901f2cb882456633755bdd6dff |
| Art 83(1)(g) | Article 83 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 5 |  | 92c3e865cee0975d3e1a45ea6eca89989cae86c842ea20cc8ff71d595bde2f8f |
| Art 83(2) | Article 83 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 52 |  | 02d94f5a8421c3eb41fb1dc99e6c63ff1e12c979554873977c38b5dfd25adf0a |
| Art 84(1) | Article 84 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 29 |  | 2d18dddc1d89d8875089ebae2bf97d6ebbcbcfd66c5b4df3e921756f9008ecdb |
| Art 84(2) | Article 84 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 36 |  | d729f2bdf74091b50bb27c613ebb1a7b1ad6773dda1f33bfd3b4ade5a40f01f9 |
| Art 85 | Article 85 | text | RIGHT |  |  |  |  | 2026-08-02 |  | 38 |  | e403ca36b810cb8b3c92f7db06f629ebe4879c5225fc125c836b9f6d8f90eadb |
| Art 85 ¶2 | Article 85 | subparagraph | RIGHT |  |  |  |  | 2026-08-02 |  | 38 |  | 49b3afabf634e8e21ff8a159972ee615cff43d58b9f0559fd55f4419d872fd40 |
| Art 86(1) | Article 86 | text | DUTY | deployer | deployer and HR and decision_on_person | NOTICE | OPEN | 2026-08-02 |  | 99 | S3 | 6de82ab2ae4d6bf02fe22fbb96532e638092e24dc0e0431ff9bc12c6e36e4724 |
| Art 86(2) | Article 86 | text | DUTY | deployer | deployer and HR and decision_on_person | NOTICE | OPEN | 2026-08-02 |  | 34 | S3 | 941bf48cf3fae2e0d6a63602579c21be7820bde7b58caa8ba5069bfd3019e697 |
| Art 86(3) | Article 86 | text | DUTY | deployer | deployer and HR and decision_on_person | NOTICE | OPEN | 2026-08-02 |  | 24 | S3 | c82882887f8d83ac763bc5e1bd3edb8c675c6263a9e23312ec8ad9f2af0a551d |
| Art 87 | Article 87 | text | RIGHT |  |  |  |  | 2026-08-02 |  | 21 |  | 2bca181acb2f62822d4ac0792f1f916189a12b9320d2f363aedbc9fbec6b454e |
| Art 88(1) | Article 88 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 59 |  | 2dd98837f63e348517aad1b7413956d8b856601152817fa3cc711917cf955989 |
| Art 88(2) | Article 88 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 38 |  | 77f8769537f1c2d155d61969c1c753db65fdc2c03dac11f40f59fd4efd438600 |
| Art 89(1) | Article 89 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 46 |  | acf2be5bc9790bce87b8563ba65ea1dcd2aac9e9b692075c9915417e3661fb75 |
| Art 89(2) | Article 89 | text | RIGHT |  |  |  |  | 2026-08-02 |  | 26 |  | 7d397f5194ecb9c3ea5bb6f07deae3ed104f72a8bbbb5932f8ec5b90dcc4790e |
| Art 89(2)(a) | Article 89 | text | RIGHT |  |  |  |  | 2026-08-02 |  | 13 |  | 5363c57fd55e0244f07986713e53585fde0ad4dbc068b73aefdb418b75ffce42 |
| Art 89(2)(b) | Article 89 | text | RIGHT |  |  |  |  | 2026-08-02 |  | 32 |  | 8fae177801a359df2f22ac6f4bb69b2e974b6eb61bca763b0b0a0436073895d7 |
| Art 89(2)(c) | Article 89 | text | RIGHT |  |  |  |  | 2026-08-02 |  | 22 |  | 18fcb09ade0514b26fbc53c06edc7bba184ca011564e67cb4b946efb12c89887 |
| Art 90(1) | Article 90 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 19 |  | c0282f02af45fd70689db317d09330eafd792345b990c3331017ce50145c28d9 |
| Art 90(1)(a) | Article 90 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 12 |  | 37b1eb95f16d70860150d006f43687424bd2e2155f7754743d4c0219a32e5104 |
| Art 90(1)(b) | Article 90 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 12 |  | 323ba25551d1722bfd1f2d62c37b0e50c55af9c7057ab67e2614cf5eaaee2e8a |
| Art 90(2) | Article 90 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 48 |  | 3e2cfe48634376b2be5ffb684d1a7fe06469f194db265d8c97394ee1214360e5 |
| Art 90(3) | Article 90 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 11 |  | 44a5aef7795defba2049b4a24051555439dcce74cfe940d9c40e2bc10cd0d35a |
| Art 90(3)(a) | Article 90 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 16 |  | cfb82736fa5abbdf728e24a8dae8be5dd1c01c4ffeaa75c469bb13409d442864 |
| Art 90(3)(b) | Article 90 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 16 |  | 75c0d0e037bbabe86cc8b34569841987f9d88bc5a90a0a8aad72036fa36111b9 |
| Art 90(3)(c) | Article 90 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 20 |  | 9667f45a66179a21153b1491f7c05301a9d417826cf623ac2ed971e3e9ed8506 |
| Art 91(1) | Article 91 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 47 |  | 6977c36742871a4c15fea65d3b78461f79f7da4b78d98e64185974f640367145 |
| Art 91(2) | Article 91 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 22 |  | 8e9a19034fa1ab0f24bcbdcb6c0cda39c1754c9a5ce92cb50160df63d7dcd963 |
| Art 91(3) | Article 91 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 47 |  | 8161071da535a1752720718c805160a405df08e9cc83d682d63196b331250980 |
| Art 91(4) | Article 91 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 47 |  | 27e73ae8238b6268737ad37643cf03dc8cc3f11e057c5e078e3fdb5dd6ecc5ca |
| Art 91(5) | Article 91 | text | DUTY | gpai_provider | gpai and information_requested | COOP | PARTIAL | 2026-08-02 |  | 90 |  | fc86eb66dbc1c765a61d0882bf069e002e2dc777c0e612525f29a8f6d4978389 |
| Art 92(1) | Article 92 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 16 |  | b4e87cdbe38211dc058b13839da0f5125665f09a2ffbb674d3309e93e96a4c83 |
| Art 92(1)(a) | Article 92 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 22 |  | 509d4ca8063e5e3df736a16cff81c8d37b83df988f2d0639695bc1199a85dec4 |
| Art 92(1)(b) | Article 92 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 31 |  | d72128b7c9662ae231ae3eedc71469e56e914629546157baab36651103472d33 |
| Art 92(2) | Article 92 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 39 |  | d726b5235b5ca7b0e726079a93b39cfc8cda1fba1e443b78a275563fb5d39030 |
| Art 92(3) | Article 92 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 29 |  | 6658d637f8e775f84df14af91736f4b23049aac69307b4223ec241c2f62a53ee |
| Art 92(4) | Article 92 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 41 |  | dca57168b5abfdfa9b3d09781d4cc304f6fb6bcbb4dae6e525863ddecb38f5d0 |
| Art 92(5) | Article 92 | text | DUTY | gpai_provider | gpai and information_requested | COOP | PARTIAL | 2026-08-02 |  | 61 |  | 0b528150f1145f2440d018bd90ef74d2d8e6bcbfe8fdc302eb4630d458e275e4 |
| Art 92(6) | Article 92 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 49 |  | 59f5eeef645c1dac48d6a954aac94ab9ef8d942c37e9f7aa34e7761272ba0e9a |
| Art 92(7) | Article 92 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 57 |  | 9951955e6edb12701211c12947fc88c8b8e1d27278e6420a201b296ee618c495 |
| Art 93(1) | Article 93 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 10 |  | e6746744b8b67d9c65a3e3aa92efa11919ce2f7d5dcb74e187eae043e64486f1 |
| Art 93(1)(a) | Article 93 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 15 |  | 203d393db0acf4d467b6781d9d46bd50fc8ef229d307b229c410fe8b13b86edb |
| Art 93(1)(b) | Article 93 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 28 |  | e9af8e23890ba645f95a116830f748afe1a5c93ecff20637afa15fe0f8e87b0d |
| Art 93(1)(c) | Article 93 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 12 |  | 049038696b7a290df5debc2d1dd619c41945f729c3ce0e835ef68d70f7843708 |
| Art 93(2) | Article 93 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 21 |  | 1fc743921a0f76b3d2482e917a9edb82ea0b5faa253ab2406ebbcf187b4081b5 |
| Art 93(3) | Article 93 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 53 |  | 88631357ac5e6fbdc1d26ff94dd5a50c994b28eba4216bc7d95c5ccad2f0256e |
| Art 94 | Article 94 | text | RIGHT |  |  |  |  | 2026-08-02 |  | 30 |  | 56f51171bc50fb893b38c04b2c1025030ddd968d23790f6306734c71bb97f46d |
| Art 95(1) | Article 95 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 68 |  | a7d5a74eee73ecfda31b181e279ed4c0b3dfbc88acd40ef3ccf758633a078307 |
| Art 95(2) | Article 95 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 55 |  | 3aba09ad8cd009cceeee805d31a9bbce56600a95656984a3d3bcc668beb5de6a |
| Art 95(2)(a) | Article 95 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 11 |  | be331a7829d1edca10439b0e001c7af9f89d5201cd2e96e65eab87af6910ff3b |
| Art 95(2)(b) | Article 95 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 27 |  | 8b8689ef84f4e5b121e8dc0424f9c5fe9947fad05c32746c4aa886915a7b4880 |
| Art 95(2)(c) | Article 95 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 17 |  | 5196b786901d3b2e54fd7975503c5d49512482d7fca36b78b8ae14aca89ebdf6 |
| Art 95(2)(d) | Article 95 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 28 |  | 6b36a345104b735771a4204755d8a826789903cac219c019e727e04e867b0bb2 |
| Art 95(2)(e) | Article 95 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 32 |  | 2b8ccc81a188a20a1d0aa06fcdce3aefd88431ef0c68b361ca1a7925a12a92bb |
| Art 95(3) | Article 95 | text | OPTION | provider\|deployer | AIS and (provider or deployer) and not HR | DOC | PARTIAL | 2026-08-02 |  | 64 | S1,S5 | ed1d1fb1a89aeaf01f272516d64f6326649aa9c0131cd8062e658b556fa99aba |
| Art 95(4) | Article 95 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 33 |  | 7022cba2a96beb99143bd997760c2f6587c97cb35bc5761b39d1d5dd950c8ea7 |
| Art 96(1) | Article 96 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 16 |  | 1ad5dee516d0726d579cde0294a2da8fa9dd3e2b17786deadc31cf46c90aa89a |
| Art 96(1)(a) | Article 96 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 20 |  | 4dc605f21b517b44dc3309fe951b01e70bd0c5bef41587dcab7bf5dc28d7a29c |
| Art 96(1)(b) | Article 96 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 8 |  | 38996a28859fb192b6eca711c7e2e60654431f164c3404c80cd8a33765a656be |
| Art 96(1)(c) | Article 96 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 10 |  | 79a44db18504e63952225be021b05199099d04b020eed51408897752f44665cb |
| Art 96(1)(d) | Article 96 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 11 |  | 76e9b77943ace21fc11751878984f901bc2f293b893e790a59b7822654c72f7d |
| Art 96(1)(e) | Article 96 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 32 |  | 8710ecb33706707a354176ecc78ae1eb3b5b0f92d5c448e90c66b6fbcf790972 |
| Art 96(1)(f) | Article 96 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 17 |  | feec434565e4b350b77a234ed2a72ea7958cda75eb0c21c986e1cf612bf4b48c |
| Art 96(1)(g) | Article 96 | text | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 64 |  | 941b26bd024bb5782107e2627591670c3c0e95f34fce9e294f7f63434efb6058 |
| Art 96(1) ¶2 | Article 96 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 | yes | 39 |  | cb28df9e3bffc467cbf7eabab2888e0af88efbb2de41b1f597bbcd3695519520 |
| Art 96(1) ¶3 | Article 96 | subparagraph | AUTHORITY |  |  |  |  | 2026-08-02 |  | 61 |  | 40932d064d3740a4340a174f22a401357a7757961391bae3fcf775aeb442485d |
| Art 96(2) | Article 96 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 26 |  | 641968395abee2c99045ca1fc47f8bad893520c1ae715d218f73a5e2a148782a |
| Art 97(1) | Article 97 | text | EMPOWERMENT |  |  |  |  | 2026-08-02 |  | 20 |  | 1eb2f7fda6dcd684bc0f789a4be7ee0cf97a9edcbabe64d9d51258ad40e21797 |
| Art 97(2) | Article 97 | text | EMPOWERMENT |  |  |  |  | 2026-08-02 | yes | 141 |  | 2cb7b99dec16e1b99a3921350f72f9ba02c769e29be01d0655d43b3da9b583f9 |
| Art 97(3) | Article 97 | text | EMPOWERMENT |  |  |  |  | 2026-08-02 | yes | 106 |  | 4f68cdc081c053718d12e88919f1590089dfd8ad424c5a1f936237cd61019d63 |
| Art 97(4) | Article 97 | text | EMPOWERMENT |  |  |  |  | 2026-08-02 |  | 33 |  | 9fe7025cf0c1f0f01402273bb265d6927d4bb0016ff49b287be7ac190a676293 |
| Art 97(5) | Article 97 | text | EMPOWERMENT |  |  |  |  | 2026-08-02 |  | 22 |  | 288f2f93767bec3e20501a22d3b326e8dd0761eee3351ecdb147910cd64664d6 |
| Art 97(6) | Article 97 | text | EMPOWERMENT |  |  |  |  | 2026-08-02 | yes | 115 |  | 1196e42b8ac3aa44720dcd8ed491b184f280c533f146759698ba1e18045ef108 |
| Art 98(1) | Article 98 | text | EMPOWERMENT |  |  |  |  | 2026-08-02 |  | 22 |  | af92565a91aadfa3ef0c8ce2946380f0dbf61719754e441b0c06c590bdde3491 |
| Art 98(2) | Article 98 | text | EMPOWERMENT |  |  |  |  | 2026-08-02 |  | 16 |  | 884285217a174c68781989a9d6c15f714239e670507a33b75f5bdc2c6f562d52 |
| Art 99(1) | Article 99 | text | PENALTY |  |  |  |  | 2026-07-27 | yes | 105 |  | b4a423f4ce582c81a8b563bc04909fc3bacc2221e8036938e546b732e6666c5a |
| Art 99(2) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 47 |  | b07abcfe688349ee6e68181de0220707c89dacf6e98c2f85a78041e2221ddbe4 |
| Art 99(3) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 51 |  | e4a55b0c9c5619046f758d92d98f6358e45d910014426b9e60413639526a15c4 |
| Art 99(4) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 59 |  | a5ffea475c6b26a2633133cd5139e5ed8df16a98758ef1734e56076ea34d20ce |
| Art 99(4)(a) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 7 |  | caf6961202292ced8a37e9596a4099cc3d31efdefbf1ec40b4941cc8092da965 |
| Art 99(4)(b) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 8 |  | e9729f32f674e03a2109c9e927f56cdafc78230a0c500ab19721618be36ccde5 |
| Art 99(4)(c) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 7 |  | dcd92c9bebf8f1c73ead276a3a3ae359381fd496336368310a45e21f9b81c287 |
| Art 99(4)(d) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 7 |  | 87b62494ee281a376108abe4dc8d04de3e22fc79c2d617ae01a5431eea258a0c |
| Art 99(4)(da) | Article 99 | text | PENALTY |  |  |  |  | 2026-07-27 | yes | 11 |  | d8db42dd33beb66bf77ed303c4429e426eb5bdb69857be16e43c78be5b6dbd5b |
| Art 99(4)(e) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 7 |  | 39693289bc3c91357da99a3cf9a983ac1ab18928eb9e86d926ba5b336851d64a |
| Art 99(4)(f) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 18 |  | dda5882d15035e6831f1bed62ee3e55781a850d1b8919558b3e0f5c60f6f8459 |
| Art 99(4)(g) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 10 |  | e12c80e870e2a468a898430c2fd882aeb538d9ed7fd226bb734be356a7c784e5 |
| Art 99(5) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 58 |  | 9791e8886698c8cf17391ea6d3959b4cb1f8c32be23f70f4e02998da39dc6c65 |
| Art 99(6) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 34 |  | eff04e89a3e09698bbb6e98a3c060b61149fc4f121e43320e344eefdba934a5d |
| Art 99(6a) | Article 99 | text | PENALTY |  |  |  |  | 2026-07-27 | yes | 27 |  | 52a40f062a7387e11582dc1e37d2dfea2219f4cb37f8aef678d2a79c1e6a1d1c |
| Art 99(7) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 44 |  | 372dee8dec298cdf719faf73d9b221780142c05778d5a2c2bd336969de8975c1 |
| Art 99(7)(a) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 39 |  | 236e9925b885395bba1954d253c93f236abf0f45cd8d9f0e6240c5eb4437b358 |
| Art 99(7)(b) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 20 |  | ef9683dccc387b3399af8a490cbf4ff1386a73a8d5f2315ef6fad11a0c9d9865 |
| Art 99(7)(c) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 39 |  | 96b4ca798305dd47dd2b0fe8a0cfd8ebd5d78b1bc9a42cf3652c8aa4b71954f5 |
| Art 99(7)(d) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 14 |  | 2feb09a46a9425f6d65c54c7d2575ea2ec586b0adeb336e49d7510cdc2f4fab7 |
| Art 99(7)(e) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 27 |  | d83ce04e7f64cc2d74615b08baf079511642fc2ae9f557426e53af6f41785e1e |
| Art 99(7)(f) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 24 |  | a9d87d17e54074e4fc547e08c89aae5cb3a2b8f40d775a36224109f27bd1dada |
| Art 99(7)(g) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 18 |  | 4d4abf5b33ba47dcdf031d8f44455593e4a20b19cb3ab916bd03a7b1573b4e8e |
| Art 99(7)(h) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 27 |  | 675af95dd792ca3a8358555681853f6923751a392271aac9ce6e5ff7738a131e |
| Art 99(7)(i) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 8 |  | 5d44a0cf57c28d3fb288d9c53687ecc94e70a60b95395778c52667dccee5a2c3 |
| Art 99(7)(j) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 15 |  | 088f4a399d4e10f800aa714205805503e9223543cdb49c3c2be40fa3e64479d2 |
| Art 99(8) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 26 |  | 7af6477c3de37bd486e3f323abaa66b1ceb6d6e080cf14ff0d05a6d683a15796 |
| Art 99(9) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 54 |  | 3a4afbf6832f8355c58d27cd7ccf2cd0d4c4030580677a7bbb76f3d17b5a9dec |
| Art 99(10) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 28 |  | a0c976dba5414a6c819d3083099f4c5454257e9fd967d58d9b7b1c29c5641e5f |
| Art 99(11) | Article 99 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 34 |  | 709d7578b6c6cbbb27747aa0bafdae83d6bda8c706639851215ee2ef2d9a0687 |
| Art 100(1) | Article 100 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 66 |  | 9d290b964dc73164899349a2ea46c11dffe50fbdd3f1d0777b11967f7aa5056b |
| Art 100(1)(a) | Article 100 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 40 |  | ba74a461a2d58a5a77775b8990acaea5042722105217d511f21cf2e054a1256d |
| Art 100(1)(b) | Article 100 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 22 |  | bc2e4e412927f53cb6317c6d3a9dd5a7ad86bd3364cd7df22f92a7d8be0a1e91 |
| Art 100(1)(c) | Article 100 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 19 |  | 3c863f0cbeb8735db93dba456f489c238e05677d9a07dd5f8422ba5370ffa48b |
| Art 100(1)(d) | Article 100 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 56 |  | 3bf3c264bcd819a4cf8eb77dbeb0ccd384ffc12a3d968eb37e06e549af05baf1 |
| Art 100(1)(e) | Article 100 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 12 |  | d6431699d85df9ad09875a2ecb98439101169a296b243e73264398ba205d5f59 |
| Art 100(1)(f) | Article 100 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 33 |  | 39e222360dae54f11375c93e9f8531d2f005b474314724ca72a8ec431600ee0c |
| Art 100(1)(g) | Article 100 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 11 |  | 8bfb977a5d813a24a55eeb59fe4b0bbc473afe2214d4b3b3976ef99484286644 |
| Art 100(2) | Article 100 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 27 |  | 49a1346bd9c49c54a6417bf09b8dd1b3688eafe80993987b2f4d0c2e0c069e6c |
| Art 100(3) | Article 100 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 35 |  | 77ed53e727723e89c034a00fdb302de9104fad82e9a72e8bcbfc85524f570b08 |
| Art 100(4) | Article 100 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 83 |  | 85c9eeb374f61279283c3125a975ac2dd32050c6e6eb5e1fb0f8e4232d7092c9 |
| Art 100(5) | Article 100 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 48 |  | 2ace3c53b62ec75ca4b85a12d6760972fb82be8923a9b939993bdd7ec02c873a |
| Art 100(6) | Article 100 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 35 |  | d39b24cc851c0ef0b2cd7f48e0fbf34fad18532f047fdfe48b7eb6281da94dc0 |
| Art 100(7) | Article 100 | text | PENALTY |  |  |  |  | 2025-08-02 |  | 34 |  | 1deb0efb80bf1773436491881f9161586ad819f2a1ccd022d994a8d79ed713f7 |
| Art 101(1) | Article 101 | text | PENALTY |  |  |  |  | 2026-08-02 |  | 45 |  | 2ba9ff3a726f1bd4da164634647d395c346ad9f97a82fa40f0d467dbe80e79fb |
| Art 101(1)(a) | Article 101 | text | PENALTY |  |  |  |  | 2026-08-02 |  | 7 |  | 6776259e80542a140a2092a8fc0189f1ab42f07093a878a50d6e48a970843ab1 |
| Art 101(1)(b) | Article 101 | text | PENALTY |  |  |  |  | 2026-08-02 |  | 23 |  | 71ddb4c1690e614c328f85e5fb5b650790e78978f0579dc961db7498461a7b8d |
| Art 101(1)(c) | Article 101 | text | PENALTY |  |  |  |  | 2026-08-02 |  | 10 |  | 97cdff4ccb0a84c76de89a25eb771da90a6c127b0a4500984f2cc83cb94cbca7 |
| Art 101(1)(d) | Article 101 | text | PENALTY |  |  |  |  | 2026-08-02 |  | 31 |  | f6ad68b68f2b57f3c1fb1c4cca1b920cbeb830a36860feb676538d5b492dda0b |
| Art 101(1) ¶2 | Article 101 | subparagraph | PENALTY |  |  |  |  | 2026-08-02 |  | 59 |  | 41597ac68d0226c5001f01ccfa4dd826c794b94ff2464e4103f51b9443c8e30a |
| Art 101(2) | Article 101 | text | PENALTY |  |  |  |  | 2026-08-02 |  | 31 |  | d56283f65fab332b9dc26193fdb9207ee7b76ebe4f4a0669631052bbdbbea45f |
| Art 101(3) | Article 101 | text | PENALTY |  |  |  |  | 2026-08-02 |  | 13 |  | f0ffa761879efbb267596d5ada2b5b057ee07270f97d62a6e2f9cdcd0e8c6095 |
| Art 101(4) | Article 101 | text | PENALTY |  |  |  |  | 2026-08-02 |  | 16 |  | 20649be1ded0d4dbf59db98ae99669ba44d118f671b5650289b0f144cb5dc43c |
| Art 101(5) | Article 101 | text | PENALTY |  |  |  |  | 2026-08-02 |  | 33 |  | eab32d08416b12dffad370d44af18c4bbe36d00d68eeeb510db97bd6c86c6152 |
| Art 101(6) | Article 101 | text | PENALTY |  |  |  |  | 2026-08-02 |  | 46 |  | 282f6e077c536b7619432ffd2660ea6bf54017285e544587eadc434f5c97b135 |
| Art 102 | Article 102 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 13 |  | 593e3a25c9de5e54e73cb99c7adbf9f145948ef38ec802939ba06c63ddca40bc |
| Art 102 ¶2 | Article 102 | subparagraph | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 56 |  | 085a971def54e572b63a839fbb2c19292fd8e1167d010c7c33498616c456aa6c |
| Art 103 | Article 103 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 13 |  | f9117ea03376a3901efea4b2d4e2345dc3583cf47f5bd2da62625626e535e9a5 |
| Art 103 ¶2 | Article 103 | subparagraph | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 52 |  | b404db721036665af1211efd2bdcaed9dabd90f236bcd99bf8c6156d0f743c60 |
| Art 104 | Article 104 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 13 |  | 183c35ebaa5b70ddf0ee5b4abf3a2f2b1f22d45adfb638d04165cd26229c0f07 |
| Art 104 ¶2 | Article 104 | subparagraph | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 52 |  | 35c135f8025f3c4df0efcd69fe539fecd672ba90ef5ffb342f603ce345a32f5f |
| Art 105 | Article 105 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 11 |  | f351826e59963c397286b67a630280897c11f8d5ebfb69984a8ee9623830326c |
| Art 105(‘5) | Article 105 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 68 |  | ab87806f6093e2accce6e15201d6e5d5949195ed8bca75a39a6376a6f777aa9f |
| Art 106 | Article 106 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 12 |  | 8bdbce5533a7338b4b919e597d760a888f521ccfefbd259bcfc1612bdb1d9158 |
| Art 106(‘12) | Article 106 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 58 |  | fedb2eb435d6c1477d15b553ccafc2dac60f1d6a79322350da60b3ea782c0011 |
| Art 107 | Article 107 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 12 |  | df9c3075f40bb6047b8968d51adf467aff14b1c40663b3407468492d84a32d0c |
| Art 107(‘4) | Article 107 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 51 |  | 3f5168206a92bb5745ee3a23a556e6560b7c764a0e60b901c92030fb91d8424c |
| Art 108 | Article 108 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 7 |  | f17110f99077a183dae3ec7ab8b21315214fb8e80e18aa45813cc4b81b499bcd |
| Art 108(1) | Article 108 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 8 |  | ae2a69f114d2d8bfd6d7ae195ccc5bd5c471ed984fdeb355e00aaae7838211a5 |
| Art 108(1)(‘3) | Article 108 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 56 |  | 6e5e2067c38965c069aa1ce00e68fb59d9ae4631a02909995885705b711cc9f0 |
| Art 108(2) | Article 108 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 8 |  | 0e037740ce711ed6d31efd0abd91d8c69f0fba457b85c4ef89e015425e951583 |
| Art 108(2)(‘4) | Article 108 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 42 |  | ab2ea46753a0302f9a6b139de3c6767956cea2f4574e61df7fdf6e4b106c5b5e |
| Art 108(2)(‘4) ¶2 | Article 108 | subparagraph | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 1 |  | 41b805ea7ac014e23556e98bb374702a08344268f92489a02f0880849394a1e4 |
| Art 108(3) | Article 108 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 8 |  | 6591ac81d611cb6d61197a4e983a12afc2f88d47965debe04d2d7a307756375d |
| Art 108(3)(‘4) | Article 108 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 40 |  | 6e998cac4c6f42b6e4db3d08b61aef827748c8dbb47e81556ff6fc5251e2f729 |
| Art 108(3)(‘4) ¶2 | Article 108 | subparagraph | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 1 |  | 41b805ea7ac014e23556e98bb374702a08344268f92489a02f0880849394a1e4 |
| Art 108(4) | Article 108 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 8 |  | c216b39a8ca433b8e9c656179d1d8fbc0bddfb55d6b574499e4da6cf19800d42 |
| Art 108(4)(‘3) | Article 108 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 42 |  | ab2ea46753a0302f9a6b139de3c6767956cea2f4574e61df7fdf6e4b106c5b5e |
| Art 108(4)(‘3) ¶2 | Article 108 | subparagraph | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 1 |  | 41b805ea7ac014e23556e98bb374702a08344268f92489a02f0880849394a1e4 |
| Art 108(5) | Article 108 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 8 |  | 54eb8b1940cfc3346306bae167909263f99e0aca8d4708e81963fb48902d5897 |
| Art 108(5) ¶2 | Article 108 | subparagraph | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 37 |  | b1b517f86c4bfdd0299442b7b07ccbfe23d570e7b589a7bc02a4d3d044b03e02 |
| Art 108(5) ¶3 | Article 108 | subparagraph | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 1 |  | 41b805ea7ac014e23556e98bb374702a08344268f92489a02f0880849394a1e4 |
| Art 108(6) | Article 108 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 8 |  | d97c1ef91e99edabea8f37473eef7cd05d4563c08e210ca170191f96afb898bf |
| Art 108(6)(‘3) | Article 108 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 42 |  | 451b53a223a8dac143532b4c70c4b0da74a72aa4e2056623fe6a8e39dbe6ac76 |
| Art 109 | Article 109 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 12 |  | fe033863c78709b35fc728b38d1b02ed7030bc21a62cc1b638a5ee8720911948 |
| Art 109(‘3) | Article 109 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 52 |  | 26f3dd735eafb4202b0d3f2ff65adf7901219971daab9471e3ee938d1eb4b8b1 |
| Art 110 | Article 110 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 23 |  | fd4b09204847c8ea8d364ccb6c58e1705abd0a727eccafe0b87ce0309a653fb4 |
| Art 110(‘(68) | Article 110 | text | AMENDS_OTHER_ACT |  |  |  |  | 2026-07-27 |  | 58 |  | 39122bbaf3087d2a1edd77215e9c55079663ead1ae9dedf5b5df75de7cfaad99 |
| Art 111(1) | Article 111 | text | TRANSITIONAL |  |  |  |  | 2026-08-02 |  | 62 |  | ddd4e53cee7828acb098483d7616764d07ec26aea810df1f926eaa3ebfbdee3f |
| Art 111(1) ¶2 | Article 111 | subparagraph | TRANSITIONAL |  |  |  |  | 2026-08-02 |  | 48 |  | f59dbd4122533634736a18bf97301094a947a151b7d04f023d20fe69a7dee20d |
| Art 111(2) | Article 111 | text | TRANSITIONAL |  |  |  |  | 2026-08-02 | yes | 119 |  | 61667f08d39ce0bfdaeb120dcb2b69453a182ab99ba99af482554f1078b71a65 |
| Art 111(3) | Article 111 | text | DUTY | gpai_provider | gpai and placed_before_20250802 | DOC | PARTIAL | 2027-08-02 (deadline) |  | 37 |  | eba8e8b009e1189ceb9727269134b52c872c99355042ce233a85240203b0c187 |
| Art 111(4) | Article 111 | text | DUTY | provider | provider and T50_2 and placed_before_20260802 | MARK | PARTIAL | 2026-12-02 (deadline) | yes | 43 | S5 | dff26af8b44e80fff350e4a6471f2ea11f44ad90d346abd31c5f76137538c2da |
| Art 112(1) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 73 |  | 6ec22e19ee38ee82bda1f81a73cec617a5f17af56b5dd1a1ccd26432439d752c |
| Art 112(2) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 26 |  | e902c85a762b5d6614f5bec060530895e925151bc2a10f31d6b9a02c4c8dbaa4 |
| Art 112(2)(a) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 16 |  | acbaa2fb8636ceb2ea4d7e53e31714df549daee87cc0d43c727bfb4bd587adcc |
| Art 112(2)(b) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 14 |  | a219d29fb286cb664b653f0213887871b9aae5b7861712eeae3dd89bd0884a7e |
| Art 112(2)(c) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 10 |  | fb578156ddafe4108143ad8d585b2f621d79e0ccfbbe8e0988454ad77cfe4182 |
| Art 112(3) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 84 |  | decf23c2b80b6a4616823aae17c1ae149b06bf2ea77873654df15a292d640ffc |
| Art 112(4) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 14 |  | f540b7e99ae4180256ebe8d41606d8d2f3578776dfe2ab6aedb6f3d03c567838 |
| Art 112(4)(a) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 27 |  | 07843caf6df419b01a5edc7ba8c5167d3c5742929529b43da780401fc5f6a59c |
| Art 112(4)(b) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 23 |  | 4e3d38d1ff55099feaa5f3b6c69f72ef841944eb95320c444d64fa4df84c64b4 |
| Art 112(4)(c) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 11 |  | c9c33f30c04a7fed3f622adc67c1a6b68770649aa569a95843a92551472609e9 |
| Art 112(4)(d) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 23 |  | f763d185db0480d3bbcdc62ee4d331c5f5c057029e31f145af7c4f1622b9bfa4 |
| Art 112(5) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 77 |  | c99d221bc163d905b249a37a445ecf542eefb21d6d98400043ce7012905c00e1 |
| Art 112(6) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 68 |  | bf65c60af8d22fa6f27e5aca05004c66af6cb3d3e16983323a50022dc9c37ce5 |
| Art 112(7) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 62 |  | 235b356b706896ab0c2231b9e31e4b13dec00e08593127f28608d0979cdf539e |
| Art 112(8) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 30 |  | 82ceeaeca4518e16ca69fce5dda40c5ff4b62b4b4b08f9fef7e53ece07f77d00 |
| Art 112(9) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 41 |  | dbed4dba21ab3ea43a4976bd1fb2905eb2c88c10618df930a90049b13454abb1 |
| Art 112(10) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 45 |  | 7c66fbe4d89af765d0cd2c927aea80d0e39f6138d48a79524dbb11e9ff65dc9d |
| Art 112(11) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 50 |  | 8f284edc05d4493cef3a5da0239df354394ae2f3baab6041b22fe4bc23dcab0b |
| Art 112(11)(a) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 24 |  | d7961308982879dd4e4d7f5d0f55af93b086b4088bce0dabde38f6af081f31a0 |
| Art 112(11)(b) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 11 |  | 75a44530e9e36e63787b865f7c9127dec1f7a8e000cb5eac467baf51a6513639 |
| Art 112(11)(c) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 13 |  | 9f6ae4a3735ad32cfec90656124dbaee2606ccac9b6ab51955c49943b2b1357e |
| Art 112(12) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 51 |  | e03e847c2a82d7f142fdebbdbd00617c74263b39011b84234f21269d78f7cb60 |
| Art 112(13) | Article 112 | text | AUTHORITY |  |  |  |  | 2026-08-02 |  | 86 |  | e028e227823ce12d013689e4f7c841148e55e5c3b62a26c4afffb0c150dbb644 |
| Art 113 | Article 113 | text | TRANSITIONAL |  |  |  |  | 2026-08-02 |  | 23 |  | 7521c32a90f5ee981042548d552a96206956fd9a1b9c292a5454ee68610371f8 |
| Art 113 ¶2 | Article 113 | subparagraph | TRANSITIONAL |  |  |  |  | 2026-08-02 |  | 7 |  | d84de11a084926a49c435b80c07c303e11fbbcb6114fcbc53ac9b55f8fe1ad8a |
| Art 113 ¶3 | Article 113 | subparagraph | TRANSITIONAL |  |  |  |  | 2026-08-02 |  | 1 |  | fc60e56df42f434f3de1530620365e194f333ac4a91bef0541f083a99bd26929 |
| Art 113 ¶3(a) | Article 113 | text | TRANSITIONAL |  |  |  |  | 2026-08-02 | yes | 34 |  | 567b7843370e06c02a74303cfd4f69c8bf58e1a0b04b66f5f6199465f047f9a4 |
| Art 113 ¶3(b) | Article 113 | text | TRANSITIONAL |  |  |  |  | 2026-08-02 |  | 26 |  | ddb09e8f07b0070ccff5d65cccd8e7ecad2a6f396e7ecdbf1790ad40e1c05b6e |
| Art 113 ¶3(c) | Article 113 | text | TRANSITIONAL |  |  |  |  | 2026-08-02 | yes | 16 |  | f4df3a331ff3cfedeee8a028ffcfe929ea2b50dd93acce7fbb11dbda5ef21eaf |
| Art 113 ¶3(c)(i) | Article 113 | text | TRANSITIONAL |  |  |  |  | 2026-08-02 | yes | 18 |  | 2d54280e9ba1096cf4d3f30634c29fd049b81962349b412d66fc5b448d2a8f38 |
| Art 113 ¶3(c)(ii) | Article 113 | text | TRANSITIONAL |  |  |  |  | 2026-08-02 | yes | 17 |  | dcc3f393617f762c6c04c14ba14ff27d0c955fd30f39018ba60a3ab7fba101b7 |
| Art 113 ¶3(d) | Article 113 | text | TRANSITIONAL |  |  |  |  | 2026-08-02 | yes | 10 |  | 62485b22f9b82f9d4636797fac5a540b84a433f8d67c4649fb45b26717b445a5 |
| Annex I Section A | ANNEX I | text | LIST |  |  |  |  |  |  | 26 |  | 9ebfc24ba3bb0565941baf164ad0e7ace54e805792e21aaaaf9b172c8fc6b5f0 |
| Annex I Section A ¶2 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 31 |  | ba6f403374614e5d2adfc53cfffd68360eb1914325463c3160e6e4126c3d4258 |
| Annex I Section A ¶3 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 39 |  | 963c1706e2019f8301f5f5987627dfcd0cfe5960968aac6008fb3145f5f2fdd0 |
| Annex I Section A ¶4 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 44 |  | e131062de6b7c740cc3f648c0ef81813ef8d23914e3907dbb443b240f50ad537 |
| Annex I Section A ¶5 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 46 |  | 1287e029f570e4917c05281a54986e9168620d20c28a3d6f244d3b987e97f440 |
| Annex I Section A ¶6 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 42 |  | 39c7f9b67dcf2ddc32d008b930e30958b26b77f1ea8f9fb5196e095257e26c76 |
| Annex I Section A ¶7 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 29 |  | 1018dfa5c9c58377f72439981e4f94ee213cef9f45c51f5cb0fdbff7157ee67b |
| Annex I Section A ¶8 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 31 |  | 6831b31479cc2a0938ec9d9125b2ae9f5cbb13cddc97eb3aa9b2aba60b27f0d1 |
| Annex I Section A ¶9 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 31 |  | 418fe903577fcc350d202968a7fe13c69078c84e825588b7bf9d57399bcc7915 |
| Annex I Section A ¶10 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 44 |  | 54c39869acb22271b46655458b925b4230c89de11caa1769fa980694241dc4e8 |
| Annex I Section A ¶11 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 36 |  | 1154e175f0642ab28e3c70de6310791f3efd3cfd94e259bd8277c8e2f4c59e50 |
| Annex I Section B | ANNEX I | text | LIST |  |  |  |  |  |  | 39 |  | de2ff149da4100bba6f4a33607d8bb380991e3f052bb487fe731b998a945a776 |
| Annex I Section B ¶2 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 36 |  | df1b9ff333f8f38a14f76d055adc9b5650dd1a26b30002398a12fe79c2ceacb1 |
| Annex I Section B ¶3 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 34 |  | feaf288e2d4ce10ec8d9bb951802b99dc5941cb05cc79996e718bc2c417073fb |
| Annex I Section B ¶4 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 29 |  | c07b99474b934dfb2768af932d946bdeeccb029f84539e4486c7b13c07ac9e5d |
| Annex I Section B ¶5 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 33 |  | 77dddd0840ead490cd865f7bad2687737654efd8cd5607e59fd4226bd17674b6 |
| Annex I Section B ¶6 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 59 |  | 24fe6a017af406b294e5e81e103b0e21921b8a4480d88775dc3ea97bdafaa989 |
| Annex I Section B ¶7 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 141 |  | dfdfeb2e48f74d52c2e08d8886d4f2c87cc53aeb8fc5f5452214efd7742ccaef |
| Annex I Section B ¶8 | ANNEX I | subparagraph | LIST |  |  |  |  |  |  | 133 |  | 748f0bedde8a81eafeb503c8c5a859c6d74209fc058a3abaecdebeee400f7c04 |
| Annex I Section B ¶9 | ANNEX I | subparagraph | LIST |  |  |  |  |  | yes | 42 |  | 21076789c39e21956cfca43844f3650295ac6d22a0eedc000e508cf7debdea76 |
| Annex II | ANNEX II | text | LIST |  |  |  |  |  |  | 11 |  | e4d28ef9c02c259fb623d888d2a5647b1e0140e2ab730bcec23a551849f27ec8 |
| Annex II(—) | ANNEX II | text | LIST |  |  |  |  |  |  | 1 |  | 5f2b32fcc33af3c230eb731bd99fc75fe269c1017a8f6c33d724289af48b4e4d |
| Annex II(—) ¶2 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 4 |  | 766766490b1465d2e18a8ccf838c0a0dd8b3cb6998ad36a010d9cfcc4f349e2d |
| Annex II(—) ¶3 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 7 |  | 85f8f4b399a52b21b3f346e33e17e1f6997a04694b158fc88aa0e827b72c6e92 |
| Annex II(—) ¶4 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 8 |  | 23df0ac285b42fadeeb8c2c827c4ea0eaf2b0f485495c3478387988ad4571aeb |
| Annex II(—) ¶5 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 7 |  | 57ee9f4543c7f0c820a6569d7e9f039d3575625f84f6db731db48fec36773ce6 |
| Annex II(—) ¶6 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 4 |  | 358ee089cf60dec98bb6f4d3ad4bc733fd05ab1dc4daeefb1a67dabf721b8c97 |
| Annex II(—) ¶7 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 7 |  | 6ecfe077f68d6fcd52708e4b3ed8ab6a74c800434f654fa397c9d2b3e8af1488 |
| Annex II(—) ¶8 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 7 |  | cd7376706cb97caec4c424e8e4539a041664e2c6f83799c452e498191ec71312 |
| Annex II(—) ¶9 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 5 |  | eb4388a3f3e60b11b3be4a4d516b67716ddeffe13630feefbd15426628c465eb |
| Annex II(—) ¶10 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 9 |  | 6e3e1c06de1fb765b35a1c656e8f1a342dd71ec3229a30bd94cf9e8fc0d8fae8 |
| Annex II(—) ¶11 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 6 |  | d26f1ca836cc5139726d574bf4290d022b3f288d9c401c135bf8c7556a50a7e0 |
| Annex II(—) ¶12 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 1 |  | d57fca98b38a4a960b1498f0a393ab1e4d137bd67b313826bd87cb24b2417f04 |
| Annex II(—) ¶13 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 2 |  | 7320f1c8afce366ce25625af3927859f26bd2b2bd6389bb74b5028a0625423b8 |
| Annex II(—) ¶14 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 4 |  | bb649e4178722aefbbc243fe10e45046db3fcedd5175fbaa88dae0f228c771b1 |
| Annex II(—) ¶15 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 1 |  | b241ded00b53f0e0c2d605e29c8067124bd3d51ac9c76d8e773b8819ec5017f6 |
| Annex II(—) ¶16 | ANNEX II | subparagraph | LIST |  |  |  |  |  |  | 15 |  | 45649cb4950168b8a44ec30527033ae2b2ded9d3d9d2c7d6d6e8b39a172dc8b5 |
| Annex III | ANNEX III | text | LIST |  |  |  |  |  |  | 18 |  | 5240ae49a099ee7bd347efe4cfab1a163ef7ff24fb8ec3b254568eff4ef90c1a |
| Annex III(1) | ANNEX III | text | LIST |  |  |  |  |  |  | 15 |  | 85c5bbe8319afc2ed5467aad65be7bce697b2accb423af0e5458aa73e462bf35 |
| Annex III(1)(a) | ANNEX III | text | LIST |  |  |  |  |  |  | 4 |  | 8868ce7321e9b9ff581c7d1e24f73ca969cb96afe54432323fb0c913ed9c8662 |
| Annex III(1)(a) ¶2 | ANNEX III | subparagraph | LIST |  |  |  |  |  |  | 35 |  | 3fdaf6346360265d8b0f16b5bb515b4443335cce58807d4710cf536e237a0072 |
| Annex III(1)(b) | ANNEX III | text | LIST |  |  |  |  |  |  | 26 |  | 13e97fe9feadc7358b824ec6f3e660212f0d164f82325b6d227129bfccb5809b |
| Annex III(1)(c) | ANNEX III | text | LIST |  |  |  |  |  |  | 9 |  | edc7479138d1a144b314f1f33aad31ff527dbab6431620cecc9d1558a124e1a0 |
| Annex III(2) | ANNEX III | text | LIST |  |  |  |  |  |  | 32 |  | 5a411edbd45cd09cc121ef113f7f311be55e368329cec01b97941c09ad820aad |
| Annex III(3) | ANNEX III | text | LIST |  |  |  |  |  |  | 4 |  | 53dd7c92fedc7be176f8e27766576e26843cba7d91f8ea352fd517d505bc5bce |
| Annex III(3)(a) | ANNEX III | text | LIST |  |  |  |  |  |  | 25 |  | f43790a61f684fe79c9587c45c4bed61ff4abe180658ef29ae2b6600b6da5f0a |
| Annex III(3)(b) | ANNEX III | text | LIST |  |  |  |  |  |  | 33 |  | 4c4924d08d3f625c135409f7b029e3d0ff57916c9b445a750d4fc3c8ba194fa5 |
| Annex III(3)(c) | ANNEX III | text | LIST |  |  |  |  |  |  | 41 |  | ab508e0b9f70e90a427debe950158912275a2e99faaac4d2aeb352a9ba93bf5d |
| Annex III(3)(d) | ANNEX III | text | LIST |  |  |  |  |  |  | 30 |  | 72775fcdc47139937810f7fd114b36dc15f0659d52bd3354590eb94a6ee9aafd |
| Annex III(4) | ANNEX III | text | LIST |  |  |  |  |  |  | 7 |  | 4c1910251335659ee4494c5df89cc18395aa4d277a4f2c5ce39dc72a9a715202 |
| Annex III(4)(a) | ANNEX III | text | LIST |  |  |  |  |  |  | 31 |  | 280f9c98d9470d7e25692a1f1beda83dc35481a088fdbe9e7857cf3ded2bf9e5 |
| Annex III(4)(b) | ANNEX III | text | LIST |  |  |  |  |  |  | 48 |  | 35438987791cfded4c9485caeb9e5327ee94560a0645735777c0a1f0e69d0d1d |
| Annex III(5) | ANNEX III | text | LIST |  |  |  |  |  |  | 14 |  | 4dbe9c7348905fb5a33087e4e80dbd96a0b57d63ece0bdd17d0a8a8e6c71048b |
| Annex III(5)(a) | ANNEX III | text | LIST |  |  |  |  |  |  | 45 |  | 43ae4f11e3dd77eb4d39718ed5de3bd9819971850627f23aac0175c16012ee2a |
| Annex III(5)(b) | ANNEX III | text | LIST |  |  |  |  |  |  | 32 |  | dd63c3122d92d0ac6d19fbe4ce24105b58ab89a5bac9c670a8f8aac705b92f2d |
| Annex III(5)(c) | ANNEX III | text | LIST |  |  |  |  |  |  | 24 |  | 0b0d0711c963f6eaed622b5dc9e277ee9c74d45af1f2594f08dadafe20473dc0 |
| Annex III(5)(d) | ANNEX III | text | LIST |  |  |  |  |  |  | 46 |  | 4858d5f7e99e5dbf0716bd3916dd80f37debba82abad2fa4b1f50deeb58757bf |
| Annex III(6) | ANNEX III | text | LIST |  |  |  |  |  |  | 16 |  | 6ba325adfddffd543730aada1c483b7ae3d103a58adbbcd9dbfd649fd82e1ed7 |
| Annex III(6)(a) | ANNEX III | text | LIST |  |  |  |  |  |  | 46 |  | f381d27fce7d99eb1b542fea9bcbcd3383b0d7e7b2a29a5f5cdba0f347dc3aa6 |
| Annex III(6)(b) | ANNEX III | text | LIST |  |  |  |  |  |  | 33 |  | ef5cab149ee0665b35a1bd959de9acb68661bed91571ac43e92f150975a1e131 |
| Annex III(6)(c) | ANNEX III | text | LIST |  |  |  |  |  |  | 45 |  | 4c4b675ca3c1a94763b5fece5eaffacc667754fecd003f6718956b59cad523f0 |
| Annex III(6)(d) | ANNEX III | text | LIST |  |  |  |  |  |  | 76 |  | de939e9d7fc5752859366d32cf12a6037a3c67b1b4bcdfb513d8125d16e2b1ef |
| Annex III(6)(e) | ANNEX III | text | LIST |  |  |  |  |  |  | 56 |  | 9ef2ae6e4f3cbbc1f3b7699bbf5cbfb0fbe514d83e51065b507e09e080c93b3b |
| Annex III(7) | ANNEX III | text | LIST |  |  |  |  |  |  | 20 |  | 8a2b348209a645e2a0d860188678935f12ae0048c4130ea7273fc26a345ff2d8 |
| Annex III(7)(a) | ANNEX III | text | LIST |  |  |  |  |  |  | 27 |  | 8c034277a3eb0b014e456f0e521dd57e10f20630dad66ae34804ae4a0efd5fd3 |
| Annex III(7)(b) | ANNEX III | text | LIST |  |  |  |  |  |  | 59 |  | 1952a66b2696c0f0fc3c86a1bd88fefb529ca6db4bc852bb4ec33bf70b7fd971 |
| Annex III(7)(c) | ANNEX III | text | LIST |  |  |  |  |  |  | 63 |  | 93391f2170e1ea388347bccfd4b0c9665559b4df4400e5e162853889b06e1d37 |
| Annex III(7)(d) | ANNEX III | text | LIST |  |  |  |  |  |  | 51 |  | 9e9f6394ff4e4e1ae6a75cf7dc58a0e6903c9eea4a301ad42615febe47742af4 |
| Annex III(8) | ANNEX III | text | LIST |  |  |  |  |  |  | 6 |  | a2f71876191c8bfa4d6796abbf01a9e823d25d5ccfe7cef2221a4522c6d0c82b |
| Annex III(8)(a) | ANNEX III | text | LIST |  |  |  |  |  |  | 50 |  | 3cf2988ffd5a1fe1969eb228ec2631ec8ceb1eea0dad7de9374a305a61ae2b09 |
| Annex III(8)(b) | ANNEX III | text | LIST |  |  |  |  |  |  | 68 |  | 76e91d0cd7291a743f916a81a4254a0ab2c47ad9e81cfe09c3251d5ec1e7708a |
| Annex IV | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 22 | S2 | 3ce83c730e41ff2c607b736f175919502a054f5409fb37bcfd71f4b0864a039f |
| Annex IV(1) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 8 | S2 | 8c78f0605e9b1675cb5938a3fbf825cef186ec566a857cdea5de65338aeb0737 |
| Annex IV(1)(a) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 20 | S2 | bc09ae8eea21c1f7a0897f03d26c71a988a95c2fe41853a568c1d02101ce8190 |
| Annex IV(1)(b) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 32 | S2 | cd91d9bdd16a9fea446d2895f62f56467ccd1b059af197adc9d7f926aa7eff52 |
| Annex IV(1)(c) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 14 | S2 | 6782a210392ac8db9c4b086b87c817f20bfffea8ec963841d56385c6cc168b8b |
| Annex IV(1)(d) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 30 | S2 | e2d290f91e1e99adaf7b99f9dcd514b331aa9d0a02bb66082d6a834ebd8b123e |
| Annex IV(1)(e) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 14 | S2 | b7c0b7e7da82cb0d379b12ad025fcd175f3ef3558875282735c2c762564ff2e2 |
| Annex IV(1)(f) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 23 | S2 | cf9963b8ce8daa8e596f7d650fb847ee3c50817df4249897d273168faf755cc9 |
| Annex IV(1)(g) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 10 | S2 | cc4a22d96b9aac07932d1186dacc458faa25a4a68d552366b1bca51553ce79f3 |
| Annex IV(1)(h) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 19 | S2 | 9c7fe01448b4c8d18c0986a2a69db4f42ff46f82200380144c91b417a9971420 |
| Annex IV(2) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 18 | S2 | a34fff4af0ec493f3ed98f7108be7a23f529c80551195e370f97c85380bda1b0 |
| Annex IV(2)(a) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 36 | S2 | ceb06bb881a985e8f2df25fdb00f42dec271016db6e19505675935c83bf11c15 |
| Annex IV(2)(b) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 103 | S2 | 674903b4522ff0016c58d34c96481ffed28b40bd2dbf5571194c2fdc5a838f88 |
| Annex IV(2)(c) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 36 | S2 | 4c538c7e5b63ed82ae3ac79ed1d40c20ac36eb8a49aa58a2bd0f11bd63a85041 |
| Annex IV(2)(d) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 56 | S2 | b682d1825502afe9748f1c5dc41b5fb6dc3346e075445699a8ed42853dddfdad |
| Annex IV(2)(e) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 40 | S2 | 08098637ae04ac0fb0896123d250096ab8422403094aa63afa00c7296e0c3425 |
| Annex IV(2)(f) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 46 | S2 | dea5ad09129409104c0b390a031be20e3f0471fd5e367d446f85c103fa8b57b7 |
| Annex IV(2)(g) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 69 | S2 | 0f3c8a39e1b9133118725db144b99da5f4f355022b000e923941fdd380d4a6f9 |
| Annex IV(2)(h) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 5 | S2 | c9b8bcccea03293bf476f59a23c71549b4eab1c374c405ebc25e22137d88b946 |
| Annex IV(3) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 119 | S2 | 49f273930b12b80def48a7c35e94bd0c435fd5da393f3e2fd5a77dfafa6cb568 |
| Annex IV(4) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 14 | S2 | 7d6cda6fe8ea40524e5504bf8263d8fcf034fd8681b180a913a81688bfe00244 |
| Annex IV(5) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 13 | S2 | e4031458ebec950bee9efef417eac57201e37f8ad33e1cdc92cc7bedba4dec68 |
| Annex IV(6) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 15 | S2 | 7e8f86eb825c7293e3f80d1493242bc39009e9ee7c4b625cc32616f482f8af8f |
| Annex IV(7) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 64 | S2 | a17b49a76a8c8cf1222c07a1f14fd224c9d67bd093c1a7672061c8c50782963b |
| Annex IV(8) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 13 | S2 | a031756283e2ea99e38221e54863ad45d8b6b2c3b7b46b7e1e53a43e519904d4 |
| Annex IV(9) | ANNEX IV | text | CONTENT | provider | provider and HR | DOC | PARTIAL |  |  | 33 | S2 | 02c92916a9e67bc79d950374e9a66f9edee69b8de4f601a7d531bc88ab00dc09 |
| Annex V | ANNEX V | text | CONTENT | provider | provider and HR | CONF | PARTIAL |  |  | 17 | S2 | db9fa475aa9a612b953f36015bb762febbf379feeff9eb5749f6316c3f29f589 |
| Annex V(1) | ANNEX V | text | CONTENT | provider | provider and HR | CONF | PARTIAL |  |  | 19 | S2 | c197d533d0ca24d15090716241ed09bb3c851f9854b770bda943372974f4b132 |
| Annex V(2) | ANNEX V | text | CONTENT | provider | provider and HR | CONF | PARTIAL |  |  | 14 | S2 | 1b33b76ee89d733689051ba13e2e65650d93aae84b08050e030b73b7f6126a3f |
| Annex V(3) | ANNEX V | text | CONTENT | provider | provider and HR | CONF | PARTIAL |  |  | 22 | S2 | 1a4c21ed9d716b50f157ff1091546215128731734deb8dd80f168c7ec5bd09fd |
| Annex V(4) | ANNEX V | text | CONTENT | provider | provider and HR | CONF | PARTIAL |  |  | 37 | S2 | 605e19b7a27a59f2149bd3b70109efac0886e6c080d921b2a7461bfae79e3adc |
| Annex V(5) | ANNEX V | text | CONTENT | provider | provider and HR | CONF | PARTIAL |  |  | 28 | S2 | e1a04f27517a0372348112a0b0e39e09f07bfdb70879d83e774763f679325300 |
| Annex V(6) | ANNEX V | text | CONTENT | provider | provider and HR | CONF | PARTIAL |  |  | 19 | S2 | 82c4dba75835f21969313b38cdd5e1e99c5bd80c2e7982e99fd1f5b8a6c9bc45 |
| Annex V(7) | ANNEX V | text | CONTENT | provider | provider and HR | CONF | PARTIAL |  |  | 25 | S2 | bcda51e574da0922004d7d24b3d53d2461d26b4cc1bf145f83d352fee02d62ab |
| Annex V(8) | ANNEX V | text | CONTENT | provider | provider and HR | CONF | PARTIAL |  |  | 35 | S2 | c5fe6dc83353b5871b0a666d378d473d9cf418b5a8c152fecc32d141699151c1 |
| Annex VI | ANNEX VI | text | CONTENT | provider | provider and HR | CONF | PARTIAL |  |  | 21 | S2 | 2f3463518b0c739efb4751f70918c0127f602f70f2500b3cd47a4afe805fcb4f |
| Annex VI ¶2 | ANNEX VI | subparagraph | CONTENT | provider | provider and HR | CONF | PARTIAL |  |  | 19 | S2 | 946309674acd9c101a6a479d3d4db13344e6a2cd6daf3a40acc9076db3f23f17 |
| Annex VI ¶3 | ANNEX VI | subparagraph | CONTENT | provider | provider and HR | CONF | PARTIAL |  |  | 33 | S2 | 807da383ef38ebbd2bc3284c2826c795fbb6095165b5416deb2efaa594f56eab |
| Annex VI ¶4 | ANNEX VI | subparagraph | CONTENT | provider | provider and HR | CONF | PARTIAL |  |  | 31 | S2 | 93cda805d1a90993c405ad5f3ab2e6106f639c30204c77182bd35b93c0386396 |
| Annex VII | ANNEX VII | text | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 28 |  | 7d235e72a35f091c1f8ff7491251100d6add3fc56e16d3c3b6988bec57b6b576 |
| Annex VII ¶2 | ANNEX VII | subparagraph | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 52 |  | 37aac9466eecee5a5caaf4a81c5ffce10318e97d1c3c2f6aab3399b928fc9a85 |
| Annex VII ¶3 | ANNEX VII | subparagraph | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 8 |  | 88bfd791c247b8edf51a1960eac1bdf363abb92d395e604b8ebbb6bf3b6fe2dd |
| Annex VII ¶3(a) | ANNEX VII | text | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 22 |  | 0b6066e3206e729a46d7400d56df775e1ce6de96255dbdb0a6047e042f56cf29 |
| Annex VII ¶3(b) | ANNEX VII | text | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 12 |  | 61e6ba93b382d21cce6efe9c1ad9337fe54ea5a11990868b1eadec46bf8390ea |
| Annex VII ¶3(c) | ANNEX VII | text | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 14 |  | d26474509ee4327898d816e50c39c6fbaa98d69045370b6da780a406aa72ca8e |
| Annex VII ¶3(d) | ANNEX VII | text | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 17 |  | 1cfcd73b098f09e52c63881a89ed713cc3c285d284919fc4c8edafdd7a0a64c7 |
| Annex VII ¶3(e) | ANNEX VII | text | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 18 |  | 6a578f874c4c8e80fceaf814fe73515d8f4711e24f3452613d548a634a798582 |
| Annex VII ¶3(f) | ANNEX VII | text | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 16 |  | 2782e27b32826b27275f35e0793bd4c886a622a5f0d3827546f0170be9487762 |
| Annex VII ¶4 | ANNEX VII | subparagraph | NOTIFIED_BODY |  |  |  |  |  |  | 25 |  | b613dbde5e4a5d2cc06e2bad5aaff16c29c18ed1d2e90a7bc675721a6dd6cc9f |
| Annex VII ¶5 | ANNEX VII | subparagraph | NOTIFIED_BODY |  |  |  |  |  |  | 12 |  | 14b81d8c7be4135f3674fce5cea9543d62ec34c131fb4d1b9c1feb7dd8e48277 |
| Annex VII ¶6 | ANNEX VII | subparagraph | NOTIFIED_BODY |  |  |  |  |  |  | 19 |  | b67af8df7a0a4e984495d956535572d1ab53a245bccac47efb8f5a0c7f2eeb01 |
| Annex VII ¶7 | ANNEX VII | subparagraph | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 24 |  | c4f2c625b320d9a2a1b9e0d533ecc576ee75b4e7bcb5e9adaac8aff000038bb9 |
| Annex VII ¶8 | ANNEX VII | subparagraph | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 33 |  | 1fa939b7514032e240bcda79a72048a0af7cce3167bbf429c1278cb09dfcb1ab |
| Annex VII ¶9 | ANNEX VII | subparagraph | NOTIFIED_BODY |  |  |  |  |  |  | 35 |  | 177580df7deb2e8444cda43935c7bda78b466131423c3aa309060ef9ade92d73 |
| Annex VII ¶10 | ANNEX VII | subparagraph | NOTIFIED_BODY |  |  |  |  |  |  | 27 |  | f3450f3af3515d7eb3601949b47abc943b7033b42868fdf9c3ce6102093600b0 |
| Annex VII ¶11 | ANNEX VII | subparagraph | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 65 |  | 417f09f6f39e775bb287920c1bc8cb29fd53c387b8861f0e8954a6ece938e3ac |
| Annex VII ¶12 | ANNEX VII | subparagraph | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 5 |  | ea067ac277f4a552bdf143758cd51a01b86b5f19e7b2950755c6612cd6582298 |
| Annex VII ¶12(a) | ANNEX VII | text | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 7 |  | 2e84da5c884d1cd8b47db17f335e03d2e33f9338e48074be510bcdf39dd7bfc7 |
| Annex VII ¶12(b) | ANNEX VII | text | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 16 |  | 94108403daaef095fad0812e659ff9c7a660013db45ce63d16de0967bb102096 |
| Annex VII ¶12(c) | ANNEX VII | text | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 8 |  | 290667beac5a27776b04fc9b97d6573e7ddc8992003e8e73c5b6d598c22dcb79 |
| Annex VII ¶13 | ANNEX VII | subparagraph | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 60 |  | 0dd1c95d03028b020dea1009989a31dfcd6b723a8794cc4e3a22ce30c09b7c19 |
| Annex VII ¶14 | ANNEX VII | subparagraph | NOTIFIED_BODY |  |  |  |  |  |  | 73 |  | 03dbc56dbad7c712db3eaa64743dabc2fca2bfa8631585b0fc7d28a8808c7410 |
| Annex VII ¶15 | ANNEX VII | subparagraph | NOTIFIED_BODY |  |  |  |  |  |  | 84 |  | b4c83c7efbd8eaea90339aa468a74a13f31c2ac28693483e21ffce79fb96161c |
| Annex VII ¶16 | ANNEX VII | subparagraph | NOTIFIED_BODY |  |  |  |  |  |  | 35 |  | 380aad5ba7a785cdac29a596e4c7207cad9c30cc57a67dd07ea752807613ad68 |
| Annex VII ¶17 | ANNEX VII | subparagraph | NOTIFIED_BODY |  |  |  |  |  |  | 62 |  | 6d2dd011379f76070dbf66899aad2eaaafb2869309d2befe2fd74f00b48c43e8 |
| Annex VII ¶18 | ANNEX VII | subparagraph | NOTIFIED_BODY |  |  |  |  |  |  | 35 |  | 325911b0254d8e9fde11d10854f99f5003569fa7e68d4967bcac6e0211c8179c |
| Annex VII ¶19 | ANNEX VII | subparagraph | NOTIFIED_BODY |  |  |  |  |  |  | 43 |  | ba0a4a68d399ab1ad8d66ba13e35487263d042071066c9fa03e9ddf71ca52182 |
| Annex VII ¶20 | ANNEX VII | subparagraph | NOTIFIED_BODY |  |  |  |  |  |  | 75 |  | a91ece52842fb5d98538acfb531514b7e1fcac8fbf26d464b20662fdaba727f3 |
| Annex VII ¶21 | ANNEX VII | subparagraph | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 147 |  | a72c840675979c8880ecd32f5ea077d2902d8a4efffdc2a69e0646824c947cfe |
| Annex VII ¶22 | ANNEX VII | subparagraph | NOTIFIED_BODY |  |  |  |  |  |  | 37 |  | 68aebbb2668e8c2e427d627ac4ec7212e166b8ba49d41401e61c3e4dc7d1d1f8 |
| Annex VII ¶23 | ANNEX VII | subparagraph | CONTENT | provider | provider and HR and notified_body_route | CONF | PARTIAL |  |  | 39 |  | 2da0ec2970cfe134d4031da241480a624337b81a1e9920498ea310384d35e9b6 |
| Annex VII ¶24 | ANNEX VII | subparagraph | NOTIFIED_BODY |  |  |  |  |  |  | 59 |  | 8837914712ede5fd8b2e817c5d647bf23ffa386769d3be9b8983a989b5e05503 |
| Annex VIII Section A | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 26 | S2,S3 | 67a58053eb48840c5641dec7174d48ea272baae0f8f5905efe4c743509480ee8 |
| Annex VIII Section A(1) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 9 | S2,S3 | 7bcb2f883c6fd20b55eb8029c5ad63870a803acbb2e120a423c87bb8ebfaaee2 |
| Annex VIII Section A(2) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 24 | S2,S3 | d446fb7c7d13e072e62d0db91463153e0d3f072e135bf93927f14d522923358e |
| Annex VIII Section A(3) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 12 | S2,S3 | d654190c4d2bdc224bd40d933c7617fb1400624496b14147203e18f99b425251 |
| Annex VIII Section A(4) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 19 | S2,S3 | dad638aa6596b34ad4a5355cf22ed02ded36e34d9bd567fdf187d473788cd8d8 |
| Annex VIII Section A(5) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 21 | S2,S3 | da714100279f9c6233ebc98be32100367b2ff61b04aa753fb56ca1e2ed4f0054 |
| Annex VIII Section A(6) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 18 | S2,S3 | 3bbbf6de2611dde09c19da2d462afe503ef07eec6aff2f3de7307daba3373e0f |
| Annex VIII Section A(7) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 20 | S2,S3 | 34658c36372e5a4826cf3e4413d6b03b43af4c8a1891704857a7d172adaee9ba |
| Annex VIII Section A(8) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 26 | S2,S3 | a70c859b07c689f4346e48cc00470eff13ed770c5ba10d03becb5b5dd466c36e |
| Annex VIII Section A(9) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 13 | S2,S3 | 07952c63a898c8ed60fbd15871e27f5ef286d4cf7f8e7ca48f56bcd73b7b81ad |
| Annex VIII Section A(10) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 23 | S2,S3 | e3f49b1c680c785df584e712b9622de5c69164cf613238a7f125cda76cfcddce |
| Annex VIII Section A(11) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 13 | S2,S3 | a031756283e2ea99e38221e54863ad45d8b6b2c3b7b46b7e1e53a43e519904d4 |
| Annex VIII Section A(12) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 37 | S2,S3 | 05c0f1d2c0c6df8179645c07245f2827112d6ca3752720adf78b470e857c33f2 |
| Annex VIII Section A(13) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 6 | S2,S3 | 2749346987cd5d6c7f1f5e8258b5949fde006ae9a01f68beb579c137a487cc97 |
| Annex VIII Section B | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 25 | S2,S3 | 8feda2856fc3046b46a62af083effa67ac466cc76cc05f4b2e4eac143ff2da30 |
| Annex VIII Section B(1) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 9 | S2,S3 | 7bcb2f883c6fd20b55eb8029c5ad63870a803acbb2e120a423c87bb8ebfaaee2 |
| Annex VIII Section B(2) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 24 | S2,S3 | d446fb7c7d13e072e62d0db91463153e0d3f072e135bf93927f14d522923358e |
| Annex VIII Section B(3) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 12 | S2,S3 | d654190c4d2bdc224bd40d933c7617fb1400624496b14147203e18f99b425251 |
| Annex VIII Section B(4) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 19 | S2,S3 | dad638aa6596b34ad4a5355cf22ed02ded36e34d9bd567fdf187d473788cd8d8 |
| Annex VIII Section B(5) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 10 | S2,S3 | 12a961f4d8b9b3f291f73e8df84165c6a446b9912ee955a38ec29db76f1751ea |
| Annex VIII Section B(6) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 17 | S2,S3 | 2c7f02a374e4a7c66b40fad8a8c1658e4f8148ddba35b5a917c3670c4b569659 |
| Annex VIII Section B(8) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 20 | S2,S3 | b00959f8c2c50dae2511ec482cfa20b30617d9c21ceb4ebe6a360715be370e18 |
| Annex VIII Section C | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 26 | S2,S3 | 0e697a40780bb837a23497478af85b12701cd54f838c0bfa846b8d5c90a7195c |
| Annex VIII Section C(1) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 9 | S2,S3 | 761faadc95d13e899e1a2c97ecd202b49c2c29211a14a1d6499337538062b0d4 |
| Annex VIII Section C(2) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 16 | S2,S3 | c64059551e2fb005388b61d01869174892f04252211321e510c43ab68bb0fc5d |
| Annex VIII Section C(3) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 16 | S2,S3 | 38f2de4c8c94a0adba36e9ba773ab4742a367a2031d0e553f73988aafbcab5b0 |
| Annex VIII Section C(4) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 17 | S2,S3 | 10bc754daedc0f723ffdc6d6729f6daacd7f2427229022495241cc09b6cc7a63 |
| Annex VIII Section C(5) | ANNEX VIII | text | CONTENT | provider\|authorised_rep\|deployer | (provider or authorised_rep or deployer) and (HR or HR3_exempt) | ACT | PARTIAL |  |  | 36 | S2,S3 | b559469eabe6f252adbf07720dd3b59eec25ce5e8c8c5a901181bfe61d81899c |
| Annex IX | ANNEX IX | text | CONTENT | provider | RWT and provider | ACT | PARTIAL |  |  | 28 |  | be4b06d6d0bc60408830d2b8f41be6e2eaf9b49fce855af528dd841fe523683e |
| Annex IX(1) | ANNEX IX | text | CONTENT | provider | RWT and provider | ACT | PARTIAL |  |  | 13 |  | e3ba1597778d7a90d9b6c3dc8f6f28b06d5ecc6880d7e3a4becb99326d8d5e41 |
| Annex IX(2) | ANNEX IX | text | CONTENT | provider | RWT and provider | ACT | PARTIAL |  |  | 23 |  | 91aac5892da662be6c6b67c0dcbc4b41360ad5574aaa14ae209ccee9e620dbda |
| Annex IX(3) | ANNEX IX | text | CONTENT | provider | RWT and provider | ACT | PARTIAL |  |  | 20 |  | 77b7ead32a524a0e35f456441337b08b5cbe0d5ad496d8df1f865027f519f901 |
| Annex IX(4) | ANNEX IX | text | CONTENT | provider | RWT and provider | ACT | PARTIAL |  |  | 15 |  | 782ec156046509740b03ae18bf3e96b9b51e331d199d0644eb7882346d8757d4 |
| Annex IX(5) | ANNEX IX | text | CONTENT | provider | RWT and provider | ACT | PARTIAL |  |  | 13 |  | 6def50e0461f0d2ee261c679ba5aad04b5a980208de7b577f591b416967d5483 |
| Annex X(a) | ANNEX X | text | LIST |  |  |  |  |  |  | 37 |  | f95bb5b827e6359e4e9ee6c6499a11c323a5223ca4205e9f83a0d5fec37631f2 |
| Annex X(b) | ANNEX X | text | LIST |  |  |  |  |  |  | 55 |  | adeb816ae4b137cbc89e764e806e55865dabe2718f82a04166a1bbdbaadaf405 |
| Annex X(c) | ANNEX X | text | LIST |  |  |  |  |  |  | 69 |  | 232781aae702ecc6d27ec6dc1574d411c9cb885d61ee0d6bd04d4d5272e37a78 |
| Annex X(a) ¶2 | ANNEX X | subparagraph | LIST |  |  |  |  |  |  | 56 |  | 059e5379feb6b4d0c406c2ea959e30eb1ed39e5688ea75194431c9eba6efe660 |
| Annex X(b) ¶2 | ANNEX X | subparagraph | LIST |  |  |  |  |  |  | 68 |  | 44f76720c624d9e27e6ff1bd44db72aeb31c72999c7d1b304e74345557af0c38 |
| Annex X | ANNEX X | text | LIST |  |  |  |  |  |  | 115 |  | 5c7f5c055a2c8af04ccae4f1addb7802067df4eb5a592e17503b0151dde546b0 |
| Annex X ¶2 | ANNEX X | subparagraph | LIST |  |  |  |  |  |  | 78 |  | 384fa22b6310c62ed319bb38ae1167904f589bc42fcf0a71dea4be317b5b6eb4 |
| Annex X ¶2(a) | ANNEX X | text | LIST |  |  |  |  |  |  | 46 |  | c05b19cfe978ab0550a8447fc8ac85c1f65f6b16e9048deb5e7e4ce1a15f87cf |
| Annex X ¶2(b) | ANNEX X | text | LIST |  |  |  |  |  |  | 38 |  | 46d7b93717ef20f2b1188e39710252ffeb541802de6e697a6c5699351da7e6ce |
| Annex X ¶3 | ANNEX X | subparagraph | LIST |  |  |  |  |  |  | 54 |  | 0e5bfc6dbafa95d8432b7febe2a2d479feb0a28eae89c888750892daec84e6bf |
| Annex X ¶3(a) | ANNEX X | text | LIST |  |  |  |  |  |  | 69 |  | 62476a7da80b5c6dd55cec53f52727b2d1b16777b9e21ab6af62fef700df561e |
| Annex X ¶3(b) | ANNEX X | text | LIST |  |  |  |  |  |  | 52 |  | 6abea849921f2f8bc03bb445b98933f48d04f402821b630d2cfdc55f05e02aa9 |
| Annex XI Section 1 | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 28 | S4 | 8e8e1df288f0431da48a02c65e0b863ae10334422b0fd403b73f57c0ef9b7f9c |
| Annex XI Section 1(1) | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 9 | S4 | 4206181fded6586a825c141ca8dfeca561a6c747b17408e98c479e753273377d |
| Annex XI Section 1(1)(a) | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 23 | S4 | 71e8da87f97eba0ea100ccc9450ef3ed78f007353df2e821264ff67fd8af3024 |
| Annex XI Section 1(1)(b) | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 5 | S4 | b88149aa9f0bab64802837701e1078fa5faa5b3884db2e8b5c53a5b1bf4194cc |
| Annex XI Section 1(1)(c) | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 8 | S4 | 6aaa8a996ddd4ca2fe1ecca2a24324758b72a13ea96adb3ce4de1b3c727c5ebc |
| Annex XI Section 1(1)(d) | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 6 | S4 | f694fdc774a9ff4930c104d34a907c4cd553229029255122a974d9be640c30a4 |
| Annex XI Section 1(1)(e) | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 11 | S4 | c473e16860d3c3f5acbdf109f11011a6684c40dcb82f78ec123e4a5410c6857f |
| Annex XI Section 1(1)(f) | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 2 | S4 | 4a0a61173db76e7fff2db23447bb58040dd148a58eb695c9c878265fac637195 |
| Annex XI Section 1(2) | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 27 | S4 | 7f5a31e13756c60bc129a23394509a7d0660721f6348e3c790810934677f597b |
| Annex XI Section 1(2)(a) | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 21 | S4 | 27ea7f0fed0ad52112510bfca5459821cecf268add7c2c06fc825f91d5fb5baf |
| Annex XI Section 1(2)(b) | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 41 | S4 | e9da5c1b81c5ce1b292cf01acf1026b204ccdef5421d4e118f32ef407d451b2c |
| Annex XI Section 1(2)(c) | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 64 | S4 | f86de395670dc8350b45fc0e9e6c97cbd458b88c66fae3f423b6a1e587344f84 |
| Annex XI Section 1(2)(d) | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 24 | S4 | bcc4a82790db0a8a53f9a4161bd130eaea0662cc9286753093f094242e421399 |
| Annex XI Section 1(2)(e) | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 8 | S4 | e61a72d0bbb95c3e562dab4cb4e9515ac59659718b073142889d885e31a9374c |
| Annex XI Section 1(2) ¶2 | ANNEX XI | subparagraph | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 26 | S4 | e468b8dab1180b4bdfe6936d611d14d64b45ae3e046e89d032edcbf6301b25a0 |
| Annex XI Section 2 | ANNEX XI | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 42 | S4 | ee4b520d8a12c00357c8417fedf775b721e4f50c8f1416bde3f1ca9a0fc43b43 |
| Annex XI Section 2 ¶2 | ANNEX XI | subparagraph | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 31 | S4 | 94cc546ad511eb563a05c9cfac77352e9d7bfbb5c0cc817990dd6d0a7e1e1d53 |
| Annex XI Section 2 ¶3 | ANNEX XI | subparagraph | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 26 | S4 | 727d65d20bde4816537fc4904968208ff58480c5030a4e79f5a4581f7c941f3d |
| Annex XII | ANNEX XII | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 15 | S4 | 7378b5f83f62d4f11d2ff2294ae702d09cc363d46b4bd3c7abd278e5a07b9740 |
| Annex XII(1) | ANNEX XII | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 9 | S4 | 4206181fded6586a825c141ca8dfeca561a6c747b17408e98c479e753273377d |
| Annex XII(1)(a) | ANNEX XII | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 23 | S4 | 398b418aa2c67ba80a3603b8a67ed8f3ec4f5dfd3723acfcea143e215cc40929 |
| Annex XII(1)(b) | ANNEX XII | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 5 | S4 | b88149aa9f0bab64802837701e1078fa5faa5b3884db2e8b5c53a5b1bf4194cc |
| Annex XII(1)(c) | ANNEX XII | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 8 | S4 | 6aaa8a996ddd4ca2fe1ecca2a24324758b72a13ea96adb3ce4de1b3c727c5ebc |
| Annex XII(1)(d) | ANNEX XII | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 24 | S4 | 64f700952ec8eb9f472f9b1c4c277fed13c3845f4244d9e1ad661d9f50b25136 |
| Annex XII(1)(e) | ANNEX XII | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 16 | S4 | 11aa55dcd0f3d872069d4b5901986e6bd5642e12f423679012856d28ed1a0695 |
| Annex XII(1)(f) | ANNEX XII | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 6 | S4 | f694fdc774a9ff4930c104d34a907c4cd553229029255122a974d9be640c30a4 |
| Annex XII(1)(g) | ANNEX XII | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 11 | S4 | c473e16860d3c3f5acbdf109f11011a6684c40dcb82f78ec123e4a5410c6857f |
| Annex XII(1)(h) | ANNEX XII | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 5 | S4 | 2a3c2d3bb22efd3b64a9362df4185795179c75fd2c379ef786718d8aad1836a6 |
| Annex XII(2) | ANNEX XII | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 16 | S4 | 834a372244722a8c0c5d9c0978f1c6c2b792b8ec10f969b6113bfa44a0d927e9 |
| Annex XII(2)(a) | ANNEX XII | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 21 | S4 | 3d5821bdbf98064fbd78dd298221ce77cb34302df35446cb6f3b9c3b095688b2 |
| Annex XII(2)(b) | ANNEX XII | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 22 | S4 | 538c6e39b18e96ebc6fd1a4e9f0a1d33a844945860856ecd9509453285fb7895 |
| Annex XII(2)(c) | ANNEX XII | text | CONTENT | gpai_provider | gpai | DOC | PARTIAL |  |  | 22 | S4 | 96719f9b39bd670ed723a1024174a2af347484e0d535c589fa530ead3fda7164 |
| Annex XIII | ANNEX XIII | text | RULE |  |  |  |  |  |  | 34 |  | 81eb0a8da01c76f3b38dd1daa39408c503768a4d18a6411a24c3e624cc857515 |
| Annex XIII(a) | ANNEX XIII | text | RULE |  |  |  |  |  |  | 7 |  | 305c33a340fad0625107abf36f1e3098d766d779c500d05f0422ae742c825eb4 |
| Annex XIII(b) | ANNEX XIII | text | RULE |  |  |  |  |  |  | 13 |  | 97d17ecdd1ea7c5637e9489bfd3c578c4f2d76b9c0ea46c6ba5b80ff56edfd0f |
| Annex XIII(c) | ANNEX XIII | text | RULE |  |  |  |  |  |  | 41 |  | ecfb728552f0226298213ded2e146f80e70ec82986784e9dd9d60dc3fc0653eb |
| Annex XIII(d) | ANNEX XIII | text | RULE |  |  |  |  |  |  | 45 |  | 0df125439a67df5e18ff2c8e903865e048e0a73007bac9eb97f84d750ade202d |
| Annex XIII(e) | ANNEX XIII | text | RULE |  |  |  |  |  |  | 36 |  | 0dcaec29abedd2ba1fd768c0a6c6004d3702cfdfed5514d84e694a066c05ec91 |
| Annex XIII(f) | ANNEX XIII | text | RULE |  |  |  |  |  |  | 36 |  | a8b5de9f3ccaae1b78888c02f1fcbcce6e925684531bde7e79200b5905b90e32 |
| Annex XIII(g) | ANNEX XIII | text | RULE |  |  |  |  |  |  | 5 |  | dfa626f2c6bd9572cc557841cbadac50235f1cd48a53ffb0a3d84b833e71ac95 |
| Annex XIV | ANNEX XIV | text | LIST |  |  |  |  |  | yes | 32 |  | dd92a9627db2ba6b3694e18f4ad12a65bb29c6c995d59da5cf70946b302685a9 |
| Annex XIV ¶2 | ANNEX XIV | subparagraph | LIST |  |  |  |  |  | yes | 74 |  | 14e3b4ed31762d44b09bba67efb9ad95912383db289045e6e238cd83ac86d99f |
| Annex XIV ¶3 | ANNEX XIV | subparagraph | LIST |  |  |  |  |  | yes | 2 |  | 8e052472be2042b8e67197af9ca54f96251bc696434d5cbb4399c8e62c513581 |
| Annex XIV(AIP 0102) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 12 |  | 84929fbc32089c2a1320b58c192470094eca7237c24dc199ea09b31dd7ea9a90 |
| Annex XIV(AIP 0103) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 12 |  | 104ec4616cd1f6d77d1d97c8aedf5e468be0a80d500f9a1ac66a15f830b926b2 |
| Annex XIV(AIP 0104) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 12 |  | 6c0334ab83bdaa0e6b582ea34c0cd128fd5bf80f48dad4da8e56a60e11725cd5 |
| Annex XIV(AIP 0105) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 12 |  | a34f468cf5b09bd97318237ce4e521aa14e3efc353cc323cba79d978b8db15b5 |
| Annex XIV(AIP 0106) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 12 |  | d83801064d7806846d76aa97ad2cfc5d774df2932069950e5f223f556a07fb18 |
| Annex XIV(AIP 0107) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 12 |  | cdd12ac315ebb372fdc5c344d12ede7dfd87cac26fdd65653ab5a956c4751290 |
| Annex XIV(AIP 0108) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 12 |  | 67aaac8d00d74c56fcf27f84a7dbad9fa0e4699b030cd8981ef677be5cfc503e |
| Annex XIV(AIP 0109) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 12 |  | c5cf5b0d7af2aca2862fce1dd90292f951e4c4d839c7c29b7610668df018ffeb |
| Annex XIV(AIP 0110) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 12 |  | 2ebb0e0ae655f6c03fc18a88710bc50aac8b9290eaf25b27daa494b515595007 |
| Annex XIV(AIP 0111) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 12 |  | 7067578922533e838af476b10c0a6cc34a0ca7694963784effb5b3e2bcf873d7 |
| Annex XIV(AIP 0112) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 12 |  | b23169d983b3b405bbf09501021d850d9013c7879a243d960af717a76f59d4a6 |
| Annex XIV ¶4 | ANNEX XIV | subparagraph | LIST |  |  |  |  |  | yes | 2 |  | 8e052472be2042b8e67197af9ca54f96251bc696434d5cbb4399c8e62c513581 |
| Annex XIV(AIB 0201) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 4 |  | 0c87e0b1830966e92d03ef0b0a571db19194be7a4e1a76f9f143e3f77edc8f0e |
| Annex XIV(AIB 0202) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 4 |  | ec21f51bc3eb60a21fde44fe3899ddb1c46159d9892f656ec9be3f8c6ea25eba |
| Annex XIV(AIB 0203) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 4 |  | dcdfac52f6e71633224e92c2968ea9bd3084b8b913ae209f70cb4a19b75229df |
| Annex XIV ¶5 | ANNEX XIV | subparagraph | LIST |  |  |  |  |  | yes | 2 |  | 8e052472be2042b8e67197af9ca54f96251bc696434d5cbb4399c8e62c513581 |
| Annex XIV(AIH 0101) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 18 |  | f0f6fcac3f5cd4e3679bc4c2f385535bea609ece6dd70eca375096d62d2d457b |
| Annex XIV ¶6 | ANNEX XIV | subparagraph | LIST |  |  |  |  |  | yes | 2 |  | 8e052472be2042b8e67197af9ca54f96251bc696434d5cbb4399c8e62c513581 |
| Annex XIV(AIH 0201) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 6 |  | 7a0a9b6419abee55c4462e2fadc38a96482bd6fe6f0ebca99968c9fc0e621948 |
| Annex XIV(AIH 0202) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 8 |  | 979ebc4d0cb1f9d0ac29c3012de2a81df7a79203db0eb49aca83c04430f2b275 |
| Annex XIV(AIH 0203) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 6 |  | 8f7f61f799273245ed037e6ffa85225dc1c17b22282aeadb3f573fe43e794c3f |
| Annex XIV(AIH 0204) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 7 |  | dbf6fccdd6979b1bde5a854d82d16019e9b5529ec261e0984bf83e48c1765b6b |
| Annex XIV(AIH 0205) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 14 |  | 90e77eb041dd8e9d0bf355e136bf0ae39f7f1bbf91108ae3f40fe42671b4f611 |
| Annex XIV ¶7 | ANNEX XIV | subparagraph | LIST |  |  |  |  |  | yes | 2 |  | 8e052472be2042b8e67197af9ca54f96251bc696434d5cbb4399c8e62c513581 |
| Annex XIV(AIH 0301) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 11 |  | 855e09a17c54f8a84f22ce35fb7dd94c97f7eb31bb8ce05d7bfb60dab94895f8 |
| Annex XIV ¶8 | ANNEX XIV | subparagraph | LIST |  |  |  |  |  | yes | 2 |  | 8e052472be2042b8e67197af9ca54f96251bc696434d5cbb4399c8e62c513581 |
| Annex XIV(AIH 0401) | ANNEX XIV | point | LIST |  |  |  |  |  | yes | 16 |  | eef1e64d53fef8a11b63aaf74c1eac54b4e0432f394a898d453554f3e982489d |
| Annex XIV ¶9 | ANNEX XIV | subparagraph | LIST |  |  |  |  |  | yes | 38 |  | 7cf1e8cb9aec260d83fc9a519c317d31b59627109c3e046c8c3cba9b4700ebbb |

## Operator units: record and what is necessary

| uid | record | fields missing | what is necessary |
|---|---|---|---|
| Art 4(1) | attestation signed by a named natural person | legal_ref | a person-signature record type distinct from agent and recorder keys |
| Art 4a(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 4a(1)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 4a(1)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 4a(1)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 4a(1)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 4a(1)(e) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 4a(1)(f) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 4a(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 4a(2)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 4a(2)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 4a(2) ¶2 | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 5(1) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(a) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(b) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(ba) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(bb) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(c) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(c)(i) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(c)(ii) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(d) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(e) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(f) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(g) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(h) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(h)(i) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(h)(ii) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 5(1)(h)(iii) | signed screening record against the prohibited practices | legal_ref, screening_result | a screening record type; none exists |
| Art 6(4) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 8(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 8(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(2)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(2)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(2)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(2)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(3) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(4) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(5) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(5) ¶2 | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(5) ¶2(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(5) ¶2(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(5) ¶2(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(5) ¶3 | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(6) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(7) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(8) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(9) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 9(10) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 10(1) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 10(2) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 10(2)(a) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 10(2)(b) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 10(2)(c) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 10(2)(d) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 10(2)(e) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 10(2)(f) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 10(2)(g) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 10(2)(h) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 10(3) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 10(4) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 10(6) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 11(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 11(1) ¶2 | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 11(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 12(1) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 12(2) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 12(2)(a) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 12(2)(b) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 12(2)(c) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 12(3) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 12(3)(a) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 12(3)(b) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 12(3)(c) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 12(3)(d) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 13(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(3) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(3)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(3)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(3)(b)(i) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(3)(b)(ii) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(3)(b)(iii) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(3)(b)(iv) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(3)(b)(v) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(3)(b)(vi) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(3)(b)(vii) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(3)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(3)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(3)(e) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 13(3)(f) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 14(1) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 14(2) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 14(3) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 14(3)(a) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 14(3)(b) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 14(4) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 14(4)(a) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 14(4)(b) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 14(4)(c) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 14(4)(d) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 14(4)(e) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 14(5) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 14(5) ¶2 | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 15(1) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 15(3) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 15(4) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 15(4) ¶2 | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 15(4) ¶3 | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 15(5) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 15(5) ¶2 | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 15(5) ¶3 | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 16 | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 16(a) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 16(b) | signed record that a notice was shown | legal_ref, recipient_class, notice_digest | a notice record type; none exists |
| Art 16(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 16(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 16(e) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 16(f) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 16(g) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 16(h) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 16(i) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 16(j) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 16(k) | selective-disclosure export checkable offline | request_ref | a field tying the export to the authority request it answers |
| Art 16(l) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 17(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(1)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(1)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(1)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(1)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(1)(e) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(1)(f) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(1)(g) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(1)(h) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(1)(i) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(1)(j) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(1)(k) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(1)(l) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(1)(m) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(3) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 17(4) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 18(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 18(1)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 18(1)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 18(1)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 18(1)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 18(1)(e) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 18(3) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 19(1) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 19(2) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 20(1) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 20(2) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 21(1) | selective-disclosure export checkable offline | request_ref | a field tying the export to the authority request it answers |
| Art 21(2) | selective-disclosure export checkable offline | request_ref | a field tying the export to the authority request it answers |
| Art 22(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 22(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 22(3) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 22(3)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 22(3)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 22(3)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 22(3)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 22(3)(e) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 22(3) ¶2 | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 22(4) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 23(1) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 23(1)(a) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 23(1)(b) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 23(1)(c) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 23(1)(d) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 23(2) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 23(3) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 23(4) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 23(5) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 23(6) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 23(7) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 24(1) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 24(2) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 24(3) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 24(4) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 24(5) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 24(6) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 25(2) ¶2 | selective-disclosure export checkable offline | request_ref | a field tying the export to the authority request it answers |
| Art 25(2) ¶3 | selective-disclosure export checkable offline | request_ref | a field tying the export to the authority request it answers |
| Art 25(2) ¶3(a) | selective-disclosure export checkable offline | request_ref | a field tying the export to the authority request it answers |
| Art 25(2) ¶3(b) | selective-disclosure export checkable offline | request_ref | a field tying the export to the authority request it answers |
| Art 25(2) ¶3(c) | selective-disclosure export checkable offline | request_ref | a field tying the export to the authority request it answers |
| Art 25(2) ¶4 | selective-disclosure export checkable offline | request_ref | a field tying the export to the authority request it answers |
| Art 25(4) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 26(1) | attestation signed by a named natural person | legal_ref | a person-signature record type distinct from agent and recorder keys |
| Art 26(2) | attestation signed by a named natural person | legal_ref | a person-signature record type distinct from agent and recorder keys |
| Art 26(4) | attestation signed by a named natural person | legal_ref | a person-signature record type distinct from agent and recorder keys |
| Art 26(5) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 26(5) ¶2 | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 26(6) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 26(6) ¶2 | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 26(7) | signed record that a notice was shown | legal_ref, recipient_class, notice_digest | a notice record type; none exists |
| Art 26(8) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 26(9) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 26(10) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 26(10) ¶2 | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 26(10) ¶3 | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 26(10) ¶4 | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 26(10) ¶5 | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 26(10) ¶6 | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 26(11) | signed record that a notice was shown | legal_ref, recipient_class, notice_digest | a notice record type; none exists |
| Art 26(12) | selective-disclosure export checkable offline | request_ref | a field tying the export to the authority request it answers |
| Art 27(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 27(1)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 27(1)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 27(1)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 27(1)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 27(1)(e) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 27(1)(f) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 27(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 27(3) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 27(4) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 41(5) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 43(1) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 43(1)(a) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 43(1)(b) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 43(1) ¶2 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 43(1) ¶2(a) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 43(1) ¶2(b) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 43(1) ¶2(c) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 43(1) ¶2(d) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 43(1) ¶3 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 43(2) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 43(3) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 43(3) ¶3 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 43(3) ¶4 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 43(4) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 43(4) ¶2 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 47(1) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 47(2) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 47(3) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 47(4) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 48(1) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 48(2) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 48(3) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 48(4) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 48(5) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Art 49(1) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 49(2) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 49(3) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 49(4) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 49(4)(a) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 49(4)(b) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 49(4)(c) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 49(4)(d) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 49(5) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 50(1) | signed record that a notice was shown | legal_ref, recipient_class, notice_digest | a notice record type; none exists |
| Art 50(2) | PB-EUAIA-A50-1 marking manifest | carrier | a carrier that puts or references the mark in the output itself, a lookup path from content to manifest, a refusal to sign with placeholder provider or system names, and a registered provider key |
| Art 50(3) | signed record that a notice was shown | legal_ref, recipient_class, notice_digest | a notice record type; none exists |
| Art 50(4) | signed record that a notice was shown | legal_ref, recipient_class, notice_digest | a notice record type; none exists |
| Art 50(4) ¶2 | signed record that a notice was shown | legal_ref, recipient_class, notice_digest | a notice record type; none exists |
| Art 50(5) | signed record that a notice was shown | legal_ref, recipient_class, notice_digest | a notice record type; none exists |
| Art 52(1) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 53(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 53(1)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 53(1)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 53(1)(b)(i) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 53(1)(b)(ii) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 53(1)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 53(1)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 53(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 53(3) | selective-disclosure export checkable offline | request_ref | a field tying the export to the authority request it answers |
| Art 53(4) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 54(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 54(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 54(3) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 54(3)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 54(3)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 54(3)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 54(3)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 54(4) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 54(5) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 54(6) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 55(1) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 55(1)(a) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 55(1)(b) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 55(1)(c) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 55(1)(d) | sealed test report carrying its metrics | metric_id, metric_value, threshold | metric fields in the sealed report and a named signer for the report |
| Art 55(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(a)(i) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(a)(ii) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(a)(iii) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(a)(iv) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(a)(v) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(e) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(f) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(g) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(h) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(i) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(1)(j) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 59(3) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(1) ¶3 | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(3) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(4) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(4)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(4)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(4)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(4)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(4)(e) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(4)(f) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(4)(g) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(4)(h) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(4)(i) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(4)(j) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(4)(k) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(5) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(7) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(8) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 60(9) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 61(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 61(1)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 61(1)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 61(1)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 61(1)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 61(1)(e) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 61(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 63(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 63(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 72(1) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 72(2) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 72(4) | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 72(4) ¶2 | append-only signed event stream | event_class, system_version, retention_until | an event taxonomy, the system version in every event, a declared retention period with a store that enforces it, and refusals persisted with the same signing as acceptances |
| Art 73(1) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 73(2) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 73(2) ¶2 | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 73(3) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 73(4) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 73(5) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 73(6) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 73(6) ¶2 | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 73(9) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 73(10) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 79(4) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 80(4) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 80(5) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 82(2) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Art 86(1) | signed record that a notice was shown | legal_ref, recipient_class, notice_digest | a notice record type; none exists |
| Art 86(2) | signed record that a notice was shown | legal_ref, recipient_class, notice_digest | a notice record type; none exists |
| Art 86(3) | signed record that a notice was shown | legal_ref, recipient_class, notice_digest | a notice record type; none exists |
| Art 91(5) | selective-disclosure export checkable offline | request_ref | a field tying the export to the authority request it answers |
| Art 92(5) | selective-disclosure export checkable offline | request_ref | a field tying the export to the authority request it answers |
| Art 95(3) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 111(3) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Art 111(4) | PB-EUAIA-A50-1 marking manifest | carrier | a carrier that puts or references the mark in the output itself, a lookup path from content to manifest, a refusal to sign with placeholder provider or system names, and a registered provider key |
| Annex IV | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(1)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(1)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(1)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(1)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(1)(e) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(1)(f) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(1)(g) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(1)(h) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(2)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(2)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(2)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(2)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(2)(e) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(2)(f) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(2)(g) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(2)(h) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(3) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(4) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(5) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(6) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(7) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(8) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex IV(9) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex V | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex V(1) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex V(2) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex V(3) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex V(4) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex V(5) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex V(6) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex V(7) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex V(8) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VI | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VI ¶2 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VI ¶3 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VI ¶4 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶2 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶3 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶3(a) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶3(b) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶3(c) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶3(d) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶3(e) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶3(f) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶7 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶8 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶11 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶12 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶12(a) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶12(b) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶12(c) | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶13 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶21 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VII ¶23 | sealed declaration or certificate, checked by the certificate verifier | declaration_sha256, legal_ref | a declaration record signed by a named natural person; the certificate verifier has no issuer side |
| Annex VIII Section A | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section A(1) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section A(2) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section A(3) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section A(4) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section A(5) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section A(6) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section A(7) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section A(8) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section A(9) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section A(10) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section A(11) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section A(12) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section A(13) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section B | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section B(1) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section B(2) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section B(3) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section B(4) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section B(5) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section B(6) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section B(8) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section C | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section C(1) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section C(2) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section C(3) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section C(4) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex VIII Section C(5) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex IX | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex IX(1) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex IX(2) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex IX(3) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex IX(4) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex IX(5) | sealed copy of the filing and of the acknowledgement | legal_ref, filed_at | fields naming the authority, the filing time and the clause; a deadline clock for the reporting duties |
| Annex XI Section 1 | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 1(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 1(1)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 1(1)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 1(1)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 1(1)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 1(1)(e) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 1(1)(f) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 1(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 1(2)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 1(2)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 1(2)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 1(2)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 1(2)(e) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 1(2) ¶2 | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 2 | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 2 ¶2 | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XI Section 2 ¶3 | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XII | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XII(1) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XII(1)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XII(1)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XII(1)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XII(1)(d) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XII(1)(e) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XII(1)(f) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XII(1)(g) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XII(1)(h) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XII(2) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XII(2)(a) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XII(2)(b) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |
| Annex XII(2)(c) | sealed, versioned copy of the document | legal_ref, doc_version, retention_until | a bundle field naming the clause the document discharges, a document version, a retention date, and a named natural-person signer |

ProofBundle produces evidence records and verifies them. This basis does not certify legal compliance.

Rendering note: the 2026-11-15 generator writes only the JSON. This Markdown was rendered from it on 2026-12-01 by claude-opus-5-5 with `2026-12-01_step4_render-basis-md.py`.
