# Superseded first version of this intake (commit 9492fe3)

Kept so the correction is visible beside what it corrects.

1. `conformance_1_0_0.json.gz` was added to `conformance/pb-1.0.0/`. Its content is byte-identical to the tracked
   `definition_2026-11-02_17822-cases.json`. It was a duplicate and has been removed. Counts changed from
   87 added / 9 not filed to 86 added / 10 not filed.
2. `README.first.md` said every held-back file "carries a private path, account name, email address or key
   material". That was established for 9 files. The other 307 were held back as a class without a per-file finding.
3. `README.first.md` said the held-back files "can be filed later after path mapping". A file containing a private
   key cannot be made publishable by path mapping.
4. `README.first.md` called one Lean file "the copy recovered from the RAID image". The only basis was the directory
   name `2026-08-02_recovered_RAID_embedded`.
5. `README.first.md` said "the operator holds the originals". That was an assumption.
6. `README.first.md` gave the session dates as the dates the files were sent. The upload folder does not record that.

# Superseded second version (commit after 9492fe3)

`README.second.md` states the same facts as the current `README.md`. It was replaced for its presentation:

1. Sections were not numbered, so one section could not refer to another.
2. Counts that belong in tables were written into sentences, and two totals were left for the reader to add up.
3. Commit identifiers were abbreviated to different lengths, and some were given with a release name and others
   with a date.
4. One bullet described three files in a single sentence with a different count format from the bullets around it.
5. A file name in it was truncated (`ecdh__a…mjs`); the file is `ecdh__59d726d7.mjs`.
