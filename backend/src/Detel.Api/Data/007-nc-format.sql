-- How the programs of a machine are written (NcFormat.cs). NULL: what is built in for its kind; 'other': not known, nothing is written for it; otherwise the format itself.
ALTER TABLE machine ADD COLUMN nc_format text;
