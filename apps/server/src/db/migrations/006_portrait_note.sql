-- AI 结果附带的说明（模型对人物的理解）和生成它的模型
ALTER TABLE bible_sections ADD COLUMN pending_note TEXT;
ALTER TABLE bible_sections ADD COLUMN pending_model TEXT;
