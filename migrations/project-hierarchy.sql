BEGIN;
ALTER TABLE projects ADD COLUMN parent_project_id integer;
ALTER TABLE projects ADD COLUMN root_project_id integer GENERATED ALWAYS AS (CASE WHEN parent_project_id IS NULL THEN id END) STORED;
ALTER TABLE projects ADD CONSTRAINT projects_root_client_key UNIQUE(root_project_id, client_id);
CREATE INDEX projects_parent_idx ON projects(parent_project_id);
ALTER TABLE projects ADD CONSTRAINT projects_parent_fk FOREIGN KEY(parent_project_id, client_id) REFERENCES projects(root_project_id, client_id);
ALTER TABLE projects ADD CONSTRAINT projects_child_address CHECK(parent_project_id IS NULL OR length(trim(coalesce(address, ''))) > 0);
COMMIT;
