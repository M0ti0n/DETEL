-- What the table of a machine takes [mm]: a program turned by 90 degrees has to fit it. 0 = no limit.
ALTER TABLE machine ADD COLUMN table_w int NOT NULL DEFAULT 3000, ADD COLUMN table_h int NOT NULL DEFAULT 1500;
