-- 默认不再先规划节拍：从没换过的旧默认值一起改成直接写（每章单独设过的不动）
UPDATE projects SET default_pace = 'quick' WHERE default_pace = 'planned';
