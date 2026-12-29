-- Who has a machine's button on the left: everyone, or the people chosen here. Admins always see all of them.
ALTER TABLE machine ADD COLUMN everyone boolean NOT NULL DEFAULT true;
CREATE TABLE machine_user (
    machine_id bigint NOT NULL REFERENCES machine (id) ON DELETE CASCADE,
    user_id int NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    PRIMARY KEY (machine_id, user_id)
);
