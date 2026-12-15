# Outline

Make a google form style website that uses crypto concepts. Use zero knowledge proof for verification

# Zero Knowledge Proof

**Inputs**:

- form id, private key, merkle proof of registration, nullifier

Desired Constraints:

- Can only vote once
- Must be registered in the group to vote

Current limitations:

- Forms support 1–32 required True/False questions; other question types are not yet supported
- The vote is not fully blinded

- Adminstrators do not have the ability to create forms

# Working implementation

- One complete response uses one proof and one transaction, with one nullifier per voter and form.
- True/False answers are encoded into one number, reusing the original circuit, proving artifacts, and verifier unchanged.
- Questions, title, description, registration root, form ID, and Merkle tree levels live together in `server/data/form-0-data.json`.
- Questions and results render from the same form data; deployment passes the question count to the constructor, and the contract tracks one tally per question.

# Ideas

Sign in w/ private key

Add the ability to edit the form

# Questions

What day are we presenting?
