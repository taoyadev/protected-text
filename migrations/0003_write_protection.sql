-- New notes require write protection. Existing rows remain unbound and keep
-- their legacy behavior; no ownership is assigned or ciphertext rewritten.
ALTER TABLE notes ADD COLUMN write_verifier TEXT;
ALTER TABLE notes ADD COLUMN verifier_salt TEXT;
ALTER TABLE notes ADD COLUMN verifier_scheme INTEGER;
