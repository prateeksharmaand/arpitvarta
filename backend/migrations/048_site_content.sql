-- Website CMS: the editable content of the home, about and contact pages and
-- the footer, one row per page. content is {meta?, sections: [...]}; a page
-- with no row uses the built-in defaults (web/src/data/siteContent.defaults.json).
CREATE TABLE IF NOT EXISTS site_content (
  page        VARCHAR(30) PRIMARY KEY,
  content     JSONB NOT NULL,
  updated_by  TEXT,          -- admin or sub-admin id
  updated_at  TIMESTAMP NOT NULL DEFAULT NOW()
);
