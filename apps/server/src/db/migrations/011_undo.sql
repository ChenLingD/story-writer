-- M4 撤销 / 重做：每条故事线每章的重做栈（撤销时移动 head 指针，不新建版本）
ALTER TABLE story_branches ADD COLUMN redo TEXT NOT NULL DEFAULT '{}';
