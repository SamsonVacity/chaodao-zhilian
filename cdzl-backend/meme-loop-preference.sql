-- PostgreSQL: provision before enabling sync. Do not infer existing preferences.
CREATE TABLE IF NOT EXISTS meme_loop_preferences (
    user_id text PRIMARY KEY CHECK (btrim(user_id) <> ''),
    loop_gif boolean NOT NULL
);
