-- A bad part that was cut again with a program of its own (21_1_K3): the bad piece stays bad, and the new one is counted from that program.
ALTER TABLE scrap ADD COLUMN recut_file text;
-- what was noted for undo has all the columns of its row: with the new one too, or nothing older could be undone
UPDATE change SET before = before || '{"recut_file": null}', after = after || '{"recut_file": null}' WHERE tbl = 'scrap';
