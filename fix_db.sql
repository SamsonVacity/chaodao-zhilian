ALTER TABLE plot_chapters ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE plot_chapter_drafts ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE plot_chapter_micro_beats ADD COLUMN IF NOT EXISTS user_id UUID;
