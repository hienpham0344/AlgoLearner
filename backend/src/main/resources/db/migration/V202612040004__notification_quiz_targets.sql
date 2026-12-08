-- Preserve notification identity, timestamps, read state and deduplication keys.
-- Only reconstruct targets when both the canonical key and route identify the same existing quiz.
UPDATE tbl_notification n
SET target_type = 'QUIZ', target_id = q.id, classroom_id = q.classroom_id
FROM tbl_quiz q
WHERE n.type = 'QUIZ_DEADLINE' AND n.target_type = 'SYSTEM'
  AND n.dedup_key = 'QUIZ_DEADLINE:' || q.id::text || ':24h'
  AND n.link_url = '/classrooms/' || q.classroom_id::text || '/quizzes/' || q.id::text;
-- Unrecoverable legacy QUIZ_DEADLINE/SYSTEM rows are rejected by NotificationService.open.
