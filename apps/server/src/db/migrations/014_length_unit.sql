-- 篇幅按什么计：zh = 中文字，en = 英文单词。每个项目自己定，不随界面语言变
ALTER TABLE projects ADD COLUMN length_unit TEXT NOT NULL DEFAULT 'zh';

-- 已有项目：写过正文、而且正文里完全没有汉字的，按英文单词计
UPDATE projects SET length_unit = 'en'
WHERE EXISTS (
    SELECT 1 FROM chapter_versions v JOIN chapters c ON c.id = v.chapter_id
    WHERE c.project_id = projects.id AND v.content GLOB '*[A-Za-z]*')
  AND NOT EXISTS (
    SELECT 1 FROM chapter_versions v JOIN chapters c ON c.id = v.chapter_id
    WHERE c.project_id = projects.id AND v.content GLOB '*[一-鿿]*');
