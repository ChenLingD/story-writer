-- M3：章节状态按故事线区分（{chapterId: status}），原来存在 chapters.status 里
ALTER TABLE story_branches ADD COLUMN chapter_status TEXT NOT NULL DEFAULT '{}';
UPDATE story_branches SET chapter_status = COALESCE(
  (SELECT json_group_object(c.id, c.status) FROM chapters c WHERE c.project_id = story_branches.project_id),
  '{}'
);
